import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  LogIn,
  Mail,
  Shield,
  UserPlus,
  X,
} from 'lucide-react';
import { DateInput } from '../DateInput';
import { BigHorizontalWordmark } from '../BigIllustrations';
import { MorphingDialog } from './MorphingDialog';
import { detectDeviceMetadata } from '../../firebase';
import {
  createCloudPasskey,
  mapFirebaseAuthError,
  RECOVERY_QUESTIONS_OPTIONS,
  registerBigAccountWithFirebase,
  sendBigAccountRecoveryEmail,
  signInBigAccountWithFirebase,
  signInWithPasskeyToFirebase,
} from '../../services/firebaseAccountSync';
import {
  createWebAuthnPasskey,
  enrollPasskeyQuickLoginWithPrf,
  getQuickLoginVaultEntries,
  PasskeyError,
  QuickLoginVaultEntry,
} from '../../services/passkeyService';
import { maskEmail } from '../../services/cryptoVault';

export type BigAuthModalMode = 'login' | 'passkeys' | 'register' | 'recovery';
type RegisterSecurityChoice = 'recovery' | 'passkey' | 'both';

interface BigAuthModalProps {
  isOpen: boolean;
  initialMode?: BigAuthModalMode;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const BigAuthModal: React.FC<BigAuthModalProps> = ({
  isOpen,
  initialMode = 'login',
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<BigAuthModalMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Campi creazione Big Account
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [birthDate, setBirthDate] = useState('2002-05-15');
  const [isBirthDateValid, setIsBirthDateValid] = useState(true);
  const [gender, setGender] = useState('Preferisco non specificare');
  const [securityChoice, setSecurityChoice] = useState<RegisterSecurityChoice>('recovery');
  const [recoveryQuestionText, setRecoveryQuestionText] = useState(RECOVERY_QUESTIONS_OPTIONS[0]);
  const [recoveryAnswer, setRecoveryAnswer] = useState('');
  const [passkeyDeviceName, setPasskeyDeviceName] = useState(() => detectDeviceMetadata().deviceName);

  const [error, setError] = useState('');
  const [isProviderDisabled, setIsProviderDisabled] = useState(false);
  const [isPasskeyIframeBlocked, setIsPasskeyIframeBlocked] = useState(false);
  const [recoverySent, setRecoverySent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activePasskeyCredId, setActivePasskeyCredId] = useState<string | null>(null);
  const [savedPasskeys, setSavedPasskeys] = useState<QuickLoginVaultEntry[]>(() =>
    getQuickLoginVaultEntries()
  );

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError('');
      setIsProviderDisabled(false);
      setIsPasskeyIframeBlocked(false);
      setRecoverySent(false);
      setActivePasskeyCredId(null);
      setSavedPasskeys(getQuickLoginVaultEntries());
      setPasskeyDeviceName(detectDeviceMetadata().deviceName);
    }
  }, [isOpen, initialMode]);

  const switchMode = (next: BigAuthModalMode) => {
    setMode(next);
    setPassword('');
    setShowPassword(false);
    setError('');
    setIsProviderDisabled(false);
    setIsPasskeyIframeBlocked(false);
    setRecoverySent(false);
    setActivePasskeyCredId(null);
    setSavedPasskeys(getQuickLoginVaultEntries());
    setPasskeyDeviceName(detectDeviceMetadata().deviceName);
  };

  const getPasswordStrength = (pass: string) => {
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
  };

  const strength = getPasswordStrength(password);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setIsProviderDisabled(false);
    setIsPasskeyIframeBlocked(false);

    const fd = new FormData(e.currentTarget);
    const submittedEmail = String(fd.get('email') ?? email).trim();
    const submittedPassword = String(fd.get('password') ?? password);

    if (submittedEmail !== email) setEmail(submittedEmail);
    if (submittedPassword !== password) setPassword(submittedPassword);

    if (!submittedEmail || !submittedPassword) {
      setError('Inserisci la tua email e la password del Big Account.');
      return;
    }

    setIsSubmitting(true);
    try {
      await signInBigAccountWithFirebase(submittedEmail, submittedPassword);
      onSuccess('Accesso al tuo Big Account completato.');
      onClose();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setIsProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectSavedPasskey = async (entry: QuickLoginVaultEntry) => {
    setError('');
    setIsProviderDisabled(false);
    setIsPasskeyIframeBlocked(false);
    setActivePasskeyCredId(entry.credentialId);
    setIsSubmitting(true);

    try {
      await signInWithPasskeyToFirebase({ credentialId: entry.credentialId });
      onSuccess('Accesso con Passkey completato.');
      onClose();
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

  const handleRegister = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setIsProviderDisabled(false);

    const fd = new FormData(e.currentTarget);
    const submittedFirstName = String(fd.get('firstName') ?? firstName).trim();
    const submittedLastName = String(fd.get('lastName') ?? lastName).trim();
    const submittedEmail = String(fd.get('email') ?? email).trim();
    const submittedPassword = String(fd.get('password') ?? password);

    if (!submittedFirstName || !submittedLastName || !submittedEmail || !submittedPassword) {
      setError('Compila tutti i campi obbligatori.');
      return;
    }

    if (!isBirthDateValid || !birthDate) {
      setError('Inserisci una data di nascita valida (almeno 14 anni compiuti).');
      return;
    }

    const needsRecovery = securityChoice === 'recovery' || securityChoice === 'both';
    const needsPasskey = securityChoice === 'passkey' || securityChoice === 'both';
    const submittedAnswer = String(fd.get('recoveryAnswer') ?? recoveryAnswer).trim();

    if (submittedPassword.length < 8) {
      setError('La password deve contenere almeno 8 caratteri.');
      return;
    }

    if (needsRecovery && submittedAnswer.length < 2) {
      setError('Inserisci una risposta di recupero valida (almeno 2 caratteri).');
      return;
    }

    setIsSubmitting(true);
    try {
      const credUser = await registerBigAccountWithFirebase({
        firstName: submittedFirstName,
        lastName: submittedLastName,
        email: submittedEmail,
        password: submittedPassword,
        birthDate,
        gender,
        recoveryQuestion: needsRecovery
          ? { questionText: recoveryQuestionText, answer: submittedAnswer }
          : undefined,
      });

      let passkeyCreated = false;
      if (needsPasskey) {
        try {
          const registered = await createWebAuthnPasskey({
            uid: credUser.uid,
            email: submittedEmail,
            displayName: `${submittedFirstName} ${submittedLastName}`.trim(),
            existingPasskeys: [],
          });
          const savedCred = await createCloudPasskey(credUser.uid, {
            name: passkeyDeviceName.trim() || detectDeviceMetadata().deviceName || 'Questo dispositivo',
            credentialId: registered.credentialId,
            publicKeyAlgorithm: registered.publicKeyAlgorithm,
            publicKeySpki: registered.publicKeySpki,
            transports: registered.transports,
          });
          await enrollPasskeyQuickLoginWithPrf({
            uid: credUser.uid,
            email: credUser.email || submittedEmail,
            displayName: `${submittedFirstName} ${submittedLastName}`.trim(),
            passkey: savedCred,
            password: submittedPassword,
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

      if (needsPasskey && !passkeyCreated) {
        onSuccess(
          needsRecovery
            ? 'Big Account creato con domanda di recupero! Potrai aggiungere la Passkey in seguito.'
            : 'Big Account creato! Completa ora l’attivazione della Passkey o di una domanda di recupero.'
        );
      } else {
        onSuccess('Big Account creato e protetto con successo!');
      }
      onClose();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setIsProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendRecovery = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setIsProviderDisabled(false);
    setRecoverySent(false);

    const fd = new FormData(e.currentTarget);
    const submittedEmail = String(fd.get('email') ?? email).trim();

    if (!submittedEmail) {
      setError('Inserisci l’email di recupero associata al tuo Big Account.');
      return;
    }

    setIsSubmitting(true);
    try {
      await sendBigAccountRecoveryEmail(submittedEmail);
      setRecoverySent(true);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setIsProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <MorphingDialog isOpen={isOpen} onClose={onClose} maxWidthClass="max-w-md">
      {/* Header Lockup Big Account */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="inline-flex items-center gap-1.5 bg-[#E3EEFF] rounded-full px-3.5 py-1 border border-[#0066FF]/15">
          <BigHorizontalWordmark className="h-6 w-auto" />
          <span className="text-[15px] font-medium text-[#062B63] leading-none pb-0.5">account</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-900/[0.06] dark:text-[#A8B3C5] dark:hover:bg-white/[0.08]"
          aria-label="Chiudi"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Selettore rapido tra Accedi e Crea Big Account */}
      {mode !== 'recovery' ? (
        <div className="grid grid-cols-2 gap-1.5 p-1 mt-4 rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.07]">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              mode === 'login' || mode === 'passkeys'
                ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-[#B8C2D1]'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Accedi</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              mode === 'register'
                ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-[#B8C2D1]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Crea Big Account</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => switchMode('login')}
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Torna all’accesso</span>
        </button>
      )}

      {mode === 'login' && (
        <form key="modal-login-form" onSubmit={handleLogin} className="mt-4 space-y-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Accedi al tuo Big Account</h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5">
              Scegli se accedere con email e password oppure con una passkey salvata.
            </p>
          </div>

          <div>
            <label
              htmlFor="modal-login-email"
              className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
            >
              Email di accesso / recupero
            </label>
            <input
              id="modal-login-email"
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="nome@esempio.it"
              className="w-full px-3 py-2.5 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="modal-login-password"
                className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2]"
              >
                Password
              </label>
              <button
                type="button"
                onClick={() => switchMode('recovery')}
                className="text-xs font-medium text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                Password dimenticata?
              </button>
            </div>
            <div className="relative">
              <input
                id="modal-login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2.5 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] pr-10"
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

          {error && (
            <div className="p-3 bg-red-500/12 border border-red-500/25 rounded-xl text-xs text-[#C7353F] dark:text-red-300 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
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
                  Vai su Firebase Console → Authentication → Sign-in method → attiva <strong>Email/Password</strong>.
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm transition-colors disabled:opacity-50"
          >
            {isSubmitting ? 'Accesso in corso...' : 'Accedi al Big Account'}
          </button>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#A8B3C5]">
            <span className="flex-1 border-t border-slate-900/10 dark:border-white/10" />
            <span>oppure</span>
            <span className="flex-1 border-t border-slate-900/10 dark:border-white/10" />
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => switchMode('passkeys')}
            className="w-full min-h-[46px] bg-slate-900/[0.05] hover:bg-slate-900/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-slate-900/10 dark:border-white/10 text-slate-900 dark:text-white font-semibold rounded-xl text-xs flex items-center justify-between px-4 transition-colors disabled:opacity-50"
          >
            <span className="flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
              <span>Accedi con Passkey (Impronta o Viso)</span>
            </span>
            <ArrowRight className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5]" />
          </button>
        </form>
      )}

      {mode === 'passkeys' && (
        <div className="mt-4 space-y-4">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Torna a Email e password</span>
          </button>

          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Passkey salvate su questo dispositivo:
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5">
              Seleziona una passkey e conferma con impronta, volto o PIN per entrare subito.
            </p>
          </div>

          {savedPasskeys.length === 0 ? (
            <div className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 text-center space-y-2.5">
              <Fingerprint className="w-7 h-7 text-slate-400 dark:text-[#9AA5B7] mx-auto" />
              <p className="text-sm font-semibold text-slate-800 dark:text-white">
                Nessuna passkey salvata su questo dispositivo
              </p>
              <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                Accedi prima con email e password e crea una passkey nella sezione Sicurezza e Passkey.
              </p>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="mt-1 w-full min-h-[42px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-xs transition-colors"
              >
                Accedi con Email e password
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {savedPasskeys.map(entry => {
                const isVerifyingThis = activePasskeyCredId === entry.credentialId;
                return (
                  <button
                    key={entry.credentialId}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleSelectSavedPasskey(entry)}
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
                            {isVerifyingThis ? 'Conferma in corso...' : 'Tocca per accedere'}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-500/12 border border-red-500/25 rounded-xl text-xs text-[#C7353F] dark:text-red-300 space-y-1.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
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
            </div>
          )}
        </div>
      )}

      {mode === 'register' && (
        <form key="modal-register-form" onSubmit={handleRegister} className="mt-4 space-y-3.5">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Crea un nuovo Big Account</h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5">
              I tuoi dati vengono cifrati prima del salvataggio e la tua email resta privata per il recupero.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="modal-register-firstname"
                className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
              >
                Nome <span className="text-[#C7353F]">*</span>
              </label>
              <input
                id="modal-register-firstname"
                name="firstName"
                type="text"
                autoComplete="given-name"
                required
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
                placeholder="Mario"
                className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>
            <div>
              <label
                htmlFor="modal-register-lastname"
                className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
              >
                Cognome <span className="text-[#C7353F]">*</span>
              </label>
              <input
                id="modal-register-lastname"
                name="lastName"
                type="text"
                autoComplete="family-name"
                required
                value={lastName}
                onChange={e => setLastName(e.target.value)}
                placeholder="Rossi"
                className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="modal-register-email"
              className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
            >
              Email per recupero account <span className="text-[#C7353F]">*</span>
            </label>
            <input
              id="modal-register-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="nome@esempio.it"
              className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
            <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5] mt-1 flex items-center gap-1">
              <Shield className="w-3 h-3 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
              <span>Usata per recuperare l’accesso; non viene condivisa automaticamente con le piattaforme.</span>
            </p>
          </div>

          <div>
            <label
              htmlFor="modal-register-password"
              className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
            >
              Password <span className="text-[#C7353F]">*</span>
            </label>
            <div className="relative">
              <input
                id="modal-register-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Almeno 8 caratteri"
                className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(p => !p)}
                className="absolute right-3 top-2.5 text-slate-500 dark:text-[#A8B3C5]"
                aria-label="Mostra o nascondi password"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {password && (
              <div className="mt-1.5 space-y-1">
                <div className="h-1.5 w-full bg-slate-900/10 dark:bg-white/10 rounded-full overflow-hidden">
                  <div className={`h-full ${strength.color} ${strength.width} transition-all duration-300`} />
                </div>
                <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                  Sicurezza: <span className="font-semibold text-slate-900 dark:text-white">{strength.label}</span>
                </p>
              </div>
            )}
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
              htmlFor="modal-register-gender"
              className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
            >
              Genere
            </label>
            <select
              id="modal-register-gender"
              name="gender"
              value={gender}
              onChange={e => setGender(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-[#192338] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            >
              <option value="Preferisco non specificare">Preferisco non specificare</option>
              <option value="Femminile">Femminile</option>
              <option value="Maschile">Maschile</option>
              <option value="Non binario">Non binario</option>
            </select>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 space-y-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#0066FF] dark:text-[#7EB2FF]" />
                <span>
                  Protezione obbligatoria <span className="text-[#C7353F]">*</span>
                </span>
              </p>
              <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5] mt-0.5">
                Scegli almeno un metodo tra Passkey e Domanda di recupero (o entrambi).
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.07]">
              {(
                [
                  { id: 'recovery', label: 'Domanda' },
                  { id: 'passkey', label: 'Passkey' },
                  { id: 'both', label: 'Entrambe' },
                ] as const
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSecurityChoice(opt.id)}
                  className={`min-h-[34px] rounded-lg text-[11px] font-semibold transition-all ${
                    securityChoice === opt.id
                      ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-[#B8C2D1]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {(securityChoice === 'recovery' || securityChoice === 'both') && (
              <div className="space-y-2">
                <select
                  value={recoveryQuestionText}
                  onChange={e => setRecoveryQuestionText(e.target.value)}
                  aria-label="Domanda di sicurezza"
                  className="w-full px-3 py-2 text-xs border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] bg-white/85 dark:bg-[#192338] text-slate-900 dark:text-white"
                >
                  {RECOVERY_QUESTIONS_OPTIONS.map((q, idx) => (
                    <option key={idx} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
                <input
                  name="recoveryAnswer"
                  type="password"
                  required
                  minLength={2}
                  value={recoveryAnswer}
                  onChange={e => setRecoveryAnswer(e.target.value)}
                  placeholder="Risposta segreta di recupero"
                  className="w-full px-3 py-2 text-xs bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                />
              </div>
            )}

            {(securityChoice === 'passkey' || securityChoice === 'both') && (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={passkeyDeviceName}
                  onChange={e => setPasskeyDeviceName(e.target.value)}
                  placeholder="Nome dispositivo passkey"
                  className="w-full px-3 py-2 text-xs bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                />
                <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5] flex items-center gap-1">
                  <Fingerprint className="w-3 h-3 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                  <span>Ti chiederemo impronta, volto o PIN subito dopo la creazione.</span>
                </p>
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 bg-red-500/12 border border-red-500/25 rounded-xl text-xs text-[#C7353F] dark:text-red-300 space-y-1.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {isProviderDisabled && (
                <p className="text-[11px] leading-relaxed text-slate-700 dark:text-red-200/90 pl-6">
                  Attiva <strong>Email/Password</strong> in Firebase Console → Authentication → Sign-in method.
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm transition-colors disabled:opacity-50"
          >
            {isSubmitting ? 'Creazione Big Account...' : 'Crea il mio Big Account'}
          </button>
        </form>
      )}

      {mode === 'recovery' && (
        <form key="modal-recovery-form" onSubmit={handleSendRecovery} className="mt-4 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0066FF]/12 flex items-center justify-center text-[#0066FF] dark:text-[#7EB2FF]">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Recupera il tuo Big Account</h3>
              <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
                Invia un link di ripristino alla tua email di recupero
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="modal-recovery-email"
              className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1"
            >
              Email di recupero registrata
            </label>
            <input
              id="modal-recovery-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="nome@esempio.it"
              className="w-full px-3 py-2.5 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>

          {recoverySent && (
            <div className="p-3 bg-emerald-500/12 border border-emerald-500/25 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Email di recupero inviata! Controlla la tua casella di posta (e lo spam) per impostare una nuova password.
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-500/12 border border-red-500/25 rounded-xl text-xs text-[#C7353F] dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Mail className="w-4 h-4" />
            <span>{isSubmitting ? 'Invio in corso...' : 'Invia link di recupero'}</span>
          </button>
        </form>
      )}
    </MorphingDialog>
  );
};
