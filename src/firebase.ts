import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    experimentalForceLongPolling: true,
    ignoreUndefinedProperties: true,
  },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
auth.languageCode = 'it';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function isTransientFirestoreNetworkError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code || '').toLowerCase()
      : '';
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';

  if (
    code === 'deadline-exceeded' ||
    code === 'unavailable' ||
    code === 'cancelled' ||
    code === 'aborted'
  ) {
    return true;
  }

  return /exceeded the deadline|deadline[- ]exceeded|the client is offline|unavailable|network/i.test(
    message
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function handleSnapshotFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  // Evita eccezioni non gestite se la sessione si è appena chiusa o in caso di timeout temporaneo di rete
  if (!auth.currentUser) {
    return;
  }
  if (isTransientFirestoreNetworkError(error)) {
    const errInfo = buildFirestoreErrorInfo(error, operationType, path);
    console.warn('Firestore transient sync warning:', JSON.stringify(errInfo));
    return;
  }
  handleFirestoreError(error, operationType, path);
}

// Verifica connessione iniziale a Firestore secondo le linee guida SDK
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

const DEVICE_ID_STORAGE_KEY = 'big_device_unique_id_v1';

export function getOrCreateLocalDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_\-]{4,128}$/.test(existing)) {
      return existing;
    }
    const generated = `dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'dev_browser_local_fallback';
  }
}

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
    brands?: Array<{ brand: string; version: string }>;
  };
}

export function detectDeviceMetadata(): {
  deviceName: string;
  browser: string;
  operatingSystem: string;
  isMobile: boolean;
} {
  if (typeof navigator === 'undefined') {
    return {
      deviceName: 'Browser Web',
      browser: 'Browser Web',
      operatingSystem: 'Sistema',
      isMobile: false,
    };
  }

  const nav = navigator as NavigatorWithUAData;
  const ua = nav.userAgent || '';
  const uaDataPlatform = (nav.userAgentData?.platform || '').trim();
  const uaDataMobile = Boolean(nav.userAgentData?.mobile);
  const legacyPlatform = (nav.platform || '').trim();
  const touchPoints = nav.maxTouchPoints || 0;
  const isNarrowScreen = typeof window !== 'undefined' && Math.min(window.screen.width, window.screen.height) <= 920;

  let browser = 'Browser Web';
  if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/EdgA\/|EdgiOS\/|Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/CriOS\//i.test(ua) || (/Chrome\//i.test(ua) && !/Edg|OPR|SamsungBrowser/i.test(ua))) {
    const isBrave = Boolean((nav as Navigator & { brave?: unknown }).brave);
    browser = isBrave ? 'Brave' : 'Chrome';
  } else if (/FxiOS\/|Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) browser = 'Safari';

  // Priorità a Client Hints / piattaforma hardware reale per evitare che "Sito desktop" su Android venga mostrato come Windows/Linux PC
  let operatingSystem = 'Desktop';
  let isMobile = uaDataMobile || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  if (/Android/i.test(uaDataPlatform) || /Android/i.test(ua) || /Linux arm|Linux aarch64/i.test(legacyPlatform)) {
    operatingSystem = 'Android';
    isMobile = true;
  } else if (/iOS|iPhone|iPad|iPod/i.test(uaDataPlatform) || /iPhone|iPad|iPod/i.test(ua)) {
    operatingSystem = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
    isMobile = true;
  } else if (/Mac/i.test(legacyPlatform) && touchPoints > 1) {
    operatingSystem = 'iPadOS';
    isMobile = true;
  } else if (/Win/i.test(uaDataPlatform) || /Windows/i.test(ua) || /Win/i.test(legacyPlatform)) {
    operatingSystem = 'Windows';
  } else if (/macOS|Mac OS/i.test(uaDataPlatform) || /Macintosh|Mac OS X/i.test(ua)) {
    operatingSystem = 'macOS';
  } else if (/Chrome OS/i.test(uaDataPlatform) || /CrOS/i.test(ua)) {
    operatingSystem = 'ChromeOS';
  } else if (/Linux|X11/i.test(uaDataPlatform) || /Linux|X11/i.test(ua) || /Linux/i.test(legacyPlatform)) {
    // Su alcuni browser Android in modalità "Sito desktop" l'UA dichiara X11 Linux ma lo schermo touch rivela Android
    if (touchPoints >= 2 && isNarrowScreen) {
      operatingSystem = 'Android';
      isMobile = true;
    } else {
      operatingSystem = 'Linux';
    }
  }

  const deviceName = isMobile
    ? `${operatingSystem} · ${browser}`
    : `${operatingSystem} · ${browser}`;

  return { deviceName, browser, operatingSystem, isMobile };
}
