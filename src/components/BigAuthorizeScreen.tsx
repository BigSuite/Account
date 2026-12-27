import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Globe,
  LogIn,
  Shield,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { BigAuthModalMode } from './modals/BigAuthModal';
import {
  BigConnectAuthRequest,
  BigConnectScope,
  BigEcosystemApp,
  UserProfile,
} from '../types/account';
import {
  buildBigConnectCallbackUrl,
  buildBigConnectPayload,
  doesRedirectMatchApp,
  grantAppAccessInFirestore,
  isSafeRedirectUri,
  resolveAppForAuthorization,
} from '../services/bigEcosystemService';
import { BigHorizontalWordmark, GenericProductIllust } from './BigIllustrations';
import { maskEmail } from '../services/cryptoVault';
import { auth } from '../firebase';

interface BigAuthorizeScreenProps {
  request: BigConnectAuthRequest;
  user: UserProfile;
  uid?: string;
  isCloudAuthenticated: boolean;
  isCheckingAuth?: boolean;
  onOpenAuth: (mode: BigAuthModalMode) => void;
  onExitAuthorizeMode: () => void;
  onSwitchAccount: () => void;
}

export const BigAuthorizeScreen: React.FC<BigAuthorizeScreenProps> = ({
  request,
  user,
  uid,
  isCloudAuthenticated,
  isCheckingAuth = false,
  onOpenAuth,
  onExitAuthorizeMode,
  onSwitchAccount,
}) => {
  const [resolvedApp, setResolvedApp] = useState<BigEcosystemApp | null>(null);
  const [isLoadingApp, setIsLoadingApp] = useState(true);
  const [isAuthorizing, setIsAuthorizing] = useState(false);
  const [popupCompleted, setPopupCompleted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const safeUrl = isSafeRedirectUri(request.redirectUri);

  useEffect(() => {
    let active = true;
    setIsLoadingApp(true);
    resolveAppForAuthorization(request.clientId)
      .then(app => {
        if (!active) return;
        setResolvedApp(app);
        setIsLoadingApp(false);
      })
      .catch(() => {
        if (!active) return;
        setResolvedApp(null);
        setIsLoadingApp(false);
      });
    return () => {
      active = false;
    };
  }, [request.clientId, isCloudAuthenticated]);

  const effectiveRedirectUri =
    request.redirectUri || resolvedApp?.redirectUri || '';

  const isRedirectVerified =
    Boolean(resolvedApp) &&
    Boolean(effectiveRedirectUri) &&
    isSafeRedirectUri(effectiveRedirectUri) &&
    (resolvedApp ? doesRedirectMatchApp(effectiveRedirectUri, resolvedApp) : false);

  const approvedScopes: BigConnectScope[] = resolvedApp
    ? request.scopes.filter(s => resolvedApp.allowedScopes.includes(s))
    : request.scopes;

  const destinationHost = (() => {
    try {
      const parsed = new URL(effectiveRedirectUri);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.host;
      }
      return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
    } catch {
      return effectiveRedirectUri || 'URL non valido';
    }
  })();

  const handleApprove = async () => {
    if (!isCloudAuthenticated || !resolvedApp || !isRedirectVerified) return;
    setErrorMsg(null);
    setIsAuthorizing(true);

    try {
      const targetUid = auth.currentUser?.uid || uid || user.id;
      if (!targetUid) {
        throw new Error('Sessione Big Account non pronta. Riprova tra un istante.');
      }
      const grantedSession = await grantAppAccessInFirestore(targetUid, resolvedApp);
      const scopesToEmit: BigConnectScope[] = approvedScopes.includes('openid')
        ? approvedScopes
        : ['openid', ...approvedScopes];
      const payload = buildBigConnectPayload(
        user,
        resolvedApp,
        scopesToEmit,
        request.state,
        grantedSession
      );

      if (request.displayMode === 'popup' && window.opener) {
        const parsedTarget = new URL(effectiveRedirectUri);
        if ((parsedTarget.protocol === 'https:' || parsedTarget.protocol === 'http:') && parsedTarget.origin !== 'null') {
          window.opener.postMessage(payload, parsedTarget.origin);
          setPopupCompleted(true);
          setTimeout(() => {
            window.close();
          }, 700);
          return;
        }
      }

      const callbackUrl = buildBigConnectCallbackUrl(effectiveRedirectUri, payload);
      window.location.assign(callbackUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore durante l’autorizzazione.');
      setIsAuthorizing(false);
    }
  };

  const handleDeny = () => {
    if (request.displayMode === 'popup' && window.opener && safeUrl) {
      try {
        const parsedTarget = new URL(effectiveRedirectUri);
        if ((parsedTarget.protocol === 'https:' || parsedTarget.protocol === 'http:') && parsedTarget.origin !== 'null') {
          window.opener.postMessage(
            { type: 'BIG_ACCOUNT_AUTH_DENIED', error: 'access_denied', state: request.state },
            parsedTarget.origin
          );
          window.close();
          return;
        }
      } catch {
        // Fallback under
      }
    }
    if (isRedirectVerified && safeUrl) {
      try {
        const denyUrl = new URL(effectiveRedirectUri);
        const hash = new URLSearchParams({ big_error: 'access_denied', state: request.state });
        denyUrl.hash = hash.toString();
        window.location.assign(denyUrl.toString());
        return;
      } catch {
        // Fallback below
      }
    }
    onExitAuthorizeMode();
  };

  return (
    <div className="min-h-screen big-canvas flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        {/* Lockup Big Account in testa */}
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5 bg-[#E3EEFF] rounded-full px-3.5 py-1.5 shadow-sm border border-[#0066FF]/15">
            <BigHorizontalWordmark className="h-6 w-auto" />
            <span className="text-[17px] font-medium text-[#062B63] leading-none pb-0.5">account</span>
          </div>

          <button
            type="button"
            onClick={onExitAuthorizeMode}
            className="text-xs font-medium text-slate-600 dark:text-[#B8C2D1] hover:text-[#0066FF] dark:hover:text-white px-3 py-1.5 rounded-full big-tile-glass"
          >
            Torna a Big Account
          </button>
        </div>

        {/* Scheda principale Big Connect */}
        <div className="rounded-[28px] big-modal-glass p-6 space-y-5">
          {/* 1. Controllo sicurezza URL */}
          {!safeUrl && request.redirectUri !== '' ? (
            <div className="space-y-4 text-center py-4">
              <div className="w-12 h-12 rounded-2xl bg-red-500/15 text-[#C7353F] dark:text-red-300 flex items-center justify-center mx-auto">
                <XCircle className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Indirizzo di ritorno non sicuro
              </h1>
              <p className="text-xs text-slate-600 dark:text-[#B8C2D1] leading-relaxed">
                Per proteggere il tuo Big Account, i collegamenti verso piattaforme esterne accettano solo indirizzi{' '}
                <code className="font-mono">https://</code> o deep-link app Android verificati.
              </p>
              <button
                type="button"
                onClick={onExitAuthorizeMode}
                className="w-full min-h-[44px] rounded-xl bg-[#0066FF] text-white text-sm font-semibold"
              >
                Chiudi e torna al sicuro
              </button>
            </div>
          ) : popupCompleted ? (
            <div className="space-y-3 text-center py-6">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Collegamento completato!
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#B8C2D1]">
                Abbiamo connesso <strong>{resolvedApp?.name || request.clientId}</strong> al tuo Big Account. Puoi chiudere questa finestra.
              </p>
            </div>
          ) : isCheckingAuth ? (
            /* 1b. Controllo sessione attiva PRIMA di mostrare login o consenso */
            <div className="py-10 px-4 text-center space-y-4">
              <div className="w-10 h-10 rounded-full border-[3px] border-[#0066FF]/20 border-t-[#0066FF] animate-spin mx-auto" />
              <div className="space-y-1">
                <p className="text-base font-semibold text-slate-900 dark:text-white">
                  Sto verificando il tuo account Big...
                </p>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Un istante, controllo se sei già connesso su questo dispositivo così non devi rifare l’accesso.
                </p>
              </div>
            </div>
          ) : !isCloudAuthenticated ? (
            /* 2. Utente NON ancora connesso: Accedi o Crea Big Account direttamente */
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#0066FF]/12 flex items-center justify-center text-[#0066FF] dark:text-[#7EB2FF] shrink-0 overflow-hidden">
                  <GenericProductIllust
                    iconType={resolvedApp?.iconType || 'custom'}
                    logoUrl={resolvedApp?.logoUrl}
                    className="w-9 h-9"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#0066FF] dark:text-[#7EB2FF]">
                    Accedi con Big Account
                  </p>
                  <h1 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                    {resolvedApp?.name || request.clientId}
                  </h1>
                  <p className="text-xs text-slate-600 dark:text-[#A8B3C5] truncate flex items-center gap-1">
                    <Globe className="w-3 h-3 shrink-0" />
                    <span>{destinationHost}</span>
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 space-y-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Accedi prima al tuo Big Account
                </p>
                <p className="text-xs text-slate-600 dark:text-[#B8C2D1] leading-relaxed">
                  Dopo l’accesso potrai autorizzare <strong>{resolvedApp?.name || request.clientId}</strong> con un clic senza condividere la tua password.
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="w-full min-h-[46px] rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Accedi con il tuo Big Account</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="w-full min-h-[44px] rounded-xl bg-slate-900/[0.07] hover:bg-slate-900/[0.12] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-900 dark:text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Crea un nuovo Big Account</span>
                </button>
              </div>
            </div>
          ) : isLoadingApp ? (
            <div className="py-10 text-center text-sm text-slate-600 dark:text-[#B8C2D1]">
              Verifica della piattaforma nell’ecosistema Big...
            </div>
          ) : !resolvedApp ? (
            /* 3. Piattaforma non registrata */
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-500/12 border border-amber-500/25">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Piattaforma «{request.clientId}» non autorizzata
                  </h2>
                  <p className="text-xs text-slate-700 dark:text-[#DCE4F2] leading-relaxed">
                    Per proteggere il tuo Big Account, questa piattaforma deve essere abilitata dall’amministratore in Big Connect prima di collegare gli utenti.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onExitAuthorizeMode}
                className="w-full min-h-[42px] rounded-xl bg-slate-900/[0.08] dark:bg-white/[0.1] text-slate-900 dark:text-white text-sm font-semibold"
              >
                Torna al tuo Big Account
              </button>
            </div>
          ) : !isRedirectVerified ? (
            /* 4. Redirect URI non corrispondente alla piattaforma registrata */
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-red-500/12 border border-red-500/25">
                <XCircle className="w-5 h-5 text-[#C7353F] dark:text-red-300 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Dominio di ritorno non corrispondente
                  </h2>
                  <p className="text-xs text-slate-700 dark:text-[#DCE4F2] leading-relaxed">
                    La piattaforma <strong>{resolvedApp.name}</strong> accetta collegamenti solo verso{' '}
                    <code className="font-mono">{new URL(resolvedApp.redirectUri).host}</code>, ma è stato richiesto{' '}
                    <code className="font-mono">{destinationHost}</code>.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onExitAuthorizeMode}
                className="w-full min-h-[44px] rounded-xl bg-slate-900/[0.08] dark:bg-white/[0.1] text-slate-900 dark:text-white text-sm font-semibold"
              >
                Annulla e torna alla dashboard
              </button>
            </div>
          ) : (
            /* 5. Schermata ufficiale di consenso Big Connect */
            <div className="space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-[#0066FF]/12 flex items-center justify-center text-[#0066FF] dark:text-[#7EB2FF] shrink-0 overflow-hidden">
                  <GenericProductIllust
                    iconType={resolvedApp.iconType}
                    logoUrl={resolvedApp.logoUrl}
                    className="w-9 h-9"
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
                    {resolvedApp.name} chiede di collegarsi
                  </h1>
                  <p className="text-xs text-slate-600 dark:text-[#A8B3C5] truncate flex items-center gap-1 mt-0.5">
                    <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{destinationHost}</span>
                  </p>
                </div>
              </div>

              {/* Account selezionato su questo dispositivo */}
              <div className="p-3.5 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500 dark:text-[#9AA5B7]">Accesso come:</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {`${user.firstName} ${user.lastName}`.trim() || 'Utente Big'}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-[#9AA5B7] truncate">
                    ID Big: {user.id.slice(0, 14)}…
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSwitchAccount}
                  className="text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline shrink-0"
                >
                  Cambia
                </button>
              </div>

              {/* Dati minimi condivisi */}
              <div className="p-4 rounded-2xl bg-white/55 dark:bg-white/[0.04] border border-slate-900/10 dark:border-white/10 space-y-2.5 text-xs">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Cosa riceverà {resolvedApp.name}:
                </p>
                <ul className="space-y-1.5 text-slate-700 dark:text-[#DCE4F2]">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Identificativo Big univoco (per riconoscerti tra le sessioni)</span>
                  </li>
                  {approvedScopes.includes('profile') && (
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        Nome visualizzato:{' '}
                        <strong>{user.firstName}</strong>
                      </span>
                    </li>
                  )}
                  {approvedScopes.includes('email') ? (
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>Email di recupero: {maskEmail(user.email)}</span>
                    </li>
                  ) : (
                    <li className="flex items-center gap-2 text-slate-500 dark:text-[#9AA5B7]">
                      <Shield className="w-4 h-4 shrink-0" />
                      <span>La tua email di recupero resta privata (non condivisa)</span>
                    </li>
                  )}
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-950 dark:text-emerald-200 flex items-start gap-2">
                <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Piattaforma autonoma:</strong> {resolvedApp.name} non riceverà mai la tua password e potrai revocare questo accesso in qualsiasi momento da Big Account.
                </span>
              </div>

              {errorMsg && (
                <p className="text-xs text-[#C7353F] dark:text-red-300 font-medium">{errorMsg}</p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleDeny}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900/[0.06] hover:bg-slate-900/[0.11] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-[#DCE4F2] text-sm font-semibold transition-colors"
                >
                  Rifiuta
                </button>
                <button
                  type="button"
                  disabled={isAuthorizing}
                  onClick={handleApprove}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  <span>{isAuthorizing ? 'Collegamento...' : 'Consenti e Continua'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
