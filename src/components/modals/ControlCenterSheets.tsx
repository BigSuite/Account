import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  KeyRound,
  Shield,
  Smartphone,
  Globe,
  LogOut,
  ExternalLink,
  Database,
  Edit2,
  Check,
  Lock,
  MailCheck,
  RefreshCw,
  AlertCircle,
  Eye,
  EyeOff,
} from 'lucide-react';
import { DeviceSession, PasskeyCredential, ProductGrant, UserProfile } from '../../types/account';
import { isProductConnectedOnAnyDevice } from '../../services/bigEcosystemService';
import { maskEmail } from '../../services/cryptoVault';
import { EmailEnvelopeIllust } from '../BigIllustrations';
import { MorphingDialog } from './MorphingDialog';

interface SecurityOverviewModalProps {
  isOpen: boolean;
  passkeys: PasskeyCredential[];
  questionsCount?: number;
  onClose: () => void;
  onOpenPassword: () => void;
  onOpenPasskeys: () => void;
  onOpenRecovery?: () => void;
}

export const SecurityOverviewModal: React.FC<SecurityOverviewModalProps> = ({
  isOpen,
  passkeys,
  questionsCount = 0,
  onClose,
  onOpenPassword,
  onOpenPasskeys,
  onOpenRecovery,
}) => {
  return (
    <MorphingDialog isOpen={isOpen} layoutId="morph-security" onClose={onClose} maxWidthClass="max-w-md">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <Shield className="w-5 h-5 text-[#0066FF] dark:text-[#7EB2FF]" />
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Sicurezza account</h3>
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

      <div className="mt-5 space-y-3">
        <div className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Password · Attiva</p>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5">
              Metodo di accesso principale e chiave di protezione profilo
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPassword();
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-xs font-semibold shrink-0 transition-colors"
          >
            Cambia
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Passkey · {passkeys.length > 0 ? `Attiva (${passkeys.length})` : 'Non configurata'}
            </p>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5">
              Accesso rapido 1-Tap con impronta o volto del dispositivo
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPasskeys();
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900/[0.08] hover:bg-slate-900/[0.14] dark:bg-white/[0.1] dark:hover:bg-white/[0.16] text-slate-900 dark:text-white text-xs font-semibold shrink-0 transition-colors flex items-center gap-1.5"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{passkeys.length > 0 ? 'Gestisci' : 'Aggiungi'}</span>
          </button>
        </div>

        {onOpenRecovery && (
          <div className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Domande di recupero · {questionsCount > 0 ? `Attive (${questionsCount})` : 'Non configurate'}
              </p>
              <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5">
                Almeno una tra Passkey e Domande di recupero è obbligatoria
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRecovery();
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900/[0.08] hover:bg-slate-900/[0.14] dark:bg-white/[0.1] dark:hover:bg-white/[0.16] text-slate-900 dark:text-white text-xs font-semibold shrink-0 transition-colors"
            >
              {questionsCount > 0 ? 'Gestisci' : 'Aggiungi'}
            </button>
          </div>
        )}
      </div>
    </MorphingDialog>
  );
};

interface DevicesModalProps {
  isOpen: boolean;
  sessions: DeviceSession[];
  onClose: () => void;
  onRenameDevice: (deviceId: string, newName: string) => Promise<void>;
  onRevokeSession: (session: DeviceSession) => void;
  onDisconnectAll: () => void;
}

