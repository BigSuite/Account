import React, { useEffect, useState } from 'react';
import { X, Shield, Info, Check, Trash2, Plus, Lock } from 'lucide-react';
import { SecurityQuestion } from '../../types/account';
import {
  deleteCloudRecoveryQuestion,
  mapFirebaseAuthError,
  RECOVERY_QUESTIONS_OPTIONS,
  saveCloudRecoveryQuestions,
  verifyCurrentPasswordForSensitiveAction,
} from '../../services/firebaseAccountSync';
import { MorphingDialog } from './MorphingDialog';

interface RecoveryQuestionsModalProps {
  questions: SecurityQuestion[];
  passkeysCount?: number;
  isOpen: boolean;
  isCloudAuthenticated: boolean;
  uid?: string;
  onClose: () => void;
  onRefresh: () => void;
  onOpenPasskeys?: () => void;
}

interface DraftQuestionRow {
  questionText: string;
  answer: string;
}

export const RecoveryQuestionsModal: React.FC<RecoveryQuestionsModalProps> = ({
  questions,
  passkeysCount = 0,
  isOpen,
  isCloudAuthenticated,
  uid,
  onClose,
  onRefresh,
  onOpenPasskeys,
}) => {
  const [rows, setRows] = useState<DraftQuestionRow[]>([
    { questionText: RECOVERY_QUESTIONS_OPTIONS[0], answer: '' },
  ]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setSavedSuccess(false);
    setCurrentPassword('');
    if (questions.length > 0) {
      setRows(
        questions.slice(0, 3).map((q, idx) => ({
          questionText:
            q.questionText || RECOVERY_QUESTIONS_OPTIONS[idx % RECOVERY_QUESTIONS_OPTIONS.length],
          answer: '',
        }))
      );
    } else {
      setRows([{ questionText: RECOVERY_QUESTIONS_OPTIONS[0], answer: '' }]);
    }
  }, [isOpen, questions]);

  const isLastSecurityMethod = questions.length <= 1 && passkeysCount === 0;

  const handleAddRow = () => {
    if (rows.length >= 3) return;
    const used = new Set(rows.map(r => r.questionText));
    const nextOption =
      RECOVERY_QUESTIONS_OPTIONS.find(q => !used.has(q)) || RECOVERY_QUESTIONS_OPTIONS[0];
    setRows(prev => [...prev, { questionText: nextOption, answer: '' }]);
  };

  const handleRemoveRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows(prev => prev.filter((_, i) => i !== index));
  };

  const handleUpdateRow = (index: number, patch: Partial<DraftQuestionRow>) => {
    setRows(prev => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = rows
      .map(r => ({ questionText: r.questionText.trim(), answer: r.answer.trim() }))
      .filter(r => r.questionText.length >= 5);

    if (cleaned.length === 0 || cleaned.some(r => r.answer.length < 2)) {
      setErrorMsg(
        'Scrivi una risposta di almeno 2 caratteri per ogni domanda così potrò usarle per sbloccarti.'
      );
      return;
    }
    if (!currentPassword) {
      setErrorMsg(
        'Inserisci la tua password attuale: mi serve per cifrare lo sblocco del tuo account.'
      );
      return;
    }

    setErrorMsg('');
    setSavedSuccess(false);
    setIsSaving(true);

    try {
      if (!isCloudAuthenticated || !uid) {
        throw new Error('Accedi prima al tuo Big Account.');
      }
      await verifyCurrentPasswordForSensitiveAction(currentPassword);
      await saveCloudRecoveryQuestions(uid, cleaned, { currentPassword });
      setSavedSuccess(true);
      setCurrentPassword('');
      setRows(cleaned.map(r => ({ questionText: r.questionText, answer: '' })));
      onRefresh();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err).message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveSaved = async (questionId: string) => {
    setErrorMsg('');
    if (isLastSecurityMethod) {
      setErrorMsg(
        'Devi lasciarmi attiva almeno una Domanda di recupero o una Passkey. Aggiungi prima una Passkey per poter rimuovere questa domanda.'
      );
      return;
    }
    try {
      if (!isCloudAuthenticated || !uid) {
        throw new Error('Accedi prima al tuo Big Account.');
      }
      await deleteCloudRecoveryQuestion(uid, questionId);
      setSavedSuccess(false);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossibile rimuovere la domanda.');
    }
  };

  return (
    <MorphingDialog isOpen={isOpen} layoutId="morph-recovery" onClose={onClose} maxWidthClass="max-w-lg">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0066FF]/12 flex items-center justify-center text-[#0066FF] dark:text-[#7EB2FF]">
            <Shield className="w-4 h-4" />
          </div>
          <div>
            <h3 id="recovery-questions-title" className="text-base font-bold text-slate-900 dark:text-white">
              Domande di recupero
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
              Da 1 a 3 domande per sbloccare l’account se dimentichi la password
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-900/[0.06] dark:text-[#A8B3C5] dark:hover:bg-white/[0.08] transition-colors"
          aria-label="Chiudi"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="my-4 p-3.5 bg-[#0066FF]/[0.08] border border-[#0066FF]/20 rounded-xl text-xs space-y-1">
        <div className="flex items-center gap-1.5 font-semibold text-[#0066FF] dark:text-[#7EB2FF]">
          <Info className="w-4 h-4" />
          <span>Ora funzionano davvero per il recupero!</span>
        </div>
        <p className="text-slate-700 dark:text-[#DCE4F2] leading-relaxed">
          Se un giorno ti scordi la password, ti chiederò esattamente queste risposte (da 1 a 3). Tutto resta cifrato: nemmeno io posso leggerle in chiaro.
        </p>
      </div>

      {savedSuccess && (
        <div className="mb-4 p-2.5 bg-emerald-500/12 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>Perfetto! Ho aggiornato le tue domande e lo sblocco rapido di emergenza.</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-2.5 bg-red-500/12 border border-red-500/25 text-[#C7353F] dark:text-red-300 rounded-xl text-xs">
          {errorMsg}
        </div>
      )}

      {questions.length > 0 && (
        <div className="mb-5 p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.05] rounded-xl border border-slate-900/10 dark:border-white/10 text-xs space-y-2.5">
          <span className="font-semibold text-slate-900 dark:text-white block">
            Domande attive ({questions.length}):
          </span>
          <div className="space-y-2">
            {questions.map(q => (
              <div
                key={q.questionId}
                className="flex items-center justify-between gap-2 pb-2 last:pb-0 border-b last:border-b-0 border-slate-900/[0.06] dark:border-white/[0.06]"
              >
                <div className="min-w-0">
                  <p className="text-slate-700 dark:text-[#DCE4F2] leading-snug">{q.questionText}</p>
                  <p className="text-[11px] text-slate-500 dark:text-[#9AA5B7] font-mono mt-0.5">
                    Risposta: •••••••••• (cifrata)
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isLastSecurityMethod}
                  onClick={() => handleRemoveSaved(q.questionId)}
                  className={`p-2 rounded-lg shrink-0 transition-colors ${
                    isLastSecurityMethod
                      ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-55'
                      : 'text-[#C7353F] dark:text-red-400 hover:bg-red-500/10'
                  }`}
                  title={
                    isLastSecurityMethod
                      ? 'Unica protezione attiva: aggiungi prima una Passkey per poterla rimuovere'
                      : 'Rimuovi domanda'
                  }
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
          {isLastSecurityMethod && (
            <div className="pt-2 border-t border-slate-900/[0.06] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300">
              <span>Obbligatoria finché non configuri una Passkey.</span>
              {onOpenPasskeys && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPasskeys();
                  }}
                  className="font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:underline"
                >
                  Aggiungi Passkey
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-3.5">
        <div className="space-y-3">
          {rows.map((row, idx) => (
            <div
              key={idx}
              className="p-3 rounded-xl bg-slate-900/[0.03] dark:bg-white/[0.04] border border-slate-900/10 dark:border-white/10 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-[#A8B3C5]">
                  Domanda {idx + 1}
                </span>
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(idx)}
                    className="text-[11px] font-medium text-[#C7353F] dark:text-red-400 hover:underline"
                  >
                    Togli
                  </button>
                )}
              </div>
              <select
                value={row.questionText}
                onChange={e => handleUpdateRow(idx, { questionText: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] bg-white/85 dark:bg-[#1E2532] text-slate-900 dark:text-white"
              >
                {RECOVERY_QUESTIONS_OPTIONS.map((q, optIdx) => (
                  <option key={optIdx} value={q}>
                    {q}
                  </option>
                ))}
              </select>
              <input
                type="password"
                required
                minLength={2}
                value={row.answer}
                onChange={e => handleUpdateRow(idx, { answer: e.target.value })}
                placeholder="La tua risposta segreta"
                className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
              />
            </div>
          ))}
        </div>

        {rows.length < 3 && (
          <button
            type="button"
            onClick={handleAddRow}
            className="w-full min-h-[38px] rounded-xl border border-dashed border-[#0066FF]/40 text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] hover:bg-[#0066FF]/[0.06] inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Aggiungi un’altra domanda ({rows.length}/3)</span>
          </button>
        )}

        <div>
          <label className="text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1 flex items-center gap-1">
            <Lock className="w-3 h-3 text-[#0066FF] dark:text-[#7EB2FF]" />
            <span>Conferma la tua password attuale <span className="text-[#C7353F]">*</span></span>
          </label>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={e => setCurrentPassword(e.target.value)}
            placeholder="Mi serve per attivare lo sblocco con queste risposte"
            className="w-full px-3 py-2 text-sm bg-white/85 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 dark:text-[#DCE4F2] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] rounded-xl transition-colors"
          >
            Chiudi
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0066FF] hover:bg-blue-600 rounded-xl transition-colors disabled:opacity-50"
          >
            {isSaving ? 'Salvataggio...' : 'Salva domande'}
          </button>
        </div>
      </form>
    </MorphingDialog>
  );
};
