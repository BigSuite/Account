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
  handleSnapshotFirestoreError,
  OperationType,
} from '../firebase';
import { revokeConnectSessionsInFirestore } from './bigEcosystemService';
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
  updateQuickLoginPasskeyName,
} from './passkeyService';
import {
  cacheActiveDekForUser,
  clearCachedDekForUser,
  decryptProfileWithDek,
  deriveBlindedAuthEmail,
  EncryptedPiiPayload,
  encryptProfileWithDek,
  generateRandomDek,
  getCachedDekForUser,
  isBlindedAuthEmail,
  maskEmail,
  unwrapDekWithSecret,
  wrapDekWithSecret,
} from './cryptoVault';
import {
  deleteCloudRecoveryVaultForEmail,
  RecoveryQuestionItem,
  syncCloudRecoveryVault,
} from './recoveryVaultService';

const DEVICE_ACCOUNTS_KEY = 'big_device_local_accounts_v1';
export const DELETION_WINDOW_MS = 12 * 60 * 60 * 1000;

const LEGACY_FAKE_PRODUCT_IDS = new Set([
  'prod-search',
  'prod-lens',
  'prod-meteo',
  'prod-chat',
  'prod-kitt',
  'prod-translate',
  'prod-school',
]);

// Mutex per UID ed handoff atomico registrazione/login -> evita race condition tra onAuthStateChanged e chiamate esplicite
const workspaceInitInFlight = new Map<string, Promise<WorkspaceInitResult>>();
const cleanedLegacyProductsUids = new Set<string>();
const pendingRegistrationSecrets = new Map<
  string,
  { seed: InitialCloudProfileSeed; password: string }
>();
const pendingLoginPasswords = new Map<string, string>();
const recentlyAuthenticatedUids = new Map<string, number>();

export function markRecentlyAuthenticated(uid: string): void {
  recentlyAuthenticatedUids.set(uid, Date.now());
}

export function isRecentlyAuthenticatedInSession(uid: string): boolean {
  const ts = recentlyAuthenticatedUids.get(uid);
  if (!ts) return false;
  if (Date.now() - ts > 15_000) {
    recentlyAuthenticatedUids.delete(uid);
    return false;
  }
  return true;
}

export function purgeLocalAccountSessionData(uid?: string): void {
  if (uid) {
    clearCachedDekForUser(uid);
    clearDevicePasskeyQuickLogin(uid);
    forgetAccountOnThisDevice(uid);
    return;
  }
  try {
    localStorage.removeItem(DEVICE_ACCOUNTS_KEY);
  } catch {
    // Ignore storage error
  }
}

export async function verifyCloudAuthUserExists(
  firebaseUser: User,
  forceTokenRefresh = true
): Promise<boolean> {
  try {
    await reload(firebaseUser);
    if (forceTokenRefresh) {
      await firebaseUser.getIdToken(true);
    }
    return true;
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code || '')
        : '';
    const message = err instanceof Error ? err.message : String(err || '');
    if (
      code === 'auth/user-not-found' ||
      code === 'auth/user-token-expired' ||
      code === 'auth/invalid-user-token' ||
      code === 'auth/user-disabled' ||
      code === 'auth/invalid-credential' ||
      /USER_NOT_FOUND|USER_DISABLED|TOKEN_EXPIRED|INVALID_ID_TOKEN/i.test(message)
    ) {
      return false;
    }
    // Errori di rete momentanei non devono disconnettere un account valido
    return true;
  }
}

export type WorkspaceInitResult =
  | { status: 'ready' }
  | { status: 'revoked_remotely' }
  | { status: 'deleted_expired' }
  | { status: 'deletion_requires_reauth' };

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
  const clean = (displayName || '').trim().slice(0, 120);
  if (!clean || clean === 'Big Account') {
    return { firstName: 'Utente', lastName: 'Big' };
  }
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
  email?: string;
  birthDate: string;
  gender: string;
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
      return {
        message:
          'Email di recupero o password non corrette. Se usi un gestore password, controlla che non abbia salvato una vecchia password.',
      };
    case 'auth/too-many-requests':
      return { message: 'Troppi tentativi ravvicinati. Attendi qualche istante e riprova.' };
    case 'auth/requires-recent-login':
      return {
        message:
          'Per sicurezza, conferma di nuovo la tua identità prima di completare questa operazione.',
      };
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

async function sendAuthEmailWithFallback(
  fn: (settings?: ActionCodeSettings) => Promise<void>
): Promise<void> {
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

export const RECOVERY_QUESTIONS_OPTIONS: string[] = [
  'Qual è il nome della tua prima scuola?',
  'In quale città sono nati i tuoi genitori?',
  'Qual era il tuo primo animale domestico?',
  "Qual è il tuo libro o film d'infanzia preferito?",
];

export async function registerBigAccountWithFirebase(params: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  birthDate: string;
  gender: string;
  recoveryQuestion?: { questionText: string; answer: string };
  recoveryQuestions?: RecoveryQuestionItem[];
  willCreatePasskey?: boolean;
}): Promise<User> {
  const cleanEmail = params.email.trim().slice(0, 160);
  const cleanFirst = params.firstName.trim().slice(0, 60);
  const cleanLast = params.lastName.trim().slice(0, 60);
  const emailKey = cleanEmail.toLowerCase();
  const blindedAuthEmail = await deriveBlindedAuthEmail(cleanEmail);
  const blindedKey = blindedAuthEmail.toLowerCase();

  const seed: InitialCloudProfileSeed = {
    firstName: cleanFirst,
    lastName: cleanLast,
    email: cleanEmail,
    birthDate: params.birthDate,
    gender: params.gender,
  };

  // Prenotiamo seed e password PRIMA di creare l'utente Auth così onAuthStateChanged riceve subito i dati completi
  pendingRegistrationSecrets.set(blindedKey, { seed, password: params.password });
  pendingRegistrationSecrets.set(emailKey, { seed, password: params.password });

  try {
    auth.languageCode = 'it';
    const cred = await createUserWithEmailAndPassword(auth, blindedAuthEmail, params.password);
    markRecentlyAuthenticated(cred.user.uid);

    if (!isBlindedAuthEmail(cred.user.email)) {
      await sendAuthEmailWithFallback(settings => sendEmailVerification(cred.user, settings)).catch(
        () => undefined
      );
    }

    await ensureUserCloudWorkspace(cred.user, {
      seed,
      password: params.password,
      activateDevice: true,
    });

    const allQuestions: RecoveryQuestionItem[] =
      params.recoveryQuestions && params.recoveryQuestions.length > 0
        ? params.recoveryQuestions.filter(q => q.answer.trim().length >= 2).slice(0, 3)
        : params.recoveryQuestion?.answer.trim()
        ? [{ questionText: params.recoveryQuestion.questionText, answer: params.recoveryQuestion.answer.trim() }]
        : [];

    if (allQuestions.length > 0) {
      await saveCloudRecoveryQuestions(cred.user.uid, allQuestions, {
        realEmail: cleanEmail,
        firstName: cleanFirst,
        currentPassword: params.password,
        hasPasskey: Boolean(params.willCreatePasskey),
      });
    } else {
      await syncCloudRecoveryVault({
        uid: cred.user.uid,
        realEmail: cleanEmail,
        firstName: cleanFirst,
        authEmail: cred.user.email || blindedAuthEmail,
        currentPassword: params.password,
        hasPasskey: Boolean(params.willCreatePasskey),
      }).catch(() => undefined);
    }

    return cred.user;
  } finally {
    pendingRegistrationSecrets.delete(blindedKey);
    pendingRegistrationSecrets.delete(emailKey);
  }
}

