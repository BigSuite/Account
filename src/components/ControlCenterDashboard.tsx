import React from 'react';
import { ChevronRight, Pencil, LogIn } from 'lucide-react';
import { motion } from 'motion/react';
import {
  UserProfile,
  ProductGrant,
  DeviceSession,
  PasskeyCredential,
  SecurityQuestion,
} from '../types/account';
import {
  getActiveAuthorizedDevicesForProduct,
  isProductConnectedOnAnyDevice,
} from '../services/bigEcosystemService';
import {
  SecurityShieldIllust,
  PasswordPencilIllust,
  PasskeyKeyIllust,
  BigServicesCloudIllust,
  GenericProductIllust,
  EmailEnvelopeIllust,
  DevicesPairIllust,
  RecoveryLifebuoyIllust,
  ProductDataStackIllust,
  DeleteWarningTriangleIllust,
  TileResizeGrip,
} from './BigIllustrations';

export type ActiveTileMorph =
  | null
  | 'morph-profile'
  | 'morph-security'
  | 'morph-email'
  | 'morph-devices'
  | 'morph-recovery'
  | 'morph-data'
  | 'morph-delete'
  | `morph-product-${string}`;

interface ControlCenterDashboardProps {
  user: UserProfile;
  products: ProductGrant[];
  sessions: DeviceSession[];
  passkeys: PasskeyCredential[];
  questions: SecurityQuestion[];
  isCloudAuthenticated: boolean;
  activeMorph: ActiveTileMorph;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onEditProfile: () => void;
  onOpenSecurity: () => void;
  onManageProduct: (product: ProductGrant) => void;
  onOpenEmail: () => void;
  onOpenDevices: () => void;
  onOpenRecovery: () => void;
  onOpenProductData: () => void;
  onOpenDelete: () => void;
}

const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 30,
  mass: 0.85,
};

