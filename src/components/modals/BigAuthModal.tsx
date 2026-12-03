import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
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
import { LocalDeviceAccount } from '../../types/account';
import { DateInput } from '../DateInput';
import { BigHorizontalWordmark } from '../BigIllustrations';
import { MorphingDialog } from './MorphingDialog';
import {
  mapFirebaseAuthError,
  registerBigAccountWithFirebase,
  sendBigAccountRecoveryEmail,
  signInBigAccountWithFirebase,
  signInWithPasskeyToFirebase,
} from '../../services/firebaseAccountSync';
import { PasskeyError } from '../../services/passkeyService';

export type BigAuthModalMode = 'login' | 'register' | 'recovery';

interface BigAuthModalProps {
  isOpen: boolean;
  initialMode?: BigAuthModalMode;
  deviceAccounts: LocalDeviceAccount[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const BigAuthModal: React.FC<BigAuthModalProps> = ({
  isOpen,
  initialMode = 'login',
  deviceAccounts,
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
  const [nickname, setNickname] = useState('');

  const [error, setError] = useState('');
  const [isProviderDisabled, setIsProviderDisabled] = useState(false);
  const [isPasskeyIframeBlocked, setIsPasskeyIframeBlocked] = useState(false);
  const [recoverySent, setRecoverySent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError('');
      setIsProviderDisabled(false);
      setIsPasskeyIframeBlocked(false);
      setRecoverySent(false);
    }
  }, [isOpen, initialMode]);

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

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsProviderDisabled(false);
    setIsPasskeyIframeBlocked(false);

    if (!email.trim() || !password) {
      setError('Inserisci la tua email di recupero e la password del Big Account.');
      return;
    }

    setIsSubmitting(true);
    try {
      await signInBigAccountWithFirebase(email, password);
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

  const handlePasskeyLogin = async () => {
    setError('');
    setIsProviderDisabled(false);
    setIsPasskeyIframeBlocked(false);
    setIsSubmitting(true);
    try {
      await signInWithPasskeyToFirebase(email || undefined);
      onSuccess('Accesso con Passkey completato.');
      onClose();
    } catch (err) {
      if (err instanceof PasskeyError && err.code === 'iframe_blocked') {
        setIsPasskeyIframeBlocked(true);
      }
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setIsProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsProviderDisabled(false);

    if (!firstName.trim() || !lastName.trim() || !email.trim() || !password) {
      setError('Compila tutti i campi obbligatori.');
      return;
    }

    if (!isBirthDateValid || !birthDate) {
      setError('Inserisci una data di nascita valida (almeno 14 anni compiuti).');
      return;
    }

    if (nickname.trim() && /\s/.test(nickname.trim())) {
      setError('Il nickname non può contenere spazi.');
      return;
    }

    if (password.length < 8) {
      setError('La password deve contenere almeno 8 caratteri.');
      return;
    }

    setIsSubmitting(true);
    try {
      await registerBigAccountWithFirebase({
        firstName,
        lastName,
        email,
        password,
        birthDate,
        gender,
        nickname: nickname.trim() || undefined,
      });
      onSuccess('Big Account creato! Abbiamo inviato una verifica alla tua email di recupero.');
      onClose();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      setIsProviderDisabled(Boolean(mapped.isProviderDisabled));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsProviderDisabled(false);
    setRecoverySent(false);

    if (!email.trim()) {
      setError('Inserisci l’email di recupero associata al tuo Big Account.');
      return;
    }

    setIsSubmitting(true);
    try {
      await sendBigAccountRecoveryEmail(email);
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
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              mode === 'login'
                ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-[#B8C2D1]'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Accedi</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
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
          onClick={() => {
            setMode('login');
            setError('');
            setRecoverySent(false);
          }}
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Torna all’accesso</span>
        </button>
      )}

      {mode === 'login' && (
        <form onSubmit={handleLogin} className="mt-4 space-y-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Accedi al tuo Big Account</h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5">
              Un solo account nativo per tutte le piattaforme dell’ecosistema Big.
            </p>
          </div>

          {deviceAccounts.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-[#9AA5B7]">
                Account usati su questo dispositivo:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {deviceAccounts.map(acc => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setEmail(acc.email)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-900/[0.05] dark:bg-white/[0.08] hover:bg-[#0066FF]/12 text-xs text-slate-800 dark:text-[#DCE4F2] font-medium transition-colors"
                  >
                    {acc.displayName}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              Email di accesso / recupero
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="nome@esempio.it"
              className="w-full px-3 py-2.5 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2]">
                Password
              </label>
              <button
                type="button"
                onClick={() => {
                  setMode('recovery');
                  setError('');
                }}
                className="text-xs font-medium text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
              >
                Password dimenticata?
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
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
            onClick={handlePasskeyLogin}
            className="w-full min-h-[44px] bg-slate-900/[0.05] hover:bg-slate-900/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-slate-900/10 dark:border-white/10 text-slate-900 dark:text-white font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Fingerprint className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
            <span>Accedi con Passkey (Impronta o Viso)</span>
          </button>
        </form>
      )}

      {mode === 'register' && (
        <form onSubmit={handleRegister} className="mt-4 space-y-3.5">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Crea un nuovo Big Account</h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5">
              La tua email resta privata e serve esclusivamente per sicurezza e recupero account.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                Nome <span className="text-[#C7353F]">*</span>
              </label>
              <input
                type="text"
                required
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
                placeholder="Mario"
                className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                Cognome <span className="text-[#C7353F]">*</span>
              </label>
              <input
                type="text"
                required
                value={lastName}
                onChange={e => setLastName(e.target.value)}
                placeholder="Rossi"
                className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              Email per recupero account <span className="text-[#C7353F]">*</span>
            </label>
            <input
              type="email"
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
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              Password <span className="text-[#C7353F]">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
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

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                Nickname <span className="font-normal text-slate-500">(opzionale)</span>
              </label>
              <input
                type="text"
                value={nickname}
                onChange={e => setNickname(e.target.value)}
                placeholder="Mario_99"
                className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                Genere
              </label>
              <select
                value={gender}
                onChange={e => setGender(e.target.value)}
                className="w-full px-2.5 py-2 text-sm bg-white/80 dark:bg-[#192338] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              >
                <option value="Preferisco non specificare">Non specificato</option>
                <option value="Femminile">Femminile</option>
                <option value="Maschile">Maschile</option>
                <option value="Non binario">Non binario</option>
              </select>
            </div>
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
        <form onSubmit={handleSendRecovery} className="mt-4 space-y-4">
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
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              Email di recupero registrata
            </label>
            <input
              type="email"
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
