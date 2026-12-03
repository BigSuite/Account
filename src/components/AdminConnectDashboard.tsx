import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Globe,
  ImagePlus,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { BigConnectScope, BigEcosystemApp } from '../types/account';
import { buildBigEmailTemplates } from '../services/emailTemplates';
import {
  AdminAuthStatus,
  buildStandardIntegrationSnippets,
  claimAdminPasscode,
  deleteAdminApp,
  fetchAdminApps,
  getAdminStatus,
  loginAdminPasscode,
  resizeImageFileToDataUrl,
  sanitizeClientId,
  saveAdminApp,
} from '../services/bigEcosystemService';
import { BigHorizontalWordmark, GenericProductIllust } from './BigIllustrations';

interface AdminConnectDashboardProps {
  isCloudAuthenticated: boolean;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onExit: () => void;
  onTestAuthorizeFlow: (app: BigEcosystemApp) => void;
  onShowFeedback: (message: string) => void;
}

export const AdminConnectDashboard: React.FC<AdminConnectDashboardProps> = ({
  isCloudAuthenticated,
  onOpenAuth,
  onExit,
  onTestAuthorizeFlow,
  onShowFeedback,
}) => {
  // Token admin custodito esclusivamente in memoria React (mai in localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  const [apps, setApps] = useState<BigEcosystemApp[]>([]);
  const [isLoadingApps, setIsLoadingApps] = useState(false);
  const [selectedApp, setSelectedApp] = useState<BigEcosystemApp | null>(null);

  // Form registrazione/modifica piattaforma
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [name, setName] = useState('');
  const [clientId, setClientId] = useState('');
  const [homepageUrl, setHomepageUrl] = useState('');
  const [redirectUri, setRedirectUri] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | undefined>(undefined);
  const [allowProfile, setAllowProfile] = useState(true);
  const [allowEmail, setAllowEmail] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSavingApp, setIsSavingApp] = useState(false);
  const [isProcessingLogo, setIsProcessingLogo] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [snippetTargetBase, setSnippetTargetBase] = useState<'github' | 'current'>('github');
  const [platformKind, setPlatformKind] = useState<'web' | 'apk'>('web');
  const [emailPreviewKind, setEmailPreviewKind] = useState<'verification' | 'recovery'>('verification');

  const detectedCurrentBaseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname.replace(/\/index\.html$/i, '').replace(/\/$/, '')}`
      : 'https://bigsuite.github.io/account';

  const activeSnippetBaseUrl =
    snippetTargetBase === 'github' ? 'https://bigsuite.github.io/account' : detectedCurrentBaseUrl;

  const emailTemplates = buildBigEmailTemplates(activeSnippetBaseUrl);

  useEffect(() => {
    let active = true;
    setIsLoadingStatus(true);
    getAdminStatus(adminToken)
      .then(status => {
        if (!active) return;
        setAuthStatus(status);
        setIsLoadingStatus(false);
      })
      .catch(() => {
        if (!active) return;
        setAuthStatus({
          mode: 'cloud',
          configuredByEnv: false,
          isClaimed: false,
          authenticated: false,
          requiresFirebaseSignIn: !isCloudAuthenticated,
        });
        setIsLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [adminToken, isCloudAuthenticated]);

  const loadApps = async (token: string) => {
    setIsLoadingApps(true);
    try {
      const list = await fetchAdminApps(token);
      setApps(list);
      setSelectedApp(prev => {
        if (prev) {
          const refreshed = list.find(a => a.clientId === prev.clientId);
          if (refreshed) return refreshed;
        }
        return list[0] || null;
      });
    } catch (err) {
      setAdminToken(null);
      setAuthError(err instanceof Error ? err.message : 'Sessione scaduta.');
    } finally {
      setIsLoadingApps(false);
    }
  };

  const handleUnlockOrClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!passcode.trim()) {
      setAuthError('Inserisci la password amministratore.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      let session: { token: string; expiresAt: number };
      if (!authStatus?.isClaimed) {
        if (passcode.trim().length < 8) {
          setAuthError('Scegli una password di almeno 8 caratteri.');
          setIsSubmittingAuth(false);
          return;
        }
        if (passcode !== confirmPasscode) {
          setAuthError('Le due password non corrispondono.');
          setIsSubmittingAuth(false);
          return;
        }
        session = await claimAdminPasscode(passcode.trim());
        onShowFeedback('Password amministratore configurata con successo.');
      } else {
        session = await loginAdminPasscode(passcode.trim());
      }

      setAdminToken(session.token);
      setPasscode('');
      setConfirmPasscode('');
      await loadApps(session.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Accesso non riuscito.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const resetForm = () => {
    setIsEditingExisting(false);
    setName('');
    setClientId('');
    setHomepageUrl('');
    setRedirectUri('');
    setDescription('');
    setLogoUrl(undefined);
    setAllowProfile(true);
    setAllowEmail(false);
    setFormError('');
  };

  const startEditApp = (app: BigEcosystemApp) => {
    setIsEditingExisting(true);
    setName(app.name);
    setClientId(app.clientId);
    setHomepageUrl(app.homepageUrl);
    setRedirectUri(app.redirectUri);
    setDescription(app.description);
    setLogoUrl(app.logoUrl);
    setAllowProfile(app.allowedScopes.includes('profile'));
    setAllowEmail(app.allowedScopes.includes('email'));
    setFormError('');
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setIsProcessingLogo(true);
    try {
      const compactUrl = await resizeImageFileToDataUrl(file, 160, 56000);
      setLogoUrl(compactUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Impossibile leggere il logo selezionato.');
    } finally {
      setIsProcessingLogo(false);
      e.target.value = '';
    }
  };

  const handleSavePlatform = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setFormError('');

    const cleanId = sanitizeClientId(clientId || name);
    const cleanRedirect = redirectUri.trim();
    const cleanHome = homepageUrl.trim() || cleanRedirect;

    if (cleanId.length < 2 || !name.trim()) {
      setFormError('Inserisci almeno il nome della piattaforma e un Client ID valido.');
      return;
    }

    const allowedScopes: BigConnectScope[] = ['openid'];
    if (allowProfile) allowedScopes.push('profile');
    if (allowEmail) allowedScopes.push('email');

    setIsSavingApp(true);
    try {
      const saved = await saveAdminApp(adminToken, {
        clientId: cleanId,
        name: name.trim(),
        description: description.trim() || `Accesso unificato per ${name.trim()}`,
        homepageUrl: cleanHome,
        redirectUri: cleanRedirect,
        logoUrl,
        allowedScopes,
      });
      onShowFeedback(`Piattaforma "${saved.name}" salvata nell’ecosistema Big.`);
      resetForm();
      await loadApps(adminToken);
      setSelectedApp(saved);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Errore durante il salvataggio.');
    } finally {
      setIsSavingApp(false);
    }
  };

  const handleDeletePlatform = async (target: BigEcosystemApp) => {
    if (!adminToken) return;
    try {
      await deleteAdminApp(adminToken, target.clientId);
      onShowFeedback(`Piattaforma "${target.name}" rimossa.`);
      if (selectedApp?.clientId === target.clientId) {
        setSelectedApp(null);
      }
      if (isEditingExisting && clientId === target.clientId) {
        resetForm();
      }
      await loadApps(adminToken);
    } catch (err) {
      onShowFeedback(err instanceof Error ? err.message : 'Errore durante la rimozione.');
    }
  };

  const handleCopy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(label);
      onShowFeedback('Codice copiato negli appunti');
      setTimeout(() => setCopiedId(null), 1800);
    });
  };

  const snippets = selectedApp
    ? buildStandardIntegrationSnippets(activeSnippetBaseUrl, selectedApp)
    : null;

  return (
    <div className="min-h-screen big-canvas px-4 sm:px-6 py-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Intestazione Area Admin Segreta */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExit}
              className="min-h-[40px] px-3.5 py-2 rounded-full big-tile-glass text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] inline-flex items-center gap-1.5 hover:scale-[1.02] transition-transform"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Torna a Big Account</span>
            </button>

            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0066FF]/12 border border-[#0066FF]/25 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF]">
              <ShieldCheck className="w-4 h-4" />
              <span>Console Admin · Big Connect</span>
            </div>
          </div>

          {adminToken && (
            <button
              type="button"
              onClick={() => {
                setAdminToken(null);
                setApps([]);
                setSelectedApp(null);
                resetForm();
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-full bg-red-500/12 border border-red-500/25 text-xs font-semibold text-[#C7353F] dark:text-red-300 inline-flex items-center gap-1.5 hover:bg-red-500/20 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Blocca Console</span>
            </button>
          )}
        </header>

        {/* Schermata Password / Prima Configurazione Admin */}
        {!adminToken ? (
          <div className="max-w-md mx-auto pt-8">
            <div className="rounded-[28px] big-modal-glass p-6 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#0066FF]/14 flex items-center justify-center text-[#0066FF] dark:text-[#7EB2FF]">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                    {isLoadingStatus
                      ? 'Verifica accesso...'
                      : authStatus?.requiresFirebaseSignIn
                      ? 'Accedi come Amministratore'
                      : authStatus?.notAdminOwner
                      ? 'Console riservata al proprietario'
                      : authStatus?.isClaimed
                      ? 'Area riservata Big Connect'
                      : 'Imposta password Admin'}
                  </h1>
                  <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
                    {authStatus?.requiresFirebaseSignIn
                      ? 'In modalità GitHub Pages è necessario accedere prima con il tuo Big Account amministratore.'
                      : authStatus?.notAdminOwner
                      ? 'L’amministrazione Big Connect è già collegata a un altro Big Account proprietario.'
                      : authStatus?.isClaimed
                      ? 'Inserisci la password amministratore per gestire le piattaforme e i loghi.'
                      : 'Configurazione iniziale: crea la password segreta per amministrare le piattaforme Big.'}
                  </p>
                </div>
              </div>

              {!isLoadingStatus && authStatus?.requiresFirebaseSignIn ? (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="w-full min-h-[46px] rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Accedi al tuo Big Account</span>
                </button>
              ) : !isLoadingStatus && authStatus?.notAdminOwner ? (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="w-full min-h-[44px] rounded-xl bg-slate-900/[0.08] dark:bg-white/[0.1] text-slate-900 dark:text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Cambia Big Account</span>
                </button>
              ) : !isLoadingStatus && (
                <form onSubmit={handleUnlockOrClaim} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                      {authStatus?.isClaimed ? 'Password amministratore' : 'Nuova password amministratore'}
                    </label>
                    <input
                      type="password"
                      required
                      autoFocus
                      value={passcode}
                      onChange={e => setPasscode(e.target.value)}
                      placeholder="Almeno 8 caratteri"
                      className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                    />
                  </div>

                  {!authStatus?.isClaimed && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                        Conferma password
                      </label>
                      <input
                        type="password"
                        required
                        value={confirmPasscode}
                        onChange={e => setConfirmPasscode(e.target.value)}
                        placeholder="Ripeti la password"
                        className="w-full px-3.5 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                      />
                    </div>
                  )}

                  {authError && (
                    <p className="text-xs text-[#C7353F] dark:text-red-300 font-medium">{authError}</p>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="w-full min-h-[46px] rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {isSubmittingAuth
                        ? 'Verifica...'
                        : authStatus?.isClaimed
                        ? 'Sblocca Console Admin'
                        : 'Salva password e accedi'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          /* Console Admin Sbloccata: Gestione Piattaforme + Upload Logo + Codice Integrazione */
          <div className="space-y-4">
            <div className="rounded-2xl big-tile-glass px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-slate-700 dark:text-[#DCE4F2]">
                <Globe className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                <span>
                  Tutte le piattaforme salvate qui sono <strong>attive globalmente per qualsiasi Big Account</strong> (web e App Android .APK).
                </span>
              </div>
              {authStatus?.mode === 'server' && !isCloudAuthenticated && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-3 py-1.5 rounded-xl bg-[#0066FF]/12 text-[#0066FF] dark:text-[#7EB2FF] font-semibold hover:bg-[#0066FF]/20 transition-colors shrink-0"
                >
                  Accedi per sincronizzare nel cloud
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Colonna sinistra: Form aggiunta/modifica piattaforma */}
            <div className="lg:col-span-5 rounded-[26px] big-modal-glass p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {isEditingExisting ? `Modifica ${name || clientId}` : 'Nuova piattaforma Big Connect'}
                </h2>
                {isEditingExisting && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-[#A8B3C5] dark:hover:text-white inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Annulla</span>
                  </button>
                )}
              </div>

              <form onSubmit={handleSavePlatform} className="space-y-3.5">
                {/* Upload Logo come immagine */}
                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1.5">
                    Logo piattaforma (immagine)
                  </label>
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-2xl bg-slate-900/[0.05] dark:bg-white/[0.08] border border-slate-900/10 dark:border-white/15 flex items-center justify-center overflow-hidden shrink-0">
                      {logoUrl ? (
                        <img
                          src={logoUrl}
                          alt="Anteprima logo"
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <GenericProductIllust iconType="custom" className="w-8 h-8" />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="cursor-pointer min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0066FF]/12 hover:bg-[#0066FF]/20 text-[#0066FF] dark:text-[#7EB2FF] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors">
                        <ImagePlus className="w-4 h-4" />
                        <span>{isProcessingLogo ? 'Ridimensiono...' : 'Carica immagine'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>

                      {logoUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoUrl(undefined)}
                          className="text-xs text-[#C7353F] dark:text-red-300 hover:underline px-2 py-1"
                        >
                          Rimuovi
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                    Nome piattaforma <span className="text-[#C7353F]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={e => {
                      const val = e.target.value;
                      setName(val);
                      if (!isEditingExisting) {
                        setClientId(sanitizeClientId(val));
                      }
                    }}
                    placeholder="Es. La mia piattaforma web"
                    className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                    Client ID univoco <span className="text-[#C7353F]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isEditingExisting}
                    value={clientId}
                    onChange={e => setClientId(sanitizeClientId(e.target.value))}
                    placeholder="es. mia-piattaforma"
                    className="w-full px-3 py-2 text-sm font-mono bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] disabled:opacity-60"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1.5">
                    Tipo di piattaforma
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.07] text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setPlatformKind('web')}
                      className={`py-1.5 px-2 rounded-lg transition-colors ${
                        platformKind === 'web'
                          ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-[#A8B3C5]'
                      }`}
                    >
                      Sito Web (qualsiasi dominio)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlatformKind('apk')}
                      className={`py-1.5 px-2 rounded-lg transition-colors ${
                        platformKind === 'apk'
                          ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-[#A8B3C5]'
                      }`}
                    >
                      App Android (.APK)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                    {platformKind === 'apk'
                      ? 'Deep-Link di ritorno APK (Redirect URI)'
                      : 'URL di ritorno autorizzato (Redirect URI)'}{' '}
                    <span className="text-[#C7353F]">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="url"
                    required
                    value={redirectUri}
                    onChange={e => setRedirectUri(e.target.value)}
                    placeholder={
                      platformKind === 'apk'
                        ? 'bigsearch://auth/callback (oppure https://...)'
                        : 'https://tuodominio.it/callback o https://bigsuite.github.io/app/'
                    }
                    className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-[#A8B3C5] mt-1">
                    {platformKind === 'apk'
                      ? 'Supporta schemi deep-link Android (es. miaapp://callback) e App Links https://.'
                      : 'Accetta qualsiasi dominio HTTPS valido (GitHub Pages, domini personalizzati, ecc.).'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                    {platformKind === 'apk' ? 'Sito / Scheda App' : 'URL Homepage'}{' '}
                    <span className="font-normal text-slate-500">(opzionale)</span>
                  </label>
                  <input
                    type="text"
                    inputMode="url"
                    value={homepageUrl}
                    onChange={e => setHomepageUrl(e.target.value)}
                    placeholder={
                      platformKind === 'apk'
                        ? 'https://bigsuite.github.io/app oppure bigsearch://home'
                        : 'https://tuodominio.it'
                    }
                    className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                    Descrizione breve
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="Cosa fa questa piattaforma"
                    className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
                  />
                </div>

                <div className="p-3 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] space-y-2 text-xs">
                  <p className="font-semibold text-slate-800 dark:text-[#DCE4F2]">
                    Dati autorizzabili con «Accedi con Big Account»:
                  </p>
                  <label className="flex items-center gap-2 text-slate-700 dark:text-[#DCE4F2]">
                    <input type="checkbox" checked disabled className="rounded accent-[#0066FF]" />
                    <span>Identificativo univoco Big (openid · obbligatorio)</span>
                  </label>
                  <label className="flex items-center gap-2 text-slate-700 dark:text-[#DCE4F2] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowProfile}
                      onChange={e => setAllowProfile(e.target.checked)}
                      className="rounded accent-[#0066FF]"
                    />
                    <span>Nome o nickname pubblico (profile)</span>
                  </label>
                  <label className="flex items-center gap-2 text-slate-700 dark:text-[#DCE4F2] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowEmail}
                      onChange={e => setAllowEmail(e.target.checked)}
                      className="rounded accent-[#0066FF]"
                    />
                    <span>Email di recupero (email · solo se richiesta)</span>
                  </label>
                </div>

                {formError && (
                  <p className="text-xs text-[#C7353F] dark:text-red-300 font-medium">{formError}</p>
                )}

                <button
                  type="submit"
                  disabled={isSavingApp || isProcessingLogo}
                  className="w-full min-h-[44px] rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {isSavingApp
                      ? 'Salvataggio...'
                      : isEditingExisting
                      ? 'Aggiorna piattaforma'
                      : 'Registra piattaforma'}
                  </span>
                </button>
              </form>
            </div>

            {/* Colonna destra: Piattaforme registrate & Codice pronto */}
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-[26px] big-modal-glass p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Piattaforme abilitate ({apps.length})
                  </h2>
                  {isLoadingApps && (
                    <span className="text-xs text-slate-500 dark:text-[#A8B3C5]">Aggiornamento...</span>
                  )}
                </div>

                {apps.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.04] border border-dashed border-slate-900/15 dark:border-white/15 text-center space-y-1.5">
                    <p className="text-sm font-semibold text-slate-800 dark:text-white">
                      Nessuna piattaforma ancora registrata
                    </p>
                    <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
                      Usa il modulo qui accanto per aggiungere il tuo primo sito o servizio e caricarne il logo.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {apps.map(app => {
                      const isSelected = selectedApp?.clientId === app.clientId;
                      return (
                        <div
                          key={app.clientId}
                          onClick={() => setSelectedApp(app)}
                          className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'bg-[#0066FF]/12 border-[#0066FF]/45'
                              : 'bg-white/60 dark:bg-white/[0.04] border-slate-900/10 dark:border-white/10 hover:border-[#0066FF]/30'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <GenericProductIllust
                              iconType={app.iconType}
                              logoUrl={app.logoUrl}
                              className="w-10 h-10 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {app.name}
                              </p>
                              <p className="text-[11px] font-mono text-slate-600 dark:text-[#A8B3C5] truncate">
                                {app.clientId} · {app.redirectUri}
                              </p>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={e => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => startEditApp(app)}
                              className="p-2 rounded-xl text-slate-600 dark:text-[#B8C2D1] hover:bg-slate-900/10 dark:hover:bg-white/10"
                              title="Modifica piattaforma e logo"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePlatform(app)}
                              className="p-2 rounded-xl text-[#C7353F] dark:text-red-300 hover:bg-red-500/15"
                              title="Elimina piattaforma"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedApp && snippets && (
                <div className="rounded-[26px] big-modal-glass p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <GenericProductIllust
                        iconType={selectedApp.iconType}
                        logoUrl={selectedApp.logoUrl}
                        className="w-9 h-9 shrink-0"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          Codice «Accedi con Big Account» per {selectedApp.name}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-[#A8B3C5] truncate">
                          Incolla questo snippet nella piattaforma per aprire il consenso Big Connect
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onTestAuthorizeFlow(selectedApp)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Testa schermata accesso</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Selettore URL Big Account (GitHub Pages vs URL locale/anteprima) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05]">
                    <span className="text-[11px] font-medium text-slate-700 dark:text-[#DCE4F2]">
                      Indirizzo Big Account nello snippet:
                    </span>
                    <div className="inline-flex rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.08] p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setSnippetTargetBase('github')}
                        className={`px-2.5 py-1 rounded-lg transition-colors ${
                          snippetTargetBase === 'github'
                            ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-[#A8B3C5]'
                        }`}
                      >
                        bigsuite.github.io/account
                      </button>
                      <button
                        type="button"
                        onClick={() => setSnippetTargetBase('current')}
                        className={`px-2.5 py-1 rounded-lg transition-colors ${
                          snippetTargetBase === 'current'
                            ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-[#A8B3C5]'
                        }`}
                      >
                        URL corrente
                      </button>
                    </div>
                  </div>

                  {/* React / Vite Snippet */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2]">
                        React / TypeScript
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('react', snippets.reactSnippet)}
                        className="text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] inline-flex items-center gap-1 hover:underline"
                      >
                        {copiedId === 'react' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'react' ? 'Copiato' : 'Copia React'}</span>
                      </button>
                    </div>
                    <pre className="p-3 rounded-2xl bg-slate-950/90 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-48">
                      {snippets.reactSnippet}
                    </pre>
                  </div>

                  {/* HTML Snippet */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2]">
                        HTML / JavaScript statico
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('html', snippets.htmlSnippet)}
                        className="text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] inline-flex items-center gap-1 hover:underline"
                      >
                        {copiedId === 'html' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'html' ? 'Copiato' : 'Copia HTML'}</span>
                      </button>
                    </div>
                    <pre className="p-3 rounded-2xl bg-slate-950/90 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-40">
                      {snippets.htmlSnippet}
                    </pre>
                  </div>

                  {/* Android (.APK) Snippet */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2]">
                        App Android (.APK) · Manifest &amp; Kotlin
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('android', snippets.androidSnippet)}
                        className="text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] inline-flex items-center gap-1 hover:underline"
                      >
                        {copiedId === 'android' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'android' ? 'Copiato' : 'Copia Android'}</span>
                      </button>
                    </div>
                    <pre className="p-3 rounded-2xl bg-slate-950/90 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-44">
                      {snippets.androidSnippet}
                    </pre>
                  </div>
                </div>
              )}

              {/* Sezione Template Email in Italiano con logo Big Account */}
              <div className="rounded-[26px] big-modal-glass p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#0066FF]/12 text-[#0066FF] dark:text-[#7EB2FF] flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Email di verifica e recupero in italiano
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
                        Firebase invia già queste email direttamente senza servizi esterni. Imposta «Big Account» come nome pubblico nelle impostazioni del progetto Firebase e incolla il testo qui sotto in Authentication → Templates (sostituendo il finale predefinito «%APP_NAME% team»).
                      </p>
                    </div>
                  </div>

                  <div className="inline-flex rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.08] p-0.5 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setEmailPreviewKind('verification')}
                      className={`px-3 py-1.5 rounded-lg transition-colors ${
                        emailPreviewKind === 'verification'
                          ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-[#A8B3C5]'
                      }`}
                    >
                      Verifica email
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmailPreviewKind('recovery')}
                      className={`px-3 py-1.5 rounded-lg transition-colors ${
                        emailPreviewKind === 'recovery'
                          ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-[#A8B3C5]'
                      }`}
                    >
                      Recupero password
                    </button>
                  </div>
                </div>

                {/* Modello visivo email con logo Big Account */}
                {(() => {
                  const activeTpl = emailTemplates[emailPreviewKind];
                  const isVerify = emailPreviewKind === 'verification';
                  return (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-slate-900/10 dark:border-white/15 bg-[#eef3fb] p-4 text-[#141923]">
                        <div className="max-w-md mx-auto rounded-2xl bg-white border border-[#d7e3f7] shadow-sm overflow-hidden">
                          <div className="px-5 py-4 bg-gradient-to-br from-[#eef4ff] to-white border-b border-[#e6eefb]">
                            <div className="inline-flex items-center gap-1.5 bg-[#E3EEFF] rounded-full px-3.5 py-1 border border-[#0066FF]/18">
                              <BigHorizontalWordmark className="h-5 w-auto" />
                              <span className="text-[14px] font-medium text-[#062B63] leading-none pb-0.5">
                                account
                              </span>
                            </div>
                            <p className="mt-2.5 text-[11px] font-semibold text-[#0066FF]">
                              {isVerify
                                ? 'Sicurezza · Verifica email di recupero'
                                : 'Sicurezza · Recupero accesso'}
                            </p>
                          </div>

                          <div className="p-5 space-y-3">
                            <p className="text-base font-bold text-[#141923]">
                              {isVerify
                                ? 'Conferma la tua email di recupero'
                                : 'Reimposta la tua password'}
                            </p>
                            <p className="text-xs text-[#3b4658] leading-relaxed">
                              {isVerify
                                ? 'Ciao! Hai associato questo indirizzo email come recapito di sicurezza del tuo Big Account.'
                                : 'Ciao! Abbiamo ricevuto una richiesta per impostare una nuova password sul tuo Big Account.'}
                            </p>
                            <div className="p-3 rounded-xl bg-[#f4f8ff] border border-[#d9e7ff] text-[11px] text-[#062B63] leading-relaxed">
                              <strong>Cos’è Big Account?</strong> Big Account è la piattaforma di accesso unico per i siti web e le app Android dell’ecosistema Big.
                            </div>
                            <span className="inline-block px-4 py-2 rounded-xl bg-[#0066FF] text-white text-xs font-semibold">
                              {isVerify ? 'Conferma indirizzo email' : 'Imposta nuova password'}
                            </span>
                          </div>

                          <div className="px-5 py-3 bg-[#f8fafe] border-t border-[#edf2fa] text-[11px] text-[#738094]">
                            <strong className="text-[#141923]">Big Account</strong> · by The Big Project
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              `email-text-${activeTpl.id}`,
                              `Nome mittente: ${activeTpl.senderName}\nOggetto: ${activeTpl.subject}\n\n${activeTpl.firebaseConsoleBody}`
                            )
                          }
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900/[0.06] hover:bg-slate-900/[0.11] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-semibold text-slate-800 dark:text-white inline-flex items-center gap-1.5"
                        >
                          {copiedId === `email-text-${activeTpl.id}` ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>Copia testo per Firebase Console</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopy(`email-html-${activeTpl.id}`, activeTpl.htmlBody)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0066FF]/12 hover:bg-[#0066FF]/20 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] inline-flex items-center gap-1.5"
                        >
                          {copiedId === `email-html-${activeTpl.id}` ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>Copia HTML grafico completo (con logo)</span>
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
          </div>
        )}
      </div>
    </div>
  );
};
