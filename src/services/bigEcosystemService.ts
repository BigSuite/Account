import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, getOrCreateLocalDeviceId, handleFirestoreError, OperationType } from '../firebase';
import {
  BigConnectAuthRequest,
  BigConnectScope,
  BigEcosystemApp,
  DeviceSession,
  ProductGrant,
  UserProfile,
} from '../types/account';

export function isProductConnectedOnAnyDevice(
  product: ProductGrant,
  sessions: DeviceSession[]
): boolean {
  if (product.isPlannedOnly) return false;
  const globalStatus = product.globalStatus ?? product.status;
  if (globalStatus === 'revoked') return false;
  if (sessions.length === 0) {
    return product.status === 'authorized';
  }
  const revoked = product.revokedDeviceIds ?? [];
  return sessions.some(s => s.sessionStatus === 'active' && !revoked.includes(s.id));
}

export function sanitizeClientId(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_\-]/g, '')
    .slice(0, 64);
}

const BLOCKED_URI_SCHEMES = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'blob:',
  'about:',
  'intent:',
  'filesystem:',
]);

export function isCustomAppSchemeUri(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const proto = parsed.protocol.toLowerCase();
    return proto !== 'https:' && proto !== 'http:' && /^[a-z][a-z0-9+.-]{1,31}:$/.test(proto);
  } catch {
    return false;
  }
}

export function isSafeRedirectUri(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (trimmed.length < 5 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    if (BLOCKED_URI_SCHEMES.has(proto)) return false;
    if (proto === 'https:') return true;
    if (proto === 'http:') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    }
    return /^[a-z][a-z0-9+.-]{1,31}:$/.test(proto) && trimmed.startsWith(`${parsed.protocol}//`);
  } catch {
    return false;
  }
}

function normalizeBasePath(pathname: string): string {
  const cleaned = pathname.replace(/\/index\.html$/i, '').replace(/\/+$/, '');
  return cleaned || '/';
}

function matchesOriginAndSubpath(incoming: URL, registeredRaw: string): boolean {
  if (!registeredRaw) return false;
  const registered = new URL(registeredRaw);
  const incProto = incoming.protocol.toLowerCase();
  const regProto = registered.protocol.toLowerCase();
  if (incProto !== regProto) return false;

  if (incProto === 'https:' || incProto === 'http:') {
    if (incoming.origin !== registered.origin) return false;
  } else {
    // Custom APK deep-link scheme (es. bigsearch://auth/callback): new URL().origin vale 'null', quindi confrontiamo protocol + host
    if (incoming.host.toLowerCase() !== registered.host.toLowerCase()) return false;
  }

  const basePath = normalizeBasePath(registered.pathname);
  if (basePath === '/') return true;
  const incPath = normalizeBasePath(incoming.pathname);
  return incPath === basePath || incPath.startsWith(`${basePath}/`);
}

/**
 * Verifica che il redirect_uri corrisponda al dominio/schema e al sotto-percorso della piattaforma registrata.
 * Supporta siti web su qualsiasi dominio (es. bigsuite.github.io/search/, tuodominio.it) e app Android (.APK) via deep-link.
 */
export function doesRedirectMatchApp(redirectUri: string, registeredApp: BigEcosystemApp): boolean {
  if (!isSafeRedirectUri(redirectUri)) return false;
  try {
    const incoming = new URL(redirectUri);
    const matchesRedirect = matchesOriginAndSubpath(incoming, registeredApp.redirectUri);
    const matchesHome = registeredApp.homepageUrl
      ? matchesOriginAndSubpath(incoming, registeredApp.homepageUrl)
      : false;
    return matchesRedirect || matchesHome;
  } catch {
    return false;
  }
}

