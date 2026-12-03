import React from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { DeviceSession } from '../../types/account';
import { MorphingDialog } from './MorphingDialog';

interface RevokeSessionModalProps {
  session: DeviceSession | null;
  isAllSessions?: boolean;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const RevokeSessionModal: React.FC<RevokeSessionModalProps> = ({
  session,
  isAllSessions = false,
  isOpen,
  onClose,
  onConfirm,
}) => {
  return (
    <MorphingDialog isOpen={isOpen} onClose={onClose} maxWidthClass="max-w-md">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-red-500/15 flex items-center justify-center text-[#E5484D]">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <h3 id="revoke-session-title" className="text-base font-bold text-slate-900 dark:text-white">
              {isAllSessions ? 'Disconnetti tutti gli altri dispositivi' : 'Revoca sessione'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
              Gestione sicurezza e accesso sessioni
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

      <div className="my-4 text-xs sm:text-sm text-slate-800 dark:text-[#DCE4F2] space-y-3">
        {isAllSessions ? (
          <p className="leading-relaxed">
            Stai per disconnettere tutti gli altri browser e dispositivi collegati al tuo Big Account. La sessione su questo dispositivo resterà attiva.
          </p>
        ) : session ? (
          <>
            <p className="leading-relaxed">
              Vuoi terminare la sessione su <strong>{session.deviceName}</strong> ({session.browser})?
            </p>
            <div className="p-3 bg-slate-900/[0.04] dark:bg-white/[0.05] rounded-xl border border-slate-900/10 dark:border-white/10 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-[#A8B3C5]">Browser / Sistema:</span>
                <span className="font-medium text-slate-900 dark:text-white">
                  {session.browser} · {session.operatingSystem}
                </span>
              </div>
            </div>
          </>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 dark:text-[#DCE4F2] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] rounded-xl transition-colors"
        >
          Annulla
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#C7353F] hover:bg-[#a82a33] rounded-xl transition-colors"
        >
          {isAllSessions ? 'Disconnetti tutti' : 'Conferma revoca'}
        </button>
      </div>
    </MorphingDialog>
  );
};
