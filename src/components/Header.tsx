import React, { useEffect, useRef, useState } from 'react';
import { Lock, UserPlus, Sun, Moon, Monitor, LogOut, LogIn, ChevronUp } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { UserProfile, LocalDeviceAccount } from '../types/account';
import { BigHorizontalWordmark, FourDotsIcon } from './BigIllustrations';

export type ThemePreference = 'light' | 'system' | 'dark';

interface HeaderProps {
  user: UserProfile;
  accounts: LocalDeviceAccount[];
  isCloudAuthenticated: boolean;
  themePreference: ThemePreference;
  onChangeTheme: (mode: ThemePreference) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onSignOutDevice: () => void;
  onSwitchAccount: (email: string) => void;
  onLockDashboard: () => void;
  onSecretAdminTrigger: () => void;
}

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: React.ReactNode }> = [
  { value: 'light', label: 'Chiara', icon: <Sun className="w-3.5 h-3.5" /> },
  { value: 'system', label: 'Dispositivo', icon: <Monitor className="w-3.5 h-3.5" /> },
  { value: 'dark', label: 'Scura', icon: <Moon className="w-3.5 h-3.5" /> },
];

const MENU_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 30,
  mass: 0.85,
};

export const Header: React.FC<HeaderProps> = ({
  user,
  accounts,
  isCloudAuthenticated,
  themePreference,
  onChangeTheme,
  onOpenAuth,
  onSignOutDevice,
  onSwitchAccount,
  onLockDashboard,
  onSecretAdminTrigger,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const secretTapCountRef = useRef(0);
  const secretTapTimerRef = useRef<number | null>(null);

  const sliderIndex = THEME_OPTIONS.findIndex(o => o.value === themePreference);

  useEffect(() => {
    if (!isMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMenuOpen]);

  const handleLockupSecretTap = () => {
    secretTapCountRef.current += 1;
    if (secretTapTimerRef.current) {
      window.clearTimeout(secretTapTimerRef.current);
    }
    if (secretTapCountRef.current >= 5) {
      secretTapCountRef.current = 0;
      onSecretAdminTrigger();
      return;
    }
    secretTapTimerRef.current = window.setTimeout(() => {
      secretTapCountRef.current = 0;
    }, 1800);
  };

  return (
    <header className="relative z-40 px-4 sm:px-6 pt-4 pb-2">
      <div className="max-w-md md:max-w-3xl lg:max-w-6xl mx-auto flex items-center justify-between gap-4">
        {/* Lockup Big account dentro la piccola pillola chiara */}
        <div
          onClick={handleLockupSecretTap}
          className="inline-flex items-center gap-2 bg-[#E3EEFF] rounded-full px-4 py-1.5 shadow-[0_6px_18px_rgba(15,35,70,0.12)] border border-[#0066FF]/15 dark:border-white/60 select-none shrink-0"
          aria-label="Big account"
        >
          <BigHorizontalWordmark className="h-7 w-auto" />
          <span className="text-[19px] font-medium tracking-[-0.02em] text-[#062B63] leading-none pb-0.5 whitespace-nowrap">
            account
          </span>
        </div>

        {/* Simbolo 4 palline in griglia 2x2 con animazione morphing verso il menu opzioni */}
        <div className="relative shrink-0 w-11 h-11">
          <AnimatePresence initial={false}>
            {!isMenuOpen ? (
              <motion.button
                key="header-options-trigger"
                type="button"
                layoutId="big-header-options-morph"
                transition={MENU_SPRING}
                style={{ borderRadius: 9999 }}
                onClick={() => setIsMenuOpen(true)}
                className="w-11 h-11 bg-slate-900/[0.08] hover:bg-slate-900/[0.14] dark:bg-white/[0.11] dark:hover:bg-white/[0.18] active:scale-95 border border-slate-900/[0.08] dark:border-white/[0.1] text-[#141923] dark:text-[#E6ECF5] backdrop-blur-md flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
                aria-label="Opzioni account Big"
                aria-expanded={false}
              >
                <FourDotsIcon className="w-5 h-5" />
              </motion.button>
            ) : (
              <React.Fragment key="header-options-open">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="fixed inset-0 z-40"
                  onClick={() => setIsMenuOpen(false)}
                  aria-hidden="true"
                />
                <motion.div
                  layoutId="big-header-options-morph"
                  transition={MENU_SPRING}
                  style={{ borderRadius: 24 }}
                  className="absolute right-0 top-0 w-80 max-w-[calc(100vw-2rem)] big-modal-glass p-3 z-50 origin-top-right overflow-hidden"
                  role="menu"
                  aria-label="Menù opzioni Big Account"
                >
                  {/* Intestazione account attivo + freccia in su nella stessa posizione del pulsante */}
                  <div className="flex items-start justify-between gap-2 pl-2.5 pr-0.5 pt-0.5 pb-2.5 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
                    <div className="min-w-0 pt-0.5">
                      <p className="text-xs text-slate-500 dark:text-[#9AA5B7]">
                        {isCloudAuthenticated ? 'Account connesso su questo dispositivo' : 'Non connesso'}
                      </p>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                        {user.firstName} {user.lastName}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-[#A8B3C5] truncate">{user.email}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsMenuOpen(false)}
                      className="w-9 h-9 rounded-full bg-slate-900/[0.07] hover:bg-slate-900/[0.13] dark:bg-white/[0.1] dark:hover:bg-white/[0.18] text-[#141923] dark:text-white flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
                      aria-label="Chiudi menù opzioni"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Piccolo slider per Aspetto: Chiara · Dispositivo · Scura */}
                  <div className="py-3 px-1 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
                    <div className="flex items-center justify-between px-1.5 mb-2">
                      <span className="text-xs font-medium text-slate-600 dark:text-[#B8C2D1]">
                        Aspetto
                      </span>
                      <span className="text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF]">
                        {THEME_OPTIONS[sliderIndex]?.label}
                      </span>
                    </div>

                    {/* Traccia interattiva slider a 3 posizioni (clic o trascinamento) */}
                    <div className="relative rounded-2xl bg-slate-900/[0.06] dark:bg-white/[0.08] p-1 border border-slate-900/[0.06] dark:border-white/[0.08]">
                      <div className="grid grid-cols-3 relative z-10">
                        {THEME_OPTIONS.map(opt => {
                          const isActive = themePreference === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => onChangeTheme(opt.value)}
                              className={`relative min-h-[38px] rounded-xl flex items-center justify-center gap-1 text-xs font-medium transition-colors whitespace-nowrap px-1.5 ${
                                isActive
                                  ? 'text-[#062B63] dark:text-white'
                                  : 'text-slate-600 hover:text-slate-900 dark:text-[#A8B3C5] dark:hover:text-white'
                              }`}
                            >
                              {isActive && (
                                <motion.div
                                  layoutId="theme-slider-thumb"
                                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                  className="absolute inset-0 rounded-xl bg-white dark:bg-[#0066FF] shadow-sm -z-10"
                                />
                              )}
                              {opt.icon}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      <input
                        type="range"
                        min={0}
                        max={2}
                        step={1}
                        value={sliderIndex < 0 ? 1 : sliderIndex}
                        onChange={e => {
                          const idx = Number(e.target.value);
                          if (THEME_OPTIONS[idx]) onChangeTheme(THEME_OPTIONS[idx].value);
                        }}
                        aria-label="Slider modalità chiara, segui dispositivo o scura"
                        className="mt-1.5 w-full h-1.5 accent-[#0066FF] cursor-pointer block opacity-80"
                      />
                    </div>
                  </div>

                  {/* Account connessi su QUESTO dispositivo (mai account di altri dispositivi) */}
                  {accounts.filter(acc => acc.id !== user.id).length > 0 && (
                    <div className="py-2 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
                      <p className="px-2.5 text-xs text-slate-500 dark:text-[#9AA5B7] mb-1">
                        Account su questo dispositivo
                      </p>
                      {accounts.map(acc => {
                        if (acc.id === user.id) return null;
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() => {
                              onSwitchAccount(acc.email);
                              setIsMenuOpen(false);
                            }}
                            className="w-full min-h-[42px] flex items-center justify-between px-2.5 py-2 text-left rounded-xl hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07] text-sm transition-colors"
                          >
                            <span className="font-medium truncate">{acc.displayName}</span>
                            <span className="text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF] shrink-0">
                              Accedi
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="pt-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenAuth('login');
                        setIsMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 text-left rounded-xl text-sm font-medium hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                    >
                      <LogIn className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                      <span>
                        {isCloudAuthenticated ? 'Cambia / aggiungi Big Account' : 'Accedi a Big Account'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onOpenAuth('register');
                        setIsMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 text-left rounded-xl text-sm hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                    >
                      <UserPlus className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF] shrink-0" />
                      <span>Crea Big Account</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onLockDashboard();
                        setIsMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 text-left rounded-xl text-sm hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                    >
                      <Lock className="w-4 h-4 text-slate-500 dark:text-[#9AA5B7] shrink-0" />
                      <span>Blocca schermata</span>
                    </button>

                    {isCloudAuthenticated && (
                      <button
                        type="button"
                        onClick={() => {
                          onSignOutDevice();
                          setIsMenuOpen(false);
                        }}
                        className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 text-left rounded-xl text-sm text-[#C7353F] dark:text-red-300 hover:bg-red-500/10 transition-colors"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>Esci da questo dispositivo</span>
                      </button>
                    )}
                  </div>
                </motion.div>
              </React.Fragment>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
};