export function parseBigAuthUrlParams(): BigConnectAuthRequest | null {
  if (typeof window === 'undefined') return null;

  const searchParams = new URLSearchParams(window.location.search);
  const hashQueryIndex = window.location.hash.indexOf('?');
  const hashParams =
    hashQueryIndex >= 0
      ? new URLSearchParams(window.location.hash.slice(hashQueryIndex + 1))
      : new URLSearchParams();

  let pathParams = new URLSearchParams();
  if (!window.location.search && window.location.pathname) {
    let decodedPath = window.location.pathname;
    try {
      decodedPath = decodeURIComponent(window.location.pathname);
    } catch {
      // ignore malformed URI sequence
    }
    const qIdx = decodedPath.indexOf('?');
    if (qIdx >= 0) {
      pathParams = new URLSearchParams(decodedPath.slice(qIdx + 1));
    } else {
      const paramMatch = decodedPath.match(/(?:big_auth|client_id)=.*/i);
      if (paramMatch) {
        pathParams = new URLSearchParams(paramMatch[0]);
      }
    }
  }

  const getParam = (key: string) =>
    searchParams.get(key) || hashParams.get(key) || pathParams.get(key) || '';

  const mode = getParam('big_auth') || getParam('action');
  const clientId = getParam('client_id');

  if (mode !== 'authorize' && !clientId) {
    return null;
  }

  const rawScopes = (getParam('scope') || 'openid,profile')
    .split(/[\s,]+/)
    .map(s => s.trim().toLowerCase())
    .filter((s): s is BigConnectScope => s === 'openid' || s === 'profile' || s === 'email');

  const scopes: BigConnectScope[] = rawScopes.includes('openid')
    ? Array.from(new Set(rawScopes))
    : ['openid', ...Array.from(new Set(rawScopes))];

  const rawRedirect = getParam('redirect_uri');
  const rawState = getParam('state') || 'big_state_default';
  const displayMode = getParam('display') === 'popup' || Boolean(window.opener) ? 'popup' : 'redirect';

  if (!clientId) return null;

  return {
    clientId: sanitizeClientId(clientId),
    redirectUri: rawRedirect,
    scopes,
    state: rawState.slice(0, 128),
    displayMode,
  };
}

/**
 * Ridimensiona un file immagine (logo piattaforma o foto profilo) in un DataURL compatto <= 55 KB.
 */
export async function resizeImageFileToDataUrl(
  file: File,
  maxSide = 128,
  maxLength = 56000
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Immagine non valida o corrotta.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Elaborazione immagine non supportata dal browser.');
    }
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/webp', 0.85);
    if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > maxLength) {
      dataUrl = canvas.toDataURL('image/png');
    }
    if (dataUrl.length > maxLength) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    }
    if (dataUrl.length > maxLength) {
      throw new Error('Immagine troppo grande anche dopo il ridimensionamento. Scegli un logo più leggero.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// --- API Admin Segreta Big Connect (Server Node locale oppure Cloud Firestore su GitHub Pages) ---

export interface AdminAuthStatus {
  mode: 'server' | 'cloud';
  configuredByEnv: boolean;
  isClaimed: boolean;
  authenticated: boolean;
  requiresFirebaseSignIn?: boolean;
  notAdminOwner?: boolean;
}

let detectedBackendMode: 'server' | 'cloud' | null =
  typeof window !== 'undefined' && window.location.hostname.toLowerCase().endsWith('.github.io')
    ? 'cloud'
    : null;

async function fetchJsonSafely(
  url: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; isJson: boolean; data: Record<string, unknown> | null }> {
  try {
    const res = await fetch(url, init);
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, status: res.status, isJson: false, data: null };
    }
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { ok: res.ok, status: res.status, isJson: Boolean(data), data };
  } catch {
    return { ok: false, status: 0, isJson: false, data: null };
  }
}

