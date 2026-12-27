import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import 'dotenv/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, '.data');
const APPS_FILE = path.join(DATA_DIR, 'big-apps.json');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const RECOVERY_BACKUP_FILE = path.join(DATA_DIR, 'recovery-backups.json');

const SESSION_SECRET: Buffer = process.env.BIG_SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.BIG_SESSION_SECRET).digest()
  : crypto.randomBytes(32);

interface StoredAdminClaim {
  salt: string;
  hash: string;
  claimedAt: string;
}

interface StoredEcosystemApp {
  clientId: string;
  name: string;
  description: string;
  homepageUrl: string;
  redirectUri: string;
  logoUrl?: string;
  iconType: 'search' | 'lens' | 'meteo' | 'chat' | 'kitt' | 'translate' | 'school' | 'custom';
  allowedScopes: Array<'openid' | 'profile' | 'email'>;
  createdAt: string;
  updatedAt: string;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readAppsFromDisk(): StoredEcosystemApp[] {
  ensureDataDir();
  if (!fs.existsSync(APPS_FILE)) return [];
  try {
    const raw = fs.readFileSync(APPS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredEcosystemApp[]) : [];
  } catch {
    return [];
  }
}

function writeAppsToDisk(apps: StoredEcosystemApp[]): void {
  ensureDataDir();
  fs.writeFileSync(APPS_FILE, JSON.stringify(apps, null, 2), 'utf8');
}

function readAdminClaim(): StoredAdminClaim | null {
  ensureDataDir();
  if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
  try {
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminClaim>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        claimedAt: typeof parsed.claimedAt === 'string' ? parsed.claimedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function getEnvPasscode(): string {
  return (process.env.BIG_ADMIN_PASSCODE || '').trim();
}

function hashPasscodeScrypt(passcode: string, saltHex: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(passcode, saltHex, 64, (err, derived) => {
      if (err) reject(err);
      else resolve(derived.toString('hex'));
    });
  });
}

async function verifyAdminPasscode(candidate: string): Promise<boolean> {
  const envPass = getEnvPasscode();
  if (envPass.length > 0) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }

  const claim = readAdminClaim();
  if (!claim) return false;
  const derivedHex = await hashPasscodeScrypt(candidate, claim.salt);
  const a = Buffer.from(derivedHex, 'hex');
  const b = Buffer.from(claim.hash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function issueAdminBearerToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + 8 * 60 * 60 * 1000;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = Buffer.from(JSON.stringify({ role: 'big-admin', exp: expiresAt, nonce })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyAdminBearerToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'big-admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match || !verifyAdminBearerToken(match[1])) {
    res.status(401).json({ error: 'Accesso amministratore richiesto o sessione scaduta.' });
    return;
  }
  next();
}

function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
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

const adminAuthAttempts = new Map<string, number[]>();
const ADMIN_AUTH_WINDOW_MS = 5 * 60 * 1000;
const ADMIN_AUTH_MAX_ATTEMPTS = 8;

function checkAdminAuthRateLimit(req: Request, res: Response): boolean {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = (adminAuthAttempts.get(ip) || []).filter(ts => now - ts < ADMIN_AUTH_WINDOW_MS);
  if (recent.length >= ADMIN_AUTH_MAX_ATTEMPTS) {
    const retrySeconds = Math.max(1, Math.ceil((ADMIN_AUTH_WINDOW_MS - (now - recent[0])) / 1000));
    res.setHeader('Retry-After', String(retrySeconds));
    res.status(429).json({
      error: 'Troppi tentativi di accesso amministratore. Attendi qualche minuto prima di riprovare.',
    });
    return false;
  }
  recent.push(now);
  adminAuthAttempts.set(ip, recent);
  return true;
}

function clearAdminAuthRateLimit(req: Request): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  adminAuthAttempts.delete(ip);
}

function isValidRedirectOrAppUri(rawUri: string): boolean {
  const trimmed = rawUri.trim();
  if (trimmed.length < 5 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    if (BLOCKED_URI_SCHEMES.has(proto)) return false;
    if (proto === 'http:') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    }
    if (proto === 'https:') return true;
    return /^[a-z][a-z0-9+.-]{1,31}:$/.test(proto) && trimmed.startsWith(`${parsed.protocol}//`);
  } catch {
    return false;
  }
}

function isValidLogoUrl(rawLogo: unknown): rawLogo is string {
  if (typeof rawLogo !== 'string' || rawLogo.length === 0) return false;
  if (rawLogo.length > 65536) return false;
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawLogo)) return true;
  return isValidHttpUrl(rawLogo);
}

