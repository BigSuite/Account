import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronUp,
  LogIn,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  UserPlus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ThemePreference } from './Header';
import { BigHorizontalWordmark, FourDotsIcon } from './BigIllustrations';
import { BigAuthFlow, BigAuthStep } from './BigAuthFlow';

type WelcomeView = 'menu' | 'flow';

interface BigUnauthenticatedWelcomeProps {
  themePreference: ThemePreference;
  onChangeTheme: (mode: ThemePreference) => void;
  onSecretAdminTrigger: () => void;
  onSuccess: (message: string) => void;
  onRecoveryFlowChange?: (active: boolean) => void;
}

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: React.ReactNode }> = [
  { value: 'light', label: 'Chiara', icon: <Sun className="w-3.5 h-3.5" /> },
  { value: 'system', label: 'Dispositivo', icon: <Monitor className="w-3.5 h-3.5" /> },
  { value: 'dark', label: 'Scura', icon: <Moon className="w-3.5 h-3.5" /> },
];

const FRIENDLY_QUOTES: string[] = [
  'Una sola chiave per tutto il mio mondo Big: così dici finalmente addio a «Password123!».',
  'Ricordare trenta password diverse non è uno sport olimpico. Qui con me te ne basta una fatta bene.',
  'La tua email me la tengo stretta e privata: niente spam alle tre di notte, promesso.',
  'Un unico accesso leggero e sicuro per tutti i siti e le app del mio ecosistema Big.',
  'Meno moduli infiniti, più controllo: entri qui e sei subito pronto per tutte le tue piattaforme.',
];

