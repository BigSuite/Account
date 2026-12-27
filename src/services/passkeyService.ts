import { PasskeyCredential } from '../types/account';
import { maskEmail } from './cryptoVault';

const QUICK_LOGIN_VAULT_KEY = 'big_passkey_quicklogin_vault_v1';

export type PasskeyErrorCode =
  | 'unsupported'
  | 'insecure_context'
  | 'iframe_blocked'
  | 'cancelled'
  | 'already_exists'
  | 'no_passkey'
  | 'verification_failed'
  | 'prf_unsupported'
  | 'unknown';

export class PasskeyError extends Error {
  public readonly code: PasskeyErrorCode;

  constructor(code: PasskeyErrorCode, message: string) {
    super(message);
    this.name = 'PasskeyError';
    this.code = code;
  }
}

export interface PasskeyEnvironmentStatus {
  supported: boolean;
  isSecureContext: boolean;
  isEmbeddedIframe: boolean;
  platformAuthenticatorAvailable: boolean;
  rpId: string;
}

export interface RegisteredPasskeyData {
  credentialId: string;
  publicKeyAlgorithm: string;
  publicKeySpki?: string;
  transports: string[];
  prfEnabled: boolean;
  prfFirstResult?: ArrayBuffer;
  prfSalt?: Uint8Array;
}

export interface VerifiedPasskeyResult {
  credentialId: string;
  matchedPasskey: PasskeyCredential | null;
  signCount: number;
  userVerified: boolean;
  prfFirstResult?: ArrayBuffer;
}

export interface QuickLoginVaultEntry {
  uid: string;
  email: string;
  lookupId?: string;
  displayName: string;
  passkeyName?: string;
  credentialId: string;
  rpId: string;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  createdAt: string;
}

interface ExtensionResultsWithPrf {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer;
    };
  };
}

export function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToUint8Array(base64url: string): Uint8Array {
  const normalized = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function isEmbeddedIframeContext(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export async function diagnosePasskeySupport(): Promise<PasskeyEnvironmentStatus> {
  const isSecure = typeof window !== 'undefined' && Boolean(window.isSecureContext);
  const rpId = typeof window !== 'undefined' ? window.location.hostname : '';
  const isEmbeddedIframe = isEmbeddedIframeContext();
  const hasApi =
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials) &&
    typeof navigator.credentials.create === 'function' &&
    typeof navigator.credentials.get === 'function';

  let platformAvailable = false;
  if (hasApi && typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
    try {
      platformAvailable = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      platformAvailable = false;
    }
  }

  return {
    supported: isSecure && hasApi,
    isSecureContext: isSecure,
    isEmbeddedIframe,
    platformAuthenticatorAvailable: platformAvailable,
    rpId,
  };
}

function mapWebAuthnDomError(err: unknown, mode: 'create' | 'get'): PasskeyError {
  if (err instanceof PasskeyError) return err;

  const domName =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: string }).name || '')
      : '';
  const domMessage =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: string }).message || '')
      : '';

  const mentionsPermissionsPolicy =
    /permissions[- ]policy|feature policy|not enabled in this document|publickey-credentials/i.test(
      domMessage
    );

  if (
    mentionsPermissionsPolicy ||
    ((domName === 'NotAllowedError' || domName === 'SecurityError') && isEmbeddedIframeContext())
  ) {
    return new PasskeyError(
      'iframe_blocked',
      'Il browser blocca l’accesso biometrico (impronta/viso) dentro l’anteprima incorporata. Apri Big Account in una nuova scheda del browser per registrare o usare le passkey.'
    );
  }

  if (domName === 'InvalidStateError') {
    return new PasskeyError(
      'already_exists',
      'Questo dispositivo ha già una passkey registrata per questo Big Account.'
    );
  }

  if (domName === 'NotAllowedError' || domName === 'AbortError') {
    return new PasskeyError(
      'cancelled',
      mode === 'create'
        ? 'Registrazione della passkey annullata o scaduta. Riprova confermando con impronta, volto o PIN del dispositivo.'
        : 'Verifica biometrica annullata o nessuna passkey valida selezionata su questo dispositivo.'
    );
  }

  if (domName === 'SecurityError') {
    return new PasskeyError(
      'insecure_context',
      'Le passkey richiedono una connessione HTTPS valida sul dominio corrente.'
    );
  }

  if (domName === 'NotSupportedError') {
    return new PasskeyError(
      'unsupported',
      'Questo browser o dispositivo non supporta la registrazione di una passkey.'
    );
  }

  return new PasskeyError(
    'unknown',
    domMessage || 'Impossibile completare l’operazione con la passkey.'
  );
}