export const ControlCenterDashboard: React.FC<ControlCenterDashboardProps> = ({
  user,
  products,
  sessions,
  passkeys,
  questions,
  isCloudAuthenticated,
  activeMorph,
  onOpenAuth,
  onEditProfile,
  onOpenSecurity,
  onManageProduct,
  onOpenEmail,
  onOpenDevices,
  onOpenRecovery,
  onOpenProductData,
  onOpenDelete,
}) => {
  const connectedProducts = products.filter(p => isProductConnectedOnAnyDevice(p, sessions));

  const currentSession = sessions.find(s => s.isCurrentDevice) || sessions[0];

  const profileInitials =
    `${(user.firstName || '').trim().charAt(0)}${(user.lastName || '').trim().charAt(0)}`.toUpperCase() ||
    'B';

  return (
    <section
      aria-label="Dashboard Big Account"
      className="w-full max-w-md md:max-w-3xl lg:max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-14"
    >
      {/* Titolo pagina pulito (senza Personalizza griglia) */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-5">
        <h1 className="text-[22px] sm:text-[26px] font-semibold text-[#141923] dark:text-white tracking-[-0.015em] leading-tight">
          Il tuo account
        </h1>

        {!isCloudAuthenticated && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="min-h-[40px] px-3.5 py-1.5 rounded-full big-tile-glass text-xs font-semibold text-[#062B63] dark:text-[#DCE4F2] hover:scale-[1.02] active:scale-[0.98] transition-all inline-flex items-center gap-1.5"
            >
              <span>Crea account</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="min-h-[40px] px-4 py-1.5 rounded-full bg-[#0066FF] hover:bg-blue-600 text-xs font-semibold text-white shadow-sm hover:scale-[1.02] active:scale-[0.98] transition-all inline-flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Accedi</span>
            </button>
          </div>
        )}
      </div>

      {/* Mosaico asimmetrico su smartphone (2 colonne) -> Orizzontale adattivo su PC (12 colonne) */}
      <div className="grid grid-cols-2 lg:grid-cols-12 gap-3.5 sm:gap-4 items-stretch">
        {/* TILE 1: Profilo (superficie azzurro chiaro semitrasparente con blur) */}
        <motion.div
          layoutId="morph-profile"
          transition={SPRING_TRANSITION}
          onClick={onEditProfile}
          role="button"
          tabIndex={0}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onEditProfile();
            }
          }}
          style={{ opacity: activeMorph === 'morph-profile' ? 0 : 1 }}
          className="col-span-1 lg:col-span-3 big-tile-profile-glass rounded-[24px] p-4 sm:p-5 flex flex-col justify-between min-h-[188px] cursor-pointer hover:brightness-[0.98] transition-[filter] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
        >
          <div>
            <div className="flex items-center gap-3">
              <div className="relative w-14 h-14 shrink-0">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={`${user.firstName} ${user.lastName}`}
                    className="w-14 h-14 rounded-full object-cover border-2 border-white shadow-xs"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className="w-14 h-14 rounded-full bg-white/85 border-2 border-white shadow-xs flex items-center justify-center text-[18px] font-bold tracking-tight text-[#062B63] select-none"
                    aria-hidden="true"
                  >
                    {profileInitials}
                  </div>
                )}
                <span
                  className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-white border border-[#B8CBE8] flex items-center justify-center shadow-xs"
                  aria-hidden="true"
                >
                  <Pencil className="w-2.5 h-2.5 text-[#141923]" />
                </span>
              </div>

              <div className="min-w-0">
                <p className="text-[16.5px] font-medium text-[#141923] leading-[1.18] break-words">
                  {user.firstName} {user.lastName}
                </p>
              </div>
            </div>

            <div className="mt-3.5">
              <p className="text-[15px] font-semibold text-[#141923] leading-snug">
                Profilo
              </p>
              <p className="text-[12.5px] text-[#465162] leading-snug">
                {user.vaultState === 'needs_password_or_recovery'
                  ? 'Profilo cifrato · Sblocca'
                  : 'Dati cifrati · Foto profilo'}
              </p>
            </div>
          </div>

          <div className="flex justify-end mt-2">
            <span className="text-[14px] font-medium text-[#141923]">
              Modifica
            </span>
          </div>
        </motion.div>

        {/* TILE 2: Sicurezza account */}
        <motion.div
          layoutId="morph-security"
          transition={SPRING_TRANSITION}
          onClick={onOpenSecurity}
          role="button"
          tabIndex={0}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenSecurity();
            }
          }}
          style={{ opacity: activeMorph === 'morph-security' ? 0 : 1 }}
          className="col-span-1 lg:col-span-3 big-tile-glass rounded-[24px] p-4 sm:p-5 flex flex-col justify-between min-h-[188px] cursor-pointer hover:border-[#0066FF]/30 dark:hover:border-white/[0.18] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
        >
          <div>
            <div className="flex items-start gap-2 text-[#141923] dark:text-[#E6ECF5]">
              <SecurityShieldIllust className="w-6 h-6 shrink-0 mt-0.5" />
              <h2 className="text-[15.5px] font-semibold leading-tight">
                Sicurezza account
              </h2>
            </div>

            <div className="mt-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[13px] leading-snug text-[#1E242E] dark:text-[#DCE4F2]">
                <PasswordPencilIllust className="w-4 h-4 shrink-0" />
                <p>
                  <span className="font-medium text-[#141923] dark:text-white">Password</span>{' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="text-slate-600 dark:text-[#B8C2D1]">Attiva</span>
                </p>
              </div>

              <div className="flex items-center gap-2 text-[13px] leading-snug text-[#1E242E] dark:text-[#DCE4F2]">
                <PasskeyKeyIllust className="w-4 h-4 shrink-0" />
                <p>
                  <span className="font-medium text-[#141923] dark:text-white">Passkey</span>{' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="text-slate-600 dark:text-[#B8C2D1]">
                    {passkeys.length > 0 ? 'Attiva' : 'Non attiva'}
                  </span>
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end mt-2">
            <span className="text-[14px] font-medium text-[#141923] dark:text-[#E8EEF8]">
              Gestisci
            </span>
          </div>
        </motion.div>

        {/* TILE 3: Piattaforme Big collegate (solo connessioni reali autorizzate dall'utente) */}
        <div className="col-span-2 lg:col-span-6 big-tile-glass rounded-[24px] p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 pb-2 text-[#141923] dark:text-[#E6ECF5]">
              <BigServicesCloudIllust className="w-6 h-6 shrink-0" />
              <h2 className="text-[16px] font-semibold tracking-[-0.01em]">
                Piattaforme collegate
              </h2>
            </div>

            {connectedProducts.length === 0 ? (
              <div className="mt-2 p-4 rounded-2xl bg-slate-900/[0.03] dark:bg-white/[0.04] border border-slate-900/[0.06] dark:border-white/[0.07] space-y-1.5">
                <p className="text-sm font-medium text-[#141923] dark:text-white">
                  Nessuna piattaforma ancora collegata
                </p>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5] leading-relaxed">
                  Quando userai il pulsante «Accedi con Big Account» su un sito o servizio dell’ecosistema, potrai gestirne e revocarne l’autorizzazione da qui.
                </p>
              </div>
            ) : (
              <div className="mt-2 grid grid-cols-1 lg:grid-cols-3 gap-2 lg:gap-3">
                {connectedProducts.map(product => {
                  const activeDeviceCount = getActiveAuthorizedDevicesForProduct(
                    product,
                    sessions
                  ).length;
                  const morphId = `morph-product-${product.id}` as const;
                  return (
                    <motion.div
                      key={product.id}
                      layoutId={morphId}
                      transition={SPRING_TRANSITION}
                      onClick={() => onManageProduct(product)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onManageProduct(product);
                        }
                      }}
                      style={{ opacity: activeMorph === morphId ? 0 : 1 }}
                      className="flex lg:flex-col items-center lg:items-start justify-between gap-3 py-1.5 lg:p-3 lg:rounded-2xl lg:bg-slate-900/[0.03] lg:dark:bg-white/[0.04] lg:border lg:border-slate-900/[0.06] lg:dark:border-white/[0.06] min-h-[52px] cursor-pointer hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05] rounded-xl px-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
                    >
                      <div className="flex items-center lg:flex-col lg:items-start gap-3 lg:gap-2 min-w-0">
                        <GenericProductIllust
                          iconType={product.iconType}
                          logoUrl={product.logoUrl}
                          className="w-8 h-8 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-[16px] lg:text-[15px] font-medium text-[#141923] dark:text-white leading-tight truncate">
                            {product.name}
                          </p>
                          <p className="text-[12.5px] text-slate-600 dark:text-[#A8B3C5] leading-snug mt-0.5">
                            {activeDeviceCount === 1
                              ? 'Attivo su 1 dispositivo'
                              : activeDeviceCount > 1
                              ? `Attivo su ${activeDeviceCount} dispositivi`
                              : 'Accesso autorizzato'}
                          </p>
                        </div>
                      </div>

                      <span className="min-h-[40px] lg:min-h-0 px-2 lg:px-0 text-[14px] lg:text-[13px] font-medium text-[#062B63] dark:text-[#E8EEF8] shrink-0 flex items-center lg:mt-1">
                        Gestisci
                      </span>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-3 pt-1 flex items-center justify-between gap-3 text-slate-500 dark:text-[#9AA5B7]">
            <span className="text-[12px] font-normal">
              {isCloudAuthenticated
                ? 'Sincronizzato con il tuo Big Account'
                : 'Accedi per salvare le autorizzazioni nel cloud'}
            </span>
            <TileResizeGrip className="w-4 h-4 text-slate-400 dark:text-[#7C8798]" />
          </div>
        </div>

        {/* TILE 4: Email verificata */}
        <motion.div
          layoutId="morph-email"
          transition={SPRING_TRANSITION}
          onClick={onOpenEmail}
          role="button"
          tabIndex={0}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenEmail();
            }
          }}
          style={{ opacity: activeMorph === 'morph-email' ? 0 : 1 }}
          className="col-span-1 lg:col-span-3 big-tile-glass rounded-[24px] p-4 sm:p-5 flex flex-col justify-between min-h-[146px] text-left cursor-pointer hover:border-[#0066FF]/30 dark:hover:border-white/[0.18] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
        >
          <div className="flex items-start gap-2.5">
            <EmailEnvelopeIllust className="w-6 h-6 shrink-0 mt-0.5" />
            <h3 className="text-[15.5px] font-medium text-[#141923] dark:text-white leading-snug">
              Email verificata
            </h3>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-[14px] font-normal text-slate-700 dark:text-[#DCE4F2]">
              {user.isEmailPrivate
                ? 'Protetta e cifrata'
                : user.isEmailVerified
                ? 'Confermata'
                : 'Da confermare'}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5] shrink-0" />
          </div>
        </motion.div>

        {/* TILE 5: Dispositivi e sessioni */}
        <motion.div
          layoutId="morph-devices"
          transition={SPRING_TRANSITION}
          onClick={onOpenDevices}
          role="button"
          tabIndex={0}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenDevices();
            }
          }}
          style={{ opacity: activeMorph === 'morph-devices' ? 0 : 1 }}
          className="col-span-1 lg:col-span-3 big-tile-glass rounded-[24px] p-4 sm:p-5 flex flex-col justify-between min-h-[146px] text-left cursor-pointer hover:border-[#0066FF]/30 dark:hover:border-white/[0.18] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
        >
          <div className="flex items-start gap-2.5">
            <DevicesPairIllust className="w-7 h-7 shrink-0" />
            <h3 className="text-[15.5px] font-medium text-[#141923] dark:text-white leading-snug">
              Dispositivi e sessioni
            </h3>
          </div>

          <div className="mt-3 flex items-end justify-between gap-2">
            <p className="text-[12px] leading-[1.35] text-slate-600 dark:text-[#B8C2D1] truncate">
              {currentSession ? currentSession.deviceName : 'Questo dispositivo'} · {sessions.length}{' '}
              {sessions.length === 1 ? 'sessione' : 'sessioni'}
            </p>
            <span className="text-[13.5px] font-medium text-[#141923] dark:text-[#E8EEF8] shrink-0">
              Gestisci
            </span>
          </div>
        </motion.div>

        {/* TILE 6: Recupero account */}
        <motion.div
          layoutId="morph-recovery"
          transition={SPRING_TRANSITION}
          onClick={onOpenRecovery}
          role="button"
          tabIndex={0}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenRecovery();
            }
          }}
          style={{ opacity: activeMorph === 'morph-recovery' ? 0 : 1 }}
          className="col-span-1 lg:col-span-3 big-tile-glass rounded-[24px] p-4 sm:p-5 flex flex-col justify-between min-h-[152px] text-left cursor-pointer hover:border-[#0066FF]/30 dark:hover:border-white/[0.18] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
        >
          <div className="flex items-start gap-2.5">
            <RecoveryLifebuoyIllust className="w-7 h-7 shrink-0" />
            <h3 className="text-[15.5px] font-medium text-[#141923] dark:text-white leading-snug">
              Recupero account
            </h3>
          </div>

          <div className="mt-3 flex items-end justify-between gap-2">
            <div>
              <p className="text-[14px] font-medium text-[#141923] dark:text-white leading-snug">
                Email verificata
              </p>
              <p className="text-[12px] text-slate-600 dark:text-[#A8B3C5] mt-0.5 leading-snug">
                {questions.length > 0
                  ? `${questions.length} ${questions.length === 1 ? 'domanda attiva' : 'domande attive'}`
                  : passkeys.length > 0
                  ? 'Passkey attiva (domanda opzionale)'
                  : 'Configura almeno 1 metodo'}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5] shrink-0 mb-1" />
          </div>
        </motion.div>

        {/* TILE 7: Gestione dati dei prodotti */}
        <motion.div
          layoutId="morph-data"
          transition={SPRING_TRANSITION}
          onClick={onOpenProductData}
          role="button"
          tabIndex={0}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenProductData();
            }
          }}
          style={{ opacity: activeMorph === 'morph-data' ? 0 : 1 }}
          className="col-span-1 lg:col-span-3 big-tile-glass rounded-[24px] p-4 sm:p-5 flex flex-col justify-between min-h-[152px] text-left cursor-pointer hover:border-[#0066FF]/30 dark:hover:border-white/[0.18] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
        >
          <div className="flex items-start gap-2.5">
            <ProductDataStackIllust className="w-6 h-7 shrink-0" />
            <h3 className="text-[15.5px] font-medium text-[#141923] dark:text-white leading-snug">
              Gestione dati dei prodotti
            </h3>
          </div>

          <div className="mt-3 flex items-end justify-between gap-2">
            <p className="text-[11.5px] leading-[1.35] text-slate-600 dark:text-[#B8C2D1]">
              I dati dei singoli prodotti sono gestiti all'interno di ciascun prodotto
            </p>
            <ChevronRight className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5] shrink-0 mb-1" />
          </div>
        </motion.div>

        {/* TILE 8: Elimina Big Account (orizzontale separata in fondo) */}
        <motion.button
          type="button"
          layoutId="morph-delete"
          transition={SPRING_TRANSITION}
          onClick={onOpenDelete}
          style={{ opacity: activeMorph === 'morph-delete' ? 0 : 1 }}
          className="col-span-2 lg:col-span-12 mt-1.5 big-tile-glass rounded-[22px] px-4 py-3.5 min-h-[68px] flex items-center justify-between gap-3 text-left hover:border-[#E5484D]/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5484D]"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <DeleteWarningTriangleIllust className="w-6 h-6 shrink-0" />
            <div className="min-w-0">
              <p className="text-[15.5px] font-medium text-[#141923] dark:text-white leading-snug">
                Elimina Big Account
              </p>
              <p className="text-[12.5px] text-slate-600 dark:text-[#A8B3C5] leading-snug mt-0.5">
                Accedi alla procedura di eliminazione
              </p>
            </div>
          </div>

          <ChevronRight className="w-5 h-5 text-slate-500 dark:text-[#A8B3C5] shrink-0" />
        </motion.button>
      </div>
    </section>
  );
};
