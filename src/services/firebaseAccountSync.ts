import {
  ActionCodeSettings,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  detectDeviceMetadata,
  getOrCreateLocalDeviceId,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  DeletionSchedule,
  DeviceSession,
  LocalDeviceAccount,
  PasskeyCredential,
  ProductGrant,
  SecurityQuestion,
  UserProfile,
} from '../types/account';
import {
  authenticateWithPasskeyQuickLogin,
  clearDevicePasskeyQuickLogin,
} from './passkeyService';

const DEVICE_ACCOUNTS_KEY = 'big_device_local_accounts_v1';
const LEGACY_FAKE_PRODUCT_IDS = new Set([
  'prod-search',
  'prod-lens',
  'prod-meteo',
  'prod-chat',
  'prod-kitt',
  'prod-translate',
  'prod-school',
]);

// Elenco locale stretto degli account effettivamente connessi su QUESTO dispositivo
export function getDeviceBoundAccounts(): LocalDeviceAccount[] {
  try {
    const raw = localStorage.getItem(DEVICE_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function rememberAccountOnThisDevice(account: LocalDeviceAccount): LocalDeviceAccount[] {
  const existing = getDeviceBoundAccounts().filter(a => a.id !== account.id);
  const updated = [account, ...existing].slice(0, 6);
  try {
    localStorage.setItem(DEVICE_ACCOUNTS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage error
  }
  return updated;
}

export function forgetAccountOnThisDevice(uid: string): LocalDeviceAccount[] {
  const updated = getDeviceBoundAccounts().filter(a => a.id !== uid);
  try {
    localStorage.setItem(DEVICE_ACCOUNTS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage error
  }
  return updated;
}

function splitDisplayName(displayName: string | null): { firstName: string; lastName: string } {
  const clean = (displayName || 'Utente Big').trim().slice(0, 120);
  const parts = clean.split(/\s+/);
  const firstName = (parts[0] || 'Utente').slice(0, 60);
  const lastName = (parts.slice(1).join(' ') || 'Big').slice(0, 60);
  return { firstName, lastName };
}

async function sha256HexWithSalt(secret: string, saltHex: string): Promise<string> {
  const encoded = new TextEncoder().encode(`${saltHex}:${secret.trim().toLowerCase()}:big_recovery_v1`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(byteLength = 16): string {
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export function validateMinimumAge(
  birthDateIso: string,
  minAge = 14
): { valid: boolean; age: number; error?: string } {
  if (!birthDateIso) {
    return { valid: false, age: 0, error: 'Data di nascita richiesta.' };
  }
  const parts = birthDateIso.split('-');
  if (parts.length !== 3) {
    return { valid: false, age: 0, error: 'Formato data non valido.' };
  }
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  const today = new Date();
  let age = today.getFullYear() - year;
  const m = today.getMonth() + 1 - month;
  if (m < 0 || (m === 0 && today.getDate() < day)) {
    age--;
  }
  if (age < minAge) {
    return {
      valid: false,
      age,
      error: `Per creare o utilizzare un Big Account è necessario avere almeno ${minAge} anni compiuti.`,
    };
  }
  return { valid: true, age };
}

export interface InitialCloudProfileSeed {
  firstName: string;
  lastName: string;
  birthDate: string;
  gender: string;
  nickname?: string;
}

export interface FriendlyAuthError {
  message: string;
  isProviderDisabled?: boolean;
}

export function mapFirebaseAuthError(err: unknown): FriendlyAuthError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code || '')
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        message:
          'Il metodo "Email/Password" non è ancora stato attivato nella Console Firebase del progetto. Attivalo in Authentication → Sign-in method per creare e accedere ai Big Account.',
        isProviderDisabled: true,
      };
    case 'auth/email-already-in-use':
      return { message: 'Esiste già un Big Account collegato a questa email di recupero.' };
    case 'auth/invalid-email':
      return { message: 'Inserisci un indirizzo email valido.' };
    case 'auth/weak-password':
      return { message: 'La password è troppo debole: usa almeno 8 caratteri.' };
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return { message: 'Email di recupero o password non corrette.' };
    case 'auth/too-many-requests':
      return { message: 'Troppi tentativi ravvicinati. Attendi qualche istante e riprova.' };
    case 'auth/requires-recent-login':
      return { message: 'Per sicurezza, esegui di nuovo l’accesso prima di completare questa operazione.' };
    default:
      return {
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Si è verificato un errore durante l’operazione sul tuo Big Account.',
      };
  }
}

function getItalianActionCodeSettings(): ActionCodeSettings | undefined {
  if (typeof window === 'undefined') return undefined;
  const cleanUrl = `${window.location.origin}${window.location.pathname}`;
  return { url: cleanUrl, handleCodeInApp: false };
}

async function sendAuthEmailWithFallback(fn: (settings?: ActionCodeSettings) => Promise<void>): Promise<void> {
  auth.languageCode = 'it';
  const settings = getItalianActionCodeSettings();
  try {
    await fn(settings);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code || '')
        : '';
    if (
      settings &&
      (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri')
    ) {
      await fn(undefined);
      return;
    }
    throw err;
  }
}

export async function registerBigAccountWithFirebase(params: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  birthDate: string;
  gender: string;
  nickname?: string;
}): Promise<User> {
  const cleanEmail = params.email.trim();
  const cleanFirst = params.firstName.trim().slice(0, 60);
  const cleanLast = params.lastName.trim().slice(0, 60);
  const cleanNick = params.nickname?.trim().slice(0, 40);

  if (cleanNick && /\s/.test(cleanNick)) {
    throw new Error('Il nickname non può contenere spazi.');
  }

  auth.languageCode = 'it';
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
  const displayName = `${cleanFirst} ${cleanLast}`.trim();

  await updateProfile(cred.user, { displayName }).catch(() => undefined);
  await sendAuthEmailWithFallback(settings => sendEmailVerification(cred.user, settings)).catch(
    () => undefined
  );

  await ensureUserCloudWorkspace(cred.user, {
    firstName: cleanFirst,
    lastName: cleanLast,
    birthDate: params.birthDate,
    gender: params.gender,
    nickname: cleanNick || undefined,
  });

  return cred.user;
}

export async function signInBigAccountWithFirebase(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  await ensureUserCloudWorkspace(cred.user);
  return cred.user;
}

export async function sendBigAccountRecoveryEmail(email: string): Promise<void> {
  await sendAuthEmailWithFallback(settings =>
    sendPasswordResetEmail(auth, email.trim(), settings)
  );
}

export async function resendBigEmailVerification(): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Devi prima accedere al tuo Big Account.');
  }
  await sendAuthEmailWithFallback(settings => sendEmailVerification(currentUser, settings));
}

export async function refreshBigEmailVerification(uid: string): Promise<boolean> {
  if (!auth.currentUser) return false;
  await reload(auth.currentUser);
  const verified = Boolean(auth.currentUser.emailVerified);
  const nextEmail = auth.currentUser.email;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'profile'), {
      isEmailVerified: verified,
      ...(nextEmail ? { email: nextEmail.slice(0, 160) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if profile doc isn't initialized yet
  }
  return verified;
}

export async function changeCloudPassword(currentPassword: string, newPassword: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Nessun Big Account attivo su questo dispositivo.');
  }
  const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
  await reauthenticateWithCredential(currentUser, credential);
  await updatePassword(currentUser, newPassword);
  clearDevicePasskeyQuickLogin(currentUser.uid);
}

export async function verifyCurrentPasswordForSensitiveAction(currentPassword: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Nessun Big Account attivo su questo dispositivo.');
  }
  const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
  await reauthenticateWithCredential(currentUser, credential);
}

