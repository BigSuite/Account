import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, LogIn, XCircle } from 'lucide-react';
import { BigAuthModalMode } from './modals/BigAuthModal';
import { BigConnectLogoutRequest, BigEcosystemApp } from '../types/account';
import {
  doesRedirectMatchApp,
  isSafeRedirectUri,
  resolveAppForAuthorization,
  revokeAppSessionInFirestore,
} from '../services/bigEcosystemService';
import { BigHorizontalWordmark } from './BigIllustrations';
import { auth } from '../firebase';

interface BigLogoutScreenProps {
  request: BigConnectLogoutRequest;
  uid?: string;
  isCloudAuthenticated: boolean;
  isCheckingAuth?: boolean;
  onOpenAuth: (mode: BigAuthModalMode) => void;
  onExitLogoutMode: () => void;
}

export const BigLogoutScreen: React.FC<BigLogoutScreenProps> = ({
  request,
  uid,
  isCloudAuthenticated,
  isCheckingAuth = false,
  onOpenAuth,
  onExitLogoutMode,
}) => {
  const [resolvedApp, setResolvedApp] = useState<BigEcosystemApp | null>(null);
  const [status, setStatus] = useState<'working' | 'done' | 'error'>('working');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const executedRef = useRef(false);

  const safeRedirectUrl = isSafeRedirectUri(request.redirectUri);

  const buildReturnUrl = (target: string, result: 'ok' | 'cancelled'): string => {
    const url = new URL(target);
    const hash = new URLSearchParams({
      big_logout: result,
      state: request.state,
    });
    url.hash = hash.toString();
    return url.toString();
  };

  useEffect(() => {
    let active = true;
    resolveAppForAuthorization(request.clientId)
      .then(app => {
        if (!active) return;
        setResolvedApp(app);
      })
      .catch(() => {
        if (!active) return;
        setResolvedApp(null);
      });
    return () => {
      active = false;
    };
  }, [request.clientId]);

  useEffect(() => {
    if (isCheckingAuth || !isCloudAuthenticated || executedRef.current) return;
    executedRef.current = true;

    const targetUid = auth.currentUser?.uid || uid;
    if (!targetUid) {
      setStatus('error');
      setErrorMsg('Sessione Big Account non pronta. Riprova tra un istante.');
      return;
    }

    setStatus('working');
    setErrorMsg(null);

    revokeAppSessionInFirestore(targetUid, request.clientId, {
      deviceId: request.deviceId,
      sessionId: request.sessionId,
    })
      .then(async () => {
        const app = resolvedApp ?? (await resolveAppForAuthorization(request.clientId));
        setResolvedApp(app);
        setStatus('done');

        const canAutoRedirect =
          Boolean(app) &&
          Boolean(request.redirectUri) &&
          safeRedirectUrl &&
          doesRedirectMatchApp(request.redirectUri, app!);

        if (canAutoRedirect) {
          const returnUrl = buildReturnUrl(request.redirectUri, 'ok');
          window.setTimeout(() => {
            window.location.assign(returnUrl);
          }, 800);
        }
      })
      .catch(err => {
        setStatus('error');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Non sono riuscito ad aggiornare lo stato su Big Account.'
        );
      });
  }, [
    isCheckingAuth,
    isCloudAuthenticated,
    uid,
    request.clientId,
    request.deviceId,
    request.sessionId,
    request.redirectUri,
    request.state,
    safeRedirectUrl,
    resolvedApp,
  ]);

  const isRedirectVerified =
    Boolean(resolvedApp) &&
    Boolean(request.redirectUri) &&
    safeRedirectUrl &&
    doesRedirectMatchApp(request.redirectUri, resolvedApp!);

  const appName = resolvedApp?.name || request.clientId;

  return (
    <div className="min-h-screen big-canvas flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5 bg-[#E3EEFF] rounded-full px-3.5 py-1.5 shadow-sm border border-[#0066FF]/15">
            <BigHorizontalWordmark className="h-6 w-auto" />
            <span className="text-[17px] font-medium text-[#062B63] leading-none pb-0.5">
              account
            </span>
          </div>

          <button
            type="button"
            onClick={onExitLogoutMode}
            className="text-xs font-medium text-slate-600 dark:text-[#B8C2D1] hover:text-[#0066FF] dark:hover:text-white px-3 py-1.5 rounded-full big-tile-glass"
          >
            Vai a Big Account
          </button>
        </div>

        <div className="rounded-[28px] big-modal-glass p-6 space-y-5">
          {isCheckingAuth ? (
            <div className="py-10 px-4 text-center space-y-4">
              <div className="w-10 h-10 rounded-full border-[3px] border-[#0066FF]/20 border-t-[#0066FF] animate-spin mx-auto" />
              <div className="space-y-1">
                <p className="text-base font-semibold text-slate-900 dark:text-white">
                  Sto verificando il tuo account Big...
                </p>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Un istante, così chiudo la sessione di <strong>{appName}</strong> anche qui.
                </p>
              </div>
            </div>
          ) : !isCloudAuthenticated ? (
            <div className="space-y-4 text-center py-2">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Disconnessione da {appName}
              </h1>
              <p className="text-xs text-slate-600 dark:text-[#B8C2D1] leading-relaxed">
                Accedi un attimo al tuo Big Account per confermarmi quale dispositivo vuoi scollegare da{' '}
                <strong>{appName}</strong>.
              </p>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="w-full min-h-[46px] rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                <span>Accedi al tuo Big Account</span>
              </button>
              <button
                type="button"
                onClick={onExitLogoutMode}
                className="w-full min-h-[42px] rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-800 dark:text-[#DCE4F2] text-sm font-semibold"
              >
                Annulla
              </button>
            </div>
          ) : status === 'working' ? (
            <div className="py-10 px-4 text-center space-y-4">
              <div className="w-10 h-10 rounded-full border-[3px] border-[#0066FF]/20 border-t-[#0066FF] animate-spin mx-auto" />
              <div className="space-y-1">
                <p className="text-base font-semibold text-slate-900 dark:text-white">
                  Sto scollegando {appName}...
                </p>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
                  Aggiorno subito la tua dashboard Big Account.
                </p>
              </div>
            </div>
          ) : status === 'error' ? (
            <div className="space-y-4 text-center py-4">
              <div className="w-12 h-12 rounded-2xl bg-red-500/15 text-[#C7353F] dark:text-red-300 flex items-center justify-center mx-auto">
                <XCircle className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Non sono riuscito a scollegare {appName}
              </h1>
              <p className="text-xs text-slate-600 dark:text-[#B8C2D1]">{errorMsg}</p>
              <button
                type="button"
                onClick={onExitLogoutMode}
                className="w-full min-h-[44px] rounded-xl bg-[#0066FF] text-white text-sm font-semibold"
              >
                Torna a Big Account
              </button>
            </div>
          ) : (
            <div className="space-y-4 text-center py-4">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  Sessione chiusa anche qui!
                </h1>
                <p className="text-xs text-slate-600 dark:text-[#B8C2D1] leading-relaxed">
                  Ho disattivato <strong>{appName}</strong> su questo dispositivo nella tua dashboard Big Account.
                </p>
              </div>
              <div className="space-y-2 pt-1">
                {isRedirectVerified && (
                  <button
                    type="button"
                    onClick={() => window.location.assign(buildReturnUrl(request.redirectUri, 'ok'))}
                    className="w-full min-h-[44px] rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-sm font-semibold"
                  >
                    Torna a {appName}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExitLogoutMode}
                  className="w-full min-h-[42px] rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-800 dark:text-[#DCE4F2] text-sm font-semibold"
                >
                  Apri dashboard Big Account
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
