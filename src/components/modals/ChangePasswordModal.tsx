import React, { useState } from 'react';
import { X, Lock, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { MorphingDialog } from './MorphingDialog';

import { changeCloudPassword, mapFirebaseAuthError } from '../../services/firebaseAccountSync';

interface ChangePasswordModalProps {
  isOpen: boolean;
  isCloudAuthenticated?: boolean;
  userEmail?: string;
  onClose: () => void;
  onSuccess: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  isCloudAuthenticated,
  userEmail,
  onClose,
  onSuccess,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const getPasswordStrength = (pass: string) => {
    let score = 0;
    if (pass.length >= 8) score++;
    if (pass.length >= 12) score++;
    if (/[A-Z]/.test(pass)) score++;
    if (/[0-9]/.test(pass)) score++;
    if (/[^A-Za-z0-9]/.test(pass)) score++;

    if (score <= 1) return { label: 'Debole', color: 'bg-red-400', width: 'w-1/4' };
    if (score <= 3) return { label: 'Media', color: 'bg-amber-400', width: 'w-2/4' };
    if (score <= 4) return { label: 'Buona', color: 'bg-blue-500', width: 'w-3/4' };
    return { label: 'Molto robusta', color: 'bg-emerald-500', width: 'w-full' };
  };

  const strength = getPasswordStrength(newPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPassword.length < 8) {
      setError('La nuova password deve contenere almeno 8 caratteri.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Le due password digitate non corrispondono.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (!isCloudAuthenticated) {
        throw new Error('Accedi prima al tuo Big Account.');
      }
      await changeCloudPassword(currentPassword, newPassword, { realEmail: userEmail });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onSuccess();
      onClose();
    } catch (err) {
      setError(mapFirebaseAuthError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <MorphingDialog isOpen={isOpen} onClose={onClose} maxWidthClass="max-w-md">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0066FF]/12 flex items-center justify-center text-[#0066FF] dark:text-[#7EB2FF]">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h3 id="change-password-title" className="text-base font-bold text-slate-900 dark:text-white">
              Cambia password
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
              La password rimane sempre utilizzabile insieme alla passkey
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

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
            Password attuale
          </label>
          <div className="relative">
            <input
              type={showCurrent ? 'text' : 'password'}
              required
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] pr-10"
            />
            <button
              type="button"
              onClick={() => setShowCurrent(!showCurrent)}
              className="absolute right-3 top-2.5 text-slate-500 dark:text-[#A8B3C5]"
            >
              {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
            Nuova password
          </label>
          <div className="relative">
            <input
              type={showNew ? 'text' : 'password'}
              required
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder="Almeno 8 caratteri"
              className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] pr-10"
            />
            <button
              type="button"
              onClick={() => setShowNew(!showNew)}
              className="absolute right-3 top-2.5 text-slate-500 dark:text-[#A8B3C5]"
            >
              {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {newPassword && (
            <div className="mt-2 space-y-1">
              <div className="h-1.5 w-full bg-slate-900/10 dark:bg-white/10 rounded-full overflow-hidden">
                <div className={`h-full ${strength.color} ${strength.width} transition-all duration-300`} />
              </div>
              <div className="flex justify-between text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                <span>Robustezza stimata:</span>
                <span className="font-semibold text-slate-900 dark:text-white">{strength.label}</span>
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
            Conferma nuova password
          </label>
          <input
            type="password"
            required
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            placeholder="Ripeti la nuova password"
            className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
          />
        </div>

        {error && (
          <div className="p-3 bg-red-500/12 border border-red-500/25 rounded-xl text-xs text-[#C7353F] dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 dark:text-[#DCE4F2] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] rounded-xl transition-colors"
          >
            Annulla
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0066FF] hover:bg-blue-600 rounded-xl transition-colors disabled:opacity-50"
          >
            {isSubmitting ? 'Aggiornamento...' : 'Conferma cambio password'}
          </button>
        </div>
      </form>
    </MorphingDialog>
  );
};
