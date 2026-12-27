import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  decryptWithEmailKey,
  deriveRecoveryLookupId,
  encryptWithEmailKey,
  generateRandomSaltB64,
  isBlindedAuthEmail,
  maskEmail,
  unwrapCredentialWithAnswers,
  wrapCredentialWithAnswers,
} from './cryptoVault';

export interface RecoveryVaultLookupResult {
  found: boolean;
  lookupId: string;
  firstName?: string;
  hasPasskey: boolean;
  questionsCount: number;
  questionTexts: string[];
  hasQuestionUnlock: boolean;
}

export interface RecoveryQuestionItem {
  questionText: string;
  answer: string;
}

/**
 * Aggiorna o crea il vault di recupero cifrato zero-knowledge (/recovery_vault/{lookupId})
 * senza mai esporre email, nome o password in chiaro su Firestore.
 */
export async function syncCloudRecoveryVault(params: {
  uid: string;
  realEmail: string;
  firstName: string;
  authEmail: string;
  currentPassword: string;
  hasPasskey: boolean;
  recoveryQuestions?: RecoveryQuestionItem[];
  preserveExistingQuestionsIfOmitted?: boolean;
}): Promise<string | null> {
  const cleanEmail = params.realEmail.trim();
  if (!cleanEmail || isBlindedAuthEmail(cleanEmail)) return null;
  const activeUser = auth.currentUser;
  if (!activeUser || activeUser.uid !== params.uid) return null;

  const lookupId = await deriveRecoveryLookupId(cleanEmail);
  const vaultRef = doc(db, 'recovery_vault', lookupId);

  let existingData: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(vaultRef);
    if (snap.exists() && snap.data().ownerId === params.uid) {
      existingData = snap.data();
    }
  } catch {
    existingData = null;
  }

  const hintSalt = generateRandomSaltB64(16);
  const hintEnc = await encryptWithEmailKey(cleanEmail, hintSalt, {
    firstName: params.firstName.trim().slice(0, 60) || 'Utente',
  });

  const payload: Record<string, unknown> = {
    lookupId,
    ownerId: params.uid,
    vaultVersion: 1,
    hintSalt,
    hintIv: hintEnc.iv,
    hintCiphertext: hintEnc.ciphertext,
    hasPasskey: Boolean(params.hasPasskey),
    questionsCount: 0,
    updatedAt: serverTimestamp(),
  };

  if (params.recoveryQuestions && params.recoveryQuestions.length > 0) {
    const cleanItems = params.recoveryQuestions
      .filter(q => q.questionText.trim().length >= 5 && q.answer.trim().length >= 2)
      .slice(0, 3);

    if (cleanItems.length > 0) {
      const metaEnc = await encryptWithEmailKey(
        cleanEmail,
        hintSalt,
        cleanItems.map(q => q.questionText.trim().slice(0, 160))
      );
      const wrap = await wrapCredentialWithAnswers(
        cleanEmail,
        cleanItems.map(q => q.answer),
        {
          authEmail: params.authEmail.trim(),
          secret: params.currentPassword,
        }
      );

      payload.questionsCount = cleanItems.length;
      payload.questionsMetaIv = metaEnc.iv;
      payload.questionsMetaCiphertext = metaEnc.ciphertext;
      payload.qWrapSalt = wrap.qWrapSalt;
      payload.qWrapIv = wrap.qWrapIv;
      payload.qWrapCiphertext = wrap.qWrapCiphertext;
    }
  } else if (
    params.preserveExistingQuestionsIfOmitted &&
    existingData &&
    typeof existingData.questionsMetaIv === 'string' &&
    typeof existingData.questionsMetaCiphertext === 'string' &&
    typeof existingData.qWrapSalt === 'string' &&
    typeof existingData.qWrapIv === 'string' &&
    typeof existingData.qWrapCiphertext === 'string' &&
    typeof existingData.hintSalt === 'string'
  ) {
    // Ri-cifriamo i metadati delle domande con il nuovo hintSalt per mantenere tutto coerente
    try {
      const oldQuestions = await decryptWithEmailKey<string[]>(
        cleanEmail,
        existingData.hintSalt,
        existingData.questionsMetaIv,
        existingData.questionsMetaCiphertext
      );
      const metaEnc = await encryptWithEmailKey(cleanEmail, hintSalt, oldQuestions);
      payload.questionsCount = Math.min(3, Math.max(0, Number(existingData.questionsCount || oldQuestions.length)));
      payload.questionsMetaIv = metaEnc.iv;
      payload.questionsMetaCiphertext = metaEnc.ciphertext;
      payload.qWrapSalt = existingData.qWrapSalt;
      payload.qWrapIv = existingData.qWrapIv;
      payload.qWrapCiphertext = existingData.qWrapCiphertext;
    } catch {
      // If undecryptable, drop stale question envelope safely
    }
  }

  await setDoc(vaultRef, payload);

  // Sincronizza in background anche il backup server-side per recupero via codice email (solo se il backend è attivo)
  void registerEmailRecoveryBackup({
    lookupId,
    authEmail: params.authEmail,
    secret: params.currentPassword,
  }).catch(() => undefined);

  return lookupId;
}

