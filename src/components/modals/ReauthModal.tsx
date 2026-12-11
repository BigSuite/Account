import React, { useState } from 'react';
import {
  Lock,
  KeyRound,
  AlertCircle,
  Eye,
  EyeOff,
  ExternalLink,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { PasskeyCredential, SecurityQuestion, UserProfile } from '../../types/account';
import {
  mapFirebaseAuthError,
  reinitializeEncryptedProfileVault,
  touchCloudPasskeyLastUsed,
  unlockEncryptedProfileVault,
  verifyCurrentPasswordForSensitiveAction,
} from '../../services/firebaseAccountSync';
import { PasskeyError, verifyWebAuthnPasskey } from '../../services/passkeyService';
import { BigHorizontalWordmark } from '../BigIllustrations';
import { MorphingDialog } from './MorphingDialog';

interface ReauthModalProps {
  user: UserProfile;
  passkeys: PasskeyCredential[];
  questions?: SecurityQuestion[];
  isCloudAuthenticated: boolean;
  uid?: string;
  isOpen: boolean;
  requiresPasswordOnly?: boolean;
  vaultNeedsUnlock?: boolean;
  onVaultUnlocked?: (profile: UserProfile) => void;
  onSuccess: () => void;
  onSwitchAccountRequest: () => void;
}

type VaultUnlockMode = 'password' | 'post_reset_old_password' | 'recovery_answer' | 'reset_vault';

export const ReauthModal: React.FC<ReauthModalProps> = ({
  user,
  passkeys,
  questions = [],
  isCloudAuthenticated,
  uid,
  isOpen,
  requiresPasswordOnly = false,
  vaultNeedsUnlock = false,
  onVaultUnlocked,
  onSuccess,
  onSwitchAccountRequest,
}) => {
  const [password, setPassword] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [recoveryAnswer, setRecoveryAnswer] = useState('');
  const [resetFirstName, setResetFirstName] = useState('');
  const [resetLastName, setResetLastName] = useState('');
  const [vaultMode, setVaultMode] = useState<VaultUnlockMode>('password');

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isIframeBlocked, setIsIframeBlocked] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);

  const isVaultUnlockFlow = vaultNeedsUnlock && !requiresPasswordOnly;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsIframeBlocked(false);

    setIsVerifying(true);
    try {
      if (!isCloudAuthenticated || !uid) {
        throw new Error('Sessione non attiva. Accedi di nuovo con il tuo Big Account.');
      }

      if (isVaultUnlockFlow) {
        if (vaultMode === 'password') {
          if (!password) {
            setError('Inserisci la tua password attuale.');
            setIsVerifying(false);
            return;
          }
          await verifyCurrentPasswordForSensitiveAction(password);
          const unlocked = await unlockEncryptedProfileVault({
            uid,
            unlockSecret: password,
            secretType: 'password',
          });
          setPassword('');
          onVaultUnlocked?.(unlocked);
          onSuccess();
          return;
        }

        if (vaultMode === 'post_reset_old_password') {
          if (!oldPassword || !password) {
            setError('Inserisci sia la vecchia password sia quella nuova.');
            setIsVerifying(false);
            return;
          }
          const unlocked = await unlockEncryptedProfileVault({
            uid,
            unlockSecret: oldPassword,
            secretType: 'password',
            currentPasswordToRewrap: password,
          });
          setOldPassword('');
          setPassword('');
          onVaultUnlocked?.(unlocked);
          onSuccess();
          return;
        }

        if (vaultMode === 'recovery_answer') {
          if (!recoveryAnswer.trim() || !password) {
            setError('Inserisci la risposta di recupero e la password attuale.');
            setIsVerifying(false);
            return;
          }
          const unlocked = await unlockEncryptedProfileVault({
            uid,
            unlockSecret: recoveryAnswer.trim(),
            secretType: 'recovery_answer',
            currentPasswordToRewrap: password,
          });
          setRecoveryAnswer('');
          setPassword('');
          onVaultUnlocked?.(unlocked);
          onSuccess();
          return;
        }

        if (vaultMode === 'reset_vault') {
          if (!resetFirstName.trim() || !resetLastName.trim() || !password) {
            setError('Compila nome, cognome e password attuale.');
            setIsVerifying(false);
            return;
          }
          await reinitializeEncryptedProfileVault({
            uid,
            currentPassword: password,
            firstName: resetFirstName.trim(),
            lastName: resetLastName.trim(),
            birthDate: user.birthDate || '2000-01-01',
            gender: user.gender || 'Preferisco non specificare',
          });
          setPassword('');
          onSuccess();
          return;
        }
      }

      if (!password) {
        setError('Inserisci la tua password attuale.');
        setIsVerifying(false);
        return;
      }
      await verifyCurrentPasswordForSensitiveAction(password);
      setPassword('');
      onSuccess();
    } catch (err) {
      setError(mapFirebaseAuthError(err).message);
    } finally {
      setIsVerifying(false);
    }
  };

  const handlePasskeyAuth = async () => {
    setError('');
    setIsIframeBlocked(false);

    if (!isCloudAuthenticated || !uid) {
      setError('Sessione non attiva. Accedi di nuovo con il tuo Big Account.');
      return;
    }

    if (passkeys.length === 0) {
      setError('Nessuna passkey configurata su questo account. Sblocca con la password e aggiungine una da Sicurezza account.');
      return;
    }

    setIsVerifying(true);
    try {
      const verified = await verifyWebAuthnPasskey(passkeys);
      if (verified.matchedPasskey) {
        await touchCloudPasskeyLastUsed(uid, verified.matchedPasskey.id);
      }
      onSuccess();
    } catch (err) {
      if (err instanceof PasskeyError && err.code === 'iframe_blocked') {
        setIsIframeBlocked(true);
      }
      setError(err instanceof Error ? err.message : 'Verifica biometrica non completata.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <MorphingDialog isOpen={isOpen} onClose={() => undefined} maxWidthClass="max-w-sm">
      <div className="text-center">
        <div className="inline-flex items-center justify-center gap-1.5 bg-[#E3EEFF] rounded-full px-4 py-1.5 mb-4 border border-[#0066FF]/15">
          <BigHorizontalWordmark className="h-7 w-auto" />
          <span className="text-lg font-medium tracking-tight text-[#062B63] leading-none pb-0.5">account</span>
        </div>

        <div className="w-12 h-12 rounded-full bg-[#0066FF]/12 flex items-center justify-center mx-auto mb-3 text-[#0066FF] dark:text-[#7EB2FF]">
          {isVaultUnlockFlow ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
        </div>

        <h3 id="reauth-title" className="text-lg font-bold text-slate-900 dark:text-white">
          {isVaultUnlockFlow ? 'Sblocca profilo protetto' : 'Area protetta Big Account'}
        </h3>
        <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-1 mb-4 leading-relaxed">
          {requiresPasswordOnly ? (
            <>
              Per completare l&apos;eliminazione definitiva dal database, inserisci la tua password attuale.
            </>
          ) : isVaultUnlockFlow ? (
            <>
              I tuoi dati personali sono cifrati end-to-end su Firebase. Inserisci la password per leggerli in sicurezza su questo dispositivo.
            </>
          ) : (
            <>
              Inserisci la password o usa la passkey per sbloccare l&apos;account di{' '}
              <strong>{user.firstName}</strong>.
            </>
          )}
        </p>

        <form onSubmit={handlePasswordSubmit} className="space-y-3 text-left">
          {isVaultUnlockFlow && vaultMode === 'post_reset_old_password' && (
            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                Vecchia password (usata per cifrare il profilo)
              </label>
              <input
                type="password"
                required
                value={oldPassword}
                onChange={e => setOldPassword(e.target.value)}
                placeholder="Password precedente"
                className="w-full px-3.5 py-2.5 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>
          )}

          {isVaultUnlockFlow && vaultMode === 'recovery_answer' && (
            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                {questions[0]?.questionText || 'Risposta alla domanda di recupero'}
              </label>
              <input
                type="password"
                required
                value={recoveryAnswer}
                onChange={e => setRecoveryAnswer(e.target.value)}
                placeholder="Risposta segreta di recupero"
                className="w-full px-3.5 py-2.5 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>
          )}

          {isVaultUnlockFlow && vaultMode === 'reset_vault' && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={resetFirstName}
                onChange={e => setResetFirstName(e.target.value)}
                placeholder="Nome"
                className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
              <input
                type="text"
                required
                value={resetLastName}
                onChange={e => setResetLastName(e.target.value)}
                placeholder="Cognome"
                className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>
          )}

          <div>
            {isVaultUnlockFlow && vaultMode !== 'password' && (
              <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                Password attuale del Big Account
              </label>
            )}
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Inserisci password attuale"
                className="w-full px-3.5 py-2.5 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-3 text-slate-500 dark:text-[#A8B3C5]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-2.5 bg-red-500/12 border border-red-500/25 rounded-lg text-xs text-[#C7353F] dark:text-red-300 space-y-2 text-left">
              <div className="flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {isIframeBlocked && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline text-[#0066FF] dark:text-[#7EB2FF]"
                >
                  <span>Apri in una nuova scheda</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="w-full min-h-[44px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors disabled:opacity-50"
          >
            {isVerifying
              ? 'Decifratura...'
              : isVaultUnlockFlow && vaultMode === 'reset_vault'
              ? 'Inizializza nuovo profilo cifrato'
              : isVaultUnlockFlow
              ? 'Decifra e apri dashboard'
              : 'Sblocca dashboard'}
          </button>
        </form>

        {isVaultUnlockFlow && (
          <div className="mt-3 pt-3 border-t border-slate-900/10 dark:border-white/10 space-y-1.5 text-left">
            <p className="text-[11px] font-medium text-slate-500 dark:text-[#9AA5B7]">
              Hai cambiato la password via email?
            </p>
            <div className="flex flex-wrap gap-2">
              {vaultMode !== 'password' && (
                <button
                  type="button"
                  onClick={() => {
                    setVaultMode('password');
                    setError('');
                  }}
                  className="text-[11px] font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
                >
                  Usa password attuale
                </button>
              )}
              {vaultMode !== 'post_reset_old_password' && (
                <button
                  type="button"
                  onClick={() => {
                    setVaultMode('post_reset_old_password');
                    setError('');
                  }}
                  className="text-[11px] font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
                >
                  Sblocca con vecchia password
                </button>
              )}
              {questions.length > 0 && vaultMode !== 'recovery_answer' && (
                <button
                  type="button"
                  onClick={() => {
                    setVaultMode('recovery_answer');
                    setError('');
                  }}
                  className="text-[11px] font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
                >
                  Usa domanda di recupero
                </button>
              )}
              {vaultMode !== 'reset_vault' && (
                <button
                  type="button"
                  onClick={() => {
                    setVaultMode('reset_vault');
                    setError('');
                  }}
                  className="text-[11px] font-medium text-slate-500 dark:text-[#A8B3C5] hover:text-[#C7353F] inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Ricrea dati profilo</span>
                </button>
              )}
            </div>
          </div>
        )}

        {!requiresPasswordOnly && !isVaultUnlockFlow && (
          <>
            <div className="my-3 flex items-center gap-2 text-xs text-slate-500 dark:text-[#A8B3C5]">
              <span className="flex-1 border-t border-slate-900/10 dark:border-white/10" />
              <span>oppure</span>
              <span className="flex-1 border-t border-slate-900/10 dark:border-white/10" />
            </div>

            <button
              type="button"
              onClick={handlePasskeyAuth}
              disabled={isVerifying || passkeys.length === 0}
              className="w-full min-h-[44px] bg-slate-900/[0.05] hover:bg-slate-900/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-slate-900/10 dark:border-white/10 text-slate-900 dark:text-white font-semibold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-45"
            >
              <KeyRound className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
              <span>
                {passkeys.length > 0
                  ? 'Usa passkey o biometria'
                  : 'Nessuna passkey configurata'}
              </span>
            </button>
          </>
        )}

        <div className="mt-5 pt-3 border-t border-slate-900/10 dark:border-white/10">
          <button
            type="button"
            onClick={onSwitchAccountRequest}
            className="text-xs text-[#0066FF] dark:text-[#7EB2FF] hover:underline font-medium"
          >
            Accedi con un altro account su questo dispositivo
          </button>
        </div>
      </div>
    </MorphingDialog>
  );
};
