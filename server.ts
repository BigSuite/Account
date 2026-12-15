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
