import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Fingerprint,
  HelpCircle,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { auth, detectDeviceMetadata } from '../../firebase';
import { deriveRecoveryLookupId, isBlindedAuthEmail } from '../../services/cryptoVault';
import {
  createCloudPasskey,
  mapFirebaseAuthError,
  RECOVERY_QUESTIONS_OPTIONS,
  saveCloudRecoveryQuestion,
  verifyCurrentPasswordForSensitiveAction,
} from '../../services/firebaseAccountSync';
import {
  createWebAuthnPasskey,
  diagnosePasskeySupport,
  enrollPasskeyQuickLoginWithPrf,
  PasskeyEnvironmentStatus,
  PasskeyError,
} from '../../services/passkeyService';
import { BigHorizontalWordmark } from '../BigIllustrations';
import { MorphingDialog } from './MorphingDialog';

interface MandatorySecurityModalProps {
  isOpen: boolean;
  uid?: string;
  userEmail?: string;
  userDisplayName?: string;
  onSuccess: (message: string) => void;
  onSignOut: () => void;
}

type SetupMethod = 'recovery' | 'passkey';

export const MandatorySecurityModal: React.FC<MandatorySecurityModalProps> = ({
  isOpen,
  uid,
  userEmail,
  userDisplayName,
  onSuccess,
  onSignOut,
}) => {
  const [method, setMethod] = useState<SetupMethod>('recovery');
  const [selectedQuestion, setSelectedQuestion] = useState(RECOVERY_QUESTIONS_OPTIONS[0]);
  const [answer, setAnswer] = useState('');
  const [passkeyName, setPasskeyName] = useState(() => detectDeviceMetadata().deviceName);
  const [password, setPassword] = useState('');
  const [envStatus, setEnvStatus] = useState<PasskeyEnvironmentStatus | null>(null);
  const [showOpenNewTabHint, setShowOpenNewTabHint] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setAnswer('');
    setPassword('');
    setShowOpenNewTabHint(false);
    setPasskeyName(detectDeviceMetadata().deviceName);
    diagnosePasskeySupport()
      .then(setEnvStatus)
      .catch(() => setEnvStatus(null));
  }, [isOpen]);

  const handleSaveRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = answer.trim();
    if (!uid) return;
    if (trimmed.length < 2) {
      setErrorMsg('Scrivi una risposta valida di almeno 2 caratteri, così potrò riconoscerti.');
      return;
    }
    if (!password) {
      setErrorMsg('Inserisci la tua password attuale: mi serve per sigillare il recupero in modo sicuro.');
      return;
    }
    setErrorMsg('');
    setIsSaving(true);
    try {
      await verifyCurrentPasswordForSensitiveAction(password);
      await saveCloudRecoveryQuestion(
        uid,
        {
          questionText: selectedQuestion,
          answer: trimmed,
        },
        password
      );
      setAnswer('');
      setPassword('');
      onSuccess('Perfetto, ho salvato la tua domanda di recupero! Ora il tuo account è al sicuro.');
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err).message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreatePasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    if (!password) {
      setErrorMsg('Inserisci la tua password attuale per creare la passkey.');
      return;
    }
    setErrorMsg('');
    setShowOpenNewTabHint(false);
    setIsSaving(true);
    try {
      await verifyCurrentPasswordForSensitiveAction(password);

      const safeLabelEmail =
        userEmail ||
        (auth.currentUser?.email && !isBlindedAuthEmail(auth.currentUser.email)
          ? auth.currentUser.email
          : '') ||
        `big-${uid.slice(0, 8)}@big-account.it`;

      const registered = await createWebAuthnPasskey({
        uid,
        email: safeLabelEmail,
        displayName: userDisplayName || 'Utente Big',
        existingPasskeys: [],
      });

      const finalName = passkeyName.trim() || detectDeviceMetadata().deviceName || 'Questo dispositivo';
      const savedCred = await createCloudPasskey(uid, {
        name: finalName,
        credentialId: registered.credentialId,
        publicKeyAlgorithm: registered.publicKeyAlgorithm,
        publicKeySpki: registered.publicKeySpki,
        transports: registered.transports,
      });

      const loginIdentifierForPrf = auth.currentUser?.email || userEmail;
      if (loginIdentifierForPrf) {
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
          password,
          preComputedPrf:
            registered.prfFirstResult && registered.prfSalt
              ? { first: registered.prfFirstResult, salt: registered.prfSalt }
              : undefined,
        }).catch(() => undefined);
      }

      setPassword('');
      onSuccess('Passkey attivata! Ora il tuo Big Account è protetto.');
    } catch (err) {
      if (err instanceof PasskeyError && err.code === 'iframe_blocked') {
        setShowOpenNewTabHint(true);
      }
      setErrorMsg(mapFirebaseAuthError(err).message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <MorphingDialog isOpen={isOpen} onClose={() => undefined} maxWidthClass="max-w-md">
      <div className="text-center space-y-2 pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="inline-flex items-center justify-center gap-1.5 bg-[#E3EEFF] rounded-full px-3.5 py-1 border border-[#0066FF]/15">
          <BigHorizontalWordmark className="h-6 w-auto" />
          <span className="text-[15px] font-medium text-[#062B63] leading-none pb-0.5">account</span>
        </div>

        <div className="w-11 h-11 rounded-2xl bg-[#0066FF]/12 text-[#0066FF] dark:text-[#7EB2FF] flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>

        <h3 className="text-lg font-bold text-slate-900 dark:text-white">
          Scegli come vuoi che ti protegga
        </h3>
        <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
          Per non lasciarti mai chiuso fuori, ti chiedo di attivare almeno una <strong>Passkey</strong> oppure una <strong>Domanda di recupero</strong> (puoi anche attivarle entrambe).
        </p>
      </div>

      {/* Selettore metodo */}
      <div className="grid grid-cols-2 gap-1.5 p-1 mt-4 rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.07]">
        <button
          type="button"
          onClick={() => {
            setMethod('recovery');
            setErrorMsg('');
          }}
          className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            method === 'recovery'
              ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-[#B8C2D1]'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Domanda di recupero</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMethod('passkey');
            setErrorMsg('');
          }}
          className={`min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
            method === 'passkey'
              ? 'bg-white dark:bg-[#0066FF] text-[#062B63] dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-[#B8C2D1]'
          }`}
        >
          <Fingerprint className="w-3.5 h-3.5" />
          <span>Passkey</span>
        </button>
      </div>

      {errorMsg && (
        <div className="mt-4 p-3 rounded-xl bg-red-500/12 border border-red-500/25 text-xs text-[#C7353F] dark:text-red-300 space-y-2">
          <p className="leading-relaxed">{errorMsg}</p>
          {showOpenNewTabHint && typeof window !== 'undefined' && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline text-[#0066FF] dark:text-[#7EB2FF]"
            >
              <span>Apri Big Account in una nuova scheda</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {method === 'recovery' ? (
        <form onSubmit={handleSaveRecovery} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              Scegli una domanda di sicurezza
            </label>
            <select
              value={selectedQuestion}
              onChange={e => setSelectedQuestion(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] bg-white/85 dark:bg-[#1E2532] text-slate-900 dark:text-white"
            >
              {RECOVERY_QUESTIONS_OPTIONS.map((q, idx) => (
                <option key={idx} value={q}>
                  {q}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              La tua risposta segreta <span className="text-[#C7353F]">*</span>
            </label>
            <input
              type="password"
              required
              minLength={2}
              value={answer}
              onChange={e => setAnswer(e.target.value)}
              placeholder="Una risposta che solo tu conosci"
              className="w-full px-3 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1 flex items-center gap-1">
              <Lock className="w-3 h-3 text-[#0066FF] dark:text-[#7EB2FF]" />
              <span>Conferma la tua password attuale <span className="text-[#C7353F]">*</span></span>
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Mi serve per attivare lo sblocco con domanda"
              className="w-full px-3 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm transition-colors disabled:opacity-50"
          >
            {isSaving ? 'Salvataggio...' : 'Salva domanda e continua'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleCreatePasskey} className="mt-4 space-y-3.5">
          {(envStatus?.isEmbeddedIframe || (envStatus && !envStatus.supported)) && (
            <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/30 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
              <span>
                Se questo browser blocca la biometria nell’anteprima, puoi usare la scheda{' '}
                <strong>Domanda di recupero</strong> qui sopra.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              Nome dispositivo
            </label>
            <input
              type="text"
              value={passkeyName}
              onChange={e => setPasskeyName(e.target.value)}
              placeholder="Es. Telefono personale"
              className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1 flex items-center gap-1">
              <Lock className="w-3 h-3 text-[#0066FF] dark:text-[#7EB2FF]" />
              <span>Conferma la tua password attuale</span>
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Inserisci la tua password"
              className="w-full px-3 py-2.5 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full min-h-[46px] bg-[#0066FF] hover:bg-blue-600 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Fingerprint className="w-4 h-4" />
            <span>{isSaving ? 'Configurazione...' : 'Crea Passkey e continua'}</span>
          </button>
        </form>
      )}

      <div className="mt-5 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.08] text-center">
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#C7353F] dark:text-[#9AA5B7] dark:hover:text-red-300 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Esci da questo dispositivo</span>
        </button>
      </div>
    </MorphingDialog>
  );
};
