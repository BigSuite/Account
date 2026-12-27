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
  Lock,
} from 'lucide-react';
import { detectDeviceMetadata } from '../../firebase';
import { auth } from '../../firebase';
import { deriveRecoveryLookupId, isBlindedAuthEmail } from '../../services/cryptoVault';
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
  recoveryQuestionsCount?: number;
  isOpen: boolean;
  isCloudAuthenticated: boolean;
  uid?: string;
  userEmail?: string;
  userDisplayName?: string;
  onClose: () => void;
  onRefresh: () => void;
  onOpenRecovery?: () => void;
}

export const ManagePasskeysModal: React.FC<ManagePasskeysModalProps> = ({
  passkeys,
  recoveryQuestionsCount = 0,
  isOpen,
  isCloudAuthenticated,
  uid,
  userEmail,
  userDisplayName,
  onClose,
  onRefresh,
  onOpenRecovery,
}) => {
  const [envStatus, setEnvStatus] = useState<PasskeyEnvironmentStatus | null>(null);
  const [newPasskeyName, setNewPasskeyName] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [showOpenNewTabHint, setShowOpenNewTabHint] = useState(false);

  // Modulo fallback per passkey create su altri dispositivi / sessioni precedenti senza 1-Tap locale
  const [bindingPasskey, setBindingPasskey] = useState<PasskeyCredential | null>(null);
  const [bindPassword, setBindPassword] = useState('');
  const [isBinding, setIsBinding] = useState(false);
  const [, setVaultVersion] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage('');
    setStatusMessage('');
    setShowOpenNewTabHint(false);
    setBindingPasskey(null);
    setBindPassword('');
    setCreatePassword('');
    setNewPasskeyName(detectDeviceMetadata().deviceName);
    diagnosePasskeySupport()
      .then(setEnvStatus)
      .catch(() => setEnvStatus(null));
  }, [isOpen]);

  const localQuickEntries = getQuickLoginVaultEntries();
  const hasQuickLoginForCred = (credentialId: string) =>
    localQuickEntries.some(e => e.credentialId === credentialId);

  const handleCreatePasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAdding(true);
    setStatusMessage('');
    setErrorMessage('');
    setShowOpenNewTabHint(false);

    try {
      if (!isCloudAuthenticated || !uid) {
        throw new Error('Accedi prima al tuo Big Account per registrare una passkey.');
      }
      if (!createPassword) {
        throw new Error('Inserisci la tua password attuale prima di configurare la passkey.');
      }

      // 1. Verifica della password attuale prima di invocare il sensore biometrico WebAuthn
      await verifyCurrentPasswordForSensitiveAction(createPassword);

      const safeLabelEmail =
        userEmail || (auth.currentUser?.email && !isBlindedAuthEmail(auth.currentUser.email) ? auth.currentUser.email : '') || `big-${uid.slice(0, 8)}@big-account.it`;

      // 2. Creazione passkey WebAuthn (con richiesta estensione PRF immediata per 1-Tap)
      const registered = await createWebAuthnPasskey({
        uid,
        email: safeLabelEmail,
        displayName: userDisplayName || 'Utente Big',
        existingPasskeys: passkeys,
      });

      const finalName = newPasskeyName.trim() || detectDeviceMetadata().deviceName || 'Dispositivo attuale';
      const savedCred = await createCloudPasskey(uid, {
        name: finalName,
        credentialId: registered.credentialId,
        publicKeyAlgorithm: registered.publicKeyAlgorithm,
        publicKeySpki: registered.publicKeySpki,
        transports: registered.transports,
      });

      // 3. Attivazione immediata dell'accesso rapido 1-Tap nello stesso passaggio
      let oneTapActivated = false;
      let oneTapUnsupported = false;
      const loginIdentifierForPrf = auth.currentUser?.email || userEmail;
      if (loginIdentifierForPrf) {
        try {
          const lookupId =
            userEmail && !isBlindedAuthEmail(userEmail)
              ? await deriveRecoveryLookupId(userEmail)
              : undefined;
          await enrollPasskeyQuickLoginWithPrf({
            uid,
            email: loginIdentifierForPrf,
            lookupId,
            displayName: userDisplayName || 'Utente Big',
            passkey: savedCred,
            password: createPassword,
            preComputedPrf:
              registered.prfFirstResult && registered.prfSalt
                ? { first: registered.prfFirstResult, salt: registered.prfSalt }
                : undefined,
          });
          oneTapActivated = true;
          setVaultVersion(v => v + 1);
        } catch (prfErr) {
          if (prfErr instanceof PasskeyError && prfErr.code === 'prf_unsupported') {
            oneTapUnsupported = true;
          }
        }
      }

      setCreatePassword('');
      setNewPasskeyName(detectDeviceMetadata().deviceName);

      if (oneTapActivated) {
        setStatusMessage(
          'Passkey creata e accesso rapido 1-Tap attivato su questo dispositivo!'
        );
      } else if (oneTapUnsupported) {
        setStatusMessage(
          'Passkey registrata! Su questo browser o autenticatore l’accesso rapido 1-Tap da disconnesso non è supportato dal sensore, ma la passkey resta attiva per le conferme di sicurezza.'
        );
      } else {
        setStatusMessage('Passkey registrata con successo sul tuo Big Account.');
      }
      onRefresh();
    } catch (err) {
      if (err instanceof PasskeyError && err.code === 'iframe_blocked') {
        setShowOpenNewTabHint(true);
      }
      const mapped = mapFirebaseAuthError(err);
      setErrorMessage(mapped.message);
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
    const loginIdentifierForPrf = auth.currentUser?.email || userEmail;
    if (!bindingPasskey || !uid || !loginIdentifierForPrf || !bindPassword) return;

    setIsBinding(true);
    setErrorMessage('');
    setStatusMessage('');

    try {
      await verifyCurrentPasswordForSensitiveAction(bindPassword);
      const lookupId =
        userEmail && !isBlindedAuthEmail(userEmail)
          ? await deriveRecoveryLookupId(userEmail)
          : undefined;
      await enrollPasskeyQuickLoginWithPrf({
        uid,
        email: loginIdentifierForPrf,
        lookupId,
        displayName: userDisplayName || 'Utente Big',
        passkey: bindingPasskey,
        password: bindPassword,
      });
      setBindPassword('');
      setBindingPasskey(null);
      setVaultVersion(v => v + 1);
      setStatusMessage(
        'Accesso rapido 1-Tap attivato su questo dispositivo!'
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

  const isLastSecurityMethod = passkeys.length <= 1 && recoveryQuestionsCount === 0;

  const handleRevoke = async (pk: PasskeyCredential) => {
    setErrorMessage('');
    setStatusMessage('');
    if (isLastSecurityMethod) {
      setErrorMessage(
        'Devi mantenere attiva almeno una Passkey o una Domanda di recupero. Configura prima una domanda di recupero per rimuovere questa passkey.'
      );
      return;
    }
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
      setStatusMessage('Passkey rimossa correttamente.');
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
      const targetPasskey = passkeys.find(p => p.id === id);
      await renameCloudPasskey(uid, id, trimmed, targetPasskey?.credentialId);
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
              Impronta digitale, riconoscimento del volto e accesso rapido 1-Tap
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
                I sensori biometrici sono spesso bloccati dentro le anteprime incorporate. Apri Big Account in una scheda indipendente per configurare e usare la passkey senza blocchi.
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
          <span>Accesso rapido 1-Tap automatico</span>
        </div>
        <p className="text-slate-700 dark:text-[#DCE4F2] leading-relaxed">
          Conferma la tua password attuale per creare la passkey e attivare subito l’accesso rapido 1-Tap con impronta, viso o PIN di sistema.
        </p>
      </div>

      {statusMessage && (
        <div className="mb-4 p-3 bg-emerald-500/12 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs flex items-start gap-2">
          <Check className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="mb-4 p-3 bg-red-500/12 border border-red-500/25 text-[#C7353F] dark:text-red-300 rounded-xl text-xs leading-relaxed">
          {errorMessage}
        </div>
      )}

      <form
        onSubmit={handleCreatePasskey}
        className="p-4 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 space-y-3"
      >
        <h4 className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] flex items-center gap-1.5">
          <Plus className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
          <span>Nuova passkey su questo dispositivo</span>
        </h4>

        <div className="space-y-2.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 dark:text-[#A8B3C5] mb-1">
              Nome dispositivo
            </label>
            <input
              type="text"
              value={newPasskeyName}
              onChange={e => setNewPasskeyName(e.target.value)}
              placeholder="Es. Telefono o Laptop personale"
              className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-600 dark:text-[#A8B3C5] mb-1 flex items-center gap-1">
              <Lock className="w-3 h-3 text-[#0066FF] dark:text-[#7EB2FF]" />
              <span>Conferma password attuale (richiesta per sicurezza)</span>
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={createPassword}
              onChange={e => setCreatePassword(e.target.value)}
              placeholder="Inserisci la tua password attuale"
              className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isAdding}
          className="w-full min-h-[44px] bg-[#0066FF] text-white hover:bg-blue-600 px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <Fingerprint className="w-4 h-4" />
          <span>{isAdding ? 'Configurazione in corso...' : 'Crea passkey e attiva accesso 1-Tap'}</span>
        </button>
      </form>

      <div className="mt-5 space-y-3">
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
                      disabled={isLastSecurityMethod}
                      className={`p-2 rounded-lg transition-colors shrink-0 ${
                        isLastSecurityMethod
                          ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-55'
                          : 'text-[#C7353F] dark:text-red-400 hover:bg-red-500/10'
                      }`}
                      title={
                        isLastSecurityMethod
                          ? 'Unica protezione attiva: attiva prima una domanda di recupero per rimuoverla'
                          : 'Revoca passkey'
                      }
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {isLastSecurityMethod && (
                    <div className="pt-1.5 border-t border-slate-900/[0.06] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                      <span>Obbligatoria finché non configuri una domanda di recupero.</span>
                      {onOpenRecovery && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenRecovery();
                          }}
                          className="font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
                        >
                          Configura domanda
                        </button>
                      )}
                    </div>
                  )}

                  {isCloudAuthenticated && uid && !isLegacyDummy && (
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-900/[0.06] dark:border-white/[0.06]">
                      {hasQuick ? (
                        <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                          Accesso 1-Tap sempre attivo su questo dispositivo
                        </span>
                      ) : (
                        <>
                          <span className="text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                            Collega 1-Tap anche su questo browser:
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
                            <span>Attiva 1-Tap</span>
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

      {/* Modulo fallback rapido per passkey create altrove senza 1-Tap su questo browser */}
      {bindingPasskey && isCloudAuthenticated && (
        <form
          onSubmit={handleBindQuickLogin}
          className="mt-4 p-3.5 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.06] border border-[#0066FF]/30 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Fingerprint className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
              <span>Attiva 1-Tap per «{bindingPasskey.name}»</span>
            </p>
            <button
              type="button"
              onClick={() => setBindingPasskey(null)}
              className="text-slate-500 hover:text-slate-800 dark:text-[#A8B3C5]"
            >
              Annulla
            </button>
          </div>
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
