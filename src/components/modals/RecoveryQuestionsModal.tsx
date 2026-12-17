import React, { useState } from 'react';
import { X, Shield, Info, Check, Trash2 } from 'lucide-react';
import { SecurityQuestion } from '../../types/account';
import {
  deleteCloudRecoveryQuestion,
  RECOVERY_QUESTIONS_OPTIONS,
  saveCloudRecoveryQuestion,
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
  const [selectedQuestion, setSelectedQuestion] = useState(RECOVERY_QUESTIONS_OPTIONS[0]);
  const [answer, setAnswer] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isLastSecurityMethod = questions.length <= 1 && passkeysCount === 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = answer.trim();
    if (!trimmed) return;
    setErrorMsg('');
    setSavedSuccess(false);
    setIsSaving(true);

    try {
      if (!isCloudAuthenticated || !uid) {
        throw new Error('Accedi prima al tuo Big Account.');
      }
      await saveCloudRecoveryQuestion(uid, {
        questionText: selectedQuestion,
        answer: trimmed,
      });
      setSavedSuccess(true);
      setAnswer('');
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossibile salvare la domanda di recupero.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async (questionId: string) => {
    setErrorMsg('');
    if (isLastSecurityMethod) {
      setErrorMsg(
        'Devi mantenere attiva almeno una Domanda di recupero o una Passkey. Aggiungi prima una Passkey per poter rimuovere questa domanda.'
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
              Recupero account e domande
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
              Opzione supplementare di sicurezza per il ripristino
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
          <span>Protezione obbligatoria (Passkey o Domanda)</span>
        </div>
        <p className="text-slate-700 dark:text-[#DCE4F2] leading-relaxed">
          Per la sicurezza del tuo Big Account è obbligatorio avere almeno una <strong>Domanda di recupero</strong> oppure una <strong>Passkey</strong> attiva (o entrambe).
        </p>
      </div>

      {savedSuccess && (
        <div className="mb-4 p-2.5 bg-emerald-500/12 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>Domanda di recupero salvata sul tuo account.</span>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-2.5 bg-red-500/12 border border-red-500/25 text-[#C7353F] dark:text-red-300 rounded-xl text-xs">
          {errorMsg}
        </div>
      )}

      {questions.length > 0 && (
        <div className="mb-5 p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.05] rounded-xl border border-slate-900/10 dark:border-white/10 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-slate-900 dark:text-white">Domanda attiva:</span>
              <p className="text-slate-600 dark:text-[#B8C2D1] mt-1">{questions[0].questionText}</p>
              <p className="text-[11px] text-slate-500 dark:text-[#9AA5B7] font-mono mt-0.5">
                Risposta: •••••••••••• (protetta)
              </p>
            </div>
            <button
              type="button"
              disabled={isLastSecurityMethod}
              onClick={() => handleRemove(questions[0].questionId)}
              className={`p-2 rounded-lg flex items-center gap-1 transition-colors ${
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
              <span className="hidden sm:inline">Rimuovi</span>
            </button>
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

      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
            Scegli una domanda di sicurezza
          </label>
          <select
            value={selectedQuestion}
            onChange={e => setSelectedQuestion(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] bg-white/80 dark:bg-[#1E2532] text-slate-900 dark:text-white"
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
            La tua risposta segreta
          </label>
          <input
            type="password"
            required
            value={answer}
            onChange={e => setAnswer(e.target.value)}
            placeholder="Inserisci la risposta"
            className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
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
            {isSaving ? 'Salvataggio...' : 'Salva domanda'}
          </button>
        </div>
      </form>
    </MorphingDialog>
  );
};
