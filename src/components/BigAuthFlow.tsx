import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  HelpCircle,
  KeyRound,
  Mail,
  Plus,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { detectDeviceMetadata } from '../firebase';
import { DateInput } from './DateInput';
import {
  deriveRecoveryLookupId,
  isBlindedAuthEmail,
  maskEmail,
} from '../services/cryptoVault';
import {
  changeCloudPassword,
  createCloudPasskey,
  getDeviceBoundAccounts,
  mapFirebaseAuthError,
  RECOVERY_QUESTIONS_OPTIONS,
  registerBigAccountWithFirebase,
  signInBigAccountWithFirebase,
  signInWithPasskeyForRecovery,
  signInWithPasskeyToFirebase,
} from '../services/firebaseAccountSync';
import {
  createWebAuthnPasskey,
  enrollPasskeyQuickLoginWithPrf,
  getQuickLoginVaultEntries,
  PasskeyError,
  QuickLoginVaultEntry,
} from '../services/passkeyService';
import {
  findLocalGreetingByEmail,
  lookupBigAccountByEmail,
  RecoveryQuestionItem,
  RecoveryVaultLookupResult,
  sendEmailRecoveryCode,
  unlockCredentialsWithRecoveryAnswers,
  verifyEmailRecoveryCode,
} from '../services/recoveryVaultService';

export type BigAuthStep =
  | 'login_email'
  | 'login_password'
  | 'login_passkeys'
  | 'recovery_choose'
  | 'recovery_passkey'
  | 'recovery_questions'
  | 'recovery_email'
  | 'recovery_new_password'
  | 'recovery_done'
  | 'register_name'
  | 'register_email'
  | 'register_birth_gender'
  | 'register_password'
  | 'register_security_choice'
  | 'register_security_setup';

type RegisterSecurityChoice = 'recovery' | 'passkey' | 'both';

interface BigAuthFlowProps {
  initialStep?: BigAuthStep;
  onComplete: (message: string) => void;
  onRecoveryFlowChange?: (active: boolean) => void;
  onBackToMenu?: () => void;
  backToMenuLabel?: string;
  compact?: boolean;
}

const REGISTER_STEP_ORDER: BigAuthStep[] = [
  'register_name',
  'register_email',
  'register_birth_gender',
  'register_password',
  'register_security_choice',
  'register_security_setup',
];