function mapAlgorithmLabel(algCode: number | undefined): string {
  if (algCode === -7) return 'ES256';
  if (algCode === -257) return 'RS256';
  if (algCode === -8) return 'EdDSA';
  return 'ES256';
}

/**
 * Converte una firma ECDSA ASN.1 DER restituita da WebAuthn nel formato raw IEEE P1363 (64 byte r||s) richiesto da WebCrypto.
 */
function derEcdsaSigToP1363(derSig: Uint8Array, coordByteLength = 32): Uint8Array {
  if (derSig.length === coordByteLength * 2 && derSig[0] !== 0x30) {
    return derSig;
  }
  if (derSig.length < 8 || derSig[0] !== 0x30) {
    throw new Error('Formato firma ECDSA non valido.');
  }
  let offset = 2;
  if (derSig[1] & 0x80) {
    const lenBytes = derSig[1] & 0x7f;
    offset = 2 + lenBytes;
  }
  if (derSig[offset] !== 0x02) throw new Error('Componente R ASN.1 non valida.');
  const rLen = derSig[offset + 1];
  const rStart = offset + 2;
  const rBytes = derSig.slice(rStart, rStart + rLen);

  const sTagIdx = rStart + rLen;
  if (derSig[sTagIdx] !== 0x02) throw new Error('Componente S ASN.1 non valida.');
  const sLen = derSig[sTagIdx + 1];
  const sStart = sTagIdx + 2;
  const sBytes = derSig.slice(sStart, sStart + sLen);

  const out = new Uint8Array(coordByteLength * 2);
  const copyCoord = (src: Uint8Array, dstOffset: number) => {
    let trimmed = src;
    while (trimmed.length > coordByteLength && trimmed[0] === 0x00) {
      trimmed = trimmed.slice(1);
    }
    if (trimmed.length > coordByteLength) {
      throw new Error('Lunghezza coordinata firma non valida.');
    }
    out.set(trimmed, dstOffset + (coordByteLength - trimmed.length));
  };

  copyCoord(rBytes, 0);
  copyCoord(sBytes, coordByteLength);
  return out;
}