function randomHex(byteLength = 16): string {
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAdminPasscodeHash(passcode: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(`big_admin_salt_${saltHex}`),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return Array.from(new Uint8Array(bits))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function mapFirestoreAppDoc(cleanId: string, d: Record<string, unknown>): BigEcosystemApp {
  return {
    clientId: String(d.clientId || cleanId),
    ownerId: String(d.ownerId || ''),
    name: String(d.name || cleanId),
    description: String(d.description || ''),
    homepageUrl: String(d.homepageUrl || ''),
    redirectUri: String(d.redirectUri || ''),
    logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : undefined,
    iconType: (d.iconType || 'custom') as BigEcosystemApp['iconType'],
    allowedScopes: Array.isArray(d.allowedScopes)
      ? (d.allowedScopes as BigConnectScope[])
      : ['openid', 'profile'],
  };
}

async function mirrorAppToFirestoreIfSignedIn(
  input: {
    clientId: string;
    name: string;
    description: string;
    homepageUrl: string;
    redirectUri: string;
    logoUrl?: string;
    allowedScopes: BigConnectScope[];
  }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) return;

  const cleanId = sanitizeClientId(input.clientId);
  const appRef = doc(db, 'apps', cleanId);
  const existing = await getDoc(appRef);

  if (existing.exists()) {
    await updateDoc(appRef, {
      name: input.name.trim().slice(0, 60),
      description: input.description.trim().slice(0, 200),
      homepageUrl: input.homepageUrl.trim().slice(0, 240),
      redirectUri: input.redirectUri.trim().slice(0, 300),
      iconType: 'custom',
      allowedScopes: input.allowedScopes.slice(0, 3),
      ...(input.logoUrl ? { logoUrl: input.logoUrl.slice(0, 65536) } : {}),
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(appRef, {
      clientId: cleanId,
      ownerId: currentUser.uid,
      name: input.name.trim().slice(0, 60),
      description: input.description.trim().slice(0, 200),
      homepageUrl: input.homepageUrl.trim().slice(0, 240),
      redirectUri: input.redirectUri.trim().slice(0, 300),
      iconType: 'custom',
      allowedScopes: input.allowedScopes.slice(0, 3),
      ...(input.logoUrl ? { logoUrl: input.logoUrl.slice(0, 65536) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export async function getAdminStatus(token?: string | null): Promise<AdminAuthStatus> {
  if (detectedBackendMode !== 'cloud') {
    const res = await fetchJsonSafely('/api/admin/status', {
      headers: token && !token.startsWith('cloud_admin:') ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (res.isJson && res.ok && res.data) {
      detectedBackendMode = 'server';
      return {
        mode: 'server',
        configuredByEnv: Boolean(res.data.configuredByEnv),
        isClaimed: Boolean(res.data.isClaimed),
        authenticated: Boolean(res.data.authenticated),
      };
    }
    detectedBackendMode = 'cloud';
  }

  // Modalità serverless (GitHub Pages / hosting statico) tramite Firestore
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      mode: 'cloud',
      configuredByEnv: false,
      isClaimed: false,
      authenticated: false,
      requiresFirebaseSignIn: true,
    };
  }

  try {
    const snap = await getDoc(doc(db, 'system', 'admin_config'));
    return {
      mode: 'cloud',
      configuredByEnv: false,
      isClaimed: snap.exists(),
      authenticated: Boolean(token && token.startsWith(`cloud_admin:${currentUser.uid}:`)),
      requiresFirebaseSignIn: false,
      notAdminOwner: false,
    };
  } catch {
    // Se Firestore nega get su /system/admin_config, l'account attivo non è l'amministratore proprietario
    return {
      mode: 'cloud',
      configuredByEnv: false,
      isClaimed: true,
      authenticated: false,
      requiresFirebaseSignIn: false,
      notAdminOwner: true,
    };
  }
}

export async function claimAdminPasscode(passcode: string): Promise<{ token: string; expiresAt: number }> {
  if (detectedBackendMode === 'server') {
    const res = await fetchJsonSafely('/api/admin/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    if (!res.ok || !res.data?.token) {
      throw new Error(String(res.data?.error || 'Impossibile salvare la password amministratore.'));
    }
    return {
      token: String(res.data.token),
      expiresAt: Number(res.data.expiresAt || Date.now() + 8 * 3600 * 1000),
    };
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Accedi prima con il tuo Big Account proprietario.');
  }

  const salt = randomHex(16);
  const hash = await deriveAdminPasscodeHash(passcode, salt);
  try {
    await setDoc(doc(db, 'system', 'admin_config'), {
      adminUid: currentUser.uid,
      passcodeSalt: salt,
      passcodeHash: hash,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'system/admin_config');
  }

  return {
    token: `cloud_admin:${currentUser.uid}:${Date.now()}`,
    expiresAt: Date.now() + 8 * 3600 * 1000,
  };
}

export async function loginAdminPasscode(passcode: string): Promise<{ token: string; expiresAt: number }> {
  if (detectedBackendMode === 'server') {
    const res = await fetchJsonSafely('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    if (!res.ok || !res.data?.token) {
      throw new Error(String(res.data?.error || 'Password amministratore non valida.'));
    }
    return {
      token: String(res.data.token),
      expiresAt: Number(res.data.expiresAt || Date.now() + 8 * 3600 * 1000),
    };
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Accedi prima con il tuo Big Account amministratore.');
  }

  let snap;
  try {
    snap = await getDoc(doc(db, 'system', 'admin_config'));
  } catch {
    throw new Error('Questo Big Account non è abilitato come amministratore Big Connect.');
  }

  if (!snap.exists()) {
    throw new Error('Nessuna password amministratore configurata.');
  }

  const data = snap.data();
  const expectedHash = String(data.passcodeHash || '');
  const salt = String(data.passcodeSalt || '');
  const candidateHash = await deriveAdminPasscodeHash(passcode, salt);

  if (!constantTimeMatch(candidateHash, expectedHash)) {
    throw new Error('Password amministratore non valida.');
  }

  return {
    token: `cloud_admin:${currentUser.uid}:${Date.now()}`,
    expiresAt: Date.now() + 8 * 3600 * 1000,
  };
}

export async function fetchAdminApps(token: string): Promise<BigEcosystemApp[]> {
  if (detectedBackendMode === 'server' && !token.startsWith('cloud_admin:')) {
    const res = await fetchJsonSafely('/api/admin/apps', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error(String(res.data?.error || 'Accesso admin scaduto o non autorizzato.'));
    }
    const serverApps = Array.isArray(res.data?.apps) ? (res.data.apps as BigEcosystemApp[]) : [];
    // Sincronizza tutte le piattaforme su Firestore quando l'admin è connesso, così valgono per tutti gli account
    if (auth.currentUser && serverApps.length > 0) {
      for (const app of serverApps) {
        await mirrorAppToFirestoreIfSignedIn(app).catch(() => undefined);
      }
    }
    return serverApps;
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sessione Big Account richiesta.');
  }

  try {
    const q = query(collection(db, 'apps'), where('ownerId', '==', currentUser.uid));
    const snap = await getDocs(q);
    return snap.docs.map(docSnap => mapFirestoreAppDoc(docSnap.id, docSnap.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'apps');
  }
}

export async function saveAdminApp(
  token: string,
  input: {
    clientId: string;
    name: string;
    description: string;
    homepageUrl: string;
    redirectUri: string;
    logoUrl?: string;
    allowedScopes: BigConnectScope[];
  }
): Promise<BigEcosystemApp> {
  if (!isSafeRedirectUri(input.redirectUri) || !isSafeRedirectUri(input.homepageUrl)) {
    throw new Error(
      'Inserisci un URL https:// valido (qualsiasi dominio) oppure un deep-link Android (es. bigapp://auth/callback).'
    );
  }

  if (detectedBackendMode === 'server' && !token.startsWith('cloud_admin:')) {
    const res = await fetchJsonSafely('/api/admin/apps', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...input,
        iconType: 'custom',
      }),
    });
    if (!res.ok || !res.data?.app) {
      throw new Error(String(res.data?.error || 'Errore durante il salvataggio della piattaforma.'));
    }
    // Sincronizza anche in Firestore se loggati, così funziona subito anche su GitHub Pages
    await mirrorAppToFirestoreIfSignedIn(input).catch(() => undefined);
    return res.data.app as BigEcosystemApp;
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sessione Big Account richiesta.');
  }

  const cleanId = sanitizeClientId(input.clientId);
  try {
    await mirrorAppToFirestoreIfSignedIn(input);
    return {
      clientId: cleanId,
      ownerId: currentUser.uid,
      name: input.name.trim().slice(0, 60),
      description: input.description.trim().slice(0, 200),
      homepageUrl: input.homepageUrl.trim().slice(0, 240),
      redirectUri: input.redirectUri.trim().slice(0, 300),
      logoUrl: input.logoUrl,
      iconType: 'custom',
      allowedScopes: input.allowedScopes.slice(0, 3),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `apps/${cleanId}`);
  }
}

export async function deleteAdminApp(token: string, clientId: string): Promise<void> {
  const cleanId = sanitizeClientId(clientId);
  if (detectedBackendMode === 'server' && !token.startsWith('cloud_admin:')) {
    const res = await fetchJsonSafely(`/api/admin/apps/${encodeURIComponent(cleanId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error(String(res.data?.error || 'Errore durante la rimozione della piattaforma.'));
    }
    if (auth.currentUser) {
      await deleteDoc(doc(db, 'apps', cleanId)).catch(() => undefined);
    }
    return;
  }

  try {
    await deleteDoc(doc(db, 'apps', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `apps/${cleanId}`);
  }
}

export async function resolveAppForAuthorization(clientId: string): Promise<BigEcosystemApp | null> {
  const cleanId = sanitizeClientId(clientId);
  if (!cleanId) return null;

  if (detectedBackendMode !== 'cloud') {
    const res = await fetchJsonSafely(`/api/apps/${encodeURIComponent(cleanId)}`);
    if (res.isJson && res.ok && res.data?.app) {
      return res.data.app as BigEcosystemApp;
    }
  }

  try {
    const snap = await getDoc(doc(db, 'apps', cleanId));
    if (snap.exists()) {
      return mapFirestoreAppDoc(cleanId, snap.data());
    }
  } catch {
    // Fallback if rules deny or offline
  }

  return null;
}

export async function grantAppAccessInFirestore(
  uid: string,
  app: BigEcosystemApp
): Promise<void> {
  const docId = `app-${sanitizeClientId(app.clientId)}`.slice(0, 128);
  const path = `users/${uid}/products/${docId}`;
  const currentDeviceId = getOrCreateLocalDeviceId();
  try {
    const ref = doc(db, 'users', uid, 'products', docId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const existingRevoked = Array.isArray(data.revokedDeviceIds)
        ? data.revokedDeviceIds.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      let nextRevoked = existingRevoked.filter((id: string) => id !== currentDeviceId);
      if (data.status === 'revoked') {
        const devicesSnap = await getDocs(
          query(collection(db, 'users', uid, 'devices'), where('ownerId', '==', uid))
        ).catch(() => null);
        if (devicesSnap) {
          const otherDeviceIds = devicesSnap.docs
            .map(d => d.id)
            .filter(id => id !== currentDeviceId);
          nextRevoked = Array.from(new Set([...nextRevoked, ...otherDeviceIds]));
        }
      }
      await updateDoc(ref, {
        name: app.name.slice(0, 60),
        iconType: app.iconType || 'custom',
        ...(app.logoUrl ? { logoUrl: app.logoUrl.slice(0, 65536) } : {}),
        status: 'authorized',
        revokedDeviceIds: nextRevoked.slice(0, 50),
        authorizedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        clientId: sanitizeClientId(app.clientId).slice(0, 64),
        name: app.name.slice(0, 60),
        iconType: app.iconType || 'custom',
        ...(app.logoUrl ? { logoUrl: app.logoUrl.slice(0, 65536) } : {}),
        status: 'authorized',
        revokedDeviceIds: [],
        authorizedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface BigConnectPayload {
  type: 'BIG_ACCOUNT_AUTH_SUCCESS';
  big_uid: string;
  big_name: string;
  big_email?: string;
  big_client: string;
  big_scope: string;
  big_granted_at: string;
  state: string;
}

export function buildBigConnectPayload(
  user: UserProfile,
  app: BigEcosystemApp,
  approvedScopes: BigConnectScope[],
  state: string
): BigConnectPayload {
  const payload: BigConnectPayload = {
    type: 'BIG_ACCOUNT_AUTH_SUCCESS',
    big_uid: user.id,
    big_name: `${user.firstName} ${user.lastName}`.trim() || 'Utente Big',
    big_client: app.clientId,
    big_scope: approvedScopes.join(','),
    big_granted_at: new Date().toISOString(),
    state,
  };
  if (approvedScopes.includes('email')) {
    payload.big_email = user.email;
  }
  return payload;
}

export function buildBigConnectCallbackUrl(redirectUri: string, payload: BigConnectPayload): string {
  const url = new URL(redirectUri);
  const hashParams = new URLSearchParams();
  hashParams.set('big_uid', payload.big_uid);
  hashParams.set('big_name', payload.big_name);
  if (payload.big_email) hashParams.set('big_email', payload.big_email);
  hashParams.set('big_client', payload.big_client);
  hashParams.set('big_scope', payload.big_scope);
  hashParams.set('big_granted_at', payload.big_granted_at);
  hashParams.set('state', payload.state);
  url.hash = hashParams.toString();
  return url.toString();
}

export function buildStandardIntegrationSnippets(
  bigAccountBaseUrl: string,
  app: BigEcosystemApp
): {
  authorizeUrlTemplate: string;
  htmlSnippet: string;
  reactSnippet: string;
  androidSnippet: string;
} {
  const cleanBaseWithSlash = `${bigAccountBaseUrl.replace(/\/index\.html$/i, '').replace(/\/+$/, '')}/`;
  const scopeStr = app.allowedScopes.join(',');
  const authorizeUrlTemplate = `${cleanBaseWithSlash}?big_auth=authorize&client_id=${encodeURIComponent(
    app.clientId
  )}&redirect_uri=${encodeURIComponent(app.redirectUri)}&scope=${encodeURIComponent(
    scopeStr
  )}&state=STATO_CASUALE`;

  let redirectScheme = 'bigapp';
  let redirectHost = 'callback';
  try {
    const parsedRedir = new URL(app.redirectUri);
    redirectScheme = parsedRedir.protocol.replace(/:$/, '') || 'https';
    redirectHost = parsedRedir.host || 'callback';
  } catch {
    // fallback default
  }

  const htmlSnippet = `<!-- 1. Pulsante standard "Accedi con Big Account" -->
<button id="big-login-btn" style="display:inline-flex;align-items:center;gap:10px;background:#0066FF;color:#fff;border:0;border-radius:14px;padding:12px 20px;font-weight:600;cursor:pointer;">
  Accedi con Big Account
</button>

<script>
  const BIG_ACCOUNT_URL = "${cleanBaseWithSlash}";
  const CLIENT_ID = "${app.clientId}";
  const REDIRECT_URI = "${app.redirectUri}";

  document.getElementById("big-login-btn").addEventListener("click", () => {
    const state = crypto.randomUUID();
    sessionStorage.setItem("big_oauth_state", state);
    const authUrl = new URL(BIG_ACCOUNT_URL);
    authUrl.searchParams.set("big_auth", "authorize");
    authUrl.searchParams.set("client_id", CLIENT_ID);
    authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
    authUrl.searchParams.set("scope", "${scopeStr}");
    authUrl.searchParams.set("state", state);
    window.location.assign(authUrl.toString());
  });

  // 2. Lettura automatica al ritorno dalla pagina Big Account
  (function readBigConnectCallback() {
    if (!window.location.hash.includes("big_uid=")) return;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const expectedState = sessionStorage.getItem("big_oauth_state");
    if (expectedState && params.get("state") !== expectedState) {
      console.error("Big Connect: state non valido");
      return;
    }
    const bigUser = {
      uid: params.get("big_uid"),
      name: params.get("big_name"),
      email: params.get("big_email"),
    };
    console.log("Connesso con Big Account:", bigUser);
    history.replaceState(null, "", window.location.pathname + window.location.search);
  })();
</script>`;

  const reactSnippet = `// Funzione riutilizzabile per qualsiasi sito web (GitHub Pages o altri domini)
export function startBigConnectLogin() {
  const state = crypto.randomUUID();
  sessionStorage.setItem('big_oauth_state', state);

  const authUrl = new URL('${cleanBaseWithSlash}');
  authUrl.searchParams.set('big_auth', 'authorize');
  authUrl.searchParams.set('client_id', '${app.clientId}');
  authUrl.searchParams.set('redirect_uri', '${app.redirectUri}');
  authUrl.searchParams.set('scope', '${scopeStr}');
  authUrl.searchParams.set('state', state);

  window.location.assign(authUrl.toString());
}

export function consumeBigConnectCallback() {
  if (!window.location.hash.includes('big_uid=')) return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const savedState = sessionStorage.getItem('big_oauth_state');
  if (savedState && params.get('state') !== savedState) return null;

  const user = {
    uid: params.get('big_uid')!,
    name: params.get('big_name') || 'Utente Big',
    email: params.get('big_email') || undefined,
  };
  sessionStorage.removeItem('big_oauth_state');
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return user;
}`;

  const androidSnippet = `// 1. AndroidManifest.xml (dentro <activity android:name=".MainActivity" ...>)
<intent-filter>
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="${redirectScheme}" android:host="${redirectHost}" />
</intent-filter>

// 2. Kotlin — Avvio "Accedi con Big Account" via Chrome Custom Tabs / Browser
val state = java.util.UUID.randomUUID().toString()
prefs.edit().putString("big_oauth_state", state).apply()

val authUri = android.net.Uri.parse("${cleanBaseWithSlash}").buildUpon()
    .appendQueryParameter("big_auth", "authorize")
    .appendQueryParameter("client_id", "${app.clientId}")
    .appendQueryParameter("redirect_uri", "${app.redirectUri}")
    .appendQueryParameter("scope", "${scopeStr}")
    .appendQueryParameter("state", state)
    .build()
startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, authUri))

// 3. Kotlin — Lettura ritorno nell'Activity (onNewIntent / onCreate)
intent?.data?.fragment?.let { fragment ->
    val params = android.net.Uri.parse("http://big.local/?$fragment")
    val expectedState = prefs.getString("big_oauth_state", null)
    if (expectedState == null || params.getQueryParameter("state") == expectedState) {
        val bigUid = params.getQueryParameter("big_uid")
        val bigName = params.getQueryParameter("big_name")
        val bigEmail = params.getQueryParameter("big_email")
    }
}`;

  return { authorizeUrlTemplate, htmlSnippet, reactSnippet, androidSnippet };
}