export async function signInBigAccountWithFirebase(
  email: string,
  password: string
): Promise<User> {
  const cleanEmail = email.trim();
  const emailKey = cleanEmail.toLowerCase();
  const blindedAuthEmail = await deriveBlindedAuthEmail(cleanEmail);
  const blindedKey = blindedAuthEmail.toLowerCase();
  pendingLoginPasswords.set(blindedKey, password);
  pendingLoginPasswords.set(emailKey, password);

  try {
    let cred;
    try {
      cred = await signInWithEmailAndPassword(auth, blindedAuthEmail, password);
    } catch (primaryErr) {
      const code =
        typeof primaryErr === 'object' && primaryErr !== null && 'code' in primaryErr
          ? String((primaryErr as { code?: string }).code || '')
          : '';
      if (
        !isBlindedAuthEmail(cleanEmail) &&
        (code === 'auth/user-not-found' || code === 'auth/invalid-credential')
      ) {
        cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      } else {
        throw primaryErr;
      }
    }

    markRecentlyAuthenticated(cred.user.uid);
    const result = await ensureUserCloudWorkspace(cred.user, {
      password,
      activateDevice: true,
    });
    if (result.status === 'deleted_expired') {
      throw new Error(
        'Questo Big Account aveva superato le 12 ore dalla richiesta di eliminazione ed è stato rimosso definitivamente.'
      );
    }
    // Aggiorna in background il vault di recupero (nome per il saluto + stato passkey) per gli account esistenti
    if (!isBlindedAuthEmail(cleanEmail)) {
      void (async () => {
        try {
          const [pSnap, pkSnap] = await Promise.all([
            getDoc(doc(db, 'users', cred.user.uid, 'private', 'profile')),
            getDocs(
              query(collection(db, 'users', cred.user.uid, 'passkeys'), where('ownerId', '==', cred.user.uid))
            ),
          ]);
          const dek = getCachedDekForUser(cred.user.uid);
          let firstName = 'Utente';
          if (dek && pSnap.exists() && pSnap.data().vaultVersion === 1) {
            const pData = pSnap.data();
            const pii = await decryptProfileWithDek(dek, String(pData.iv), String(pData.ciphertext));
            firstName = pii.firstName || 'Utente';
          }
          await syncCloudRecoveryVault({
            uid: cred.user.uid,
            realEmail: cleanEmail,
            firstName,
            authEmail: cred.user.email || blindedAuthEmail,
            currentPassword: password,
            hasPasskey: pkSnap.size > 0,
            preserveExistingQuestionsIfOmitted: true,
          });
        } catch {
          // Non-critical background sync
        }
      })();
    }
    return cred.user;
  } finally {
    pendingLoginPasswords.delete(blindedKey);
    pendingLoginPasswords.delete(emailKey);
  }
}

export async function sendBigAccountRecoveryEmail(email: string): Promise<void> {
  try {
    await sendAuthEmailWithFallback(settings =>
      sendPasswordResetEmail(auth, email.trim(), settings)
    );
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code || '')
        : '';
    if (code === 'auth/user-not-found') {
      throw new Error(
        'Per privacy la tua email reale non viene salvata su Firebase Authentication: usa la Passkey o le Domande di recupero configurate per sbloccare questo account.'
      );
    }
    throw err;
  }
}

export async function resendBigEmailVerificationWithPassword(currentPassword: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Devi prima accedere al tuo Big Account.');
  }
  if (isBlindedAuthEmail(currentUser.email)) {
    throw new Error(
      'Questo account protegge la tua email a privacy totale (non esposta su Firebase Auth): non richiede verifica esterna.'
    );
  }
  await verifyCurrentPasswordForSensitiveAction(currentPassword);
  await sendAuthEmailWithFallback(settings => sendEmailVerification(currentUser, settings));
}

export async function refreshBigEmailVerification(uid: string): Promise<boolean> {
  if (!auth.currentUser) return false;
  await reload(auth.currentUser);
  const verified = Boolean(auth.currentUser.emailVerified);
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'profile'), {
      isEmailVerified: verified,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if profile doc isn't initialized yet
  }
  return verified;
}

export async function changeCloudPassword(
  currentPassword: string,
  newPassword: string,
  options?: { realEmail?: string; recoveryAnswers?: string[] }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Nessun Big Account attivo su questo dispositivo.');
  }
  const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
  await reauthenticateWithCredential(currentUser, credential);

  const profileRef = doc(db, 'users', currentUser.uid, 'private', 'profile');
  const profileSnap = await getDoc(profileRef);
  let dek: Uint8Array | null = getCachedDekForUser(currentUser.uid);

  if (profileSnap.exists() && profileSnap.data().vaultVersion === 1) {
    const pData = profileSnap.data();
    if (!dek) {
      dek = await unwrapDekWithSecret(
        currentPassword,
        String(pData.wrappedDek || ''),
        String(pData.wrapIv || ''),
        String(pData.keySalt || '')
      ).catch(() => null);
    }
  }

  await updatePassword(currentUser, newPassword);
  clearDevicePasskeyQuickLogin(currentUser.uid);

  let resolvedRealEmail = (options?.realEmail || '').trim();
  let resolvedFirstName = 'Utente';

  if (profileSnap.exists() && dek) {
    const pData = profileSnap.data();
    const newWrap = await wrapDekWithSecret(dek, newPassword);
    cacheActiveDekForUser(currentUser.uid, dek);
    if (pData.vaultVersion === 1) {
      try {
        const pii = await decryptProfileWithDek(dek, String(pData.iv), String(pData.ciphertext));
        if (!resolvedRealEmail && pii.email) resolvedRealEmail = pii.email;
        if (pii.firstName) resolvedFirstName = pii.firstName;
      } catch {
        // Ignore
      }
      await setDoc(profileRef, {
        ownerId: currentUser.uid,
        vaultVersion: 1,
        iv: pData.iv,
        ciphertext: pData.ciphertext,
        wrappedDek: newWrap.wrappedDek,
        wrapIv: newWrap.wrapIv,
        keySalt: newWrap.keySalt,
        ...(pData.recoveryWrappedDek ? { recoveryWrappedDek: pData.recoveryWrappedDek } : {}),
        ...(pData.recoveryWrapIv ? { recoveryWrapIv: pData.recoveryWrapIv } : {}),
        ...(pData.recoverySalt ? { recoverySalt: pData.recoverySalt } : {}),
        isEmailVerified: Boolean(currentUser.emailVerified),
        updatedAt: serverTimestamp(),
      });
    }
  }

  // Aggiorna il vault di recupero così le domande e il codice email funzioneranno subito con la nuova password
  if (resolvedRealEmail && !isBlindedAuthEmail(resolvedRealEmail)) {
    try {
      const [pkSnap, qSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'users', currentUser.uid, 'passkeys'), where('ownerId', '==', currentUser.uid))
        ),
        getDocs(
          query(
            collection(db, 'users', currentUser.uid, 'recovery_questions'),
            where('ownerId', '==', currentUser.uid)
          )
        ),
      ]);
      const recoveryQuestionsWithAnswers: RecoveryQuestionItem[] | undefined =
        options?.recoveryAnswers && options.recoveryAnswers.length > 0 && qSnap.size > 0
          ? qSnap.docs
              .sort((a, b) => a.id.localeCompare(b.id))
              .map((d, idx) => ({
                questionText: String(d.data().questionText || ''),
                answer: options.recoveryAnswers?.[idx] || '',
              }))
              .filter(item => item.questionText.length >= 5 && item.answer.trim().length >= 2)
          : undefined;

      await syncCloudRecoveryVault({
        uid: currentUser.uid,
        realEmail: resolvedRealEmail,
        firstName: resolvedFirstName,
        authEmail: currentUser.email,
        currentPassword: newPassword,
        hasPasskey: pkSnap.size > 0,
        recoveryQuestions: recoveryQuestionsWithAnswers,
        preserveExistingQuestionsIfOmitted: !recoveryQuestionsWithAnswers,
      });
    } catch {
      // Non-blocking vault sync
    }
  }
}

export async function verifyCurrentPasswordForSensitiveAction(currentPassword: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.email) {
    throw new Error('Nessun Big Account attivo su questo dispositivo.');
  }
  const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
  await reauthenticateWithCredential(currentUser, credential);
}

async function buildEncryptedProfileDocument(params: {
  uid: string;
  pii: EncryptedPiiPayload;
  dek: Uint8Array;
  passwordWrap: { wrappedDek: string; wrapIv: string; keySalt: string };
  recoveryWrap?: { recoveryWrappedDek: string; recoveryWrapIv: string; recoverySalt: string };
  isEmailVerified: boolean;
}): Promise<Record<string, unknown>> {
  const enc = await encryptProfileWithDek(params.dek, params.pii);
  return {
    ownerId: params.uid,
    vaultVersion: 1,
    iv: enc.iv,
    ciphertext: enc.ciphertext,
    wrappedDek: params.passwordWrap.wrappedDek,
    wrapIv: params.passwordWrap.wrapIv,
    keySalt: params.passwordWrap.keySalt,
    ...(params.recoveryWrap ? params.recoveryWrap : {}),
    isEmailVerified: params.isEmailVerified,
    updatedAt: serverTimestamp(),
  };
}