async function verifyAssertionCryptographically(params: {
  assertion: PublicKeyCredential;
  expectedChallenge: Uint8Array;
  expectedOrigin: string;
  expectedRpId: string;
  matchedPasskey: PasskeyCredential | null;
}): Promise<{ signCount: number; userVerified: boolean }> {
  const response = params.assertion.response as AuthenticatorAssertionResponse;

  // 1. Verifica clientDataJSON (type, challenge, origin)
  const clientDataText = new TextDecoder().decode(response.clientDataJSON);
  const clientData = JSON.parse(clientDataText) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };
  if (clientData.type !== 'webauthn.get') {
    throw new PasskeyError('verification_failed', 'Risposta passkey non valida.');
  }
  if (!clientData.challenge) {
    throw new PasskeyError('verification_failed', 'Verifica della passkey non valida.');
  }
  const decodedChallenge = base64UrlToUint8Array(clientData.challenge);
  if (!constantTimeEqual(decodedChallenge, params.expectedChallenge)) {
    throw new PasskeyError('verification_failed', 'Verifica della passkey non corrispondente.');
  }
  if (clientData.origin !== params.expectedOrigin) {
    throw new PasskeyError('verification_failed', 'Sito non corrispondente alla passkey registrata.');
  }

  // 2. Verifica authenticatorData (rpIdHash, flags UP/UV, signCount)
  const authData = new Uint8Array(response.authenticatorData);
  if (authData.byteLength < 37) {
    throw new PasskeyError('verification_failed', 'Dati passkey incompleti.');
  }
  const rpIdHash = authData.slice(0, 32);
  const expectedRpHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(params.expectedRpId))
  );
  if (!constantTimeEqual(rpIdHash, expectedRpHash)) {
    throw new PasskeyError('verification_failed', 'Questa passkey appartiene a un altro indirizzo.');
  }

  const flags = authData[32];
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent) {
    throw new PasskeyError('verification_failed', 'Presenza utente non confermata dall’autenticatore.');
  }

  const signCount = new DataView(
    authData.buffer,
    authData.byteOffset + 33,
    4
  ).getUint32(0, false);

  // 3. Verifica firma crittografica reale se la chiave pubblica SPKI è salvata nel profilo
  if (params.matchedPasskey?.publicKeySpki) {
    const clientDataHash = new Uint8Array(
      await crypto.subtle.digest('SHA-256', response.clientDataJSON)
    );
    const signedData = new Uint8Array(authData.byteLength + clientDataHash.byteLength);
    signedData.set(authData, 0);
    signedData.set(clientDataHash, authData.byteLength);

    const spkiBytes = base64UrlToUint8Array(params.matchedPasskey.publicKeySpki);
    const sigBytes = new Uint8Array(response.signature);
    const algUpper = params.matchedPasskey.publicKeyAlgorithm.toUpperCase();

    let verified = false;
    if (algUpper.includes('RS256')) {
      const rsaKey = await crypto.subtle.importKey(
        'spki',
        toArrayBuffer(spkiBytes),
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      verified = await crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        rsaKey,
        toArrayBuffer(sigBytes),
        toArrayBuffer(signedData)
      );
    } else {
      const ecKey = await crypto.subtle.importKey(
        'spki',
        toArrayBuffer(spkiBytes),
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
      const rawSig = derEcdsaSigToP1363(sigBytes, 32);
      verified = await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        ecKey,
        toArrayBuffer(rawSig),
        toArrayBuffer(signedData)
      );
    }

    if (!verified) {
      throw new PasskeyError(
        'verification_failed',
        'Firma crittografica della passkey non valida.'
      );
    }
  }

  return { signCount, userVerified };
}

/**
 * Registra una passkey WebAuthn reale (senza alcun fallback fittizio).
 */
