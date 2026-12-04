import React, { useState } from 'react';
import { Lock, KeyRound, AlertCircle, Eye, EyeOff, ExternalLink } from 'lucide-react';
import { PasskeyCredential, UserProfile } from '../../types/account';
import {
  mapFirebaseAuthError,
  touchCloudPasskeyLastUsed,
  verifyCurrentPasswordForSensitiveAction,
} from '../../services/firebaseAccountSync';
import { PasskeyError, verifyWebAuthnPasskey } from '../../services/passkeyService';
import { BigHorizontalWordmark } from '../BigIllustrations';
import { MorphingDialog } from './MorphingDialog';

interface ReauthModalProps {
  user: UserProfile;
  passkeys: PasskeyCredential[];
  isCloudAuthenticated: boolean;
  uid?: string;
  isOpen: boolean;
  requiresPasswordOnly?: boolean;
  onSuccess: () => void;
  onSwitchAccountRequest: () => void;
}

export const ReauthModal: React.FC<ReauthModalProps> = ({
  user,
  passkeys,
  isCloudAuthenticated,
  uid,
  isOpen,
  requiresPasswordOnly = false,
  onSuccess,
  onSwitchAccountRequest,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isIframeBlocked, setIsIframeBlocked] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsIframeBlocked(false);

    if (!password) {
      setError('Inserisci la tua password attuale.');
      return;
    }

    setIsVerifying(true);
    try {
      if (!isCloudAuthenticated) {
        throw new Error('Sessione non attiva. Accedi di nuovo con il tuo Big Account.');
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
          <Lock className="w-6 h-6" />
        </div>

        <h3 id="reauth-title" className="text-lg font-bold text-slate-900 dark:text-white">
          Area protetta Big Account
        </h3>
        <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-1 mb-4">
          {requiresPasswordOnly ? (
            <>
              Per completare l&apos;eliminazione definitiva di <strong>{user.firstName}</strong> dal
              database, inserisci la tua password attuale.
            </>
          ) : (
            <>
              Inserisci la password o usa la passkey per sbloccare l&apos;account di{' '}
              <strong>{user.firstName}</strong>.
            </>
          )}
        </p>

        <form onSubmit={handlePasswordSubmit} className="space-y-3 text-left">
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Inserisci password"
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
            {isVerifying ? 'Verifica in corso...' : 'Sblocca dashboard'}
          </button>
        </form>

        {!requiresPasswordOnly && (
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
