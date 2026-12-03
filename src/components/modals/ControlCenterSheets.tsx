import React from 'react';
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
} from 'lucide-react';
import { DeviceSession, PasskeyCredential, ProductGrant, UserProfile } from '../../types/account';
import { MorphingDialog } from './MorphingDialog';

interface SecurityOverviewModalProps {
  isOpen: boolean;
  passkeys: PasskeyCredential[];
  onClose: () => void;
  onOpenPassword: () => void;
  onOpenPasskeys: () => void;
}

export const SecurityOverviewModal: React.FC<SecurityOverviewModalProps> = ({
  isOpen,
  passkeys,
  onClose,
  onOpenPassword,
  onOpenPasskeys,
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
              Metodo di accesso principale sempre disponibile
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
              Passkey · {passkeys.length > 0 ? `Attiva (${passkeys.length})` : 'Facoltativa'}
            </p>
            <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5">
              Accesso rapido con impronta o volto del dispositivo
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
      </div>
    </MorphingDialog>
  );
};

interface DevicesModalProps {
  isOpen: boolean;
  sessions: DeviceSession[];
  onClose: () => void;
  onRevokeSession: (session: DeviceSession) => void;
  onDisconnectAll: () => void;
}

export const DevicesModal: React.FC<DevicesModalProps> = ({
  isOpen,
  sessions,
  onClose,
  onRevokeSession,
  onDisconnectAll,
}) => {
  const otherSessions = sessions.filter(s => !s.isCurrentDevice);

  return (
    <MorphingDialog isOpen={isOpen} layoutId="morph-devices" onClose={onClose} maxWidthClass="max-w-md">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <Smartphone className="w-5 h-5 text-[#0066FF] dark:text-[#7EB2FF]" />
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Dispositivi e sessioni</h3>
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

      <div className="mt-5 space-y-3 max-h-[55vh] overflow-y-auto">
        {sessions.map(session => (
          <div
            key={session.id}
            className="p-3.5 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                {session.isCurrentDevice ? (
                  <Smartphone className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
                ) : (
                  <Globe className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5]" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {session.deviceName}
                </p>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] truncate">
                  {session.isCurrentDevice
                    ? 'Attivo ora su questo dispositivo'
                    : `${session.browser} · ${session.operatingSystem}`}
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
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900/[0.07] hover:bg-red-500/15 dark:bg-white/[0.08] dark:hover:bg-red-500/20 text-slate-700 hover:text-red-600 dark:text-[#DCE4F2] dark:hover:text-red-300 text-xs font-medium shrink-0 transition-colors"
              >
                Disconnetti
              </button>
            )}
          </div>
        ))}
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
  onResendVerification?: () => Promise<void>;
  onRefreshVerification?: () => Promise<void>;
  onClose: () => void;
  onEditEmail: () => void;
}

export const EmailVerifiedModal: React.FC<EmailVerifiedModalProps> = ({
  isOpen,
  user,
  isCloudAuthenticated,
  onResendVerification,
  onRefreshVerification,
  onClose,
  onEditEmail,
}) => {
  const [busy, setBusy] = React.useState(false);

  return (
    <MorphingDialog isOpen={isOpen} layoutId="morph-email" onClose={onClose} maxWidthClass="max-w-md">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Email di recupero</h3>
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
          className={`p-4 rounded-2xl border flex items-center gap-3 ${
            user.isEmailVerified
              ? 'bg-emerald-500/12 border-emerald-500/25'
              : 'bg-amber-500/12 border-amber-500/25'
          }`}
        >
          <CheckCircle2
            className={`w-5 h-5 shrink-0 ${
              user.isEmailVerified
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-300'
            }`}
          />
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {user.isEmailVerified ? 'Verificata per il recupero' : 'In attesa di conferma'}
            </p>
            <p className="text-xs text-slate-700 dark:text-[#C4D0E2] mt-0.5 break-all">{user.email}</p>
          </div>
        </div>
        <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
          Questa email serve solo per proteggere e recuperare il tuo Big Account: non viene ceduta automaticamente alle altre piattaforme Big.
        </p>

        {isCloudAuthenticated && !user.isEmailVerified && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!onResendVerification) return;
                setBusy(true);
                await onResendVerification().finally(() => setBusy(false));
              }}
              className="min-h-[42px] px-3 rounded-xl bg-slate-900/[0.07] hover:bg-slate-900/[0.12] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-semibold text-slate-900 dark:text-white transition-colors"
            >
              Invia link verifica
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!onRefreshVerification) return;
                setBusy(true);
                await onRefreshVerification().finally(() => setBusy(false));
              }}
              className="min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white transition-colors"
            >
              Ho già cliccato il link
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onClose();
            onEditEmail();
          }}
          className="w-full min-h-[44px] rounded-xl bg-[#0066FF] hover:bg-blue-600 text-white text-sm font-semibold transition-colors"
        >
          Aggiorna email di recupero
        </button>
      </div>
    </MorphingDialog>
  );
};

interface ProductDataModalProps {
  isOpen: boolean;
  products: ProductGrant[];
  onClose: () => void;
  onSelectProduct: (product: ProductGrant) => void;
}

export const ProductDataModal: React.FC<ProductDataModalProps> = ({
  isOpen,
  products,
  onClose,
  onSelectProduct,
}) => {
  const activeProducts = products.filter(p => !p.isPlannedOnly);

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