export async function createWebAuthnPasskey(params: {
  uid: string;
  email: string;
  displayName: string;
  existingPasskeys?: PasskeyCredential[];
}): Promise<RegisteredPasskeyData> {
  const status = await diagnosePasskeySupport();
  if (!status.isSecureContext) {
    throw new PasskeyError(
      'insecure_context',
      'Le passkey funzionano solo su HTTPS o localhost.'
    );
  }
  if (!status.supported) {
    throw new PasskeyError(
      'unsupported',
      'Questo browser non supporta le passkey.'
    );
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  const userIdBytes = new TextEncoder().encode(params.uid).slice(0, 64);
  const prfSalt = new Uint8Array(32);
  crypto.getRandomValues(prfSalt);

  const excludeCredentials: PublicKeyCredentialDescriptor[] = [];
  for (const pk of params.existingPasskeys || []) {
    if (!pk.credentialId) continue;
    try {
      excludeCredentials.push({
        type: 'public-key',
        id: toArrayBuffer(base64UrlToUint8Array(pk.credentialId)),
      });
    } catch {
      // Ignore malformed legacy IDs
    }
  }

  try {
    const publicKeyOptions: PublicKeyCredentialCreationOptions = {
      challenge: toArrayBuffer(challenge),
      rp: {
        name: 'Big Account',
        id: status.rpId,
      },
      user: {
        id: toArrayBuffer(userIdBytes),
        name: params.email || `big-${params.uid.slice(0, 8)}@big-account`,
        displayName: params.displayName || params.email || 'Utente Big',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      timeout: 60000,
      excludeCredentials,
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
      extensions: {
        prf: { eval: { first: toArrayBuffer(prfSalt) } },
      } as AuthenticationExtensionsClientInputs,
    };

    const cred = (await navigator.credentials.create({
      publicKey: publicKeyOptions,
    })) as PublicKeyCredential | null;

    if (!cred || !cred.rawId) {
      throw new PasskeyError('cancelled', 'Nessuna passkey restituita dal dispositivo.');
    }

    const attResponse = cred.response as AuthenticatorAttestationResponse;
    const clientData = JSON.parse(new TextDecoder().decode(attResponse.clientDataJSON)) as {
      type?: string;
      challenge?: string;
      origin?: string;
    };

    if (
      clientData.type !== 'webauthn.create' ||
      !clientData.challenge ||
      !constantTimeEqual(base64UrlToUint8Array(clientData.challenge), challenge) ||
      clientData.origin !== window.location.origin
    ) {
      throw new PasskeyError(
        'verification_failed',
        'Verifica di sicurezza della nuova passkey non riuscita.'
      );
    }

    const spkiBuf =
      typeof attResponse.getPublicKey === 'function' ? attResponse.getPublicKey() : null;
    const algCode =
      typeof attResponse.getPublicKeyAlgorithm === 'function'
        ? attResponse.getPublicKeyAlgorithm()
        : -7;
    const transports =
      typeof attResponse.getTransports === 'function' ? attResponse.getTransports() : [];

    const extResults = (
      typeof cred.getClientExtensionResults === 'function' ? cred.getClientExtensionResults() : {}
    ) as ExtensionResultsWithPrf;

    return {
      credentialId: bufferToBase64Url(cred.rawId),
      publicKeyAlgorithm: mapAlgorithmLabel(algCode),
      ...(spkiBuf ? { publicKeySpki: bufferToBase64Url(spkiBuf) } : {}),
      transports: Array.isArray(transports) ? transports.slice(0, 8) : [],
      prfEnabled: Boolean(extResults.prf?.enabled || extResults.prf?.results?.first),
      prfFirstResult: extResults.prf?.results?.first,
      prfSalt,
    };
  } catch (err) {
    throw mapWebAuthnDomError(err, 'create');
  }
}

/**
 * Verifica una passkey WebAuthn esistente (con controllo crittografico reale su firma, challenge e dominio).
 */
export async function verifyWebAuthnPasskey(
  allowedPasskeys: PasskeyCredential[],
  options?: { allowDiscoverable?: boolean; prfSalt?: Uint8Array }
): Promise<VerifiedPasskeyResult> {
  const status = await diagnosePasskeySupport();
  if (!status.isSecureContext) {
    throw new PasskeyError('insecure_context', 'Le passkey richiedono HTTPS o localhost.');
  }
  if (!status.supported) {
    throw new PasskeyError('unsupported', 'Le passkey non sono supportate su questo browser.');
  }

  if (allowedPasskeys.length === 0 && !options?.allowDiscoverable) {
    throw new PasskeyError(
      'no_passkey',
      'Nessuna passkey configurata su questo Big Account.'
    );
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  const allowCredentials: PublicKeyCredentialDescriptor[] = [];
  for (const pk of allowedPasskeys) {
    try {
      allowCredentials.push({
        type: 'public-key',
        id: toArrayBuffer(base64UrlToUint8Array(pk.credentialId)),
        ...(pk.transports && pk.transports.length > 0
          ? { transports: pk.transports as AuthenticatorTransport[] }
          : {}),
      });
    } catch {
      // Ignore malformed legacy IDs
    }
  }

  if (allowedPasskeys.length > 0 && allowCredentials.length === 0) {
    throw new PasskeyError(
      'no_passkey',
      'Le passkey salvate su questo account non sono valide. Rimuovile e registrale di nuovo.'
    );
  }

  try {
    const publicKeyOptions: PublicKeyCredentialRequestOptions = {
      challenge: toArrayBuffer(challenge),
      rpId: status.rpId,
      timeout: 60000,
      userVerification: 'preferred',
      ...(allowCredentials.length > 0 ? { allowCredentials } : {}),
      ...(options?.prfSalt
        ? {
            extensions: {
              prf: { eval: { first: toArrayBuffer(options.prfSalt) } },
            } as AuthenticationExtensionsClientInputs,
          }
        : {}),
    };

    const assertion = (await navigator.credentials.get({
      publicKey: publicKeyOptions,
    })) as PublicKeyCredential | null;

    if (!assertion || !assertion.rawId) {
      throw new PasskeyError('cancelled', 'Verifica biometrica non completata.');
    }

    const usedCredId = bufferToBase64Url(assertion.rawId);
    const matchedPasskey =
      allowedPasskeys.find(pk => pk.credentialId === usedCredId) || null;

    if (allowedPasskeys.length > 0 && !matchedPasskey) {
      throw new PasskeyError(
        'verification_failed',
        'La passkey utilizzata non appartiene a questo Big Account.'
      );
    }

    const { signCount, userVerified } = await verifyAssertionCryptographically({
      assertion,
      expectedChallenge: challenge,
      expectedOrigin: window.location.origin,
      expectedRpId: status.rpId,
      matchedPasskey,
    });

    const extResults = (
      typeof assertion.getClientExtensionResults === 'function'
        ? assertion.getClientExtensionResults()
        : {}
    ) as ExtensionResultsWithPrf;

    return {
      credentialId: usedCredId,
      matchedPasskey,
      signCount,
      userVerified,
      prfFirstResult: extResults.prf?.results?.first,
    };
  } catch (err) {
    throw mapWebAuthnDomError(err, 'get');
  }
}

// ---------------------------------------------------------------------------
// Accesso rapido 1-Tap hardware-sealed (WebAuthn PRF + AES-GCM-256)
// La chiave AES non viene mai salvata: esiste solo in memoria dopo verifica biometrica PRF.
// ---------------------------------------------------------------------------

async function deriveAesKeyFromPrf(
  prfBytes: ArrayBuffer,
  salt: Uint8Array
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey('raw', prfBytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(new TextEncoder().encode('big-account-passkey-vault-v1')),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function getQuickLoginVaultEntries(): QuickLoginVaultEntry[] {
  if (typeof window === 'undefined') return [];
  const currentRpId = window.location.hostname;
  try {
    const raw = localStorage.getItem(QUICK_LOGIN_VAULT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as QuickLoginVaultEntry[]).filter(
      e => e && typeof e.uid === 'string' && typeof e.credentialId === 'string' && e.rpId === currentRpId
    );
  } catch {
    return [];
  }
}

export function clearDevicePasskeyQuickLogin(uid?: string, credentialId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(QUICK_LOGIN_VAULT_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as QuickLoginVaultEntry[];
    if (!Array.isArray(parsed)) return;
    const next = parsed.filter(entry => {
      if (credentialId && entry.credentialId === credentialId) return false;
      if (uid && !credentialId && entry.uid === uid) return false;
      return true;
    });
    if (next.length === 0) {
      localStorage.removeItem(QUICK_LOGIN_VAULT_KEY);
    } else {
      localStorage.setItem(QUICK_LOGIN_VAULT_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage error
  }
}

export function updateQuickLoginPasskeyName(credentialId: string, passkeyName: string): void {
  if (typeof window === 'undefined' || !credentialId) return;
  try {
    const raw = localStorage.getItem(QUICK_LOGIN_VAULT_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as QuickLoginVaultEntry[];
    if (!Array.isArray(parsed)) return;
    const trimmed = passkeyName.trim().slice(0, 60);
    if (!trimmed) return;
    const next = parsed.map(entry =>
      entry && entry.credentialId === credentialId ? { ...entry, passkeyName: trimmed } : entry
    );
    localStorage.setItem(QUICK_LOGIN_VAULT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
}

export async function enrollPasskeyQuickLoginWithPrf(params: {
  uid: string;
  email: string;
  lookupId?: string;
  displayName: string;
  passkey: PasskeyCredential;
  password: string;
  preComputedPrf?: { first: ArrayBuffer; salt: Uint8Array };
}): Promise<void> {
  const status = await diagnosePasskeySupport();
  if (!status.supported) {
    throw new PasskeyError('unsupported', 'Le passkey non sono disponibili su questo browser.');
  }

  let salt = params.preComputedPrf?.salt;
  let prfBytes = params.preComputedPrf?.first;

  if (!salt || !prfBytes) {
    const freshSalt = new Uint8Array(32);
    crypto.getRandomValues(freshSalt);
    salt = freshSalt;
    const verified = await verifyWebAuthnPasskey([params.passkey], { prfSalt: salt });
    prfBytes = verified.prfFirstResult;
  }

  if (!prfBytes || prfBytes.byteLength < 16) {
    throw new PasskeyError(
      'prf_unsupported',
      'Questo dispositivo o browser non supporta l’accesso rapido con passkey da disconnesso. La passkey resta comunque utilizzabile a sessione aperta.'
    );
  }

  const aesKey = await deriveAesKeyFromPrf(prfBytes, salt);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encodedPayload = new TextEncoder().encode(
    JSON.stringify({ email: params.email.trim(), secret: params.password })
  );
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    aesKey,
    toArrayBuffer(encodedPayload)
  );

  const entry: QuickLoginVaultEntry = {
    uid: params.uid,
    email: maskEmail(params.email),
    ...(params.lookupId ? { lookupId: params.lookupId } : {}),
    displayName: params.displayName,
    passkeyName: params.passkey.name || 'Passkey su questo dispositivo',
    credentialId: params.passkey.credentialId,
    rpId: status.rpId,
    saltB64: bufferToBase64Url(salt),
    ivB64: bufferToBase64Url(iv),
    ciphertextB64: bufferToBase64Url(ciphertext),
    createdAt: new Date().toISOString(),
  };

  const existing = getQuickLoginVaultEntries().filter(
    e => e.credentialId !== entry.credentialId
  );
  localStorage.setItem(QUICK_LOGIN_VAULT_KEY, JSON.stringify([entry, ...existing].slice(0, 8)));
}

export async function authenticateWithPasskeyQuickLogin(
  target?: string | { credentialId?: string; email?: string }
): Promise<{
  email: string;
  secret: string;
  uid: string;
  credentialId: string;
}> {
  const credentialId = typeof target === 'object' && target !== null ? target.credentialId : undefined;
  const rawEmail = typeof target === 'string' ? target : target?.email;
  const cleanEmail = (rawEmail || '').trim().toLowerCase();

  const entries = getQuickLoginVaultEntries();
  let entry: QuickLoginVaultEntry | undefined;

  if (credentialId) {
    entry = entries.find(e => e.credentialId === credentialId);
  } else if (cleanEmail) {
    entry = entries.find(e => e.email.toLowerCase() === cleanEmail);
  } else {
    throw new PasskeyError(
      'no_passkey',
      'Seleziona una delle passkey salvate su questo dispositivo per accedere.'
    );
  }

  if (!entry) {
    throw new PasskeyError(
      'no_passkey',
      'Passkey non trovata tra quelle salvate su questo dispositivo. Accedi con email e password oppure configura la passkey da Sicurezza e Passkey.'
    );
  }

  const salt = base64UrlToUint8Array(entry.saltB64);
  const verified = await verifyWebAuthnPasskey(
    [
      {
        id: entry.credentialId,
        name: entry.displayName,
        credentialId: entry.credentialId,
        publicKeyAlgorithm: 'ES256 (FIDO2 / WebAuthn)',
        createdAt: entry.createdAt,
      },
    ],
    { prfSalt: salt }
  );

  if (!verified.prfFirstResult) {
    throw new PasskeyError(
      'prf_unsupported',
      'Questo lettore o browser non supporta lo sblocco automatico. Accedi inserendo la tua password.'
    );
  }

  const aesKey = await deriveAesKeyFromPrf(verified.prfFirstResult, salt);
  const iv = base64UrlToUint8Array(entry.ivB64);
  const ciphertext = base64UrlToUint8Array(entry.ciphertextB64);

  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      aesKey,
      toArrayBuffer(ciphertext)
    );
    const decoded = JSON.parse(new TextDecoder().decode(plainBuf)) as {
      email?: string;
      secret?: string;
    };
    if (!decoded.email || !decoded.secret) {
      throw new Error('Dati decifrati incompleti');
    }
    return {
      email: decoded.email,
      secret: decoded.secret,
      uid: entry.uid,
      credentialId: entry.credentialId,
    };
  } catch {
    clearDevicePasskeyQuickLogin(entry.uid, entry.credentialId);
    throw new PasskeyError(
      'verification_failed',
      'Le credenziali locali collegate a questa passkey non sono più valide (forse la password è cambiata). Accedi con la password attuale e riattiva l’accesso rapido 1-Tap.'
    );
  }
}