export const DevicesModal: React.FC<DevicesModalProps> = ({
  isOpen,
  sessions,
  onClose,
  onRenameDevice,
  onRevokeSession,
  onDisconnectAll,
}) => {
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [renameError, setRenameError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setEditingDeviceId(null);
      setDraftName('');
      setRenameError('');
    }
  }, [isOpen]);

  const otherSessions = sessions.filter(s => !s.isCurrentDevice);

  const getSharedOsHint = (session: DeviceSession): string | null => {
    const siblings = sessions.filter(
      other => other.id !== session.id && other.operatingSystem === session.operatingSystem
    );
    if (siblings.length === 0) return null;
    const hasDifferentBrowser = siblings.some(other => other.browser !== session.browser);
    if (hasDifferentBrowser) {
      return `Altro browser su ${session.operatingSystem} (${session.browser})`;
    }
    return `Altra finestra o profilo (${session.browser})`;
  };

  const handleSaveRename = async (deviceId: string) => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      setRenameError('Inserisci un nome per questo dispositivo.');
      return;
    }
    setRenameError('');
    setSavingId(deviceId);
    try {
      await onRenameDevice(deviceId, trimmed);
      setEditingDeviceId(null);
      setDraftName('');
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : 'Impossibile rinominare il dispositivo.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <MorphingDialog isOpen={isOpen} layoutId="morph-devices" onClose={onClose} maxWidthClass="max-w-lg">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <Smartphone className="w-5 h-5 text-[#0066FF] dark:text-[#7EB2FF]" />
          <div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Dispositivi e sessioni</h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
              Rinomina i tuoi dispositivi o chiudi sessioni su altri browser
            </p>
          </div>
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

      {renameError && (
        <div className="mt-3 p-2.5 rounded-xl bg-red-500/12 border border-red-500/25 text-xs text-[#C7353F] dark:text-red-300">
          {renameError}
        </div>
      )}

      <div className="mt-4 space-y-2.5 max-h-[56vh] overflow-y-auto pr-0.5">
        {sessions.map(session => {
          const isEditing = editingDeviceId === session.id;
          const sharedOsHint = getSharedOsHint(session);

          return (
            <div
              key={session.id}
              className="p-3.5 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.07] dark:border-white/[0.08] space-y-2"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                    {session.isCurrentDevice ? (
                      <Smartphone className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
                    ) : (
                      <Globe className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftName}
                          onChange={e => setDraftName(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveRename(session.id);
                            } else if (e.key === 'Escape') {
                              setEditingDeviceId(null);
                            }
                          }}
                          autoFocus
                          maxLength={80}
                          className="w-full px-2.5 py-1 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-[#0066FF] rounded-lg focus:outline-none"
                          placeholder="Es. Smartphone personale"
                        />
                        <button
                          type="button"
                          disabled={savingId === session.id}
                          onClick={() => handleSaveRename(session.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#0066FF] text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {session.deviceName}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDeviceId(session.id);
                            setDraftName(session.deviceName);
                            setRenameError('');
                          }}
                          className="p-1 rounded-md text-slate-400 hover:text-[#0066FF] dark:text-[#9AA5B7] dark:hover:text-[#7EB2FF] shrink-0 transition-colors"
                          title="Rinomina dispositivo"
                          aria-label={`Rinomina ${session.deviceName}`}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <p className="text-xs text-slate-600 dark:text-[#A8B3C5] truncate">
                      {session.isCurrentDevice
                        ? `Attivo ora · ${session.operatingSystem} (${session.browser})`
                        : `${session.operatingSystem} · ${session.browser}`}
                    </p>
                  </div>
                </div>

                {!session.isCurrentDevice && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRevokeSession(session);
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900/[0.07] hover:bg-red-500/15 dark:bg-white/[0.08] dark:hover:bg-red-500/20 text-slate-700 hover:text-red-600 dark:text-[#DCE4F2] dark:hover:text-red-300 text-xs font-semibold shrink-0 transition-colors"
                  >
                    Disconnetti
                  </button>
                )}
              </div>

              {sharedOsHint && (
                <div className="pl-12">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0066FF]/10 text-[#0066FF] dark:text-[#7EB2FF] text-[11px] font-medium">
                    <span>{sharedOsHint}</span>
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {otherSessions.length > 0 && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onDisconnectAll();
          }}
          className="mt-4 w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-slate-900/[0.07] hover:bg-red-500/15 dark:bg-white/[0.08] dark:hover:bg-red-500/20 text-slate-900 hover:text-red-700 dark:text-white dark:hover:text-red-200 text-sm font-medium transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Disconnetti tutti gli altri dispositivi</span>
        </button>
      )}
    </MorphingDialog>
  );
};

interface EmailVerifiedModalProps {
  isOpen: boolean;
  user: UserProfile;
  isCloudAuthenticated?: boolean;
  onResendVerification?: (password: string) => Promise<void>;
  onUpdateEmail?: (newEmail: string, password: string) => Promise<void>;
  onRefreshVerification?: () => Promise<void>;
  onClose: () => void;
}

export const EmailVerifiedModal: React.FC<EmailVerifiedModalProps> = ({
  isOpen,
  user,
  isCloudAuthenticated,
  onResendVerification,
  onUpdateEmail,
  onRefreshVerification,
  onClose,
}) => {
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [revealEmail, setRevealEmail] = useState(false);
  const [nextEmail, setNextEmail] = useState(user.email);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setConfirmPassword('');
      setIsEditingEmail(false);
      setRevealEmail(false);
      setNextEmail(user.email);
      setStatusMsg('');
      setErrorMsg('');
    }
  }, [isOpen, user.email]);

  const handleSendVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onResendVerification) return;
    if (!confirmPassword) {
      setErrorMsg('Inserisci la tua password attuale per inviare la conferma.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await onResendVerification(confirmPassword);
      setConfirmPassword('');
      setStatusMsg('Email di verifica inviata! Controlla la tua casella e clicca sul link.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossibile inviare l’email di verifica.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNewEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateEmail) return;
    if (!nextEmail.trim() || nextEmail.trim() === user.email.trim()) {
      setErrorMsg('Inserisci un nuovo indirizzo email diverso da quello attuale.');
      return;
    }
    if (!confirmPassword) {
      setErrorMsg('Inserisci la tua password attuale per confermare il cambio email.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await onUpdateEmail(nextEmail.trim(), confirmPassword);
      setConfirmPassword('');
      setIsEditingEmail(false);
      setStatusMsg(
        user.isEmailPrivate
          ? 'Email di recupero aggiornata e cifrata nel tuo vault privato.'
          : `Link di conferma inviato al nuovo indirizzo ${maskEmail(nextEmail.trim())}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore durante l’aggiornamento email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MorphingDialog isOpen={isOpen} layoutId="morph-email" onClose={onClose} maxWidthClass="max-w-md">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#E3EEFF] dark:bg-[#0066FF]/20 flex items-center justify-center shrink-0">
            <EmailEnvelopeIllust className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white leading-tight">
              Email di recupero
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
              Verifica e sicurezza account Big
            </p>
          </div>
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

      <div className="mt-5 space-y-4">
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
            user.isEmailVerified || user.isEmailPrivate
              ? 'bg-emerald-500/12 border-emerald-500/25'
              : 'bg-amber-500/12 border-amber-500/25'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                user.isEmailVerified || user.isEmailPrivate
                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                  : 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
              }`}
            >
              {user.isEmailVerified || user.isEmailPrivate ? (
                <MailCheck className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {user.isEmailPrivate
                  ? 'Email privata e cifrata'
                  : user.isEmailVerified
                  ? 'Email verificata e protetta'
                  : 'In attesa di conferma'}
              </p>
              <p className="text-xs font-mono text-slate-700 dark:text-[#C4D0E2] mt-0.5 break-all">
                {revealEmail && user.email && user.vaultState !== 'needs_password_or_recovery'
                  ? user.email
                  : maskEmail(user.email)}
              </p>
            </div>
          </div>

          {user.email && user.vaultState !== 'needs_password_or_recovery' && (
            <button
              type="button"
              onClick={() => setRevealEmail(prev => !prev)}
              className="px-2.5 py-1.5 rounded-xl bg-white/75 dark:bg-white/[0.08] text-slate-700 dark:text-[#DCE4F2] text-xs font-medium inline-flex items-center gap-1 shrink-0 hover:bg-white dark:hover:bg-white/[0.14] transition-colors"
              aria-label={revealEmail ? 'Nascondi email' : 'Mostra email'}
            >
              {revealEmail ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{revealEmail ? 'Nascondi' : 'Mostra'}</span>
            </button>
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
          {user.isEmailPrivate
            ? 'La tua email è cifrata sul dispositivo e nascosta persino su Firebase Authentication: nessuno dalla Console o dalla dashboard può leggerla.'
            : 'Questa email serve solo per proteggere e recuperare il tuo Big Account. Ogni invio di conferma o cambio email richiede nuovamente la tua password.'}
        </p>

        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-500/12 border border-red-500/25 text-xs text-[#C7353F] dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {isCloudAuthenticated && !isEditingEmail && !user.isEmailVerified && !user.isEmailPrivate && (
          <form
            onSubmit={handleSendVerification}
            className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.08] dark:border-white/[0.1] space-y-3"
          >
            <div>
              <label className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1.5 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#0066FF] dark:text-[#7EB2FF]" />
                <span>Conferma la password prima di inviare il link</span>
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Inserisci la tua password attuale"
                className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.08] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] px-3 rounded-xl bg-[#0066FF] hover:bg-blue-600 text-xs font-semibold text-white transition-colors disabled:opacity-50"
              >
                {busy ? 'Invio...' : 'Invia link di conferma'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (!onRefreshVerification) return;
                  setBusy(true);
                  setErrorMsg('');
                  await onRefreshVerification().finally(() => setBusy(false));
                }}
                className="min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Ho già confermato</span>
              </button>
            </div>
          </form>
        )}

        {isCloudAuthenticated && isEditingEmail && (
          <form
            onSubmit={handleSaveNewEmail}
            className="p-4 rounded-2xl bg-[#0066FF]/[0.07] border border-[#0066FF]/25 space-y-3"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
                Nuovo indirizzo email di recupero
              </label>
              <input
                type="email"
                required
                value={nextEmail}
                onChange={e => setNextEmail(e.target.value)}
                placeholder="nuovo@esempio.it"
                className="w-full px-3 py-2 text-sm bg-white/90 dark:bg-white/[0.08] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#0066FF] dark:text-[#7EB2FF]" />
                <span>Password attuale per confermare</span>
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Inserisci la tua password attuale"
                className="w-full px-3 py-2 text-sm bg-white/90 dark:bg-white/[0.08] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsEditingEmail(false);
                  setConfirmPassword('');
                  setErrorMsg('');
                }}
                className="min-h-[40px] px-3.5 rounded-xl text-xs font-medium text-slate-700 dark:text-[#DCE4F2] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08]"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] px-4 rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Verifica...' : 'Conferma e aggiorna email'}
              </button>
            </div>
          </form>
        )}

        {isCloudAuthenticated && !isEditingEmail && (
          <button
            type="button"
            onClick={() => {
              setIsEditingEmail(true);
              setNextEmail(user.email);
              setConfirmPassword('');
              setErrorMsg('');
              setStatusMsg('');
            }}
            className="w-full min-h-[44px] rounded-xl bg-slate-900/[0.06] hover:bg-slate-900/[0.11] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-900 dark:text-white text-sm font-semibold transition-colors"
          >
            Cambia email di recupero
          </button>
        )}
      </div>
    </MorphingDialog>
  );
};

interface ProductDataModalProps {
  isOpen: boolean;
  products: ProductGrant[];
  sessions: DeviceSession[];
  onClose: () => void;
  onSelectProduct: (product: ProductGrant) => void;
}

export const ProductDataModal: React.FC<ProductDataModalProps> = ({
  isOpen,
  products,
  sessions,
  onClose,
  onSelectProduct,
}) => {
  const activeProducts = products.filter(p => isProductConnectedOnAnyDevice(p, sessions));

  return (
    <MorphingDialog isOpen={isOpen} layoutId="morph-data" onClose={onClose} maxWidthClass="max-w-md">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <Database className="w-5 h-5 text-[#0066FF] dark:text-[#7EB2FF]" />
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Gestione dati dei prodotti</h3>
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

      <div className="mt-5 space-y-4">
        <p className="text-xs text-slate-600 dark:text-[#C4D0E2] leading-relaxed">
          I dati dei singoli prodotti (ricerche, cronologie o preferenze) sono gestiti all'interno di ciascun prodotto. Big Account custodisce solo l'identità e le autorizzazioni di accesso.
        </p>

        <div className="space-y-2 max-h-[45vh] overflow-y-auto">
          {activeProducts.length === 0 ? (
            <div className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.07] dark:border-white/[0.08] text-xs text-slate-600 dark:text-[#A8B3C5] text-center">
              Non hai ancora autorizzato nessuna piattaforma esterna con questo Big Account.
            </div>
          ) : (
            activeProducts.map(prod => (
              <button
                key={prod.id}
                type="button"
                onClick={() => {
                  onClose();
                  onSelectProduct(prod);
                }}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-slate-900/[0.04] hover:bg-slate-900/[0.08] dark:bg-white/[0.05] dark:hover:bg-white/[0.09] border border-slate-900/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3 text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {prod.logoUrl && (
                    <img
                      src={prod.logoUrl}
                      alt=""
                      className="w-6 h-6 rounded-lg object-contain bg-white/90 p-0.5 shrink-0"
                    />
                  )}
                  <span className="text-sm font-medium text-slate-900 dark:text-white truncate">{prod.name}</span>
                </div>
                <span className="text-xs text-[#0066FF] dark:text-[#7EB2FF] flex items-center gap-1 shrink-0">
                  <span>Apri opzioni</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </MorphingDialog>
  );
};