/**
 * Sblocca il profilo cifrato dopo cambio password via email o su un nuovo accesso con segreto precedente o risposta di recupero.
 */
export async function unlockEncryptedProfileVault(params: {
  uid: string;
  unlockSecret: string;
  secretType: 'password' | 'recovery_answer';
  currentPasswordToRewrap?: string;
}): Promise<UserProfile> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== params.uid) {
    throw new Error('Sessione Big Account non attiva.');
  }
  const profileRef = doc(db, 'users', params.uid, 'private', 'profile');
  const snap = await getDoc(profileRef);
  if (!snap.exists()) {
    throw new Error('Profilo non trovato.');
  }
  const d = snap.data();

  if (d.vaultVersion !== 1) {
    throw new Error('Profilo già accessibile.');
  }

  let dek: Uint8Array;
  try {
    if (params.secretType === 'recovery_answer') {
      if (!d.recoveryWrappedDek || !d.recoveryWrapIv || !d.recoverySalt) {
        throw new Error('Nessuna domanda di recupero collegata alla decifratura di questo profilo.');
      }
      dek = await unwrapDekWithSecret(
        params.unlockSecret,
        String(d.recoveryWrappedDek),
        String(d.recoveryWrapIv),
        String(d.recoverySalt),
        true
      );
    } else {
      dek = await unwrapDekWithSecret(
        params.unlockSecret,
        String(d.wrappedDek),
        String(d.wrapIv),
        String(d.keySalt)
      );
    }
  } catch {
    throw new Error(
      params.secretType === 'recovery_answer'
        ? 'Risposta di recupero non corretta.'
        : 'La password inserita non corrisponde alla chiave di cifratura.'
    );
  }

  const pii = await decryptProfileWithDek(dek, String(d.iv), String(d.ciphertext));
  cacheActiveDekForUser(params.uid, dek);

  // Se l'utente ha appena reimpostato la password via email e ora ha sbloccato con domanda di recupero o vecchia password,
  // ri-cifriamo la chiave DEK con la nuova password corrente così i prossimi accessi funzioneranno subito.
  if (params.currentPasswordToRewrap) {
    await verifyCurrentPasswordForSensitiveAction(params.currentPasswordToRewrap);
    const nextWrap = await wrapDekWithSecret(dek, params.currentPasswordToRewrap);
    await setDoc(profileRef, {
      ownerId: params.uid,
      vaultVersion: 1,
      iv: d.iv,
      ciphertext: d.ciphertext,
      wrappedDek: nextWrap.wrappedDek,
      wrapIv: nextWrap.wrapIv,
      keySalt: nextWrap.keySalt,
      ...(d.recoveryWrappedDek ? { recoveryWrappedDek: d.recoveryWrappedDek } : {}),
      ...(d.recoveryWrapIv ? { recoveryWrapIv: d.recoveryWrapIv } : {}),
      ...(d.recoverySalt ? { recoverySalt: d.recoverySalt } : {}),
      isEmailVerified: Boolean(currentUser.emailVerified),
      updatedAt: serverTimestamp(),
    });
  }

  const blinded = isBlindedAuthEmail(currentUser.email);
  const safeFallbackEmail = blinded ? '' : currentUser.email || '';
  const fullName = `${pii.firstName} ${pii.lastName}`.trim() || 'Utente Big';
  rememberAccountOnThisDevice({
    id: params.uid,
    email: maskEmail(pii.email || safeFallbackEmail),
    displayName: fullName,
    avatarUrl: pii.avatarUrl,
    lastActiveAt: new Date().toISOString(),
    isCurrentSessionExpired: false,
  });

  return {
    id: params.uid,
    firstName: pii.firstName,
    lastName: pii.lastName,
    email: pii.email || safeFallbackEmail,
    isEmailVerified: blinded ? true : Boolean(currentUser.emailVerified),
    isEmailPrivate: blinded,
    birthDate: pii.birthDate,
    gender: pii.gender,
    avatarUrl: pii.avatarUrl,
    vaultState: 'unlocked',
    createdAt: '',
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Se l'utente ha reimpostato la password via email e non ha domanda di recupero né ricorda la vecchia password,
 * consente di ricreare un nuovo vault cifrato con la password attuale e i suoi dati personali.
 */
export async function reinitializeEncryptedProfileVault(params: {
  uid: string;
  currentPassword: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  gender: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== params.uid) {
    throw new Error('Sessione Big Account non attiva.');
  }
  await verifyCurrentPasswordForSensitiveAction(params.currentPassword);

  const dek = generateRandomDek();
  const wrap = await wrapDekWithSecret(dek, params.currentPassword);
  const pii: EncryptedPiiPayload = {
    firstName: params.firstName.trim().slice(0, 60) || 'Utente',
    lastName: params.lastName.trim().slice(0, 60) || 'Big',
    email: isBlindedAuthEmail(currentUser.email) ? '' : (currentUser.email || '').slice(0, 160),
    birthDate: /^\d{4}-\d{2}-\d{2}$/.test(params.birthDate) ? params.birthDate : '2000-01-01',
    gender: params.gender.trim().slice(0, 40) || 'Preferisco non specificare',
  };

  cacheActiveDekForUser(params.uid, dek);
  const envelope = await buildEncryptedProfileDocument({
    uid: params.uid,
    pii,
    dek,
    passwordWrap: wrap,
    isEmailVerified: Boolean(currentUser.emailVerified),
  });
  await setDoc(doc(db, 'users', params.uid, 'private', 'profile'), envelope);
}

/**
 * Inizializza in sicurezza i documenti privati di un utente autenticato su Firestore (serializzato per UID),
 * verifica se l'account è stato revocato o è scaduto per l'eliminazione dopo 12 ore e registra il dispositivo/browser corrente.
 */
export async function ensureUserCloudWorkspace(
  firebaseUser: User,
  options?: {
    seed?: InitialCloudProfileSeed;
    password?: string;
    activateDevice?: boolean;
  }
): Promise<WorkspaceInitResult> {
  const uid = firebaseUser.uid;
  const emailKey = (firebaseUser.email || '').trim().toLowerCase();
  const pendingReg = emailKey ? pendingRegistrationSecrets.get(emailKey) : undefined;
  const pendingLoginPwd = emailKey ? pendingLoginPasswords.get(emailKey) : undefined;

  const effectiveSeed = options?.seed || pendingReg?.seed;
  const effectivePassword = options?.password || pendingReg?.password || pendingLoginPwd;
  const activateDevice = Boolean(options?.activateDevice || pendingReg || pendingLoginPwd);

  const existingInFlight = workspaceInitInFlight.get(uid);
  if (existingInFlight) {
    // Evita una seconda esecuzione completa seriale tra onAuthStateChanged e signInBigAccountWithFirebase:
    // se era passata una password esplicita in ritardo e la DEK non è ancora in cache, la sblocchiamo in RAM al termine.
    if (effectivePassword && !getCachedDekForUser(uid)) {
      return existingInFlight.then(async res => {
        if (res.status === 'ready' && !getCachedDekForUser(uid)) {
          const pSnap = await getDoc(doc(db, 'users', uid, 'private', 'profile')).catch(() => null);
          const pData = pSnap?.exists() ? pSnap.data() : null;
          if (pData?.vaultVersion === 1 && pData.wrappedDek && pData.wrapIv && pData.keySalt) {
            const dek = await unwrapDekWithSecret(
              effectivePassword,
              String(pData.wrappedDek),
              String(pData.wrapIv),
              String(pData.keySalt)
            ).catch(() => null);
            if (dek) cacheActiveDekForUser(uid, dek);
          }
        }
        return res;
      });
    }
    return existingInFlight;
  }

  const run = async (): Promise<WorkspaceInitResult> => {
    const deviceId = getOrCreateLocalDeviceId();
    const deviceMeta = detectDeviceMetadata();

    const rootPath = `users/${uid}`;
    const profilePath = `users/${uid}/private/profile`;
    const securityPath = `users/${uid}/security/recovery`;
    const devicePath = `users/${uid}/devices/${deviceId}`;

    try {
      const isPassiveRestore =
        !effectiveSeed && !effectivePassword && !isRecentlyAuthenticatedInSession(uid);

      if (isPassiveRestore) {
        const authStillValid = await verifyCloudAuthUserExists(firebaseUser, false);
        if (!authStillValid) {
          purgeLocalAccountSessionData(uid);
          await signOut(auth).catch(() => undefined);
          return { status: 'deleted_expired' };
        }
      }

      const rootRef = doc(db, 'users', uid);
      const deviceRef = doc(db, 'users', uid, 'devices', deviceId);
      const profileRef = doc(db, 'users', uid, 'private', 'profile');
      const securityRef = doc(db, 'users', uid, 'security', 'recovery');

      // Lettura parallela in un unico roundtrip invece di 4 attese seriali
      const [rootSnap, deviceSnap, profileSnap, securitySnap] = await Promise.all([
        getDoc(rootRef),
        getDoc(deviceRef),
        getDoc(profileRef),
        getDoc(securityRef),
      ]);

      // Se tutti i dati utente su Firestore sono stati eliminati dalla Console mentre il browser aveva ancora il token salvato,
      // non ricreare mai un account "fantasma": chiudi la sessione e rimanda al benvenuto iniziale.
      if (isPassiveRestore && !rootSnap.exists() && !profileSnap.exists()) {
        purgeLocalAccountSessionData(uid);
        await signOut(auth).catch(() => undefined);
        return { status: 'deleted_expired' };
      }

      if (rootSnap.exists()) {
        const rd = rootSnap.data();
        const isExpiredScheduled =
          rd.deletionStatus === 'scheduled' &&
          typeof rd.deletionScheduledAt === 'string' &&
          Date.now() >= new Date(rd.deletionScheduledAt).getTime();

        if (rd.deletionStatus === 'deleted' || isExpiredScheduled) {
          const outcome = await finalizeExpiredCloudDeletion(firebaseUser);
          return outcome === 'deleted'
            ? { status: 'deleted_expired' }
            : { status: 'deletion_requires_reauth' };
        }
      }

      // Controllo sessione dispositivo: se è stato disconnesso da remoto ed è un reload passivo, disconnette subito
      if (deviceSnap.exists() && deviceSnap.data().sessionStatus === 'revoked' && !activateDevice) {
        purgeLocalAccountSessionData(uid);
        await signOut(auth).catch(() => undefined);
        return { status: 'revoked_remotely' };
      }

      const parallelWrites: Array<Promise<unknown>> = [];

      if (!rootSnap.exists()) {
        parallelWrites.push(
          setDoc(rootRef, {
            uid,
            deletionStatus: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      let resolvedDisplayName = 'Utente Big';
      let resolvedEmail = isBlindedAuthEmail(firebaseUser.email)
        ? ''
        : (firebaseUser.email || '').slice(0, 160);
      let resolvedAvatarUrl: string | undefined;

      if (!profileSnap.exists()) {
        const fallbackNames = splitDisplayName(firebaseUser.displayName);
        const firstName =
          (effectiveSeed?.firstName || fallbackNames.firstName).trim().slice(0, 60) || 'Utente';
        const lastName =
          (effectiveSeed?.lastName || fallbackNames.lastName).trim().slice(0, 60) || 'Big';
        resolvedDisplayName = `${firstName} ${lastName}`.trim();

        const email = (effectiveSeed?.email || resolvedEmail).trim().slice(0, 160);
        resolvedEmail = email;
        const birthDate =
          effectiveSeed?.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(effectiveSeed.birthDate)
            ? effectiveSeed.birthDate
            : '2000-01-01';
        const gender = (effectiveSeed?.gender || 'Preferisco non specificare').slice(0, 40);
        const avatarUrl =
          firebaseUser.photoURL && firebaseUser.photoURL.length <= 512
            ? firebaseUser.photoURL
            : undefined;
        resolvedAvatarUrl = avatarUrl;

        const dek = getCachedDekForUser(uid) || generateRandomDek();
        cacheActiveDekForUser(uid, dek);

        const wrapSecret = effectivePassword || `${uid}:pending_setup`;
        const wrap = await wrapDekWithSecret(dek, wrapSecret);

        const envelope = await buildEncryptedProfileDocument({
          uid,
          pii: { firstName, lastName, email, birthDate, gender, ...(avatarUrl ? { avatarUrl } : {}) },
          dek,
          passwordWrap: wrap,
          isEmailVerified: Boolean(firebaseUser.emailVerified),
        });
        parallelWrites.push(setDoc(profileRef, envelope));
      } else {
        const pData = profileSnap.data();

        if (pData.vaultVersion === 1) {
          let dek = getCachedDekForUser(uid);
          if (!dek && effectivePassword && pData.wrappedDek && pData.wrapIv && pData.keySalt) {
            dek = await unwrapDekWithSecret(
              effectivePassword,
              String(pData.wrappedDek),
              String(pData.wrapIv),
              String(pData.keySalt)
            ).catch(() => null);
            if (dek) cacheActiveDekForUser(uid, dek);
          }

          if (dek && pData.iv && pData.ciphertext) {
            try {
              const pii = await decryptProfileWithDek(dek, String(pData.iv), String(pData.ciphertext));
              resolvedDisplayName = `${pii.firstName} ${pii.lastName}`.trim() || 'Utente Big';
              resolvedEmail = pii.email || resolvedEmail;
              resolvedAvatarUrl = pii.avatarUrl;

              const authEmail = (firebaseUser.email || '').trim();
              const needsEmailSync = Boolean(
                authEmail && !isBlindedAuthEmail(authEmail) && authEmail !== pii.email
              );
              const needsVerifySync = Boolean(firebaseUser.emailVerified) !== Boolean(pData.isEmailVerified);

              if (needsEmailSync) {
                const updatedPii: EncryptedPiiPayload = { ...pii, email: authEmail.slice(0, 160) };
                const enc = await encryptProfileWithDek(dek, updatedPii);
                parallelWrites.push(
                  setDoc(profileRef, {
                    ownerId: uid,
                    vaultVersion: 1,
                    iv: enc.iv,
                    ciphertext: enc.ciphertext,
                    wrappedDek: pData.wrappedDek,
                    wrapIv: pData.wrapIv,
                    keySalt: pData.keySalt,
                    ...(pData.recoveryWrappedDek ? { recoveryWrappedDek: pData.recoveryWrappedDek } : {}),
                    ...(pData.recoveryWrapIv ? { recoveryWrapIv: pData.recoveryWrapIv } : {}),
                    ...(pData.recoverySalt ? { recoverySalt: pData.recoverySalt } : {}),
                    isEmailVerified: Boolean(firebaseUser.emailVerified),
                    updatedAt: serverTimestamp(),
                  })
                );
              } else if (needsVerifySync) {
                parallelWrites.push(
                  updateDoc(profileRef, {
                    isEmailVerified: Boolean(firebaseUser.emailVerified),
                    updatedAt: serverTimestamp(),
                  }).catch(() => undefined)
                );
              }
            } catch {
              clearCachedDekForUser(uid);
            }
          }
        } else {
          // Migrazione automatica trasparente dei vecchi profili in chiaro -> vault cifrato v1
          const rawLegacyEmail = String(
            (!isBlindedAuthEmail(firebaseUser.email) ? firebaseUser.email : '') || pData.email || ''
          ).slice(0, 160);
          resolvedEmail = rawLegacyEmail;
          const legacyPii: EncryptedPiiPayload = {
            firstName: String(pData.firstName || 'Utente').slice(0, 60),
            lastName: String(pData.lastName || 'Big').slice(0, 60),
            email: rawLegacyEmail,
            birthDate:
              typeof pData.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(pData.birthDate)
                ? pData.birthDate
                : '2000-01-01',
            gender: String(pData.gender || 'Preferisco non specificare').slice(0, 40),
            ...(typeof pData.avatarUrl === 'string' ? { avatarUrl: pData.avatarUrl } : {}),
          };
          resolvedDisplayName = `${legacyPii.firstName} ${legacyPii.lastName}`.trim() || 'Utente Big';
          resolvedAvatarUrl = legacyPii.avatarUrl;

          if (effectivePassword) {
            const dek = generateRandomDek();
            cacheActiveDekForUser(uid, dek);
            const wrap = await wrapDekWithSecret(dek, effectivePassword);
            const envelope = await buildEncryptedProfileDocument({
              uid,
              pii: legacyPii,
              dek,
              passwordWrap: wrap,
              isEmailVerified: Boolean(firebaseUser.emailVerified),
            });
            parallelWrites.push(setDoc(profileRef, envelope));
          }
        }
      }

      if (!securitySnap.exists()) {
        parallelWrites.push(
          setDoc(securityRef, {
            ownerId: uid,
            passkeysCount: 0,
            questionsCount: 0,
            updatedAt: serverTimestamp(),
          })
        );
      }

      if (!deviceSnap.exists()) {
        parallelWrites.push(
          setDoc(deviceRef, {
            ownerId: uid,
            deviceId,
            deviceName: deviceMeta.deviceName.slice(0, 80),
            isCustomName: false,
            browser: deviceMeta.browser.slice(0, 60),
            operatingSystem: deviceMeta.operatingSystem.slice(0, 60),
            sessionStatus: 'active',
            createdAt: serverTimestamp(),
            lastActiveAt: serverTimestamp(),
          })
        );
      } else {
        const existingDevice = deviceSnap.data();
        const hasCustomName = Boolean(existingDevice.isCustomName);
        parallelWrites.push(
          updateDoc(deviceRef, {
            deviceName: hasCustomName
              ? String(existingDevice.deviceName || deviceMeta.deviceName).slice(0, 80)
              : deviceMeta.deviceName.slice(0, 80),
            isCustomName: hasCustomName,
            browser: deviceMeta.browser.slice(0, 60),
            operatingSystem: deviceMeta.operatingSystem.slice(0, 60),
            sessionStatus: 'active',
            lastActiveAt: serverTimestamp(),
          })
        );
      }

      if (parallelWrites.length > 0) {
        await Promise.all(parallelWrites);
      }

      // Pulizia prodotti legacy in background una sola volta per sessione senza rallentare l'accesso
      if (!cleanedLegacyProductsUids.has(uid)) {
        cleanedLegacyProductsUids.add(uid);
        void getDocs(query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid)))
          .then(existingProductsSnap => {
            const legacyDeletes = existingProductsSnap.docs
              .filter(docSnap => LEGACY_FAKE_PRODUCT_IDS.has(docSnap.id))
              .map(docSnap => deleteDoc(docSnap.ref).catch(() => undefined));
            return Promise.all(legacyDeletes);
          })
          .catch(() => undefined);
      }

      rememberAccountOnThisDevice({
        id: uid,
        email: maskEmail(resolvedEmail),
        displayName: resolvedDisplayName,
        ...(resolvedAvatarUrl ? { avatarUrl: resolvedAvatarUrl } : {}),
        lastActiveAt: new Date().toISOString(),
        isCurrentSessionExpired: false,
      });

      return { status: 'ready' };
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `${rootPath} | ${profilePath} | ${securityPath} | ${devicePath}`
      );
    }
  };

  const promise = run().finally(() => {
    if (workspaceInitInFlight.get(uid) === promise) {
      workspaceInitInFlight.delete(uid);
    }
  });
  workspaceInitInFlight.set(uid, promise);
  return promise;
}

export interface CloudSubscriptionsCallbacks {
  onProfile: (profile: UserProfile) => void;
  onProducts: (products: ProductGrant[]) => void;
  onDevices: (devices: DeviceSession[]) => void;
  onCurrentDeviceRevoked: () => void;
  onAccountDeletedRemotely?: () => void;
  onPasskeys: (passkeys: PasskeyCredential[]) => void;
  onRecoveryQuestions: (questions: SecurityQuestion[]) => void;
  onSecurityMeta: (meta: { passkeysCount: number; questionsCount: number }) => void;
  onDeletion: (schedule: DeletionSchedule | null) => void;
}

export function subscribeToCloudAccount(
  uid: string,
  callbacks: CloudSubscriptionsCallbacks
): () => void {
  const currentDeviceId = getOrCreateLocalDeviceId();
  let revokedHandled = false;
  let sawRootDoc = false;
  let deletedRemotelyHandled = false;

  const unsubProfile = onSnapshot(
    doc(db, 'users', uid, 'private', 'profile'),
    async snap => {
      if (!snap.exists()) return;
      const d = snap.data();
      const blinded = isBlindedAuthEmail(auth.currentUser?.email);
      const safeFallbackEmail = blinded ? '' : auth.currentUser?.email || '';

      if (d.vaultVersion === 1) {
        const dek = getCachedDekForUser(uid);
        if (dek && d.iv && d.ciphertext) {
          try {
            const pii = await decryptProfileWithDek(dek, String(d.iv), String(d.ciphertext));
            callbacks.onProfile({
              id: uid,
              firstName: pii.firstName,
              lastName: pii.lastName,
              email: pii.email || safeFallbackEmail,
              isEmailVerified: blinded ? true : Boolean(d.isEmailVerified),
              isEmailPrivate: blinded,
              birthDate: pii.birthDate,
              gender: pii.gender,
              avatarUrl: pii.avatarUrl,
              vaultState: 'unlocked',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
            return;
          } catch {
            clearCachedDekForUser(uid);
          }
        }

        // Il profilo è cifrato ma la chiave locale non è ancora sbloccata su questo browser/dopo reset
        callbacks.onProfile({
          id: uid,
          firstName: 'Profilo',
          lastName: 'Protetto',
          email: '',
          isEmailVerified: blinded ? true : Boolean(d.isEmailVerified),
          isEmailPrivate: blinded,
          birthDate: '2000-01-01',
          gender: 'Preferisco non specificare',
          vaultState: 'needs_password_or_recovery',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        return;
      }

      // Legacy plaintext fallback prima della migrazione automatica
      callbacks.onProfile({
        id: uid,
        firstName: String(d.firstName || 'Utente'),
        lastName: String(d.lastName || 'Big'),
        email: String(d.email || safeFallbackEmail),
        isEmailVerified: blinded ? true : Boolean(d.isEmailVerified),
        isEmailPrivate: blinded,
        birthDate: String(d.birthDate || '2000-01-01'),
        gender: String(d.gender || 'Preferisco non specificare'),
        avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : undefined,
        vaultState: 'unlocked',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    },
    error => handleSnapshotFirestoreError(error, OperationType.GET, `users/${uid}/private/profile`)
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
          const hasAuthorizedList = Array.isArray(d.authorizedDeviceIds);
          const authorizedDevices = hasAuthorizedList
            ? d.authorizedDeviceIds.filter((x: unknown): x is string => typeof x === 'string')
            : undefined;
          const revokedDevices = Array.isArray(d.revokedDeviceIds)
            ? d.revokedDeviceIds.filter((x: unknown): x is string => typeof x === 'string')
            : [];
          const isRevokedOnThisDevice =
            revokedDevices.includes(currentDeviceId) ||
            (authorizedDevices !== undefined && !authorizedDevices.includes(currentDeviceId));
          return {
            id: docSnap.id,
            clientId: String(d.clientId),
            name: String(d.name),
            iconType: (d.iconType || 'custom') as ProductGrant['iconType'],
            logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : undefined,
            status: d.status === 'revoked' || isRevokedOnThisDevice ? 'revoked' : 'authorized',
            globalStatus: d.status === 'revoked' ? 'revoked' : 'authorized',
            ...(authorizedDevices !== undefined ? { authorizedDeviceIds: authorizedDevices } : {}),
            revokedDeviceIds: revokedDevices,
            scopes: ['openid', 'profile'],
            authorizedAt: typeof d.authorizedAt === 'string' ? d.authorizedAt : undefined,
            isPlannedOnly: false,
          };
        });
      callbacks.onProducts(list);
    },
    error => handleSnapshotFirestoreError(error, OperationType.LIST, `users/${uid}/products`)
  );

  const devicesQuery = query(
    collection(db, 'users', uid, 'devices'),
    where('ownerId', '==', uid)
  );
  const unsubDevices = onSnapshot(
    devicesQuery,
    snap => {
      const myDoc = snap.docs.find(docSnap => docSnap.id === currentDeviceId);
      if (myDoc && myDoc.data().sessionStatus === 'revoked' && !revokedHandled) {
        revokedHandled = true;
        clearCachedDekForUser(uid);
        clearDevicePasskeyQuickLogin(uid);
        forgetAccountOnThisDevice(uid);
        callbacks.onCurrentDeviceRevoked();
        return;
      }

      const list: DeviceSession[] = snap.docs
        .map(docSnap => {
          const d = docSnap.data();
          const os = String(d.operatingSystem || 'Sistema');
          const lastActive =
            d.lastActiveAt && typeof d.lastActiveAt.toDate === 'function'
              ? d.lastActiveAt.toDate().toISOString()
              : new Date().toISOString();
          const isMobileOs = /Android|iOS|iPadOS/i.test(os);
          return {
            id: docSnap.id,
            deviceName: String(d.deviceName || `${os} · ${String(d.browser || 'Browser')}`),
            isCustomName: Boolean(d.isCustomName),
            deviceType: (isMobileOs ? 'mobile' : 'desktop') as DeviceSession['deviceType'],
            browser: String(d.browser || 'Browser'),
            operatingSystem: os,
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
    error => handleSnapshotFirestoreError(error, OperationType.LIST, `users/${uid}/devices`)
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
    error => handleSnapshotFirestoreError(error, OperationType.LIST, `users/${uid}/passkeys`)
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
    error =>
      handleSnapshotFirestoreError(error, OperationType.LIST, `users/${uid}/recovery_questions`)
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
    error => handleSnapshotFirestoreError(error, OperationType.GET, `users/${uid}/security/recovery`)
  );

  const unsubRoot = onSnapshot(
    doc(db, 'users', uid),
    snap => {
      if (snap.exists()) {
        sawRootDoc = true;
        const d = snap.data();
        if (d.deletionStatus === 'scheduled' || d.deletionStatus === 'deleted') {
          const effectiveAt =
            typeof d.deletionScheduledAt === 'string'
              ? d.deletionScheduledAt
              : new Date(Date.now() + DELETION_WINDOW_MS).toISOString();
          const isDeleted = d.deletionStatus === 'deleted';
          callbacks.onDeletion({
            scheduledAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
            effectiveAt,
            status: isDeleted ? 'executed' : 'pending_12h',
            notifiedServices: [],
          });
        } else {
          callbacks.onDeletion(null);
        }
      } else if (sawRootDoc && !deletedRemotelyHandled) {
        deletedRemotelyHandled = true;
        purgeLocalAccountSessionData(uid);
        callbacks.onAccountDeletedRemotely?.();
      }
    },
    error => handleSnapshotFirestoreError(error, OperationType.GET, `users/${uid}`)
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
  currentProfile: UserProfile,
  confirmPasswordForEmailChange?: string
): Promise<{ emailChangeRequested?: string }> {
  const path = `users/${uid}/private/profile`;
  let emailChangeRequested: string | undefined;

  try {
    const activeUser = auth.currentUser;
    if (!activeUser || activeUser.uid !== uid) {
      throw new Error('Sessione non attiva.');
    }

    const blinded = isBlindedAuthEmail(activeUser.email);
    let updatedVaultEmail: string | undefined;

    if (updates.email !== undefined) {
      const nextEmail = updates.email.trim().slice(0, 160);
      if (blinded) {
        if (nextEmail && nextEmail !== currentProfile.email.trim()) {
          if (!confirmPasswordForEmailChange) {
            throw new Error('Inserisci la tua password attuale per cambiare l’email di recupero.');
          }
          await verifyCurrentPasswordForSensitiveAction(confirmPasswordForEmailChange);
          updatedVaultEmail = nextEmail;
        }
      } else if (nextEmail && nextEmail !== activeUser.email) {
        if (!confirmPasswordForEmailChange) {
          throw new Error('Inserisci la tua password attuale per cambiare l’email di recupero.');
        }
        await verifyCurrentPasswordForSensitiveAction(confirmPasswordForEmailChange);
        await sendAuthEmailWithFallback(settings =>
          verifyBeforeUpdateEmail(activeUser, nextEmail, settings)
        );
        emailChangeRequested = nextEmail;
      }
    }

    const profileRef = doc(db, 'users', uid, 'private', 'profile');
    const profileSnap = await getDoc(profileRef);
    const pData = profileSnap.exists() ? profileSnap.data() : null;
    const dek = getCachedDekForUser(uid);

    if (!dek) {
      throw new Error('Sblocca prima il tuo profilo protetto inserendo la password.');
    }

    let currentPii: EncryptedPiiPayload = {
      firstName: currentProfile.firstName,
      lastName: currentProfile.lastName,
      email: currentProfile.email || (blinded ? '' : activeUser.email || ''),
      birthDate: currentProfile.birthDate,
      gender: currentProfile.gender,
      ...(currentProfile.avatarUrl ? { avatarUrl: currentProfile.avatarUrl } : {}),
    };

    if (pData && pData.vaultVersion === 1 && pData.iv && pData.ciphertext) {
      currentPii = await decryptProfileWithDek(dek, String(pData.iv), String(pData.ciphertext)).catch(
        () => currentPii
      );
    }

    const nextPii: EncryptedPiiPayload = {
      firstName:
        updates.firstName !== undefined
          ? updates.firstName.trim().slice(0, 60) || 'Utente'
          : currentPii.firstName,
      lastName:
        updates.lastName !== undefined
          ? updates.lastName.trim().slice(0, 60) || 'Big'
          : currentPii.lastName,
      email: updatedVaultEmail || currentPii.email || (blinded ? '' : activeUser.email || ''),
      birthDate:
        updates.birthDate !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(updates.birthDate)
          ? updates.birthDate
          : currentPii.birthDate,
      gender:
        updates.gender !== undefined
          ? updates.gender.trim().slice(0, 40)
          : currentPii.gender,
      ...('avatarUrl' in updates
        ? updates.avatarUrl
          ? { avatarUrl: updates.avatarUrl.slice(0, 65536) }
          : {}
        : currentPii.avatarUrl
        ? { avatarUrl: currentPii.avatarUrl }
        : {}),
    };

    if (!pData?.wrappedDek || !pData?.wrapIv || !pData?.keySalt) {
      if (!confirmPasswordForEmailChange) {
        throw new Error('Chiave di cifratura non inizializzata.');
      }
    }

    const wrap =
      pData?.wrappedDek && pData?.wrapIv && pData?.keySalt
        ? {
            wrappedDek: String(pData.wrappedDek),
            wrapIv: String(pData.wrapIv),
            keySalt: String(pData.keySalt),
          }
        : await wrapDekWithSecret(dek, confirmPasswordForEmailChange || uid);

    const envelope = await buildEncryptedProfileDocument({
      uid,
      pii: nextPii,
      dek,
      passwordWrap: wrap,
      recoveryWrap:
        pData?.recoveryWrappedDek && pData?.recoveryWrapIv && pData?.recoverySalt
          ? {
              recoveryWrappedDek: String(pData.recoveryWrappedDek),
              recoveryWrapIv: String(pData.recoveryWrapIv),
              recoverySalt: String(pData.recoverySalt),
            }
          : undefined,
      isEmailVerified: Boolean(activeUser.emailVerified),
    });

    await setDoc(profileRef, envelope);

    rememberAccountOnThisDevice({
      id: uid,
      email: maskEmail(nextPii.email),
      displayName: `${nextPii.firstName} ${nextPii.lastName}`.trim(),
      ...(nextPii.avatarUrl ? { avatarUrl: nextPii.avatarUrl } : {}),
      lastActiveAt: new Date().toISOString(),
      isCurrentSessionExpired: false,
    });

    return { emailChangeRequested };
  } catch (error) {
    if (error instanceof Error && 'code' in error) {
      throw new Error(mapFirebaseAuthError(error).message);
    }
    if (error instanceof Error) {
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
  try {
    const prodRef = doc(db, 'users', uid, 'products', productId);
    const snap = await getDoc(prodRef);
    const data = snap.exists() ? snap.data() : {};
    const clientId = typeof data.clientId === 'string' ? data.clientId : '';
    const existingRevoked = Array.isArray(data.revokedDeviceIds)
      ? data.revokedDeviceIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const existingAuthorized = Array.isArray(data.authorizedDeviceIds)
      ? data.authorizedDeviceIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];

    const nextRevoked = status === 'authorized' ? [] : existingRevoked;
    const nextAuthorized = status === 'revoked' ? [] : existingAuthorized;

    await updateDoc(prodRef, {
      status,
      ...(status === 'revoked' || Array.isArray(data.authorizedDeviceIds)
        ? { authorizedDeviceIds: nextAuthorized.slice(0, 50) }
        : {}),
      revokedDeviceIds: nextRevoked.slice(0, 50),
      authorizedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });

    if (status === 'revoked' && clientId) {
      await revokeConnectSessionsInFirestore(uid, { clientId });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleCloudProductDeviceSession(
  uid: string,
  productId: string,
  deviceId: string,
  disabled: boolean,
  allKnownDeviceIds: string[] = []
): Promise<void> {
  const cleanDeviceId = deviceId.trim().slice(0, 128);
  if (!cleanDeviceId) return;
  const path = `users/${uid}/products/${productId}`;
  try {
    const prodRef = doc(db, 'users', uid, 'products', productId);
    const snap = await getDoc(prodRef);
    const data = snap.exists() ? snap.data() : {};
    const clientId = typeof data.clientId === 'string' ? data.clientId : '';
    const existingStatus = data.status === 'revoked' ? 'revoked' : 'authorized';
    const existingRevoked = Array.isArray(data.revokedDeviceIds)
      ? data.revokedDeviceIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const hasExplicitAuthorized = Array.isArray(data.authorizedDeviceIds);
    const baseAuthorized = hasExplicitAuthorized
      ? data.authorizedDeviceIds.filter((x: unknown): x is string => typeof x === 'string')
      : existingStatus === 'revoked'
      ? []
      : allKnownDeviceIds.filter(id => !existingRevoked.includes(id));

    let nextStatus: 'authorized' | 'revoked' = existingStatus;
    let nextAuthorized: string[];
    let nextRevoked: string[];

    if (disabled) {
      nextAuthorized = baseAuthorized.filter((id: string) => id !== cleanDeviceId);
      const withoutTarget = existingRevoked.filter((id: string) => id !== cleanDeviceId);
      nextRevoked = [...withoutTarget.slice(-49), cleanDeviceId];
      if (nextAuthorized.length === 0) {
        nextStatus = 'revoked';
      }
    } else {
      nextStatus = 'authorized';
      nextAuthorized = Array.from(
        new Set([...baseAuthorized.filter((id: string) => id !== cleanDeviceId).slice(-49), cleanDeviceId])
      );
      nextRevoked = existingRevoked.filter((id: string) => id !== cleanDeviceId);
    }

    await updateDoc(prodRef, {
      status: nextStatus,
      authorizedDeviceIds: nextAuthorized.slice(0, 50),
      revokedDeviceIds: nextRevoked.slice(0, 50),
      updatedAt: serverTimestamp(),
    });

    if (disabled && clientId) {
      await revokeConnectSessionsInFirestore(uid, {
        clientId,
        deviceId: cleanDeviceId,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function renameCloudDevice(
  uid: string,
  deviceId: string,
  newName: string
): Promise<void> {
  const path = `users/${uid}/devices/${deviceId}`;
  const cleanName = newName.trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Inserisci un nome valido per questo dispositivo.');
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'devices', deviceId), {
      deviceName: cleanName,
      isCustomName: true,
      sessionStatus: 'active',
      lastActiveAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function revokeCloudDevice(uid: string, deviceId: string): Promise<void> {
  const path = `users/${uid}/devices/${deviceId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'devices', deviceId), {
      sessionStatus: 'revoked',
      lastActiveAt: serverTimestamp(),
    });

    await revokeConnectSessionsInFirestore(uid, { deviceId });

    // Rimuove questo dispositivo anche dagli elenchi authorizedDeviceIds dei prodotti collegati
    const productsSnap = await getDocs(
      query(collection(db, 'users', uid, 'products'), where('ownerId', '==', uid))
    ).catch(() => null);
    if (productsSnap) {
      for (const pDoc of productsSnap.docs) {
        const pd = pDoc.data();
        if (!Array.isArray(pd.authorizedDeviceIds)) continue;
        if (!pd.authorizedDeviceIds.includes(deviceId)) continue;
        const nextAuthorized = pd.authorizedDeviceIds.filter(
          (id: unknown): id is string => typeof id === 'string' && id !== deviceId
        );
        const existingRevoked = Array.isArray(pd.revokedDeviceIds)
          ? pd.revokedDeviceIds.filter((id: unknown): id is string => typeof id === 'string')
          : [];
        const nextRevoked = Array.from(
          new Set([...existingRevoked.filter(id => id !== deviceId).slice(-49), deviceId])
        );
        await updateDoc(pDoc.ref, {
          status: nextAuthorized.length === 0 ? 'revoked' : pd.status === 'revoked' ? 'revoked' : 'authorized',
          authorizedDeviceIds: nextAuthorized.slice(0, 50),
          revokedDeviceIds: nextRevoked.slice(0, 50),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function disconnectOtherCloudDevices(
  uid: string,
  sessions: DeviceSession[]
): Promise<void> {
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
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid))
    );
    const qSnap = await getDocs(
      query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid))
    );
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

export async function renameCloudPasskey(
  uid: string,
  passkeyId: string,
  newName: string,
  credentialId?: string
): Promise<void> {
  const path = `users/${uid}/passkeys/${passkeyId}`;
  const cleanName = newName.trim().slice(0, 60) || 'Dispositivo';
  try {
    await updateDoc(doc(db, 'users', uid, 'passkeys', passkeyId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
    if (credentialId) {
      updateQuickLoginPasskeyName(credentialId, cleanName);
    }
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
    const [pkSnapBefore, qSnapBefore] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid))),
    ]);
    if (pkSnapBefore.size <= 1 && qSnapBefore.size === 0) {
      throw new Error(
        'Devi mantenere attiva almeno una Passkey o una Domanda di recupero. Configura prima una domanda di recupero per poter rimuovere questa passkey.'
      );
    }

    await deleteDoc(doc(db, 'users', uid, 'passkeys', passkeyId));
    if (credentialId) {
      clearDevicePasskeyQuickLogin(uid, credentialId);
    }
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid))
    );
    const qSnap = await getDocs(
      query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid))
    );
    await updateCloudSecurityCounts(uid, snap.size, qSnap.size);
  } catch (error) {
    if (error instanceof Error && error.message.includes('Devi mantenere attiva almeno')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function signInWithPasskeyToFirebase(
  target?: string | { credentialId?: string; email?: string }
): Promise<User> {
  const unlocked = await authenticateWithPasskeyQuickLogin(target);
  try {
    return await signInBigAccountWithFirebase(unlocked.email, unlocked.secret);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code || '')
        : '';
    if (
      code === 'auth/user-not-found' ||
      code === 'auth/user-disabled' ||
      code === 'auth/invalid-credential'
    ) {
      clearDevicePasskeyQuickLogin(unlocked.uid, unlocked.credentialId);
    }
    throw err;
  }
}

export async function signInWithPasskeyForRecovery(
  target?: string | { credentialId?: string; email?: string }
): Promise<{ user: User; authEmail: string; secret: string; uid: string; credentialId: string }> {
  const unlocked = await authenticateWithPasskeyQuickLogin(target);
  try {
    const fbUser = await signInBigAccountWithFirebase(unlocked.email, unlocked.secret);
    return {
      user: fbUser,
      authEmail: unlocked.email,
      secret: unlocked.secret,
      uid: unlocked.uid,
      credentialId: unlocked.credentialId,
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code || '')
        : '';
    if (
      code === 'auth/user-not-found' ||
      code === 'auth/user-disabled' ||
      code === 'auth/invalid-credential'
    ) {
      clearDevicePasskeyQuickLogin(unlocked.uid, unlocked.credentialId);
    }
    throw err;
  }
}

export async function saveCloudRecoveryQuestions(
  uid: string,
  items: RecoveryQuestionItem[],
  vaultContext?: {
    realEmail?: string;
    firstName?: string;
    currentPassword?: string;
    hasPasskey?: boolean;
  }
): Promise<void> {
  const cleanItems = items
    .map(i => ({ questionText: i.questionText.trim().slice(0, 160), answer: i.answer.trim() }))
    .filter(i => i.questionText.length >= 5 && i.answer.length >= 2)
    .slice(0, 3);

  if (cleanItems.length === 0) {
    throw new Error('Inserisci almeno una domanda di recupero con una risposta valida.');
  }

  const basePath = `users/${uid}/recovery_questions`;
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid))
    );
    const keepIds = new Set(cleanItems.map((_, idx) => `q-${idx + 1}`));
    for (const d of existingSnap.docs) {
      if (!keepIds.has(d.id)) {
        await deleteDoc(d.ref).catch(() => undefined);
      }
    }

    for (let i = 0; i < cleanItems.length; i++) {
      const qId = `q-${i + 1}`;
      const qItem = cleanItems[i];
      const salt = randomHex(12);
      const answerHash = await sha256HexWithSalt(qItem.answer, salt);
      const ref = doc(db, 'users', uid, 'recovery_questions', qId);
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await updateDoc(ref, {
          questionText: qItem.questionText,
          answerHash,
          salt,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          questionText: qItem.questionText,
          answerHash,
          salt,
          configuredAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Collega la prima domanda anche allo sblocco d'emergenza della chiave DEK del profilo cifrato
    const dek = getCachedDekForUser(uid);
    const profileRef = doc(db, 'users', uid, 'private', 'profile');
    const profileSnap = await getDoc(profileRef);
    let resolvedEmail = (vaultContext?.realEmail || '').trim();
    let resolvedFirstName = (vaultContext?.firstName || '').trim();

    if (dek && profileSnap.exists() && profileSnap.data().vaultVersion === 1) {
      const pData = profileSnap.data();
      try {
        const pii = await decryptProfileWithDek(dek, String(pData.iv), String(pData.ciphertext));
        if (!resolvedEmail && pii.email) resolvedEmail = pii.email;
        if (!resolvedFirstName && pii.firstName) resolvedFirstName = pii.firstName;
      } catch {
        // Ignore decrypt fallback
      }
      const recoveryWrap = await wrapDekWithSecret(dek, cleanItems[0].answer, true);
      await setDoc(profileRef, {
        ownerId: uid,
        vaultVersion: 1,
        iv: pData.iv,
        ciphertext: pData.ciphertext,
        wrappedDek: pData.wrappedDek,
        wrapIv: pData.wrapIv,
        keySalt: pData.keySalt,
        recoveryWrappedDek: recoveryWrap.wrappedDek,
        recoveryWrapIv: recoveryWrap.wrapIv,
        recoverySalt: recoveryWrap.keySalt,
        isEmailVerified: Boolean(pData.isEmailVerified),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }

    const pkSnap = await getDocs(
      query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid))
    );
    const qSnap = await getDocs(
      query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid))
    );
    await updateCloudSecurityCounts(uid, pkSnap.size, qSnap.size);

    // Sincronizza il vault di recupero esterno così queste domande funzioneranno per sbloccare l'account da password dimenticata
    if (
      vaultContext?.currentPassword &&
      resolvedEmail &&
      !isBlindedAuthEmail(resolvedEmail) &&
      auth.currentUser?.email
    ) {
      await syncCloudRecoveryVault({
        uid,
        realEmail: resolvedEmail,
        firstName: resolvedFirstName || 'Utente',
        authEmail: auth.currentUser.email,
        currentPassword: vaultContext.currentPassword,
        hasPasskey:
          vaultContext.hasPasskey !== undefined ? vaultContext.hasPasskey : pkSnap.size > 0,
        recoveryQuestions: cleanItems,
      }).catch(() => undefined);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function saveCloudRecoveryQuestion(
  uid: string,
  input: { questionText: string; answer: string },
  currentPassword?: string
): Promise<void> {
  await saveCloudRecoveryQuestions(
    uid,
    [{ questionText: input.questionText, answer: input.answer }],
    currentPassword ? { currentPassword } : undefined
  );
}

export async function deleteCloudRecoveryQuestion(uid: string, questionId = 'q-1'): Promise<void> {
  const path = `users/${uid}/recovery_questions/${questionId}`;
  try {
    const [pkSnapBefore, qSnapBefore] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid))),
    ]);
    if (qSnapBefore.size <= 1 && pkSnapBefore.size === 0) {
      throw new Error(
        'Devi mantenere attiva almeno una Passkey o una Domanda di recupero. Aggiungi prima una Passkey per poter rimuovere questa domanda di recupero.'
      );
    }

    await deleteDoc(doc(db, 'users', uid, 'recovery_questions', questionId));

    const profileRef = doc(db, 'users', uid, 'private', 'profile');
    const profileSnap = await getDoc(profileRef);
    if (profileSnap.exists() && profileSnap.data().vaultVersion === 1) {
      const pData = profileSnap.data();
      await setDoc(profileRef, {
        ownerId: uid,
        vaultVersion: 1,
        iv: pData.iv,
        ciphertext: pData.ciphertext,
        wrappedDek: pData.wrappedDek,
        wrapIv: pData.wrapIv,
        keySalt: pData.keySalt,
        isEmailVerified: Boolean(pData.isEmailVerified),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }

    const pkSnap = await getDocs(
      query(collection(db, 'users', uid, 'passkeys'), where('ownerId', '==', uid))
    );
    const qSnap = await getDocs(
      query(collection(db, 'users', uid, 'recovery_questions'), where('ownerId', '==', uid))
    );
    await updateCloudSecurityCounts(uid, pkSnap.size, qSnap.size);
  } catch (error) {
    if (error instanceof Error && error.message.includes('Devi mantenere attiva almeno')) {
      throw error;
    }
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
    const scheduledFor = new Date(Date.now() + DELETION_WINDOW_MS).toISOString();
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
    clearCachedDekForUser(uid);
    await signOut(auth);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/devices/${currentDeviceId}`);
  }
}

/**
 * Esegue la cancellazione definitiva dell'account (tutti i documenti Firestore incluso /users/{uid} + Auth) allo scadere delle 12 ore.
 * Rimuove sempre prima ogni dato dal database Firestore anche se la cancellazione dell'account Auth dovesse richiedere conferma recente.
 */
export async function finalizeExpiredCloudDeletion(
  firebaseUser: User
): Promise<'deleted' | 'requires_reauth'> {
  const uid = firebaseUser.uid;

  const deleteSubcollection = async (colName: string) => {
    const snap = await getDocs(
      query(collection(db, 'users', uid, colName), where('ownerId', '==', uid))
    );
    for (const d of snap.docs) {
      await deleteDoc(d.ref).catch(() => undefined);
    }
  };

  // Elimina anche il vault di recupero esterno se riusciamo a leggere l'email dal profilo cifrato
  try {
    const dek = getCachedDekForUser(uid);
    if (dek) {
      const pSnap = await getDoc(doc(db, 'users', uid, 'private', 'profile'));
      if (pSnap.exists() && pSnap.data().vaultVersion === 1) {
        const pData = pSnap.data();
        const pii = await decryptProfileWithDek(dek, String(pData.iv), String(pData.ciphertext));
        if (pii.email) {
          await deleteCloudRecoveryVaultForEmail(pii.email);
        }
      }
    }
  } catch {
    // Non-critical cleanup
  }

  await deleteSubcollection('products').catch(() => undefined);
  await deleteSubcollection('devices').catch(() => undefined);
  await deleteSubcollection('passkeys').catch(() => undefined);
  await deleteSubcollection('recovery_questions').catch(() => undefined);
  await deleteDoc(doc(db, 'users', uid, 'security', 'recovery')).catch(() => undefined);
  await deleteDoc(doc(db, 'users', uid, 'private', 'profile')).catch(() => undefined);
  await deleteDoc(doc(db, 'users', uid)).catch(() => undefined);

  forgetAccountOnThisDevice(uid);
  clearDevicePasskeyQuickLogin(uid);
  clearCachedDekForUser(uid);

  const lastSignInStr = firebaseUser.metadata?.lastSignInTime;
  if (lastSignInStr) {
    const lastSignInMs = new Date(lastSignInStr).getTime();
    if (Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs > 4 * 60 * 1000) {
      return 'requires_reauth';
    }
  }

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
