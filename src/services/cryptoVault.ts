/**
 * Big Account — Zero-Knowledge Client-Side Encryption Vault (AES-GCM-256 + PBKDF2-SHA256)
 * Tutti i dati personali salvati su Firestore vengono cifrati sul dispositivo prima dell'invio,
 * così chiunque acceda al database o alla Console Firebase vede solo dati cifrati illeggibili.
 */

export interface EncryptedPiiPayload {
  firstName: string;
  lastName: string;
  email: string;
  birthDate: string;
  gender: string;
  avatarUrl?: string;
}

export interface EncryptedProfileEnvelope {
  vaultVersion: 1;
  iv: string;
  ciphertext: string;
  wrappedDek: string;
  wrapIv: string;
  keySalt: string;
  recoveryWrappedDek?: string;
  recoveryWrapIv?: string;
  recoverySalt?: string;
}

const ACTIVE_DEK_STORAGE_PREFIX = 'big_vault_active_dek_v1_';
const PBKDF2_ITERATIONS = 150000;

function toBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): Uint8Array {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toExactBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function generateRandomDek(): Uint8Array {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytes;
}

const BLINDED_AUTH_DOMAIN = 'vault.bigsuite.id';
const BLINDED_AUTH_PEPPER = 'big-account-blinded-auth-identifier-v1';

export function isBlindedAuthEmail(email?: string | null): boolean {
  if (!email) return false;
  return /^ba_[0-9a-f]{32}@vault\.bigsuite\.id$/i.test(email.trim());
}

/**
 * Deriva un identificativo deterministico e irreversibile (PBKDF2-SHA256) da usare su Firebase Authentication
 * al posto dell'email reale, così la Console Firebase non mostra mai gli indirizzi email degli utenti.
 */
export async function deriveBlindedAuthEmail(realEmail: string): Promise<string> {
  const normalized = realEmail.trim().toLowerCase();
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey(
    'raw',
    toExactBuffer(enc.encode(normalized)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toExactBuffer(enc.encode(BLINDED_AUTH_PEPPER)),
      iterations: 50000,
      hash: 'SHA-256',
    },
    material,
    128
  );
  const bytes = new Uint8Array(bits);
  const hex = Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
  return `ba_${hex}@${BLINDED_AUTH_DOMAIN}`;
}

export function maskEmail(email?: string | null): string {
  const clean = (email || '').trim();
  if (!clean || isBlindedAuthEmail(clean)) return 'Email privata cifrata';
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return 'Email privata';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (!domain) return 'Email privata';
  const maskedLocal =
    local.length <= 2
      ? `${local.charAt(0)}***`
      : `${local.charAt(0)}***${local.charAt(local.length - 1)}`;
  const dotIdx = domain.indexOf('.');
  const domainName = dotIdx > 0 ? domain.slice(0, dotIdx) : domain;
  const domainTld = dotIdx > 0 ? domain.slice(dotIdx) : '';
  const maskedDomain =
    domainName.length <= 2
      ? `${domainName.charAt(0)}***${domainTld}`
      : `${domainName.charAt(0)}***${domainTld}`;
  return `${maskedLocal}@${maskedDomain}`;
}

async function deriveKekFromSecret(secret: string, salt: Uint8Array, normalize = false): Promise<CryptoKey> {
  const effectiveSecret = normalize ? secret.trim().toLowerCase() : secret;
  const enc = new TextEncoder().encode(effectiveSecret);
  const material = await crypto.subtle.importKey('raw', toExactBuffer(enc), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toExactBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function importDekAsAesKey(dekBytes: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', toExactBuffer(dekBytes), { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function wrapDekWithSecret(
  dekBytes: Uint8Array,
  secret: string,
  normalizeSecret = false
): Promise<{ wrappedDek: string; wrapIv: string; keySalt: string }> {
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const kek = await deriveKekFromSecret(secret, salt, normalizeSecret);
  const wrapped = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toExactBuffer(iv) },
    kek,
    toExactBuffer(dekBytes)
  );

  return {
    wrappedDek: toBase64Url(wrapped),
    wrapIv: toBase64Url(iv),
    keySalt: toBase64Url(salt),
  };
}

export async function unwrapDekWithSecret(
  secret: string,
  wrappedDekB64: string,
  wrapIvB64: string,
  keySaltB64: string,
  normalizeSecret = false
): Promise<Uint8Array> {
  const salt = fromBase64Url(keySaltB64);
  const iv = fromBase64Url(wrapIvB64);
  const wrapped = fromBase64Url(wrappedDekB64);

  const kek = await deriveKekFromSecret(secret, salt, normalizeSecret);
  const rawDek = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toExactBuffer(iv) },
    kek,
    toExactBuffer(wrapped)
  );
  return new Uint8Array(rawDek);
}

export async function encryptProfileWithDek(
  dekBytes: Uint8Array,
  payload: EncryptedPiiPayload
): Promise<{ iv: string; ciphertext: string }> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const key = await importDekAsAesKey(dekBytes);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toExactBuffer(iv) },
    key,
    toExactBuffer(encoded)
  );
  return {
    iv: toBase64Url(iv),
    ciphertext: toBase64Url(ciphertext),
  };
}

export async function decryptProfileWithDek(
  dekBytes: Uint8Array,
  ivB64: string,
  ciphertextB64: string
): Promise<EncryptedPiiPayload> {
  const key = await importDekAsAesKey(dekBytes);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toExactBuffer(fromBase64Url(ivB64)) },
    key,
    toExactBuffer(fromBase64Url(ciphertextB64))
  );
  const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as Partial<EncryptedPiiPayload>;
  return {
    firstName: String(parsed.firstName || 'Utente'),
    lastName: String(parsed.lastName || 'Big'),
    email: String(parsed.email || ''),
    birthDate: String(parsed.birthDate || '2000-01-01'),
    gender: String(parsed.gender || 'Preferisco non specificare'),
    ...(typeof parsed.avatarUrl === 'string' && parsed.avatarUrl ? { avatarUrl: parsed.avatarUrl } : {}),
  };
}

