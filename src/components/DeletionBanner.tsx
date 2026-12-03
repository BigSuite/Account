import React, { useState, useEffect } from 'react';
import { AlertTriangle, Clock, CheckCircle2 } from 'lucide-react';
import { DeletionSchedule } from '../types/account';

interface DeletionBannerProps {
  schedule: DeletionSchedule;
  onCancelDeletion: () => void;
}

export const DeletionBanner: React.FC<DeletionBannerProps> = ({
  schedule,
  onCancelDeletion,
}) => {
  const [timeLeft, setTimeLeft] = useState('');

  useEffect(() => {
    const updateCountdown = () => {
      const now = Date.now();
      const target = new Date(schedule.effectiveAt).getTime();
      const diffMs = target - now;

      if (diffMs <= 0) {
        setTimeLeft('Finestra di 24 ore terminata');
        return;
      }

      const hours = Math.floor(diffMs / (1000 * 60 * 60));
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diffMs % (1000 * 60)) / 1000);
      setTimeLeft(`${hours}h ${minutes}m ${seconds}s rimanenti`);
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [schedule.effectiveAt]);

  const effectiveDateFormatted = new Date(schedule.effectiveAt).toLocaleString('it-IT', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });

  const isExecuted = schedule.status === 'executed';

  return (
    <div
      role="alert"
      className={`rounded-2xl p-4 sm:p-5 border transition-all ${
        isExecuted
          ? 'big-tile-glass border-slate-300 dark:border-white/15'
          : 'bg-[#FFF2F2]/95 dark:bg-red-950/45 backdrop-blur-md border-[#C7353F]/40 shadow-xs'
      }`}
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isExecuted
                ? 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-200'
                : 'bg-white dark:bg-red-500/20 text-[#C7353F] dark:text-red-300 shadow-xs'
            }`}
          >
            {isExecuted ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-md ${
                  isExecuted
                    ? 'bg-slate-200 text-slate-800 dark:bg-white/10 dark:text-slate-200'
                    : 'bg-[#C7353F] text-white'
                }`}
              >
                {isExecuted ? 'Eliminazione completata' : 'Eliminazione programmata'}
              </span>
              <span className="text-xs font-semibold text-slate-600 dark:text-[#B8C2D1] flex items-center gap-1 tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                {timeLeft}
              </span>
            </div>
            <p className="text-sm font-semibold text-[#20262D] dark:text-white mt-1.5">
              {isExecuted
                ? 'L’identità Big è stata rimossa e la cancellazione è stata confermata dai servizi connessi.'
                : `L’account verrà eliminato definitivamente il ${effectiveDateFormatted}.`}
            </p>
            <p className="text-xs text-slate-600 dark:text-[#B8C2D1] mt-0.5">
              Puoi annullare questa richiesta in qualsiasi momento durante le 24 ore.
            </p>
          </div>
        </div>

        {!isExecuted && (
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-end">
            <button
              type="button"
              onClick={onCancelDeletion}
              className="w-full sm:w-auto min-h-[42px] bg-white dark:bg-white/10 border border-slate-900/20 dark:border-white/20 text-[#20262D] dark:text-white hover:bg-slate-50 dark:hover:bg-white/15 px-4 py-2 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#0066FF]"
            >
              Annulla eliminazione
            </button>
          </div>
        )}
      </div>

      {schedule.notifiedServices.length > 0 && (
        <div className="mt-3 pt-3 border-t border-slate-900/10 dark:border-white/10">
          <p className="text-xs font-semibold text-slate-600 dark:text-[#B8C2D1] mb-1.5">
            Stato coordinamento cancellazione con le piattaforme collegate:
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {schedule.notifiedServices.map(srv => (
              <div
                key={srv.clientId}
                className="bg-white/80 dark:bg-white/[0.06] rounded-lg p-2 border border-slate-900/10 dark:border-white/10 text-xs flex flex-col justify-between"
              >
                <span className="font-semibold text-[#20262D] dark:text-white truncate">{srv.serviceName}</span>
                <span
                  className={`text-[11px] font-medium mt-1 ${
                    srv.status === 'acknowledged'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : srv.status === 'offline'
                      ? 'text-[#C7353F] dark:text-red-300'
                      : 'text-amber-600 dark:text-amber-300'
                  }`}
                >
                  {srv.status === 'acknowledged'
                    ? 'Cancellazione confermata'
                    : srv.status === 'offline'
                    ? 'Servizio offline'
                    : 'In attesa di elaborazione'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