export const BigUnauthenticatedWelcome: React.FC<BigUnauthenticatedWelcomeProps> = ({
  themePreference,
  onChangeTheme,
  onSecretAdminTrigger,
  onSuccess,
  onRecoveryFlowChange,
}) => {
  const [view, setView] = useState<WelcomeView>('menu');
  const [flowStep, setFlowStep] = useState<BigAuthStep>('login_email');
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
  const [quoteIdx, setQuoteIdx] = useState(() => Math.floor(Math.random() * FRIENDLY_QUOTES.length));

  // Trigger segreto 5 tap sulla pillola Big account
  const secretTapCountRef = useRef(0);
  const secretTapTimerRef = useRef<number | null>(null);

  const sliderIndex = THEME_OPTIONS.findIndex(o => o.value === themePreference);

  useEffect(() => {
    if (!isThemeMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsThemeMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isThemeMenuOpen]);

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

  const openFlow = (step: BigAuthStep) => {
    setFlowStep(step);
    setView('flow');
  };

  const returnToMenu = () => {
    onRecoveryFlowChange?.(false);
    setView('menu');
  };

  return (
    <div className="min-h-screen big-canvas flex flex-col">
      {/* Barra superiore discreta con il selettore tema (4 palline 2x2) */}
      <div className="relative z-40 px-4 sm:px-6 pt-4 flex items-center justify-end">
        <div className="relative w-11 h-11">
          <button
            type="button"
            onClick={() => setIsThemeMenuOpen(prev => !prev)}
            className="relative z-50 w-11 h-11 rounded-full bg-slate-900/[0.08] hover:bg-slate-900/[0.14] dark:bg-white/[0.11] dark:hover:bg-white/[0.18] active:scale-95 border border-slate-900/[0.08] dark:border-white/[0.1] text-[#141923] dark:text-[#E6ECF5] backdrop-blur-md flex items-center justify-center transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
            aria-label={isThemeMenuOpen ? 'Chiudi menù aspetto' : 'Opzioni aspetto'}
            aria-expanded={isThemeMenuOpen}
          >
            <span
              className={`transition-all duration-200 ${
                isThemeMenuOpen ? 'opacity-0 scale-75 rotate-45 absolute' : 'opacity-100 scale-100 rotate-0'
              }`}
            >
              <FourDotsIcon className="w-5 h-5" />
            </span>
            <span
              className={`transition-all duration-200 ${
                isThemeMenuOpen ? 'opacity-100 scale-100 rotate-0' : 'opacity-0 scale-75 -rotate-45 absolute'
              }`}
            >
              <ChevronUp className="w-5 h-5" />
            </span>
          </button>

          <AnimatePresence>
            {isThemeMenuOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="fixed inset-0 z-40"
                  onClick={() => setIsThemeMenuOpen(false)}
                  aria-hidden="true"
                />
                <motion.div
                  initial={{ opacity: 0, scale: 0.88, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  style={{ transformOrigin: 'calc(100% - 22px) 22px', willChange: 'transform, opacity' }}
                  className="absolute right-0 top-0 w-76 max-w-[calc(100vw-2rem)] big-menu-glass rounded-[24px] p-3.5 z-45 overflow-hidden"
                  role="menu"
                  aria-label="Opzioni aspetto Big Account"
                >
                  <div className="flex items-center justify-between pl-1 pr-11 mb-2.5 min-h-[36px]">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-600 dark:text-[#B8C2D1]">
                        Aspetto
                      </span>
                      <span className="text-xs font-semibold text-[#0066FF] dark:text-[#7EB2FF]">
                        {THEME_OPTIONS[sliderIndex]?.label}
                      </span>
                    </div>
                  </div>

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
                                layoutId="welcome-theme-slider-thumb"
                                transition={{ type: 'spring', stiffness: 440, damping: 34 }}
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
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Contenuto centrato */}
      <main className="flex-1 w-full max-w-md mx-auto px-4 sm:px-6 pt-3 sm:pt-6 pb-14 flex flex-col items-center">
        <div
          onClick={handleLockupSecretTap}
          className="inline-flex items-center gap-2.5 bg-[#E3EEFF] rounded-full px-7 py-3 sm:px-8 sm:py-3.5 shadow-[0_14px_34px_rgba(0,48,130,0.16)] border border-[#0066FF]/20 dark:border-white/75 select-none"
          aria-label="Big account"
        >
          <BigHorizontalWordmark className="h-10 sm:h-11 w-auto" />
          <span className="text-[28px] sm:text-[32px] font-medium tracking-[-0.025em] text-[#062B63] leading-none pb-0.5 whitespace-nowrap">
            account
          </span>
        </div>

        {view === 'menu' && (
          <div className="mt-6 text-center space-y-2.5 max-w-sm">
            <h1 className="text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[#141923] dark:text-white leading-tight [text-wrap:balance]">
              Ehi, benvenuto in Big Account!
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#B8C2D1] leading-relaxed [text-wrap:balance]">
              {FRIENDLY_QUOTES[quoteIdx]}
            </p>
            <button
              type="button"
              onClick={() => setQuoteIdx(prev => (prev + 1) % FRIENDLY_QUOTES.length)}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-xs font-medium text-[#0066FF] dark:text-[#7EB2FF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF] rounded-lg"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Un’altra frase</span>
            </button>
          </div>
        )}

        <motion.div
          key={view}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className={`w-full ${view === 'menu' ? 'mt-5' : 'mt-6'} rounded-[28px] big-modal-glass p-5 sm:p-6 overflow-hidden`}
        >
          {view === 'menu' ? (
            <div className="space-y-4">
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => openFlow('login_email')}
                  className="w-full min-h-[64px] p-4 rounded-2xl bg-[#0066FF] hover:bg-blue-600 text-white shadow-[0_10px_24px_rgba(0,102,255,0.28)] flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                      <LogIn className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold leading-tight">
                        Accedi al tuo Big Account
                      </p>
                      <p className="text-xs text-blue-100 mt-0.5 leading-snug">
                        Dimmi la tua email oppure entra al volo con passkey.
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => openFlow('register_name')}
                  className="w-full min-h-[64px] p-4 rounded-2xl big-tile-glass hover:border-[#0066FF]/35 dark:hover:border-white/25 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#0066FF]/12 text-[#0066FF] dark:text-[#7EB2FF] flex items-center justify-center shrink-0">
                      <UserPlus className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-[#141923] dark:text-white leading-tight">
                        Crea un nuovo Big Account
                      </p>
                      <p className="text-xs text-slate-600 dark:text-[#A8B3C5] mt-0.5 leading-snug">
                        Ti guido passo passo, in meno di un minuto siamo amici.
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-slate-500 dark:text-[#A8B3C5] shrink-0" />
                </button>
              </div>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => openFlow('recovery_choose')}
                  className="min-h-[40px] px-3 text-xs font-medium text-slate-600 dark:text-[#A8B3C5] hover:text-[#0066FF] dark:hover:text-[#7EB2FF] transition-colors"
                >
                  Password dimenticata? <span className="underline">Ti aiuto io a rientrare</span>
                </button>
              </div>
            </div>
          ) : (
            <BigAuthFlow
              initialStep={flowStep}
              onComplete={onSuccess}
              onRecoveryFlowChange={onRecoveryFlowChange}
              onBackToMenu={returnToMenu}
              backToMenuLabel="Torna al menù"
            />
          )}
        </motion.div>
      </main>
    </div>
  );
};
