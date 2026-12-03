import React, { useState } from 'react';
import { X, AlertTriangle, Clock, Lock, Smartphone, Trash2, KeyRound } from 'lucide-react';
import { PasskeyCredential } from '../../types/account';
import {
  mapFirebaseAuthError,
  touchCloudPasskeyLastUsed,
  verifyCurrentPasswordForSensitiveAction,
} from '../../services/firebaseAccountSync';
import { verifyWebAuthnPasskey } from '../../services/passkeyService';
import { MorphingDialog } from './MorphingDialog';

export type DeletionScope = 'device_only' | 'full_account';

interface DeleteAccountModalProps {
  isOpen: boolean;
  isCloudAuthenticated: boolean;
  uid?: string;
  passkeys?: PasskeyCredential[];
  onClose: () => void;
  onRemoveDeviceOnly: () => Promise<void> | void;
  onScheduled: () => Promise<void> | void;
}

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  isOpen,
  isCloudAuthenticated,
  uid,
  passkeys = [],
  onClose,
  onRemoveDeviceOnly,
  onScheduled,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [scope, setScope] = useState<DeletionScope>('device_only');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [understandWindow, setUnderstandWindow] = useState(false);
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  const now = new Date();
  const effectiveDate = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const formattedEffective = effectiveDate.toLocaleString('it-IT', {
    dateStyle: 'full',
    timeStyle: 'medium',
  });

  const handleCloseReset = () => {
    setStep(1);
    setPasswordConfirm('');
    setUnderstandWindow(false);
    setError('');
    onClose();
  };

  const handleConfirmDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!passwordConfirm) {
      setError('Inserisci la tua password per confermare.');
      return;
    }

    setIsVerifying(true);
    try {
      if (!isCloudAuthenticated) {
        throw new Error('Accedi prima al tuo Big Account.');
      }
      await verifyCurrentPasswordForSensitiveAction(passwordConfirm);
      if (scope === 'device_only') {
        await onRemoveDeviceOnly();
      } else {
        await onScheduled();
      }
      handleCloseReset();
    } catch (err) {
      setError(mapFirebaseAuthError(err).message);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleConfirmWithPasskey = async () => {
    setError('');
    setIsVerifying(true);
    try {
      if (!isCloudAuthenticated || !uid) {
        throw new Error('Accedi prima al tuo Big Account.');
      }
      const result = await verifyWebAuthnPasskey(passkeys);
      if (result.matchedPasskey) {
        await touchCloudPasskeyLastUsed(uid, result.matchedPasskey.id);
      }
      await onRemoveDeviceOnly();
      handleCloseReset();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verifica biometrica non completata.');
    } finally {
      setIsVerifying(false);
    }
  };

  const canProceedStep2 = scope === 'device_only' || understandWindow;

  return (
    <MorphingDialog
      isOpen={isOpen}
      layoutId="morph-delete"
      onClose={handleCloseReset}
      maxWidthClass="max-w-lg"
    >
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-red-500/15 flex items-center justify-center text-[#E5484D]">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <h3 id="delete-account-title" className="text-base font-bold text-[#E5484D]">
              Elimina o rimuovi Big Account
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
              Passaggio {step} di 2
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCloseReset}
          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-900/[0.06] dark:text-[#A8B3C5] dark:hover:bg-white/[0.08] transition-colors"
          aria-label="Chiudi"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {step === 1 ? (
        <div className="my-4 space-y-4 text-xs sm:text-sm text-slate-800 dark:text-[#DCE4F2]">
          <p className="leading-relaxed">
            Scegli se vuoi scollegare il tuo <strong>Big Account</strong> soltanto da questo dispositivo oppure eliminarne definitivamente il profilo ovunque.
          </p>

          {/* Scelta tra Solo questo dispositivo ed Eliminazione definitiva */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setScope('device_only');
                setError('');
              }}
              className={`w-full p-3.5 rounded-2xl border text-left transition-all flex items-start gap-3 ${
                scope === 'device_only'
                  ? 'bg-[#0066FF]/10 border-[#0066FF]/45 shadow-xs'
                  : 'bg-slate-900/[0.03] dark:bg-white/[0.04] border-slate-900/10 dark:border-white/10 hover:border-[#0066FF]/30'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  scope === 'device_only'
                    ? 'bg-[#0066FF] text-white'
                    : 'bg-slate-900/[0.07] dark:bg-white/[0.08] text-slate-600 dark:text-[#B8C2D1]'
                }`}
              >
                <Smartphone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Rimuovi solo da questo dispositivo
                </p>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed mt-0.5">
                  Disconnette l’account e revoca le connessioni alle piattaforme collegate <strong>solo su questo dispositivo</strong>. Il tuo Big Account e gli altri dispositivi restano attivi.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setScope('full_account');
                setError('');
              }}
              className={`w-full p-3.5 rounded-2xl border text-left transition-all flex items-start gap-3 ${
                scope === 'full_account'
                  ? 'bg-red-500/12 border-[#E5484D]/50 shadow-xs'
                  : 'bg-slate-900/[0.03] dark:bg-white/[0.04] border-slate-900/10 dark:border-white/10 hover:border-[#E5484D]/35'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  scope === 'full_account'
                    ? 'bg-[#C7353F] text-white'
                    : 'bg-red-500/12 text-[#E5484D]'
                }`}
              >
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Elimina Big Account definitivamente (tutti i dispositivi)
                </p>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed mt-0.5">
                  Avvia la cancellazione completa del profilo, delle credenziali e di tutte le piattaforme collegate dopo una finestra di sicurezza di 24 ore.
                </p>
              </div>
            </button>
          </div>

          {scope === 'full_account' && (
            <>
              <div className="p-4 bg-red-500/10 border border-red-500/25 rounded-xl space-y-2">
                <h4 className="font-bold text-[#C7353F] dark:text-red-400 flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  <span>Finestra di recupero di 24 ore</span>
                </h4>
                <p className="text-xs leading-relaxed">
                  La cancellazione non è immediata: hai <strong>24 ore di tempo</strong> per annullarla. L’eliminazione definitiva avverrà il:
                </p>
                <p className="font-mono text-xs font-bold text-[#C7353F] dark:text-red-300 bg-white/70 dark:bg-black/25 px-2.5 py-1.5 rounded-lg border border-red-500/20">
                  {formattedEffective}
                </p>
              </div>

              <div className="space-y-2 text-xs text-slate-600 dark:text-[#A8B3C5]">
                <p className="font-semibold text-slate-900 dark:text-white">Cosa comporterà dopo le 24 ore:</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Revoca definitiva di credenziali, password e passkey associate.</li>
                  <li>Rimozione dell’accesso a tutte le piattaforme esterne collegate al tuo Big Account.</li>
                  <li>Disconnessione permanente da tutti i dispositivi collegati.</li>
                </ul>
              </div>

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={understandWindow}
                  onChange={e => setUnderstandWindow(e.target.checked)}
                  className="mt-0.5 rounded text-[#C7353F] focus:ring-[#C7353F]"
                />
                <span className="text-xs">
                  Ho compreso che ho 24 ore per annullare la cancellazione prima che diventi definitiva.
                </span>
              </label>
            </>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={handleCloseReset}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 dark:text-[#DCE4F2] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] rounded-xl transition-colors"
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={!canProceedStep2}
              onClick={() => setStep(2)}
              className={`min-h-[44px] px-5 py-2 text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-40 ${
                scope === 'device_only'
                  ? 'bg-[#0066FF] hover:bg-blue-600'
                  : 'bg-[#C7353F] hover:bg-[#a82a33]'
              }`}
            >
              Procedi al passaggio 2
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleConfirmDeletion} className="my-4 space-y-4">
          <div className="p-3 bg-amber-500/12 border border-amber-500/25 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {scope === 'device_only'
                ? 'Inserisci la tua password per rimuovere il Big Account e le autorizzazioni delle piattaforme da questo dispositivo.'
                : 'Per proteggerti da azioni accidentali, verifica la tua identità inserendo la password attuale del Big Account.'}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              Password attuale
            </label>
            <input
              type="password"
              required
              value={passwordConfirm}
              onChange={e => setPasswordConfirm(e.target.value)}
              placeholder="Digita la tua password"
              className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#C7353F]"
            />
          </div>

          {scope === 'device_only' && passkeys.length > 0 && (
            <button
              type="button"
              disabled={isVerifying}
              onClick={handleConfirmWithPasskey}
              className="w-full min-h-[42px] rounded-xl bg-slate-900/[0.06] hover:bg-slate-900/[0.11] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-slate-900/10 dark:border-white/10 text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
              <span>Conferma con Passkey / biometria</span>
            </button>
          )}

          {error && <p className="text-xs text-[#E5484D] font-medium">{error}</p>}

          <div className="flex items-center justify-between pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="text-xs text-slate-600 dark:text-[#A8B3C5] hover:text-slate-900 dark:hover:text-white"
            >
              ← Indietro
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCloseReset}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 dark:text-[#DCE4F2] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] rounded-xl transition-colors"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={isVerifying}
                className={`min-h-[44px] px-5 py-2 text-sm font-semibold text-white rounded-xl transition-colors disabled:opacity-50 ${
                  scope === 'device_only'
                    ? 'bg-[#0066FF] hover:bg-blue-600'
                    : 'bg-[#C7353F] hover:bg-[#902029]'
                }`}
              >
                {isVerifying
                  ? 'Verifica...'
                  : scope === 'device_only'
                  ? 'Rimuovi da questo dispositivo'
                  : 'Avvia finestra di 24 ore'}
              </button>
            </div>
          </div>
        </form>
      )}
    </MorphingDialog>
  );
};