function isValidEmailFormat(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function getPasswordStrength(pass: string) {
  let score = 0;
  if (pass.length >= 8) score++;
  if (pass.length >= 12) score++;
  if (/[A-Z]/.test(pass)) score++;
  if (/[0-9]/.test(pass)) score++;
  if (/[^A-Za-z0-9]/.test(pass)) score++;

  if (score <= 1) return { label: 'Debole', color: 'bg-red-400', width: 'w-1/4' };
  if (score <= 3) return { label: 'Media', color: 'bg-amber-400', width: 'w-2/4' };
  if (score <= 4) return { label: 'Buona', color: 'bg-blue-500', width: 'w-3/4' };
  return { label: 'Molto robusta', color: 'bg-emerald-500', width: 'w-full' };
}

export const BigAuthFlow: React.FC<BigAuthFlowProps> = ({
  initialStep = 'login_email',
  onComplete,
  onRecoveryFlowChange,
  onBackToMenu,
  backToMenuLabel = 'Torna al menù',
  compact = false,
}) => {
  const [step, setStep] = useState<BigAuthStep>(initialStep);
  const [direction, setDirection] = useState<1 | -1>(1);

  // Stato condiviso tra i passaggi
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Riconoscimento utente / lookup zero-knowledge
  const [lookupResult, setLookupResult] = useState<RecoveryVaultLookupResult | null>(null);
  const [recognizedName, setRecognizedName] = useState<string | undefined>(undefined);

  // Campi registrazione a blocchi
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [birthDate, setBirthDate] = useState('2002-05-15');
  const [isBirthDateValid, setIsBirthDateValid] = useState(true);
  const [gender, setGender] = useState('Preferisco non specificare');
  const [securityChoice, setSecurityChoice] = useState<RegisterSecurityChoice>('recovery');
  const [regQuestions, setRegQuestions] = useState<RecoveryQuestionItem[]>([
    { questionText: RECOVERY_QUESTIONS_OPTIONS[0], answer: '' },
  ]);
  const [passkeyDeviceName, setPasskeyDeviceName] = useState(() => detectDeviceMetadata().deviceName);

  // Stato recupero password (mantenuto SOLO in memoria React durante la sessione di reset)
  const [recoveryAnswers, setRecoveryAnswers] = useState<string[]>([]);
  const [recoveryEmailCode, setRecoveryEmailCode] = useState('');
  const [recoveryEmailSent, setRecoveryEmailSent] = useState(false);
  const [recoveryOldSecret, setRecoveryOldSecret] = useState<string | null>(null);
  const [recoverySavedAnswers, setRecoverySavedAnswers] = useState<string[] | undefined>(undefined);
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);

  // Passkey locali salvate sul dispositivo
  const [savedPasskeys, setSavedPasskeys] = useState<QuickLoginVaultEntry[]>(() =>
    getQuickLoginVaultEntries()
  );
  const [activePasskeyCredId, setActivePasskeyCredId] = useState<string | null>(null);

  // Feedback / errori
  const [error, setError] = useState('');
  const [isProviderDisabled, setIsProviderDisabled] = useState(false);
  const [isPasskeyIframeBlocked, setIsPasskeyIframeBlocked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setStep(initialStep);
    setError('');
    setIsProviderDisabled(false);
    setIsPasskeyIframeBlocked(false);
    setSavedPasskeys(getQuickLoginVaultEntries());
    setPasskeyDeviceName(detectDeviceMetadata().deviceName);
  }, [initialStep]);

  const goTo = (next: BigAuthStep, dir: 1 | -1 = 1) => {
    setDirection(dir);
    setError('');
    setIsProviderDisabled(false);
    setIsPasskeyIframeBlocked(false);
    setShowPassword(false);
    if (next === 'login_passkeys' || next === 'recovery_passkey') {
      setSavedPasskeys(getQuickLoginVaultEntries());
    }
    setStep(next);
  };

  const resetRecoverySecrets = () => {
    setRecoveryOldSecret(null);
    setRecoverySavedAnswers(undefined);
    setNewResetPassword('');
    setConfirmResetPassword('');
    setRecoveryEmailCode('');
    setRecoveryEmailSent(false);
    onRecoveryFlowChange?.(false);
  };

  const regStrength = useMemo(() => getPasswordStrength(password), [password]);
  const resetStrength = useMemo(() => getPasswordStrength(newResetPassword), [newResetPassword]);
  const registerStepIndex = REGISTER_STEP_ORDER.indexOf(step);

  const matchingPasskeysForEmail = useMemo(() => {
    if (!lookupResult?.lookupId) return [];
    const byLookup = savedPasskeys.filter(e => e.lookupId === lookupResult.lookupId);
    if (byLookup.length > 0) return byLookup;
    if (email.trim() && isValidEmailFormat(email)) {
      const masked = maskEmail(email).toLowerCase();
      return savedPasskeys.filter(e => e.email.toLowerCase() === masked);
    }
    return [];
  }, [savedPasskeys, lookupResult, email]);

  const displayNameForGreeting =
    recognizedName || lookupResult?.firstName || undefined;

  const ensureLookupForEmail = async (targetEmail: string): Promise<RecoveryVaultLookupResult> => {
    const clean = targetEmail.trim();
    const localName = findLocalGreetingByEmail(clean, getDeviceBoundAccounts());
    const result = await lookupBigAccountByEmail(clean);
    setLookupResult(result);
    setRecognizedName(result.firstName || localName);
    setRecoveryAnswers(new Array(Math.max(1, result.questionTexts.length)).fill(''));
    return result;
  };

  // --- LOGIN ---

  const handleEmailNext = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!isValidEmailFormat(cleanEmail)) {
      setError('Scrivi un indirizzo email valido, così capisco chi sei.');
      return;
    }
    setEmail(cleanEmail);
    setError('');
    setIsSubmitting(true);
    try {
      await ensureLookupForEmail(cleanEmail);
      setPassword('');
      goTo('login_password', 1);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Inserisci la tua password così ti faccio entrare.');
      return;
    }
    setError('');
    setIsProviderDisabled(false);
    setIsSubmitting(true);
    try {
      await signInBigAccountWithFirebase(email.trim(), password);
      const hi = displayNameForGreeting ? `Bentornato, ${displayNameForGreeting}!` : 'Bentornato nel tuo Big Account!';
      onComplete(hi);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setIsProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickPasskeySignIn = async (entry: QuickLoginVaultEntry) => {
    setError('');
    setIsProviderDisabled(false);
    setIsPasskeyIframeBlocked(false);
    setActivePasskeyCredId(entry.credentialId);
    setIsSubmitting(true);
    try {
      await signInWithPasskeyToFirebase({ credentialId: entry.credentialId });
      onComplete('Fatto! Accesso rapido con passkey completato.');
    } catch (err) {
      if (err instanceof PasskeyError && err.code === 'iframe_blocked') {
        setIsPasskeyIframeBlocked(true);
      }
      setSavedPasskeys(getQuickLoginVaultEntries());
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setIsProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setActivePasskeyCredId(null);
      setIsSubmitting(false);
    }
  };

  // --- RECUPERO PASSWORD ---

  const handleOpenRecoveryChoose = async () => {
    setError('');
    setRecoveryEmailSent(false);
    setRecoveryEmailCode('');
    if (isValidEmailFormat(email) && !lookupResult) {
      setIsSubmitting(true);
      try {
        await ensureLookupForEmail(email);
      } finally {
        setIsSubmitting(false);
      }
    }
    goTo('recovery_choose', 1);
  };

  const handleRecoverWithPasskey = async (entry: QuickLoginVaultEntry) => {
    setError('');
    setIsPasskeyIframeBlocked(false);
    setActivePasskeyCredId(entry.credentialId);
    setIsSubmitting(true);
    onRecoveryFlowChange?.(true);
    try {
      const unlocked = await signInWithPasskeyForRecovery({ credentialId: entry.credentialId });
      setRecoveryOldSecret(unlocked.secret);
      setRecoverySavedAnswers(undefined);
      setNewResetPassword('');
      setConfirmResetPassword('');
      goTo('recovery_new_password', 1);
    } catch (err) {
      onRecoveryFlowChange?.(false);
      if (err instanceof PasskeyError && err.code === 'iframe_blocked') {
        setIsPasskeyIframeBlocked(true);
      }
      setSavedPasskeys(getQuickLoginVaultEntries());
      setError(mapFirebaseAuthError(err).message);
    } finally {
      setActivePasskeyCredId(null);
      setIsSubmitting(false);
    }
  };

  const handleLookupQuestionsForRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!isValidEmailFormat(cleanEmail)) {
      setError('Scrivi prima l’email del tuo account, così vado a prendere le tue domande.');
      return;
    }
    setEmail(cleanEmail);
    setError('');
    setIsSubmitting(true);
    try {
      await ensureLookupForEmail(cleanEmail);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRecoverWithQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    const qCount = lookupResult?.questionTexts.length || 0;
    const answers = recoveryAnswers.slice(0, qCount).map(a => a.trim());
    if (answers.some(a => a.length < 2)) {
      setError('Rispondi a tutte le domande qui sopra prima di continuare.');
      return;
    }
    setError('');
    setIsSubmitting(true);
    onRecoveryFlowChange?.(true);
    try {
      const unlocked = await unlockCredentialsWithRecoveryAnswers(cleanEmail, answers);
      await signInBigAccountWithFirebase(unlocked.authEmail, unlocked.secret);
      setRecoveryOldSecret(unlocked.secret);
      setRecoverySavedAnswers(answers);
      setNewResetPassword('');
      setConfirmResetPassword('');
      goTo('recovery_new_password', 1);
    } catch (err) {
      onRecoveryFlowChange?.(false);
      setError(mapFirebaseAuthError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendRecoveryEmailCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!isValidEmailFormat(cleanEmail)) {
      setError('Scrivi un indirizzo email valido dove inviarti il codice.');
      return;
    }
    setEmail(cleanEmail);
    setError('');
    setIsSubmitting(true);
    try {
      await sendEmailRecoveryCode(cleanEmail);
      setRecoveryEmailSent(true);
      setRecoveryEmailCode('');
    } catch (err) {
      setRecoveryEmailSent(false);
      setError(err instanceof Error ? err.message : 'Non riesco a inviarti il codice in questo momento.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyRecoveryEmailCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = recoveryEmailCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setError('Inserisci il codice numerico di 6 cifre che ti ho mandato via email.');
      return;
    }
    setError('');
    setIsSubmitting(true);
    onRecoveryFlowChange?.(true);
    try {
      const unlocked = await verifyEmailRecoveryCode(email.trim(), code);
      await signInBigAccountWithFirebase(unlocked.authEmail, unlocked.secret);
      setRecoveryOldSecret(unlocked.secret);
      setRecoverySavedAnswers(undefined);
      setNewResetPassword('');
      setConfirmResetPassword('');
      goTo('recovery_new_password', 1);
    } catch (err) {
      onRecoveryFlowChange?.(false);
      setError(err instanceof Error ? err.message : 'Codice non valido o scaduto.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryOldSecret) {
      setError('Sessione di sblocco scaduta: ripeti il recupero per continuare.');
      return;
    }
    if (newResetPassword.length < 8) {
      setError('Dai, almeno 8 caratteri per la nuova password!');
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setError('Le due password non coincidono: ricontrolla un attimo.');
      return;
    }
    setError('');
    setIsSubmitting(true);
    try {
      await changeCloudPassword(recoveryOldSecret, newResetPassword, {
        realEmail: email.trim() || undefined,
        recoveryAnswers: recoverySavedAnswers,
      });
      setRecoveryOldSecret(null);
      setRecoverySavedAnswers(undefined);
      setNewResetPassword('');
      setConfirmResetPassword('');
      goTo('recovery_done', 1);
    } catch (err) {
      setError(mapFirebaseAuthError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinishRecoveryToDashboard = () => {
    resetRecoverySecrets();
    onComplete('Password aggiornata! Bentornato nella tua dashboard.');
  };

  // --- REGISTRAZIONE A BLOCCHI ---

  const handleAddRegQuestion = () => {
    if (regQuestions.length >= 3) return;
    const used = new Set(regQuestions.map(q => q.questionText));
    const nextQ =
      RECOVERY_QUESTIONS_OPTIONS.find(q => !used.has(q)) || RECOVERY_QUESTIONS_OPTIONS[0];
    setRegQuestions(prev => [...prev, { questionText: nextQ, answer: '' }]);
  };

  const handleRemoveRegQuestion = (idx: number) => {
    if (regQuestions.length <= 1) return;
    setRegQuestions(prev => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateRegQuestion = (idx: number, patch: Partial<RecoveryQuestionItem>) => {
    setRegQuestions(prev => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    const needsRecovery = securityChoice === 'recovery' || securityChoice === 'both';
    const needsPasskey = securityChoice === 'passkey' || securityChoice === 'both';

    const cleanQuestions = regQuestions
      .map(q => ({ questionText: q.questionText.trim(), answer: q.answer.trim() }))
      .filter(q => q.questionText.length >= 5);

    if (needsRecovery && (cleanQuestions.length === 0 || cleanQuestions.some(q => q.answer.length < 2))) {
      setError('Scrivi una risposta di almeno 2 caratteri per ogni domanda scelta.');
      return;
    }

    setError('');
    setIsProviderDisabled(false);
    setIsSubmitting(true);
    if (needsPasskey) {
      onRecoveryFlowChange?.(true);
    }
    try {
      const cleanEmail = email.trim();
      const cleanFirst = firstName.trim();
      const cleanLast = lastName.trim();
      const fullDisplayName = `${cleanFirst} ${cleanLast}`.trim();

      const credUser = await registerBigAccountWithFirebase({
        firstName: cleanFirst,
        lastName: cleanLast,
        email: cleanEmail,
        password,
        birthDate,
        gender,
        recoveryQuestions: needsRecovery ? cleanQuestions : undefined,
        willCreatePasskey: needsPasskey,
      });

      let passkeyCreated = false;
      if (needsPasskey) {
        try {
          const registered = await createWebAuthnPasskey({
            uid: credUser.uid,
            email: cleanEmail,
            displayName: fullDisplayName,
            existingPasskeys: [],
          });
          const savedCred = await createCloudPasskey(credUser.uid, {
            name: passkeyDeviceName.trim() || detectDeviceMetadata().deviceName || 'Questo dispositivo',
            credentialId: registered.credentialId,
            publicKeyAlgorithm: registered.publicKeyAlgorithm,
            publicKeySpki: registered.publicKeySpki,
            transports: registered.transports,
          });
          const lookupId = !isBlindedAuthEmail(cleanEmail)
            ? await deriveRecoveryLookupId(cleanEmail)
            : undefined;
          await enrollPasskeyQuickLoginWithPrf({
            uid: credUser.uid,
            email: credUser.email || cleanEmail,
            lookupId,
            displayName: fullDisplayName,
            passkey: savedCred,
            password,
            preComputedPrf:
              registered.prfFirstResult && registered.prfSalt
                ? { first: registered.prfFirstResult, salt: registered.prfSalt }
                : undefined,
          }).catch(() => undefined);
          passkeyCreated = true;
        } catch {
          passkeyCreated = false;
        }
      }

      onRecoveryFlowChange?.(false);
      if (needsPasskey && !passkeyCreated) {
        onComplete(
          needsRecovery
            ? `Benvenuto, ${cleanFirst}! Ho creato il tuo account con la domanda di recupero. Potrai aggiungere la passkey quando vuoi.`
            : `Benvenuto, ${cleanFirst}! Ho creato l’account: completa ora la passkey o la domanda di sicurezza.`
        );
      } else {
        onComplete(`Benvenuto nel mondo Big, ${cleanFirst}! Il tuo account è pronto e protetto.`);
      }
    } catch (err) {
      onRecoveryFlowChange?.(false);
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setIsProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderErrorBox = () =>
    error ? (
      <div className="p-3 bg-red-500/12 border border-red-500/25 rounded-xl text-xs text-[#C7353F] dark:text-red-300 space-y-1.5">
        <div className="flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{error}</span>
        </div>
        {isPasskeyIframeBlocked && typeof window !== 'undefined' && (
          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold underline text-[#0066FF] dark:text-[#7EB2FF] pl-6"
          >
            <span>Apri Big Account in una nuova scheda</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {isProviderDisabled && (
          <p className="text-[11px] leading-relaxed text-slate-700 dark:text-red-200/90 pl-6">
            Attiva <strong>Email/Password</strong> in Firebase Console → Authentication → Sign-in method.
          </p>
        )}
      </div>
    ) : null;

  const renderPasskeyList = (
    entries: QuickLoginVaultEntry[],
    onSelect: (entry: QuickLoginVaultEntry) => void,
    actionLabel: string
  ) => (
    <div className="space-y-2.5">
      {entries.map(entry => {
        const isBusy = activePasskeyCredId === entry.credentialId;
        return (
          <button
            key={entry.credentialId}
            type="button"
            disabled={isSubmitting}
            onClick={() => onSelect(entry)}
            className="w-full p-3.5 rounded-2xl big-tile-glass hover:border-[#0066FF]/45 dark:hover:border-[#7EB2FF]/45 text-left transition-all active:scale-[0.99] disabled:opacity-60 space-y-2"
          >
            <div className="pb-2 border-b border-slate-900/[0.07] dark:border-white/[0.08]">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {entry.displayName || 'Big Account'}
              </p>
              <p className="text-xs text-slate-600 dark:text-[#A8B3C5] truncate">
                {maskEmail(entry.email)}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#0066FF]/12 text-[#0066FF] dark:text-[#7EB2FF] flex items-center justify-center shrink-0">
                  <Fingerprint className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] truncate">
                    {entry.passkeyName || 'Passkey su questo dispositivo'}
                  </p>
                  <p className="text-[11px] text-[#0066FF] dark:text-[#7EB2FF]">
                    {isBusy ? 'Controllo impronta o volto...' : actionLabel}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
            </div>
          </button>
        );
      })}
    </div>
  );

  const slideVariants = {
    enter: (dir: number) => ({ opacity: 0, x: dir * 24 }),
    center: { opacity: 1, x: 0 },
    exit: (dir: number) => ({ opacity: 0, x: dir * -24 }),
  };

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* Barra progresso compatta per i passaggi di registrazione */}
      {registerStepIndex >= 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-[#A8B3C5]">
            <span>
              Passaggio {registerStepIndex + 1} di {REGISTER_STEP_ORDER.length}
            </span>
            <span>Creazione Big Account</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-[#0066FF]"
              initial={false}
              animate={{
                width: `${((registerStepIndex + 1) / REGISTER_STEP_ORDER.length) * 100}%`,
              }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>
      )}

      <AnimatePresence mode="wait" custom={direction}>
        <motion.div
          key={step}
          custom={direction}
          variants={slideVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* ================= LOGIN STEP 1: EMAIL ================= */}
          {step === 'login_email' && (
            <form onSubmit={handleEmailNext} className="space-y-4">
              {onBackToMenu && (
                <button
                  type="button"
                  onClick={onBackToMenu}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{backToMenuLabel}</span>
                </button>
              )}

              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                  Ciao! Chi è?
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Scrivimi la tua email: ti riconosco al volo e passiamo subito alla password.
                </p>
              </div>

              <div>
                <label
                  htmlFor="big-flow-login-email"
                  className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1.5"
                >
                  La tua email
                </label>
                <input
                  id="big-flow-login-email"
                  type="email"
                  autoFocus
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="nome@esempio.it"
                  className="w-full px-3.5 py-3 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                />
              </div>

              {renderErrorBox()}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <span>{isSubmitting ? 'Ti cerco...' : 'Avanti'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#A8B3C5]">
                <span className="flex-1 border-t border-slate-900/10 dark:border-white/10" />
                <span>oppure</span>
                <span className="flex-1 border-t border-slate-900/10 dark:border-white/10" />
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => goTo('login_passkeys', 1)}
                className="w-full min-h-[44px] bg-slate-900/[0.05] hover:bg-slate-900/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-slate-900/10 dark:border-white/10 text-slate-900 dark:text-white font-semibold rounded-xl text-xs flex items-center justify-between px-4 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Fingerprint className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
                  <span>Accedi con passkey</span>
                </span>
                <ArrowRight className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5]" />
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => goTo('register_name', 1)}
                  className="text-xs font-medium text-slate-600 dark:text-[#A8B3C5] hover:text-[#0066FF] dark:hover:text-[#7EB2FF]"
                >
                  Prima volta qui? <span className="font-semibold underline">Crea un Big Account</span>
                </button>
              </div>
            </form>
          )}

          {/* ================= LOGIN STEP 2: PASSWORD ================= */}
          {step === 'login_password' && (
            <form onSubmit={handlePasswordSignIn} className="space-y-4">
              {/* Pillola account riconosciuto */}
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-slate-900/[0.05] dark:bg-white/[0.07] border border-slate-900/10 dark:border-white/10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[#0066FF] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {(displayNameForGreeting || email || 'B').charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    {displayNameForGreeting && (
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {displayNameForGreeting}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5] truncate">
                      {email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => goTo('login_email', -1)}
                  className="text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline px-2 shrink-0"
                >
                  Cambia
                </button>
              </div>

              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                  {displayNameForGreeting
                    ? `Bentornato, ${displayNameForGreeting}!`
                    : 'Bentornato!'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  {displayNameForGreeting
                    ? 'Che bello rivederti! Dammi la tua password e ti apro subito la dashboard.'
                    : 'Per sicurezza scrivimi la tua password così ti apro subito la porta.'}
                </p>
              </div>

              <div>
                <label
                  htmlFor="big-flow-login-password"
                  className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="big-flow-login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoFocus
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="La tua password"
                    className="w-full px-3.5 py-3 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(p => !p)}
                    className="absolute right-3 top-3 text-slate-500 dark:text-[#A8B3C5]"
                    aria-label="Mostra o nascondi password"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {renderErrorBox()}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm transition-colors disabled:opacity-50"
              >
                {isSubmitting ? 'Ti sto facendo entrare...' : 'Accedi'}
              </button>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => goTo('login_passkeys', 1)}
                  className="w-full min-h-[44px] bg-slate-900/[0.05] hover:bg-slate-900/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-slate-900/10 dark:border-white/10 text-slate-900 dark:text-white font-semibold rounded-xl text-xs flex items-center justify-between px-4 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Fingerprint className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
                    <span>Accedi con passkey</span>
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5]" />
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleOpenRecoveryChoose}
                    className="min-h-[38px] px-3 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
                  >
                    Password dimenticata?
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* ================= LOGIN PASSKEYS ================= */}
          {step === 'login_passkeys' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => goTo(isValidEmailFormat(email) ? 'login_password' : 'login_email', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Passkey salvate su questo dispositivo:
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Tocca la tua qui sotto, conferma con impronta, volto o PIN e ti porto subito dentro.
                </p>
              </div>

              {savedPasskeys.length === 0 ? (
                <div className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 text-center space-y-2.5">
                  <Fingerprint className="w-7 h-7 text-slate-400 dark:text-[#9AA5B7] mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-white">
                    Non vedo ancora passkey salvate qui
                  </p>
                  <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                    Entra prima con email e password: poi dalle impostazioni puoi crearne una e la prossima volta entri con un tocco.
                  </p>
                  <button
                    type="button"
                    onClick={() => goTo('login_email', -1)}
                    className="w-full min-h-[42px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-xs transition-colors"
                  >
                    Accedi con email e password
                  </button>
                </div>
              ) : (
                renderPasskeyList(savedPasskeys, handleQuickPasskeySignIn, 'Tocca per accedere')
              )}

              {renderErrorBox()}
            </div>
          )}

          {/* ================= RECUPERO: SCELTA METODO ================= */}
          {step === 'recovery_choose' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => goTo(isValidEmailFormat(email) ? 'login_password' : 'login_email', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Password dimenticata?
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Tranquillo, succede a tutti! Dimmi come preferisci dimostrarmi che sei davvero tu, poi ne impostiamo subito una nuova.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => goTo('recovery_passkey', 1)}
                  className="w-full p-3.5 rounded-2xl big-tile-glass hover:border-[#0066FF]/45 dark:hover:border-[#7EB2FF]/45 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0066FF]/12 text-[#0066FF] dark:text-[#7EB2FF] flex items-center justify-center shrink-0">
                      <Fingerprint className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Recupera con passkey
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                        Sblocca con impronta, volto o PIN di questo dispositivo.
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => goTo('recovery_questions', 1)}
                  className="w-full p-3.5 rounded-2xl big-tile-glass hover:border-[#0066FF]/45 dark:hover:border-[#7EB2FF]/45 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0066FF]/12 text-[#0066FF] dark:text-[#7EB2FF] flex items-center justify-center shrink-0">
                      <HelpCircle className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Recupera con Domanda
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                        Rispondi alla tua domanda segreta preimpostata.
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRecoveryEmailSent(false);
                    setRecoveryEmailCode('');
                    goTo('recovery_email', 1);
                  }}
                  className="w-full p-3.5 rounded-2xl big-tile-glass hover:border-[#0066FF]/45 dark:hover:border-[#7EB2FF]/45 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0066FF]/12 text-[#0066FF] dark:text-[#7EB2FF] flex items-center justify-center shrink-0">
                      <Mail className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Recupera con Mail
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                        Ti spedisco un codice di 6 cifre sulla tua email.
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                </button>
              </div>
            </div>
          )}

          {/* ================= RECUPERO: PASSKEY ================= */}
          {step === 'recovery_passkey' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => goTo('recovery_choose', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Scegli un altro modo</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Recupera con passkey
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Tocca la passkey salvata su questo dispositivo: appena mi dai il via libera ti porto subito a cambiare password.
                </p>
              </div>

              {(matchingPasskeysForEmail.length > 0 ? matchingPasskeysForEmail : savedPasskeys).length === 0 ? (
                <div className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 text-center space-y-2.5">
                  <Fingerprint className="w-7 h-7 text-slate-400 dark:text-[#9AA5B7] mx-auto" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-white">
                    Nessuna passkey trovata qui
                  </p>
                  <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                    Su questo dispositivo non ho passkey pronte per lo sblocco. Prova con la tua Domanda di recupero o via Mail!
                  </p>
                  <button
                    type="button"
                    onClick={() => goTo('recovery_questions', 1)}
                    className="w-full min-h-[42px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-xs"
                  >
                    Prova con la Domanda
                  </button>
                </div>
              ) : (
                renderPasskeyList(
                  matchingPasskeysForEmail.length > 0 ? matchingPasskeysForEmail : savedPasskeys,
                  handleRecoverWithPasskey,
                  'Tocca per sbloccare e cambiare password'
                )
              )}

              {renderErrorBox()}
            </div>
          )}

          {/* ================= RECUPERO: DOMANDA ================= */}
          {step === 'recovery_questions' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => goTo('recovery_choose', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Scegli un altro modo</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Recupera con Domanda
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Dimmi la risposta che avevi scelto per me: se coincide ti faccio cambiare password al volo.
                </p>
              </div>

              {!lookupResult || !isValidEmailFormat(email) ? (
                <form onSubmit={handleLookupQuestionsForRecovery} className="space-y-3">
                  <div>
                    <label
                      htmlFor="recovery-q-email"
                      className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                    >
                      La tua email
                    </label>
                    <input
                      id="recovery-q-email"
                      type="email"
                      required
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="nome@esempio.it"
                      className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                    />
                  </div>
                  {renderErrorBox()}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[44px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm disabled:opacity-50"
                  >
                    {isSubmitting ? 'Cerco le tue domande...' : 'Mostra le mie domande'}
                  </button>
                </form>
              ) : !lookupResult.hasQuestionUnlock || lookupResult.questionTexts.length === 0 ? (
                <div className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 space-y-2.5 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Non trovo domande pronte per lo sblocco
                  </p>
                  <p className="text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                    Per questa email ({maskEmail(email)}) non ho ancora domande abilitate al reset della password. Se avevi configurato una domanda prima di questo aggiornamento, rientra con la passkey (o con la vecchia password) e risalvala una volta nelle impostazioni!
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => goTo('recovery_passkey', 1)}
                      className="flex-1 min-h-[40px] rounded-xl bg-[#0066FF] text-white font-semibold text-xs"
                    >
                      Usa Passkey
                    </button>
                    <button
                      type="button"
                      onClick={() => goTo('recovery_email', 1)}
                      className="flex-1 min-h-[40px] rounded-xl bg-slate-900/[0.07] dark:bg-white/[0.1] text-slate-900 dark:text-white font-semibold text-xs"
                    >
                      Usa Mail
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleRecoverWithQuestions} className="space-y-3.5">
                  {lookupResult.questionTexts.map((qText, idx) => (
                    <div key={idx} className="space-y-1">
                      <label
                        htmlFor={`recovery-answer-${idx}`}
                        className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2]"
                      >
                        {qText}
                      </label>
                      <input
                        id={`recovery-answer-${idx}`}
                        type="text"
                        required
                        autoComplete="off"
                        value={recoveryAnswers[idx] || ''}
                        onChange={e =>
                          setRecoveryAnswers(prev => {
                            const next = [...prev];
                            next[idx] = e.target.value;
                            return next;
                          })
                        }
                        placeholder="Scrivi la tua risposta"
                        className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                      />
                    </div>
                  ))}

                  {renderErrorBox()}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm transition-colors disabled:opacity-50"
                  >
                    {isSubmitting ? 'Controllo le risposte...' : 'Verifica e cambia password'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* ================= RECUPERO: EMAIL ================= */}
          {step === 'recovery_email' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => goTo('recovery_choose', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Scegli un altro modo</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Recupera con Mail
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  {recoveryEmailSent
                    ? `Ti ho mandato un codice di 6 cifre a ${maskEmail(email)}. Controlla anche nello spam se non lo vedi subito!`
                    : 'Ti spedisco un codice usa e getta alla tua email di recupero. Appena lo inserisci cambiamo la password.'}
                </p>
              </div>

              {!recoveryEmailSent ? (
                <form onSubmit={handleSendRecoveryEmailCode} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="recovery-mail-input"
                      className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                    >
                      La tua email di recupero
                    </label>
                    <input
                      id="recovery-mail-input"
                      type="email"
                      required
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="nome@esempio.it"
                      className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                    />
                  </div>

                  {renderErrorBox()}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Mail className="w-4 h-4" />
                    <span>{isSubmitting ? 'Spedisco il codice...' : 'Inviami il codice'}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyRecoveryEmailCode} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="recovery-code-input"
                      className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                    >
                      Codice a 6 cifre
                    </label>
                    <input
                      id="recovery-code-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      autoFocus
                      required
                      value={recoveryEmailCode}
                      onChange={e => setRecoveryEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full px-3.5 py-3 text-center text-lg font-mono tracking-[0.35em] bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                    />
                  </div>

                  {renderErrorBox()}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm disabled:opacity-50"
                  >
                    {isSubmitting ? 'Controllo il codice...' : 'Conferma codice'}
                  </button>

                  <div className="text-center">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setRecoveryEmailSent(false)}
                      className="text-xs font-medium text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
                    >
                      Non arrivato? Mandamelo di nuovo
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ================= RECUPERO: NUOVA PASSWORD ================= */}
          {step === 'recovery_new_password' && (
            <form onSubmit={handleSubmitNewPassword} className="space-y-4">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
                <KeyRound className="w-5 h-5" />
              </div>

              <div className="space-y-1">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Ottimo, sei di nuovo dentro!
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Scegli una nuova password bella robusta. Appena la salviamo ci salutiamo e ti porto in dashboard.
                </p>
              </div>

              <div>
                <label
                  htmlFor="recovery-new-pass"
                  className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                >
                  Nuova password
                </label>
                <div className="relative">
                  <input
                    id="recovery-new-pass"
                    type={showResetPassword ? 'text' : 'password'}
                    autoFocus
                    autoComplete="new-password"
                    required
                    value={newResetPassword}
                    onChange={e => setNewResetPassword(e.target.value)}
                    placeholder="Almeno 8 caratteri"
                    className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword(p => !p)}
                    className="absolute right-3 top-2.5 text-slate-500 dark:text-[#A8B3C5]"
                    aria-label="Mostra o nascondi password"
                  >
                    {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {newResetPassword && (
                  <div className="mt-1.5 space-y-1">
                    <div className="h-1.5 w-full bg-slate-900/10 dark:bg-white/10 rounded-full overflow-hidden">
                      <div className={`h-full ${resetStrength.color} ${resetStrength.width} transition-all duration-300`} />
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                      Forza: <span className="font-semibold text-slate-900 dark:text-white">{resetStrength.label}</span>
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="recovery-confirm-pass"
                  className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                >
                  Ripeti la nuova password
                </label>
                <input
                  id="recovery-confirm-pass"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmResetPassword}
                  onChange={e => setConfirmResetPassword(e.target.value)}
                  placeholder="Scrivila di nuovo per sicurezza"
                  className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                />
              </div>

              {renderErrorBox()}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm disabled:opacity-50"
              >
                {isSubmitting ? 'Aggiorno la password...' : 'Salva nuova password'}
              </button>
            </form>
          )}

          {/* ================= RECUPERO: FATTO! ================= */}
          {step === 'recovery_done' && (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>

              <div className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Password aggiornata!
                </h2>
                <p className="text-sm text-slate-700 dark:text-[#DCE4F2] leading-relaxed">
                  Missione compiuta! Un consiglio da amico: questa volta magari segnala da qualche parte sicura (o in un gestore di password), così la prossima volta ci facciamo un salto solo per salutarci.
                </p>
                <p className="text-[11px] text-slate-500 dark:text-[#9AA5B7]">
                  Se avevi l’accesso rapido con passkey su questo dispositivo, puoi riattivarlo in un attimo da Sicurezza e Passkey.
                </p>
              </div>

              <button
                type="button"
                onClick={handleFinishRecoveryToDashboard}
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>Vai alla dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ================= REGISTRAZIONE 1/6: NOME E COGNOME ================= */}
          {step === 'register_name' && (
            <form
              onSubmit={e => {
                e.preventDefault();
                if (!firstName.trim() || !lastName.trim()) {
                  setError('Scrivimi sia il nome che il cognome così facciamo le presentazioni come si deve.');
                  return;
                }
                goTo('register_email', 1);
              }}
              className="space-y-4"
            >
              <button
                type="button"
                onClick={() => (onBackToMenu ? onBackToMenu() : goTo('login_email', -1))}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{onBackToMenu ? backToMenuLabel : 'Torna all’accesso'}</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                  Piacere di conoscerti! Come ti chiami?
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Così so come salutarti quando passi di qui e smetto di chiamarti «ehi tu». Lo tengo al sicuro e cifrato.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="reg-first-name"
                    className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                  >
                    Nome
                  </label>
                  <input
                    id="reg-first-name"
                    type="text"
                    autoFocus
                    autoComplete="given-name"
                    required
                    value={firstName}
                    onChange={e => setFirstName(e.target.value)}
                    placeholder="Mario"
                    className="w-full px-3.5 py-3 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reg-last-name"
                    className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                  >
                    Cognome
                  </label>
                  <input
                    id="reg-last-name"
                    type="text"
                    autoComplete="family-name"
                    required
                    value={lastName}
                    onChange={e => setLastName(e.target.value)}
                    placeholder="Rossi"
                    className="w-full px-3.5 py-3 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                  />
                </div>
              </div>

              {renderErrorBox()}

              <button
                type="submit"
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <span>Avanti</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* ================= REGISTRAZIONE 2/6: EMAIL ================= */}
          {step === 'register_email' && (
            <form
              onSubmit={e => {
                e.preventDefault();
                if (!isValidEmailFormat(email)) {
                  setError('Controlla l’email: sembra mancare qualcosa.');
                  return;
                }
                setEmail(email.trim());
                goTo('register_birth_gender', 1);
              }}
              className="space-y-4"
            >
              <button
                type="button"
                onClick={() => goTo('register_name', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                  Qual è la tua email, {firstName.trim() || 'amico'}?
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Mi serve per riconoscerti e darti una mano se un giorno ti dimentichi la password. Resta chiusa a chiave: niente newsletter o spam alle tre di notte, promesso!
                </p>
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                >
                  Email personale
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoFocus
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="nome@esempio.it"
                  className="w-full px-3.5 py-3 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                />
                <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5] mt-1.5 flex items-center gap-1">
                  <Shield className="w-3 h-3 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                  <span>Non la mostro mai in giro e non la condivido con le altre app senza permesso.</span>
                </p>
              </div>

              {renderErrorBox()}

              <button
                type="submit"
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <span>Avanti</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* ================= REGISTRAZIONE 3/6: DATA DI NASCITA E GENERE ================= */}
          {step === 'register_birth_gender' && (
            <form
              onSubmit={e => {
                e.preventDefault();
                if (!isBirthDateValid || !birthDate) {
                  setError('Controlla la data di nascita: devi avere almeno 14 anni compiuti.');
                  return;
                }
                goTo('register_password', 1);
              }}
              className="space-y-4"
            >
              <button
                type="button"
                onClick={() => goTo('register_email', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                  Quando compi gli anni?
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  La data mi serve per verificare che tu abbia almeno 14 anni (e per sapere quando soffi sulle candeline). Il genere è del tutto facoltativo.
                </p>
              </div>

              <DateInput
                value={birthDate}
                minAge={14}
                onChange={(iso, valid) => {
                  setBirthDate(iso);
                  setIsBirthDateValid(valid);
                }}
              />

              <div>
                <label
                  htmlFor="reg-gender"
                  className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                >
                  Genere (facoltativo)
                </label>
                <select
                  id="reg-gender"
                  value={gender}
                  onChange={e => setGender(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-[#192338] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                >
                  <option value="Preferisco non specificare">Preferisco non specificare</option>
                  <option value="Femminile">Femminile</option>
                  <option value="Maschile">Maschile</option>
                  <option value="Non binario">Non binario</option>
                </select>
              </div>

              {renderErrorBox()}

              <button
                type="submit"
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <span>Avanti</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* ================= REGISTRAZIONE 4/6: PASSWORD ================= */}
          {step === 'register_password' && (
            <form
              onSubmit={e => {
                e.preventDefault();
                if (password.length < 8) {
                  setError('Dammi almeno 8 caratteri, così siamo entrambi più tranquilli.');
                  return;
                }
                if (password !== confirmPassword) {
                  setError('Le due password non combaciano: ricontrolla un attimo.');
                  return;
                }
                goTo('register_security_choice', 1);
              }}
              className="space-y-4"
            >
              <button
                type="button"
                onClick={() => goTo('register_birth_gender', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                  Inventa una password tosta
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  È la chiave del tuo angolo nel mondo Big: promettimi che non è «123456» o «password». Più è furba, meglio è!
                </p>
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoFocus
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Almeno 8 caratteri"
                    className="w-full px-3.5 py-3 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(p => !p)}
                    className="absolute right-3 top-3 text-slate-500 dark:text-[#A8B3C5]"
                    aria-label="Mostra o nascondi password"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {password && (
                  <div className="mt-1.5 space-y-1">
                    <div className="h-1.5 w-full bg-slate-900/10 dark:bg-white/10 rounded-full overflow-hidden">
                      <div className={`h-full ${regStrength.color} ${regStrength.width} transition-all duration-300`} />
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                      Forza: <span className="font-semibold text-slate-900 dark:text-white">{regStrength.label}</span>
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="reg-password-confirm"
                  className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
                >
                  Ripetila per sicurezza
                </label>
                <input
                  id="reg-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Scrivila ancora una volta"
                  className="w-full px-3.5 py-3 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                />
              </div>

              {renderErrorBox()}

              <button
                type="submit"
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <span>Avanti</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* ================= REGISTRAZIONE 5/6: SCELTA PROTEZIONE ================= */}
          {step === 'register_security_choice' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => goTo('register_password', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                  Ultimo passo: il piano B!
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Se un giorno ti scordi la password, non voglio lasciarti fuori dalla porta. Scegli almeno una protezione (o tutte e due se vuoi stare super sereno).
                </p>
              </div>

              <div className="space-y-2.5">
                {(
                  [
                    {
                      id: 'recovery' as const,
                      title: 'Domanda di recupero',
                      desc: 'Mi lasci 1–3 domande segrete che solo tu sai rispondere.',
                      icon: <HelpCircle className="w-5 h-5" />,
                    },
                    {
                      id: 'passkey' as const,
                      title: 'Passkey sul dispositivo',
                      desc: 'Entri e recuperi con impronta, volto o PIN in un tocco.',
                      icon: <Fingerprint className="w-5 h-5" />,
                    },
                    {
                      id: 'both' as const,
                      title: 'Entrambe (consigliato)',
                      desc: 'Doppia cintura di sicurezza: passkey + domanda segreta.',
                      icon: <Sparkles className="w-5 h-5" />,
                    },
                  ]
                ).map(opt => {
                  const selected = securityChoice === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSecurityChoice(opt.id)}
                      className={`w-full p-3.5 rounded-2xl border text-left flex items-center gap-3 transition-all ${
                        selected
                          ? 'bg-[#0066FF]/10 border-[#0066FF] dark:border-[#7EB2FF]'
                          : 'big-tile-glass border-slate-900/10 dark:border-white/10 hover:border-[#0066FF]/35'
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#0066FF] text-white'
                            : 'bg-[#0066FF]/12 text-[#0066FF] dark:text-[#7EB2FF]'
                        }`}
                      >
                        {opt.icon}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {opt.title}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5] leading-snug">
                          {opt.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => goTo('register_security_setup', 1)}
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <span>Configura e finisci</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ================= REGISTRAZIONE 6/6: CONFIGURA PROTEZIONE E CREA ================= */}
          {step === 'register_security_setup' && (
            <form onSubmit={handleCompleteRegistration} className="space-y-4">
              <button
                type="button"
                onClick={() => goTo('register_security_choice', -1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>

              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                  Ci siamo quasi!
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Imposta la tua protezione qui sotto: appena clicchi «Crea il mio Big Account» ti metto tutto al sicuro.
                </p>
              </div>

              {(securityChoice === 'recovery' || securityChoice === 'both') && (
                <div className="space-y-2.5">
                  {regQuestions.map((row, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-[#A8B3C5]">
                          Domanda segreta {idx + 1}
                        </span>
                        {regQuestions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRegQuestion(idx)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C7353F] dark:text-red-400 hover:underline"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Togli</span>
                          </button>
                        )}
                      </div>
                      <select
                        value={row.questionText}
                        onChange={e =>
                          handleUpdateRegQuestion(idx, { questionText: e.target.value })
                        }
                        aria-label={`Domanda di sicurezza ${idx + 1}`}
                        className="w-full px-3 py-2 text-xs border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] bg-white/85 dark:bg-[#192338] text-slate-900 dark:text-white"
                      >
                        {RECOVERY_QUESTIONS_OPTIONS.map((q, optIdx) => (
                          <option key={optIdx} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                      <input
                        type="password"
                        required
                        minLength={2}
                        value={row.answer}
                        onChange={e => handleUpdateRegQuestion(idx, { answer: e.target.value })}
                        placeholder="La tua risposta segreta"
                        className="w-full px-3 py-2 text-xs bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                      />
                    </div>
                  ))}

                  {regQuestions.length < 3 && (
                    <button
                      type="button"
                      onClick={handleAddRegQuestion}
                      className="w-full min-h-[36px] rounded-xl border border-dashed border-[#0066FF]/40 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:bg-[#0066FF]/[0.06] inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Aggiungi un’altra domanda ({regQuestions.length}/3)</span>
                    </button>
                  )}
                </div>
              )}

              {(securityChoice === 'passkey' || securityChoice === 'both') && (
                <div className="p-3 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 space-y-1.5">
                  <label
                    htmlFor="reg-passkey-name"
                    className="block text-[11px] font-semibold text-slate-700 dark:text-[#DCE4F2]"
                  >
                    Come chiamiamo questo dispositivo?
                  </label>
                  <input
                    id="reg-passkey-name"
                    type="text"
                    value={passkeyDeviceName}
                    onChange={e => setPasskeyDeviceName(e.target.value)}
                    placeholder="Es. Telefono personale"
                    className="w-full px-3 py-2 text-xs bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                  />
                  <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5] flex items-center gap-1">
                    <Fingerprint className="w-3 h-3 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                    <span>Subito dopo la creazione ti chiedo impronta, volto o PIN.</span>
                  </p>
                </div>
              )}

              {renderErrorBox()}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm transition-colors disabled:opacity-50"
              >
                {isSubmitting ? 'Sto creando il tuo account...' : 'Crea il mio Big Account'}
              </button>
            </form>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