export async function deleteCloudRecoveryVaultForEmail(realEmail: string): Promise<void> {
  const cleanEmail = realEmail.trim();
  if (!cleanEmail || isBlindedAuthEmail(cleanEmail)) return;
  try {
    const lookupId = await deriveRecoveryLookupId(cleanEmail);
    await deleteDoc(doc(db, 'recovery_vault', lookupId));
  } catch {
    // Ignore if absent or unauthorized
  }
}

/**
 * Cerca un account tramite la sua email reale derivando l'ID irreversibile PBKDF2
 * e decifrando localmente solo il nome per il saluto e le domande di recupero (mai in chiaro su Firestore).
 */
export async function lookupBigAccountByEmail(
  realEmail: string
): Promise<RecoveryVaultLookupResult> {
  const cleanEmail = realEmail.trim();
  const lookupId = await deriveRecoveryLookupId(cleanEmail);

  try {
    const snap = await getDoc(doc(db, 'recovery_vault', lookupId));
    if (!snap.exists()) {
      return {
        found: false,
        lookupId,
        hasPasskey: false,
        questionsCount: 0,
        questionTexts: [],
        hasQuestionUnlock: false,
      };
    }

    const d = snap.data();
    let firstName: string | undefined;
    if (typeof d.hintSalt === 'string' && typeof d.hintIv === 'string' && typeof d.hintCiphertext === 'string') {
      try {
        const hint = await decryptWithEmailKey<{ firstName?: string }>(
          cleanEmail,
          d.hintSalt,
          d.hintIv,
          d.hintCiphertext
        );
        if (hint?.firstName) firstName = String(hint.firstName).slice(0, 60);
      } catch {
        // Leave undefined
      }
    }

    let questionTexts: string[] = [];
    if (
      typeof d.hintSalt === 'string' &&
      typeof d.questionsMetaIv === 'string' &&
      typeof d.questionsMetaCiphertext === 'string'
    ) {
      try {
        const qs = await decryptWithEmailKey<string[]>(
          cleanEmail,
          d.hintSalt,
          d.questionsMetaIv,
          d.questionsMetaCiphertext
        );
        if (Array.isArray(qs)) {
          questionTexts = qs.filter((q): q is string => typeof q === 'string' && q.length >= 5);
        }
      } catch {
        questionTexts = [];
      }
    }

    const hasQuestionUnlock = Boolean(
      questionTexts.length > 0 &&
        typeof d.qWrapSalt === 'string' &&
        typeof d.qWrapIv === 'string' &&
        typeof d.qWrapCiphertext === 'string'
    );

    return {
      found: true,
      lookupId,
      firstName,
      hasPasskey: Boolean(d.hasPasskey),
      questionsCount: Number(d.questionsCount || questionTexts.length || 0),
      questionTexts,
      hasQuestionUnlock,
    };
  } catch {
    return {
      found: false,
      lookupId,
      hasPasskey: false,
      questionsCount: 0,
      questionTexts: [],
      hasQuestionUnlock: false,
    };
  }
}

/**
 * Sblocca le credenziali dell'account verificando le risposte segrete alle domande di recupero.
 */