function sanitizeClientId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_\-]/g, '')
    .slice(0, 64);
}

// --- Servizio recupero password con codice email reale (opzionale via Resend API) ---

interface StoredRecoveryBackup {
  ownerUid: string;
  iv: string;
  tag: string;
  ciphertext: string;
  updatedAt: string;
}

interface PendingEmailCode {
  codeHash: string;
  salt: string;
  expiresAt: number;
  attempts: number;
  createdAt: number;
}

const pendingRecoveryCodes = new Map<string, PendingEmailCode>();
const recoverySendAttempts = new Map<string, number[]>();
const RECOVERY_CODE_TTL_MS = 10 * 60 * 1000;
const RECOVERY_MAX_VERIFY_ATTEMPTS = 5;
const RECOVERY_SEND_WINDOW_MS = 15 * 60 * 1000;
const RECOVERY_MAX_SENDS = 4;

function isResendConfigured(): boolean {
  return Boolean(
    (process.env.RESEND_API_KEY || '').trim() && (process.env.RECOVERY_EMAIL_FROM || '').trim()
  );
}

function readRecoveryBackups(): Record<string, StoredRecoveryBackup> {
  ensureDataDir();
  if (!fs.existsSync(RECOVERY_BACKUP_FILE)) return {};
  try {
    const raw = fs.readFileSync(RECOVERY_BACKUP_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, StoredRecoveryBackup>) : {};
  } catch {
    return {};
  }
}

function writeRecoveryBackups(map: Record<string, StoredRecoveryBackup>): void {
  ensureDataDir();
  fs.writeFileSync(RECOVERY_BACKUP_FILE, JSON.stringify(map, null, 2), 'utf8');
}

function readFirebaseWebApiKey(): string {
  if (process.env.FIREBASE_WEB_API_KEY) return process.env.FIREBASE_WEB_API_KEY.trim();
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
  } catch {
    return '';
  }
}

async function verifyFirebaseIdTokenViaLookup(idToken: string): Promise<string | null> {
  const apiKey = readFirebaseWebApiKey();
  if (!apiKey || !idToken) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { users?: Array<{ localId?: string }> };
    const uid = data.users?.[0]?.localId;
    return typeof uid === 'string' && uid.length > 0 ? uid : null;
  } catch {
    return null;
  }
}

