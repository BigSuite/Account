import React, { useEffect, useState } from 'react';
import {
  X,
  KeyRound,
  Plus,
  Trash2,
  Check,
  ShieldCheck,
  Edit2,
  ExternalLink,
  Fingerprint,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';
import { PasskeyCredential } from '../../types/account';
import {
  createCloudPasskey,
  deleteCloudPasskey,
  mapFirebaseAuthError,
  renameCloudPasskey,
  touchCloudPasskeyLastUsed,
  verifyCurrentPasswordForSensitiveAction,
} from '../../services/firebaseAccountSync';
import {
  clearDevicePasskeyQuickLogin,
  createWebAuthnPasskey,
  diagnosePasskeySupport,
  enrollPasskeyQuickLoginWithPrf,
  getQuickLoginVaultEntries,
  PasskeyEnvironmentStatus,
  PasskeyError,
  verifyWebAuthnPasskey,
} from '../../services/passkeyService';
import { MorphingDialog } from './MorphingDialog';

interface ManagePasskeysModalProps {
  passkeys: PasskeyCredential[];
  isOpen: boolean;
  isCloudAuthenticated: boolean;
  uid?: string;
  userEmail?: string;
  userDisplayName?: string;
  onClose: () => void;
  onRefresh: () => void;
}

export const ManagePasskeysModal: React.FC<ManagePasskeysModalProps> = ({
  passkeys,
  isOpen,
  isCloudAuthenticated,
  uid,
  userEmail,
  userDisplayName,
  onClose,
  onRefresh,
}) => {
  const [envStatus, setEnvStatus] = useState<PasskeyEnvironmentStatus | null>(null);
  const [newPasskeyName, setNewPasskeyName] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [showOpenNewTabHint, setShowOpenNewTabHint] = useState(false);

  // Stato attivazione Accesso Rapido 1-Tap hardware-sealed (WebAuthn PRF)
  const [bindingPasskey, setBindingPasskey] = useState<PasskeyCredential | null>(null);
  const [bindPassword, setBindPassword] = useState('');
  const [isBinding, setIsBinding] = useState(false);
  const [vaultVersion, setVaultVersion] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage('');
    setStatusMessage('');
    setShowOpenNewTabHint(false);
    setBindingPasskey(null);
    setBindPassword('');
    diagnosePasskeySupport()
      .then(setEnvStatus)
      .catch(() => setEnvStatus(null));
  }, [isOpen]);

  const localQuickEntries = getQuickLoginVaultEntries();
  const hasQuickLoginForCred = (credentialId: string) =>
    localQuickEntries.some(e => e.credentialId === credentialId);

  const handleCreatePasskey = async () => {
    setIsAdding(true);
    setStatusMessage('');
    setErrorMessage('');
    setShowOpenNewTabHint(false);

    try {
      if (!isCloudAuthenticated || !uid) {
        throw new Error('Accedi prima al tuo Big Account per registrare una passkey.');
      }

      const registered = await createWebAuthnPasskey({
        uid,
        email: userEmail || 'utente@big-account.it',
        displayName: userDisplayName || 'Utente Big',
        existingPasskeys: passkeys,
      });

      const finalName = newPasskeyName.trim() || 'Dispositivo attuale';
      const savedCred = await createCloudPasskey(uid, {
        name: finalName,
        credentialId: registered.credentialId,
        publicKeyAlgorithm: registered.publicKeyAlgorithm,
        publicKeySpki: registered.publicKeySpki,
        transports: registered.transports,
      });

      setNewPasskeyName('');
      setStatusMessage(
        'Passkey registrata! Ora puoi usarla per accedere rapidamente e verificare la tua identità.'
      );
      if (registered.prfEnabled && userEmail) {
        setBindingPasskey(savedCred);
      }
      onRefresh();
    } catch (err) {
      if (err instanceof PasskeyError && err.code === 'iframe_blocked') {
        setShowOpenNewTabHint(true);
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Impossibile completare la registrazione della passkey.'
      );
    } finally {
      setIsAdding(false);
    }
  };

  const handleTestPasskey = async () => {
    if (passkeys.length === 0) return;
    setIsTesting(true);
    setStatusMessage('');
    setErrorMessage('');
    setShowOpenNewTabHint(false);

    try {
      const result = await verifyWebAuthnPasskey(passkeys);
      if (isCloudAuthenticated && uid && result.matchedPasskey) {
        await touchCloudPasskeyLastUsed(uid, result.matchedPasskey.id);
      }
      setStatusMessage(
        `Passkey «${result.matchedPasskey?.name || 'Dispositivo'}» verificata con successo.`
      );
      onRefresh();
    } catch (err) {
      if (err instanceof PasskeyError && err.code === 'iframe_blocked') {
        setShowOpenNewTabHint(true);
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Verifica biometrica non completata.'
      );
    } finally {
      setIsTesting(false);
    }
  };

  const handleBindQuickLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bindingPasskey || !uid || !userEmail || !bindPassword) return;

    setIsBinding(true);
    setErrorMessage('');
    setStatusMessage('');

    try {
      await verifyCurrentPasswordForSensitiveAction(bindPassword);
      await enrollPasskeyQuickLoginWithPrf({
        uid,
        email: userEmail,
        displayName: userDisplayName || userEmail,
        passkey: bindingPasskey,
        password: bindPassword,
      });
      setBindPassword('');
      setBindingPasskey(null);
      setVaultVersion(v => v + 1);
      setStatusMessage(
        'Accesso rapido 1-Tap attivato su questo dispositivo! Al prossimo login potrai entrare direttamente con la tua Passkey.'
      );
    } catch (err) {
      if (err instanceof PasskeyError && err.code === 'iframe_blocked') {
        setShowOpenNewTabHint(true);
      }
      const mapped = mapFirebaseAuthError(err);
      setErrorMessage(mapped.message);
    } finally {
      setIsBinding(false);
    }
  };

  const handleRevoke = async (pk: PasskeyCredential) => {
    setErrorMessage('');
    setStatusMessage('');
    try {
      if (!isCloudAuthenticated || !uid) {
        throw new Error('Accedi prima al tuo Big Account.');
      }
      await deleteCloudPasskey(uid, pk.id, pk.credentialId);
      if (bindingPasskey?.id === pk.id) {
        setBindingPasskey(null);
      }
      setVaultVersion(v => v + 1);
      onRefresh();
      setStatusMessage('Passkey rimossa. La tua password rimane sempre attiva.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Impossibile rimuovere la passkey.');
    }
  };

  const handleSaveRename = async (id: string) => {
    const trimmed = editName.trim();
    if (!trimmed) return;
    setErrorMessage('');
    try {
      if (!isCloudAuthenticated || !uid) {
        throw new Error('Accedi prima al tuo Big Account.');
      }
      await renameCloudPasskey(uid, id, trimmed);
      setEditingId(null);
      setEditName('');
      onRefresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Impossibile rinominare la passkey.');
    }
  };

  return (
    <MorphingDialog isOpen={isOpen} onClose={onClose} maxWidthClass="max-w-lg">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0066FF]/12 flex items-center justify-center text-[#0066FF] dark:text-[#7EB2FF]">
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <h3 id="manage-passkeys-title" className="text-base font-bold text-slate-900 dark:text-white">
              Gestione Passkey
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
              Impronta digitale, riconoscimento del volto o sblocco del dispositivo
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

      {/* Avviso anteprima iframe quando il browser potrebbe bloccare l'accesso biometrico */}
      {(envStatus?.isEmbeddedIframe || showOpenNewTabHint) && (
        <div className="mt-4 p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/30 text-xs space-y-2">
          <div className="flex items-start gap-2 text-amber-950 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                Stai usando Big Account in una finestra incorporata
              </p>
              <p className="leading-relaxed opacity-90">
                Per motivi di sicurezza del browser, i sensori biometrici e le passkey sono spesso bloccati nelle finestre incorporate. Apri Big Account in una scheda indipendente per usarle senza blocchi.
              </p>
            </div>
          </div>
          {typeof window !== 'undefined' && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs transition-colors"
            >
              <span>Apri Big Account in una nuova scheda</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      <div className="my-4 p-3.5 bg-[#0066FF]/[0.08] border border-[#0066FF]/20 rounded-xl text-xs space-y-1">
        <div className="flex items-center gap-1.5 font-semibold text-[#0066FF] dark:text-[#7EB2FF]">
          <ShieldCheck className="w-4 h-4" />
          <span>Accesso rapido e sicuro</span>
        </div>
        <p className="text-slate-700 dark:text-[#DCE4F2] leading-relaxed">
          Sblocca il tuo Big Account con impronta digitale, riconoscimento del volto o blocco schermo del tuo dispositivo, senza dover ricordare password lunghe.
        </p>
      </div>

      {statusMessage && (
        <div className="mb-4 p-2.5 bg-emerald-500/12 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs flex items-start gap-2">
          <Check className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="mb-4 p-3 bg-red-500/12 border border-red-500/25 text-[#C7353F] dark:text-red-300 rounded-xl text-xs leading-relaxed">
          {errorMessage}
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-600 dark:text-[#A8B3C5]">
            Passkey configurate ({passkeys.length})
          </h4>
          {passkeys.length > 0 && (
            <button
              type="button"
              onClick={handleTestPasskey}
              disabled={isTesting}
              className="text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline inline-flex items-center gap-1 disabled:opacity-50"
            >
              <Fingerprint className="w-3.5 h-3.5" />
              <span>{isTesting ? 'Verifica...' : 'Testa passkey ora'}</span>
            </button>
          )}
        </div>

        {passkeys.length === 0 ? (
          <div className="p-4 bg-slate-900/[0.04] dark:bg-white/[0.05] rounded-xl text-center text-xs text-slate-600 dark:text-[#A8B3C5]">
            Nessuna passkey ancora configurata su questo account.
          </div>
        ) : (
          <div className="divide-y divide-slate-900/10 dark:divide-white/10 border border-slate-900/10 dark:border-white/10 rounded-xl overflow-hidden">
            {passkeys.map(pk => {
              const hasQuick = hasQuickLoginForCred(pk.credentialId);
              const isLegacyDummy = !pk.publicKeySpki;
              return (
                <div key={pk.id} className="p-3 bg-white/50 dark:bg-white/[0.04] space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      {editingId === pk.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={e => setEditName(e.target.value)}
                            className="px-2 py-1 text-xs border border-[#0066FF] rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(pk.id)}
                            className="text-[#0066FF] dark:text-[#7EB2FF] font-semibold"
                          >
                            Salva
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                            {pk.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(pk.id);
                              setEditName(pk.name);
                            }}
                            className="text-slate-500 hover:text-[#0066FF] dark:text-[#A8B3C5]"
                            title="Rinomina"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          {hasQuick && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                              Accesso 1-Tap attivo
                            </span>
                          )}
                          {isLegacyDummy && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                              Da aggiornare
                            </span>
                          )}
                        </div>
                      )}
                      <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                        Aggiunta il {new Date(pk.createdAt).toLocaleDateString('it-IT')}
                        {pk.lastUsedAt ? ` · Ultimo uso: ${new Date(pk.lastUsedAt).toLocaleDateString('it-IT')}` : ''}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRevoke(pk)}
                      className="p-2 text-[#C7353F] dark:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors shrink-0"
                      title="Revoca passkey"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {isCloudAuthenticated && uid && !isLegacyDummy && (
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-900/[0.06] dark:border-white/[0.06]">
                      {hasQuick ? (
                        <>
                          <span className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                            Accesso con impronta/viso attivo su questo browser
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              clearDevicePasskeyQuickLogin(uid, pk.credentialId);
                              setVaultVersion(v => v + 1);
                              setStatusMessage('Accesso 1-Tap disattivato su questo dispositivo.');
                            }}
                            className="text-[11px] font-medium text-slate-500 hover:text-[#C7353F] dark:text-[#A8B3C5]"
                          >
                            Scollega da questo browser
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                            Vuoi accedere dalla schermata iniziale con questa passkey?
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setBindingPasskey(pk);
                              setBindPassword('');
                              setErrorMessage('');
                            }}
                            className="text-[11px] font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Abilita accesso 1-Tap</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modulo opzionale per collegare accesso 1-Tap crittografato da hardware PRF */}
      {bindingPasskey && isCloudAuthenticated && (
        <form
          onSubmit={handleBindQuickLogin}
          className="mt-4 p-3.5 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.06] border border-[#0066FF]/30 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Fingerprint className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
              <span>Abilita accesso 1-Tap per «{bindingPasskey.name}»</span>
            </p>
            <button
              type="button"
              onClick={() => setBindingPasskey(null)}
              className="text-slate-500 hover:text-slate-800 dark:text-[#A8B3C5]"
            >
              Annulla
            </button>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
            Conferma la tua password attuale una sola volta per abilitare l’accesso rapido con questa passkey su questo dispositivo.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              required
              value={bindPassword}
              onChange={e => setBindPassword(e.target.value)}
              placeholder="Password attuale del Big Account"
              className="flex-1 px-3 py-2 text-xs bg-white/85 dark:bg-white/[0.08] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
            <button
              type="submit"
              disabled={isBinding}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white font-semibold shrink-0 disabled:opacity-50"
            >
              {isBinding ? 'Verifica...' : 'Conferma'}
            </button>
          </div>
        </form>
      )}

      <div className="mt-5 pt-4 border-t border-slate-900/[0.08] dark:border-white/[0.08] space-y-3">
        <h4 className="text-xs font-semibold text-slate-600 dark:text-[#A8B3C5]">
          Aggiungi una nuova passkey
        </h4>
        <div className="flex gap-2">
          <input
            type="text"
            value={newPasskeyName}
            onChange={e => setNewPasskeyName(e.target.value)}
            placeholder="Nome dispositivo (es. Smartphone o MacBook)"
            className="flex-1 px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
          />
          <button
            type="button"
            onClick={handleCreatePasskey}
            disabled={isAdding}
            className="min-h-[44px] bg-[#0066FF] text-white hover:bg-blue-600 px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{isAdding ? 'Attendi...' : 'Aggiungi'}</span>
          </button>
        </div>
      </div>

      <div className="flex justify-end pt-4 mt-4 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 dark:text-[#DCE4F2] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] rounded-xl transition-colors"
        >
          Chiudi
        </button>
      </div>
    </MorphingDialog>
  );
};