export async function unlockCredentialsWithRecoveryAnswers(
  realEmail: string,
  answers: string[]
): Promise<{ authEmail: string; secret: string; lookupId: string }> {
  const cleanEmail = realEmail.trim();
  const lookupId = await deriveRecoveryLookupId(cleanEmail);
  const snap = await getDoc(doc(db, 'recovery_vault', lookupId));
  if (!snap.exists()) {
    throw new Error('Non trovo un vault di recupero per questa email.');
  }
  const d = snap.data();
  if (
    typeof d.qWrapSalt !== 'string' ||
    typeof d.qWrapIv !== 'string' ||
    typeof d.qWrapCiphertext !== 'string'
  ) {
    throw new Error(
      'Le domande di recupero di questo account vanno risalvate dalle impostazioni prima di poterle usare per il reset.'
    );
  }

  try {
    const unlocked = await unwrapCredentialWithAnswers(
      cleanEmail,
      answers,
      d.qWrapSalt,
      d.qWrapIv,
      d.qWrapCiphertext
    );
    return { ...unlocked, lookupId };
  } catch {
    throw new Error('Ops, qualcuna delle risposte non torna! Riprova con attenzione.');
  }
}

/**
 * Cerca un account già usato su questo dispositivo usando l'email mascherata.
 */
export function findLocalGreetingByEmail(
  realEmail: string,
  localAccounts: Array<{ email: string; displayName: string }>
): string | undefined {
  const masked = maskEmail(realEmail).toLowerCase();
  const match = localAccounts.find(a => a.email.toLowerCase() === masked);
  if (!match?.displayName) return undefined;
  return match.displayName.split(/\s+/)[0] || undefined;
}

// --- Client API per recupero tramite codice email reale (server.ts + Resend) ---

function isStaticGitHubPages(): boolean {
  return (
    typeof window !== 'undefined' && window.location.hostname.toLowerCase().endsWith('.github.io')
  );
}

export async function checkEmailRecoveryCodeAvailable(): Promise<boolean> {
  if (isStaticGitHubPages()) return false;
  try {
    const res = await fetch('/api/recovery/status');
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return false;
    const data = (await res.json()) as { emailRecoveryAvailable?: boolean };
    return Boolean(data.emailRecoveryAvailable);
  } catch {
    return false;
  }
}

export async function registerEmailRecoveryBackup(params: {
  lookupId: string;
  authEmail: string;
  secret: string;
}): Promise<boolean> {
  if (isStaticGitHubPages()) return false;
  try {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    if (!idToken) return false;
    const res = await fetch('/api/recovery/register-backup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendEmailRecoveryCode(realEmail: string): Promise<{
  ok: true;
  lookupId: string;
  expiresInSeconds: number;
}> {
  if (isStaticGitHubPages()) {
    throw new Error(
      'Su questa versione statica (GitHub Pages) non ho un server email attivo per spedirti il codice. Scegli "Recupera con passkey" o "Recupera con Domanda": funzionano subito!'
    );
  }
  const lookupId = await deriveRecoveryLookupId(realEmail);
  const res = await fetch('/api/recovery/send-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: realEmail.trim(), lookupId }),
  });
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new Error(
      'Il servizio email di recupero non è attivo su questo host. Usa la Passkey o la Domanda di recupero!'
    );
  }
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    message?: string;
    expiresInSeconds?: number;
  };
  if (!res.ok || !data.ok) {
    if (data.error === 'email_service_not_configured') {
      throw new Error(
        'Non ho ancora il servizio email configurato su questo server (serve RESEND_API_KEY e RECOVERY_EMAIL_FROM). Intanto puoi sbloccare subito con la Passkey o la Domanda di recupero!'
      );
    }
    throw new Error(
      data.message || data.error || 'Non riesco a inviarti il codice via email in questo momento.'
    );
  }
  return {
    ok: true,
    lookupId,
    expiresInSeconds: Number(data.expiresInSeconds || 600),
  };
}

export async function verifyEmailRecoveryCode(
  realEmail: string,
  code: string
): Promise<{ authEmail: string; secret: string; lookupId: string }> {
  const lookupId = await deriveRecoveryLookupId(realEmail);
  const res = await fetch('/api/recovery/verify-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lookupId, code: code.trim() }),
  });
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new Error('Servizio di verifica email non disponibile.');
  }
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    authEmail?: string;
    secret?: string;
  };
  if (!res.ok || !data.ok || !data.authEmail || !data.secret) {
    throw new Error(data.error || 'Codice non valido o scaduto.');
  }
  return { authEmail: data.authEmail, secret: data.secret, lookupId };
}