function encryptRecoveryBackup(
  ownerUid: string,
  payload: { authEmail: string; secret: string }
): StoredRecoveryBackup {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', SESSION_SECRET, iv);
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8');
  const ct = Buffer.concat([cipher.update(encoded), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ownerUid,
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    ciphertext: ct.toString('base64url'),
    updatedAt: new Date().toISOString(),
  };
}

function decryptRecoveryBackup(entry: StoredRecoveryBackup): { authEmail: string; secret: string } {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    SESSION_SECRET,
    Buffer.from(entry.iv, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(entry.tag, 'base64url'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(entry.ciphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
  const parsed = JSON.parse(plain) as { authEmail?: string; secret?: string };
  if (!parsed.authEmail || !parsed.secret) {
    throw new Error('Backup di recupero incompleto.');
  }
  return { authEmail: parsed.authEmail, secret: parsed.secret };
}

function isValidLookupId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^rl_[0-9a-f]{32}$/.test(raw);
}

function isValidEmailAddress(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.length >= 5 && trimmed.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function hashRecoveryCode(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}:big_email_code_v1`).digest('hex');
}

function checkRecoverySendRateLimit(key: string): boolean {
  const now = Date.now();
  const recent = (recoverySendAttempts.get(key) || []).filter(ts => now - ts < RECOVERY_SEND_WINDOW_MS);
  if (recent.length >= RECOVERY_MAX_SENDS) return false;
  recent.push(now);
  recoverySendAttempts.set(key, recent);
  return true;
}

async function sendRecoveryEmailViaResend(toEmail: string, code: string): Promise<void> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromAddr = (process.env.RECOVERY_EMAIL_FROM || '').trim();
  const safeCode = code.replace(/[^0-9]/g, '').slice(0, 6);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddr,
      to: [toEmail],
      subject: `Il tuo codice di recupero Big Account: ${safeCode}`,
      html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;background:#ffffff;color:#0f172a;">
        <h2 style="margin:0 0 12px;color:#062B63;">Eccomi! Ecco il tuo codice di recupero</h2>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#334155;">
          Hai chiesto di cambiare la password del tuo <strong>Big Account</strong>. Inserisci questo codice entro 10 minuti per sbloccare l’account e impostare una password nuova:
        </p>
        <div style="font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;padding:16px;border-radius:12px;background:#eef4ff;color:#0066FF;margin:0 0 16px;">
          ${safeCode}
        </div>
        <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;">
          Se non sei stato tu a richiederlo, ignora pure questa email: nessuno può entrare senza questo codice.
        </p>
      </div>`,
    }),
  });
  if (!res.ok) {
    throw new Error('Invio dell’email di recupero non riuscito.');
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '256kb' }));

  // Stato configurazione password admin (non rivela alcun segreto)
  app.get('/api/admin/status', (req: Request, res: Response) => {
    const configuredByEnv = getEnvPasscode().length > 0;
    const isClaimed = configuredByEnv || readAdminClaim() !== null;
    const authHeader = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    const authenticated = Boolean(match && verifyAdminBearerToken(match[1]));
    res.json({ configuredByEnv, isClaimed, authenticated });
  });

  // Configurazione iniziale una-tantum della password admin quando BIG_ADMIN_PASSCODE non è impostato
  app.post('/api/admin/claim', async (req: Request, res: Response) => {
    if (!checkAdminAuthRateLimit(req, res)) return;
    if (getEnvPasscode().length > 0 || readAdminClaim() !== null) {
      res.status(409).json({ error: 'La password amministratore è già stata configurata.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 8 || passcode.length > 128) {
      res.status(400).json({ error: 'Scegli una password amministratore di almeno 8 caratteri.' });
      return;
    }

    ensureDataDir();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = await hashPasscodeScrypt(passcode, salt);
    try {
      fs.writeFileSync(
        ADMIN_AUTH_FILE,
        JSON.stringify({ salt, hash, claimedAt: new Date().toISOString() }, null, 2),
        { encoding: 'utf8', flag: 'wx' }
      );
    } catch {
      res.status(409).json({ error: 'La password amministratore è già stata configurata.' });
      return;
    }
    clearAdminAuthRateLimit(req);
    const session = issueAdminBearerToken();
    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  // Login admin con password verificata solo lato server
  app.post('/api/admin/login', async (req: Request, res: Response) => {
    if (!checkAdminAuthRateLimit(req, res)) return;
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Inserisci la password amministratore.' });
      return;
    }

    const ok = await verifyAdminPasscode(passcode);
    if (!ok) {
      res.status(401).json({ error: 'Password amministratore non valida.' });
      return;
    }

    clearAdminAuthRateLimit(req);
    const session = issueAdminBearerToken();
    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  // Elenco completo delle piattaforme (protetto da token admin)
  app.get('/api/admin/apps', requireAdminAuth, (_req: Request, res: Response) => {
    res.json({ apps: readAppsFromDisk() });
  });

  // Crea o aggiorna una piattaforma dell'ecosistema (protetto da token admin)
  app.post('/api/admin/apps', requireAdminAuth, (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const clientId = sanitizeClientId(body?.clientId);
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 60) : '';
    const description =
      typeof body?.description === 'string' && body.description.trim().length > 0
        ? body.description.trim().slice(0, 200)
        : 'Piattaforma autonoma collegata a Big Account';
    const homepageUrl = typeof body?.homepageUrl === 'string' ? body.homepageUrl.trim().slice(0, 240) : '';
    const redirectUri = typeof body?.redirectUri === 'string' ? body.redirectUri.trim().slice(0, 300) : '';
    const logoUrl = isValidLogoUrl(body?.logoUrl) ? body.logoUrl : undefined;

    if (clientId.length < 2) {
      res.status(400).json({ error: 'Client ID non valido (minimo 2 caratteri alfanumerici o trattini).' });
      return;
    }
    if (!name) {
      res.status(400).json({ error: 'Inserisci il nome della piattaforma.' });
      return;
    }
    if (!isValidRedirectOrAppUri(redirectUri) || !isValidRedirectOrAppUri(homepageUrl || redirectUri)) {
      res.status(400).json({
        error: 'Inserisci un URL https:// valido (qualsiasi dominio) oppure un deep-link app Android (es. bigapp://callback).',
      });
      return;
    }

    const rawScopes = Array.isArray(body?.allowedScopes) ? body.allowedScopes : ['openid', 'profile'];
    const filteredScopes = Array.from(
      new Set(
        rawScopes.filter(
          (s): s is 'openid' | 'profile' | 'email' =>
            s === 'openid' || s === 'profile' || s === 'email'
        )
      )
    );
    if (!filteredScopes.includes('openid')) {
      filteredScopes.unshift('openid');
    }

    const allowedIcons = ['search', 'lens', 'meteo', 'chat', 'kitt', 'translate', 'school', 'custom'] as const;
    const iconType = allowedIcons.includes(body?.iconType as (typeof allowedIcons)[number])
      ? (body.iconType as StoredEcosystemApp['iconType'])
      : 'custom';

    const apps = readAppsFromDisk();
    const now = new Date().toISOString();
    const idx = apps.findIndex(a => a.clientId === clientId);

    const record: StoredEcosystemApp = {
      clientId,
      name,
      description,
      homepageUrl: homepageUrl || redirectUri,
      redirectUri,
      iconType,
      allowedScopes: filteredScopes.slice(0, 3),
      createdAt: idx >= 0 ? apps[idx].createdAt : now,
      updatedAt: now,
      ...(logoUrl ? { logoUrl } : {}),
    };

    if (idx >= 0) {
      apps[idx] = record;
    } else {
      apps.unshift(record);
    }

    writeAppsToDisk(apps);
    res.json({ app: record });
  });

  // Elimina una piattaforma registrata (protetto da token admin)
  app.delete('/api/admin/apps/:clientId', requireAdminAuth, (req: Request, res: Response) => {
    const clientId = sanitizeClientId(req.params.clientId);
    const apps = readAppsFromDisk();
    const next = apps.filter(a => a.clientId !== clientId);
    writeAppsToDisk(next);
    res.json({ deleted: next.length !== apps.length });
  });

  // Lookup pubblico non-PII per la schermata ufficiale "Accedi con Big Account" (?big_auth=authorize&client_id=...)
  app.get('/api/apps/:clientId', (req: Request, res: Response) => {
    const clientId = sanitizeClientId(req.params.clientId);
    if (!clientId) {
      res.status(400).json({ error: 'Client ID mancante.' });
      return;
    }
    const found = readAppsFromDisk().find(a => a.clientId === clientId);
    if (!found) {
      res.status(404).json({ error: 'Piattaforma non trovata.' });
      return;
    }
    res.json({ app: found });
  });

  // Stato servizio invio codice email per recupero password
  app.get('/api/recovery/status', (_req: Request, res: Response) => {
    res.json({ emailRecoveryAvailable: isResendConfigured() });
  });

  // Registra (cifrato lato server) il backup credenziali per lo sblocco via codice email
  app.post('/api/recovery/register-backup', async (req: Request, res: Response) => {
    if (!isResendConfigured()) {
      res.status(503).json({
        error: 'email_service_not_configured',
        message: 'Servizio email di recupero non ancora configurato su questo server.',
      });
      return;
    }
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    const verifiedUid = match ? await verifyFirebaseIdTokenViaLookup(match[1]) : null;
    if (!verifiedUid) {
      res.status(401).json({ error: 'Sessione Firebase richiesta per salvare il backup.' });
      return;
    }
    const { lookupId, authEmail, secret } = req.body as Record<string, unknown>;
    if (
      !isValidLookupId(lookupId) ||
      typeof authEmail !== 'string' ||
      !authEmail.trim() ||
      authEmail.length > 160 ||
      typeof secret !== 'string' ||
      secret.length < 6 ||
      secret.length > 200
    ) {
      res.status(400).json({ error: 'Dati di backup non validi.' });
      return;
    }
    const backups = readRecoveryBackups();
    if (backups[lookupId] && backups[lookupId].ownerUid && backups[lookupId].ownerUid !== verifiedUid) {
      res.status(403).json({ error: 'Non autorizzato ad aggiornare questo backup di recupero.' });
      return;
    }
    backups[lookupId] = encryptRecoveryBackup(verifiedUid, { authEmail: authEmail.trim(), secret });
    writeRecoveryBackups(backups);
    res.json({ ok: true });
  });

  // Genera e invia un codice monouso a 6 cifre alla email di recupero indicata
  app.post('/api/recovery/send-code', async (req: Request, res: Response) => {
    if (!isResendConfigured()) {
      res.status(503).json({
        error: 'email_service_not_configured',
        message: 'Servizio di invio codici via email non configurato su questo server.',
      });
      return;
    }
    const { email, lookupId } = req.body as Record<string, unknown>;
    if (!isValidEmailAddress(email) || !isValidLookupId(lookupId)) {
      res.status(400).json({ error: 'Inserisci un indirizzo email valido.' });
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRecoverySendRateLimit(`${ip}:${lookupId}`)) {
      res.status(429).json({
        error: 'Troppi codici richiesti. Aspetta qualche minuto prima di riprovare!',
      });
      return;
    }

    const backups = readRecoveryBackups();
    if (!backups[lookupId]) {
      res.status(404).json({
        error: 'email_backup_not_found',
        message:
          'Non ho ancora un codice di recupero mail pronto per questo account. Usa la Passkey o la Domanda di recupero!',
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const salt = crypto.randomBytes(16).toString('hex');
    pendingRecoveryCodes.set(lookupId, {
      codeHash: hashRecoveryCode(code, salt),
      salt,
      expiresAt: Date.now() + RECOVERY_CODE_TTL_MS,
      attempts: 0,
      createdAt: Date.now(),
    });

    try {
      await sendRecoveryEmailViaResend(email.trim(), code);
      res.json({ ok: true, expiresInSeconds: Math.floor(RECOVERY_CODE_TTL_MS / 1000) });
    } catch {
      pendingRecoveryCodes.delete(lookupId);
      res.status(502).json({
        error: 'Non riesco a inviare la mail in questo momento. Riprova tra poco o usa Passkey/Domanda!',
      });
    }
  });

  // Verifica il codice a 6 cifre monouso e restituisce il segreto di sblocco in memoria per cambiare password
  app.post('/api/recovery/verify-code', (req: Request, res: Response) => {
    const { lookupId, code } = req.body as Record<string, unknown>;
    if (!isValidLookupId(lookupId) || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
      res.status(400).json({ error: 'Inserisci il codice a 6 cifre che ti ho inviato.' });
      return;
    }

    const pending = pendingRecoveryCodes.get(lookupId);
    if (!pending) {
      res.status(400).json({ error: 'Nessun codice attivo: richiedine uno nuovo!' });
      return;
    }
    if (Date.now() > pending.expiresAt) {
      pendingRecoveryCodes.delete(lookupId);
      res.status(400).json({ error: 'Il codice è scaduto. Fatti inviare un codice nuovo!' });
      return;
    }
    if (pending.attempts >= RECOVERY_MAX_VERIFY_ATTEMPTS) {
      pendingRecoveryCodes.delete(lookupId);
      res.status(429).json({
        error: 'Troppi tentativi errati: per sicurezza ho annullato il codice. Richiedine uno nuovo.',
      });
      return;
    }

    pending.attempts += 1;
    const expected = Buffer.from(pending.codeHash, 'hex');
    const actual = Buffer.from(hashRecoveryCode(code.trim(), pending.salt), 'hex');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      res.status(401).json({
        error: `Codice non corretto. Ti restano ${Math.max(0, RECOVERY_MAX_VERIFY_ATTEMPTS - pending.attempts)} tentativi.`,
      });
      return;
    }

    pendingRecoveryCodes.delete(lookupId);
    const backups = readRecoveryBackups();
    const entry = backups[lookupId];
    if (!entry) {
      res.status(404).json({ error: 'Backup di recupero non disponibile per questo account.' });
      return;
    }

    try {
      const unlocked = decryptRecoveryBackup(entry);
      res.json({ ok: true, authEmail: unlocked.authEmail, secret: unlocked.secret });
    } catch {
      res.status(500).json({ error: 'Impossibile aprire il backup di recupero sul server.' });
    }
  });

  const httpServer = http.createServer(app);

  // Mount Vite middleware in sviluppo o servi dist/ in produzione
  if (process.env.NODE_ENV !== 'production') {
    const isCloudRunPreview = Boolean(
      process.env.K_SERVICE || process.env.APP_URL?.includes('run.app')
    );
    if (isCloudRunPreview && process.env.DISABLE_HMR === undefined) {
      process.env.DISABLE_HMR = 'true';
    }
    const hmrDisabled = process.env.DISABLE_HMR === 'true' || isCloudRunPreview;

    if (hmrDisabled) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript; charset=utf-8').send(`
export class ErrorOverlay extends HTMLElement {}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function updateStyle(id, css) {
  let el = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (!el) {
    el = document.createElement('style');
    el.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(el);
  }
  el.textContent = css;
}
export function removeStyle(id) {
  const el = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (el) el.remove();
}
export function injectQuery(url) {
  return url;
}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Big Account server in ascolto su http://0.0.0.0:${port}`);
  });
}

void startServer();