/**
 * Inizializza in sicurezza i documenti privati di un utente autenticato su Firestore
 * e registra la sessione specifica di QUESTO dispositivo.
 */
export async function ensureUserCloudWorkspace(
  firebaseUser: User,
  seed?: InitialCloudProfileSeed
): Promise<void> {
  const uid = firebaseUser.uid;
  const deviceId = getOrCreateLocalDeviceId();
  const deviceMeta = detectDeviceMetadata();

  const rootPath = `users/${uid}`;
  const profilePath = `users/${uid}/private/profile`;
  const securityPath = `users/${uid}/security/recovery`;
  const devicePath = `users/${uid}/devices/${deviceId}`;

  try {
    const rootRef = doc(db, 'users', uid);
    const rootSnap = await getDoc(rootRef);

    if (!rootSnap.exists()) {
      await setDoc(rootRef, {
        uid,
        deletionStatus: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const profileRef = doc(db, 'users', uid, 'private', 'profile');
    const profileSnap = await getDoc(profileRef);
    let resolvedDisplayName = firebaseUser.displayName || 'Utente Big';

    if (!profileSnap.exists()) {
      const fallbackNames = splitDisplayName(firebaseUser.displayName);
      const firstName = (seed?.firstName || fallbackNames.firstName).trim().slice(0, 60) || 'Utente';
      const lastName = (seed?.lastName || fallbackNames.lastName).trim().slice(0, 60) || 'Big';
      resolvedDisplayName = `${firstName} ${lastName}`.trim();

      const email = (firebaseUser.email || 'utente@big-suite.it').slice(0, 160);
      const payload: Record<string, unknown> = {
        ownerId: uid,
        firstName,
        lastName,
        email,
        isEmailVerified: Boolean(firebaseUser.emailVerified),
        birthDate: seed?.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(seed.birthDate) ? seed.birthDate : '2000-01-01',
        gender: (seed?.gender || 'Non specificato').slice(0, 40),
        updatedAt: serverTimestamp(),
      };

      const cleanNick = seed?.nickname?.trim();
      if (cleanNick && !/\s/.test(cleanNick) && cleanNick.length <= 40) {
        const nickKey = cleanNick.toLowerCase();
        const nickRef = doc(db, 'nicknames', nickKey);
        const nickSnap = await getDoc(nickRef);
        if (!nickSnap.exists() || nickSnap.data().ownerId === uid) {
          await setDoc(nickRef, {
            ownerId: uid,
            nickname: cleanNick,
            updatedAt: serverTimestamp(),
          });
          payload.nickname = cleanNick;
        }
      }

      if (firebaseUser.photoURL && firebaseUser.photoURL.length <= 512) {
        payload.avatarUrl = firebaseUser.photoURL;
      }
      await setDoc(profileRef, payload);
    } else {
      const pData = profileSnap.data();
      resolvedDisplayName = `${String(pData.firstName || '')} ${String(pData.lastName || '')}`.trim() || resolvedDisplayName;
      const updates: Record<string, unknown> = {};
      if (Boolean(firebaseUser.emailVerified) && !pData.isEmailVerified) {
        updates.isEmailVerified = true;
      }
      if (firebaseUser.email && firebaseUser.email !== pData.email) {
        updates.email = firebaseUser.email.slice(0, 160);
      }
      if (Object.keys(updates).length > 0) {
        updates.updatedAt = serverTimestamp();
        await updateDoc(profileRef, updates).catch(() => undefined);
      }
    }

    const securityRef = doc(db, 'users', uid, 'security', 'recovery');
    const securitySnap = await getDoc(securityRef);
    if (!securitySnap.exists()) {
      await setDoc(securityRef, {
        ownerId: uid,
        passkeysCount: 0,
        questionsCount: 0,
        updatedAt: serverTimestamp(),
      });
    }

    // Registra o aggiorna la sessione di QUESTO dispositivo
    const deviceRef = doc(db, 'users', uid, 'devices', deviceId);
    const deviceSnap = await getDoc(deviceRef);
    if (!deviceSnap.exists()) {
      await setDoc(deviceRef, {
        ownerId: uid,
        deviceId,
        deviceName: deviceMeta.deviceName.slice(0, 80),
        browser: deviceMeta.browser.slice(0, 60),
        operatingSystem: deviceMeta.operatingSystem.slice(0, 60),
        sessionStatus: 'active',
        createdAt: serverTimestamp(),
        lastActiveAt: serverTimestamp(),
      });
    } else {
      await updateDoc(deviceRef, {
        deviceName: deviceMeta.deviceName.slice(0, 80),
        browser: deviceMeta.browser.slice(0, 60),
        operatingSystem: deviceMeta.operatingSystem.slice(0, 60),
        sessionStatus: 'active',
        lastActiveAt: serverTimestamp(),
      });
    }

    // Rimuove eventuali segnaposto ereditati da sessioni precedenti (solo app reali Big Connect)
    try {
      const existingProductsSnap = await getDocs(
        query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid))
      );
      for (const docSnap of existingProductsSnap.docs) {
        if (LEGACY_FAKE_PRODUCT_IDS.has(docSnap.id)) {
          await deleteDoc(docSnap.ref).catch(() => undefined);
        }
      }
    } catch {
      // Non blocca l'accesso se la pulizia non è necessaria
    }

    rememberAccountOnThisDevice({
      id: uid,
      email: firebaseUser.email || '',
      displayName: resolvedDisplayName,
      lastActiveAt: new Date().toISOString(),
      isCurrentSessionExpired: false,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${rootPath} | ${profilePath} | ${securityPath} | ${devicePath}`);
  }
}

export interface CloudSubscriptionsCallbacks {
  onProfile: (profile: UserProfile) => void;
  onProducts: (products: ProductGrant[]) => void;
  onDevices: (devices: DeviceSession[]) => void;
  onPasskeys: (passkeys: PasskeyCredential[]) => void;
  onRecoveryQuestions: (questions: SecurityQuestion[]) => void;
  onSecurityMeta: (meta: { passkeysCount: number; questionsCount: number }) => void;
  onDeletion: (schedule: DeletionSchedule | null) => void;
}

/**
 * Sottoscrizione real-time isolata strettamente ai dati del solo utente autenticato.
 */
export function subscribeToCloudAccount(
  uid: string,
  callbacks: CloudSubscriptionsCallbacks
): () => void {
  const currentDeviceId = getOrCreateLocalDeviceId();

  const unsubProfile = onSnapshot(
    doc(db, 'users', uid, 'private', 'profile'),
    snap => {
      if (snap.exists()) {
        const d = snap.data();
        callbacks.onProfile({
          id: uid,
          firstName: String(d.firstName || 'Utente'),
          lastName: String(d.lastName || 'Big'),
          email: String(d.email || ''),
          isEmailVerified: Boolean(d.isEmailVerified),
          birthDate: String(d.birthDate || '2000-01-01'),
          gender: String(d.gender || 'Non specificato'),
          nickname: typeof d.nickname === 'string' ? d.nickname : undefined,
          avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : undefined,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    },
    error => handleFirestoreError(error, OperationType.GET, `users/${uid}/private/profile`)
  );

  const productsQuery = query(
    collection(db, 'users', uid, 'products'),
    where('ownerId', '==', uid)
  );
  const unsubProducts = onSnapshot(
    productsQuery,
    snap => {
      const list: ProductGrant[] = snap.docs
        .filter(docSnap => !LEGACY_FAKE_PRODUCT_IDS.has(docSnap.id))
        .map(docSnap => {
          const d = docSnap.data();
          const revokedDevices = Array.isArray(d.revokedDeviceIds)
            ? d.revokedDeviceIds.filter((x): x is string => typeof x === 'string')
            : [];
          const isRevokedOnThisDevice = revokedDevices.includes(currentDeviceId);
          return {
            id: docSnap.id,
            clientId: String(d.clientId),
            name: String(d.name),
            iconType: (d.iconType || 'custom') as ProductGrant['iconType'],
            logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : undefined,
            status: d.status === 'revoked' || isRevokedOnThisDevice ? 'revoked' : 'authorized',
            scopes: ['openid', 'profile'],
            authorizedAt: typeof d.authorizedAt === 'string' ? d.authorizedAt : undefined,
            isPlannedOnly: false,
          };
        });
      callbacks.onProducts(list);
    },
    error => handleFirestoreError(error, OperationType.LIST, `users/${uid}/products`)
  );

  const devicesQuery = query(
    collection(db, 'users', uid, 'devices'),
    where('ownerId', '==', uid)
  );
  const unsubDevices = onSnapshot(
    devicesQuery,
    snap => {
      const list: DeviceSession[] = snap.docs
        .map(docSnap => {
          const d = docSnap.data();
          const lastActive =
            d.lastActiveAt && typeof d.lastActiveAt.toDate === 'function'
              ? d.lastActiveAt.toDate().toISOString()
              : new Date().toISOString();
          return {
            id: docSnap.id,
            deviceName: String(d.deviceName || 'Dispositivo'),
            deviceType: (String(d.deviceName || '').includes('Smartphone') ? 'mobile' : 'desktop') as DeviceSession['deviceType'],
            browser: String(d.browser || 'Browser'),
            operatingSystem: String(d.operatingSystem || 'OS'),
            ipAddressMasked: 'Protetto',
            isCurrentDevice: docSnap.id === currentDeviceId,
            lastActiveAt: lastActive,
            sessionStatus: (d.sessionStatus === 'revoked' ? 'revoked' : 'active') as DeviceSession['sessionStatus'],
          };
        })
        .filter(sess => sess.sessionStatus === 'active');

      list.sort((a, b) => (a.isCurrentDevice === b.isCurrentDevice ? 0 : a.isCurrentDevice ? -1 : 1));
      callbacks.onDevices(list);
    },
    error => handleFirestoreError(error, OperationType.LIST, `users/${uid}/devices`)
  );

  const passkeysQuery = query(
    collection(db, 'users', uid, 'passkeys'),
    where('ownerId', '==', uid)
  );
  const unsubPasskeys = onSnapshot(
    passkeysQuery,
    snap => {
      const list: PasskeyCredential[] = snap.docs.map(docSnap => {
        const d = docSnap.data();
        const createdIso =
          d.createdAt && typeof d.createdAt.toDate === 'function'
            ? d.createdAt.toDate().toISOString()
            : new Date().toISOString();
        return {
          id: docSnap.id,
          name: String(d.name || 'Dispositivo'),
          credentialId: String(d.credentialId || docSnap.id),
          publicKeyAlgorithm: String(d.publicKeyAlgorithm || 'ES256 (WebAuthn)'),
          publicKeySpki: typeof d.publicKeySpki === 'string' ? d.publicKeySpki : undefined,
          transports: Array.isArray(d.transports)
            ? d.transports.filter((t): t is string => typeof t === 'string')
            : undefined,
          lastUsedAt: typeof d.lastUsedAt === 'string' ? d.lastUsedAt : undefined,
          createdAt: createdIso,
        };
      });
      callbacks.onPasskeys(list);
    },
    error => handleFirestoreError(error, OperationType.LIST, `users/${uid}/passkeys`)
  );

  const questionsQuery = query(
    collection(db, 'users', uid, 'recovery_questions'),
    where('ownerId', '==', uid)
  );
  const unsubQuestions = onSnapshot(
    questionsQuery,
    snap => {
      const list: SecurityQuestion[] = snap.docs.map(docSnap => {
        const d = docSnap.data();
        const configuredIso =
          d.configuredAt && typeof d.configuredAt.toDate === 'function'
            ? d.configuredAt.toDate().toISOString()
            : new Date().toISOString();
        return {
          questionId: docSnap.id,
          questionText: String(d.questionText || ''),
          answerHash: String(d.answerHash || ''),
          salt: typeof d.salt === 'string' ? d.salt : undefined,
          configuredAt: configuredIso,
        };
      });
      callbacks.onRecoveryQuestions(list);
    },
    error => handleFirestoreError(error, OperationType.LIST, `users/${uid}/recovery_questions`)
  );

  const unsubSecurity = onSnapshot(
    doc(db, 'users', uid, 'security', 'recovery'),
    snap => {
      if (snap.exists()) {
        const d = snap.data();
        callbacks.onSecurityMeta({
          passkeysCount: Number(d.passkeysCount || 0),
          questionsCount: Number(d.questionsCount || 0),
        });
      }
    },
    error => handleFirestoreError(error, OperationType.GET, `users/${uid}/security/recovery`)
  );

  const unsubRoot = onSnapshot(
    doc(db, 'users', uid),
    snap => {
      if (snap.exists()) {
        const d = snap.data();
        if (d.deletionStatus === 'scheduled' || d.deletionStatus === 'deleted') {
          const effectiveAt =
            typeof d.deletionScheduledAt === 'string'
              ? d.deletionScheduledAt
              : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
          const isDeleted = d.deletionStatus === 'deleted';
          callbacks.onDeletion({
            scheduledAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
            effectiveAt,
            status: isDeleted ? 'executed' : 'pending_24h',
            notifiedServices: [],
          });
        } else {
          callbacks.onDeletion(null);
        }
      }
    },
    error => handleFirestoreError(error, OperationType.GET, `users/${uid}`)
  );

  return () => {
    unsubProfile();
    unsubProducts();
    unsubDevices();
    unsubPasskeys();
    unsubQuestions();
    unsubSecurity();
    unsubRoot();
  };
}

export async function saveCloudProfile(
  uid: string,
  updates: Partial<UserProfile>,
  previousNickname?: string
): Promise<{ emailChangeRequested?: string }> {
  const path = `users/${uid}/private/profile`;
  let emailChangeRequested: string | undefined;

  try {
    const cleanPayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.firstName !== undefined) cleanPayload.firstName = updates.firstName.trim().slice(0, 60);
    if (updates.lastName !== undefined) cleanPayload.lastName = updates.lastName.trim().slice(0, 60);

    if (updates.email !== undefined) {
      const nextEmail = updates.email.trim().slice(0, 160);
      const activeUser = auth.currentUser;
      if (activeUser && nextEmail && nextEmail !== activeUser.email) {
        await sendAuthEmailWithFallback(settings =>
          verifyBeforeUpdateEmail(activeUser, nextEmail, settings)
        );
        emailChangeRequested = nextEmail;
      } else if (nextEmail) {
        cleanPayload.email = nextEmail;
      }
    }

    if (updates.birthDate !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(updates.birthDate)) {
      cleanPayload.birthDate = updates.birthDate;
    }
    if (updates.gender !== undefined) cleanPayload.gender = updates.gender.trim().slice(0, 40);
    if ('avatarUrl' in updates) {
      cleanPayload.avatarUrl = updates.avatarUrl ? updates.avatarUrl.slice(0, 65536) : deleteField();
    }

    if ('nickname' in updates) {
      const nextNick = updates.nickname?.trim();
      if (nextNick && !/\s/.test(nextNick) && nextNick.length <= 40) {
        const nickKey = nextNick.toLowerCase();
        const nickRef = doc(db, 'nicknames', nickKey);
        const nickSnap = await getDoc(nickRef);
        if (nickSnap.exists() && nickSnap.data().ownerId !== uid) {
          throw new Error('Questo nickname è già in uso da un altro account.');
        }
        await setDoc(nickRef, {
          ownerId: uid,
          nickname: nextNick,
          updatedAt: serverTimestamp(),
        });
        if (previousNickname && previousNickname.toLowerCase() !== nickKey) {
          await deleteDoc(doc(db, 'nicknames', previousNickname.toLowerCase())).catch(() => undefined);
        }
        cleanPayload.nickname = nextNick;
      } else {
        if (previousNickname) {
          await deleteDoc(doc(db, 'nicknames', previousNickname.toLowerCase())).catch(() => undefined);
        }
        cleanPayload.nickname = deleteField();
      }
    }

    await updateDoc(doc(db, 'users', uid, 'private', 'profile'), cleanPayload);
    return { emailChangeRequested };
  } catch (error) {
    if (error instanceof Error && 'code' in error) {
      throw new Error(mapFirebaseAuthError(error).message);
    }
    if (error instanceof Error && error.message.includes('nickname')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudProductStatus(
  uid: string,
  productId: string,
  status: 'authorized' | 'revoked'
): Promise<void> {
  const path = `users/${uid}/products/${productId}`;
  const currentDeviceId = getOrCreateLocalDeviceId();
  try {
    const prodRef = doc(db, 'users', uid, 'products', productId);
    const snap = await getDoc(prodRef);
    const existingRevoked =
      snap.exists() && Array.isArray(snap.data().revokedDeviceIds)
        ? snap.data().revokedDeviceIds.filter((x: unknown): x is string => typeof x === 'string')
        : [];
    const nextRevoked =
      status === 'authorized'
        ? existingRevoked.filter((id: string) => id !== currentDeviceId)
        : existingRevoked;

    await updateDoc(prodRef, {
      status,
      revokedDeviceIds: nextRevoked.slice(0, 50),
      authorizedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addCloudProduct(
  uid: string,
  product: { id: string; clientId: string; name: string; iconType: ProductGrant['iconType']; logoUrl?: string }
): Promise<void> {
  const safeId = product.id.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  const path = `users/${uid}/products/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'products', safeId), {
      ownerId: uid,
      clientId: product.clientId.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 64),
      name: product.name.slice(0, 60),
      iconType: product.iconType,
      ...(product.logoUrl ? { logoUrl: product.logoUrl.slice(0, 65536) } : {}),
      status: 'authorized',
      authorizedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeCloudDevice(uid: string, deviceId: string): Promise<void> {
  const path = `users/${uid}/devices/${deviceId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'devices', deviceId), {
      sessionStatus: 'revoked',
      lastActiveAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function disconnectOtherCloudDevices(uid: string, sessions: DeviceSession[]): Promise<void> {
  const currentDeviceId = getOrCreateLocalDeviceId();
  for (const s of sessions) {
    if (s.id !== currentDeviceId) {
      await revokeCloudDevice(uid, s.id);
    }
  }
}

export async function createCloudPasskey(
  uid: string,
  input: {
    name: string;
    credentialId: string;
    publicKeyAlgorithm: string;
    publicKeySpki?: string;
    transports?: string[];
  }
): Promise<PasskeyCredential> {
  const pkId = `pk-${Date.now()}-${randomHex(4)}`.slice(0, 128);
  const path = `users/${uid}/passkeys/${pkId}`;
  const cleanName = input.name.trim().slice(0, 60) || 'Dispositivo attuale';
  const cleanCredId = input.credentialId.slice(0, 256);
  const cleanAlg = input.publicKeyAlgorithm.slice(0, 60);
  const cleanSpki = input.publicKeySpki ? input.publicKeySpki.slice(0, 1024) : undefined;
  const cleanTransports = Array.isArray(input.transports)
    ? input.transports.map(t => String(t).slice(0, 32)).slice(0, 8)
    : undefined;

  try {
    await setDoc(doc(db, 'users', uid, 'passkeys', pkId), {
      ownerId: uid,
      name: cleanName,
      credentialId: cleanCredId,
      publicKeyAlgorithm: cleanAlg,
      ...(cleanSpki ? { publicKeySpki: cleanSpki } : {}),
      ...(cleanTransports && cleanTransports.length > 0 ? { transports: cleanTransports } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDocs(query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid)));
    const qSnap = await getDocs(query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid)));
    await updateCloudSecurityCounts(uid, snap.size, qSnap.size);

    return {
      id: pkId,
      name: cleanName,
      credentialId: cleanCredId,
      publicKeyAlgorithm: cleanAlg,
      ...(cleanSpki ? { publicKeySpki: cleanSpki } : {}),
      ...(cleanTransports ? { transports: cleanTransports } : {}),
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameCloudPasskey(uid: string, passkeyId: string, newName: string): Promise<void> {
  const path = `users/${uid}/passkeys/${passkeyId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'passkeys', passkeyId), {
      name: newName.trim().slice(0, 60) || 'Dispositivo',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function touchCloudPasskeyLastUsed(uid: string, passkeyId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'passkeys', passkeyId), {
      lastUsedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical timestamp update
  }
}

export async function deleteCloudPasskey(
  uid: string,
  passkeyId: string,
  credentialId?: string
): Promise<void> {
  const path = `users/${uid}/passkeys/${passkeyId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'passkeys', passkeyId));
    if (credentialId) {
      clearDevicePasskeyQuickLogin(uid, credentialId);
    }
    const snap = await getDocs(query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid)));
    const qSnap = await getDocs(query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid)));
    await updateCloudSecurityCounts(uid, snap.size, qSnap.size);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function signInWithPasskeyToFirebase(targetEmail?: string): Promise<User> {
  const unlocked = await authenticateWithPasskeyQuickLogin(targetEmail);
  const cred = await signInWithEmailAndPassword(auth, unlocked.email, unlocked.secret);
  await ensureUserCloudWorkspace(cred.user);
  return cred.user;
}

export async function saveCloudRecoveryQuestion(
  uid: string,
  input: { questionText: string; answer: string }
): Promise<void> {
  const questionId = 'q-1';
  const path = `users/${uid}/recovery_questions/${questionId}`;
  try {
    const salt = randomHex(12);
    const answerHash = await sha256HexWithSalt(input.answer, salt);
    const ref = doc(db, 'users', uid, 'recovery_questions', questionId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        questionText: input.questionText.trim().slice(0, 160),
        answerHash,
        salt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        questionText: input.questionText.trim().slice(0, 160),
        answerHash,
        salt,
        configuredAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const pkSnap = await getDocs(query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid)));
    const qSnap = await getDocs(query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid)));
    await updateCloudSecurityCounts(uid, pkSnap.size, qSnap.size);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudRecoveryQuestion(uid: string, questionId = 'q-1'): Promise<void> {
  const path = `users/${uid}/recovery_questions/${questionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'recovery_questions', questionId));
    const pkSnap = await getDocs(query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid)));
    const qSnap = await getDocs(query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid)));
    await updateCloudSecurityCounts(uid, pkSnap.size, qSnap.size);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateCloudSecurityCounts(
  uid: string,
  passkeysCount: number,
  questionsCount: number
): Promise<void> {
  const path = `users/${uid}/security/recovery`;
  try {
    await updateDoc(doc(db, 'users', uid, 'security', 'recovery'), {
      passkeysCount: Math.max(0, Math.min(20, passkeysCount)),
      questionsCount: Math.max(0, Math.min(10, questionsCount)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function scheduleCloudDeletion(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    const scheduledFor = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    await updateDoc(doc(db, 'users', uid), {
      deletionStatus: 'scheduled',
      deletionScheduledAt: scheduledFor,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelCloudDeletion(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      deletionStatus: 'active',
      deletionScheduledAt: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Rimuove il Big Account SOLO da questo dispositivo:
 * - revoca la sessione di questo dispositivo
 * - rimuove le autorizzazioni dei prodotti limitatamente a questo dispositivo (gli altri restano connessi)
 * - elimina l'account dall'elenco rapido locale ed effettua il logout su questo dispositivo
 */
export async function removeAccountFromThisDeviceOnly(uid: string): Promise<void> {
  const currentDeviceId = getOrCreateLocalDeviceId();
  try {
    await updateDoc(doc(db, 'users', uid, 'devices', currentDeviceId), {
      sessionStatus: 'revoked',
      lastActiveAt: serverTimestamp(),
    }).catch(() => undefined);

    const productsSnap = await getDocs(
      query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid))
    );
    for (const docSnap of productsSnap.docs) {
      const data = docSnap.data();
      const existingRevoked = Array.isArray(data.revokedDeviceIds)
        ? data.revokedDeviceIds.filter((x): x is string => typeof x === 'string')
        : [];
      if (!existingRevoked.includes(currentDeviceId)) {
        const nextRevoked = [currentDeviceId, ...existingRevoked].slice(0, 50);
        await updateDoc(docSnap.ref, {
          revokedDeviceIds: nextRevoked,
          updatedAt: serverTimestamp(),
        });
      }
    }

    forgetAccountOnThisDevice(uid);
    clearDevicePasskeyQuickLogin(uid);
    await signOut(auth);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/devices/${currentDeviceId}`);
  }
}

/**
 * Esegue la cancellazione definitiva dell'account (Auth + tutti i documenti Firestore, incluso /users/{uid}) allo scadere delle 24 ore.
 */
export async function finalizeExpiredCloudDeletion(
  firebaseUser: User,
  nickname?: string
): Promise<'deleted' | 'requires_reauth'> {
  const uid = firebaseUser.uid;
  const lastSignInStr = firebaseUser.metadata?.lastSignInTime;
  if (lastSignInStr) {
    const lastSignInMs = new Date(lastSignInStr).getTime();
    if (Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs > 4 * 60 * 1000) {
      return 'requires_reauth';
    }
  }

  const deleteSubcollection = async (colName: string) => {
    const snap = await getDocs(
      query(collection(db, 'users', uid, colName), where('ownerId', '==', uid))
    );
    for (const d of snap.docs) {
      await deleteDoc(d.ref).catch(() => undefined);
    }
  };

  await deleteSubcollection('products');
  await deleteSubcollection('devices');
  await deleteSubcollection('passkeys');
  await deleteSubcollection('recovery_questions');
  await deleteDoc(doc(db, 'users', uid, 'security', 'recovery')).catch(() => undefined);
  await deleteDoc(doc(db, 'users', uid, 'private', 'profile')).catch(() => undefined);
  if (nickname) {
    await deleteDoc(doc(db, 'nicknames', nickname.toLowerCase())).catch(() => undefined);
  }

  await deleteDoc(doc(db, 'users', uid)).catch(() => undefined);

  forgetAccountOnThisDevice(uid);
  clearDevicePasskeyQuickLogin(uid);

  try {
    await deleteUser(firebaseUser);
    return 'deleted';
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code || '')
        : '';
    if (code === 'auth/requires-recent-login') {
      return 'requires_reauth';
    }
    throw err;
  }
}