export function cacheActiveDekForUser(uid: string, dekBytes: Uint8Array): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    localStorage.setItem(`${ACTIVE_DEK_STORAGE_PREFIX}${uid}`, toBase64Url(dekBytes));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedDekForUser(uid: string): Uint8Array | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = localStorage.getItem(`${ACTIVE_DEK_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const bytes = fromBase64Url(raw);
    return bytes.byteLength === 32 ? bytes : null;
  } catch {
    return null;
  }
}

export function clearCachedDekForUser(uid?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      localStorage.removeItem(`${ACTIVE_DEK_STORAGE_PREFIX}${uid}`);
      return;
    }
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(ACTIVE_DEK_STORAGE_PREFIX)) keys.push(k);
    }
    keys.forEach(k => localStorage.removeItem(k));
  } catch {
    // Ignore storage error
  }
}

// --- Zero-Knowledge Recovery Vault Helpers ---

const RECOVERY_LOOKUP_PEPPER = 'big-account-recovery-lookup-id-v1';
const RECOVERY_ANSWER_ITERATIONS = 210000;

/**
 * Deriva un ID deterministico irreversibile (distinto da quello usato su Firebase Auth)
 * per individuare il vault di recupero senza mai esporre l'email su Firestore.
 */
export async function deriveRecoveryLookupId(realEmail: string): Promise<string> {
  const normalized = realEmail.trim().toLowerCase();
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey(
    'raw',
    toExactBuffer(enc.encode(normalized)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toExactBuffer(enc.encode(RECOVERY_LOOKUP_PEPPER)),
      iterations: 60000,
      hash: 'SHA-256',
    },
    material,
    128
  );
  const bytes = new Uint8Array(bits);
  const hex = Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
  return `rl_${hex}`;
}

async function deriveEmailMetaKey(realEmail: string, salt: Uint8Array): Promise<CryptoKey> {
  const normalized = realEmail.trim().toLowerCase();
  const enc = new TextEncoder().encode(`big_meta_${normalized}`);
  const material = await crypto.subtle.importKey('raw', toExactBuffer(enc), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toExactBuffer(salt),
      iterations: 50000,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptWithEmailKey(
  realEmail: string,
  saltB64: string,
  payload: unknown
): Promise<{ iv: string; ciphertext: string }> {
  const salt = fromBase64Url(saltB64);
  const key = await deriveEmailMetaKey(realEmail, salt);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toExactBuffer(iv) },
    key,
    toExactBuffer(encoded)
  );
  return {
    iv: toBase64Url(iv),
    ciphertext: toBase64Url(ct),
  };
}

export async function decryptWithEmailKey<T>(
  realEmail: string,
  saltB64: string,
  ivB64: string,
  ciphertextB64: string
): Promise<T> {
  const salt = fromBase64Url(saltB64);
  const key = await deriveEmailMetaKey(realEmail, salt);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toExactBuffer(fromBase64Url(ivB64)) },
    key,
    toExactBuffer(fromBase64Url(ciphertextB64))
  );
  return JSON.parse(new TextDecoder().decode(plainBuf)) as T;
}

export function normalizeRecoveryAnswersKey(realEmail: string, answers: string[]): string {
  const normalizedEmail = realEmail.trim().toLowerCase();
  const normalizedAnswers = answers.map(a => a.trim().toLowerCase().replace(/\s+/g, ' '));
  return `${normalizedEmail}||${normalizedAnswers.join('||')}`;
}

export async function wrapCredentialWithAnswers(
  realEmail: string,
  answers: string[],
  credentialPayload: { authEmail: string; secret: string }
): Promise<{ qWrapSalt: string; qWrapIv: string; qWrapCiphertext: string }> {
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const combined = normalizeRecoveryAnswersKey(realEmail, answers);
  const material = await crypto.subtle.importKey(
    'raw',
    toExactBuffer(new TextEncoder().encode(combined)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toExactBuffer(salt),
      iterations: RECOVERY_ANSWER_ITERATIONS,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const encoded = new TextEncoder().encode(JSON.stringify(credentialPayload));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toExactBuffer(iv) },
    key,
    toExactBuffer(encoded)
  );
  return {
    qWrapSalt: toBase64Url(salt),
    qWrapIv: toBase64Url(iv),
    qWrapCiphertext: toBase64Url(ct),
  };
}

export async function unwrapCredentialWithAnswers(
  realEmail: string,
  answers: string[],
  qWrapSaltB64: string,
  qWrapIvB64: string,
  qWrapCiphertextB64: string
): Promise<{ authEmail: string; secret: string }> {
  const salt = fromBase64Url(qWrapSaltB64);
  const iv = fromBase64Url(qWrapIvB64);
  const combined = normalizeRecoveryAnswersKey(realEmail, answers);

  const material = await crypto.subtle.importKey(
    'raw',
    toExactBuffer(new TextEncoder().encode(combined)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toExactBuffer(salt),
      iterations: RECOVERY_ANSWER_ITERATIONS,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toExactBuffer(iv) },
    key,
    toExactBuffer(fromBase64Url(qWrapCiphertextB64))
  );
  const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as {
    authEmail?: string;
    secret?: string;
  };
  if (!parsed.authEmail || !parsed.secret) {
    throw new Error('Credenziali recuperate incomplete.');
  }
  return { authEmail: parsed.authEmail, secret: parsed.secret };
}

export function generateRandomSaltB64(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

