import React from 'react';
import { Lock, KeyRound, Mail, Shield, Check } from 'lucide-react';
import { PasskeyCredential, SecurityQuestion } from '../types/account';

interface SecurityCardProps {
  passkeys: PasskeyCredential[];
  questions: SecurityQuestion[];
  isEmailVerified: boolean;
  onChangePassword: () => void;
  onManagePasskeys: () => void;
  onManageQuestions: () => void;
}

export const SecurityCard: React.FC<SecurityCardProps> = ({
  passkeys,
  questions,
  isEmailVerified,
  onChangePassword,
  onManagePasskeys,
  onManageQuestions,
}) => {
  const hasPasskey = passkeys.length > 0;
  const hasQuestions = questions.length > 0;

  return (
    <div className="bg-white rounded-2xl p-6 sm:p-7 border border-[#C7CED6]/60 shadow-xs flex flex-col justify-between">
      <div>
        <div className="pb-4 border-b border-[#C7CED6]/40">
          <h2 className="text-xl font-bold text-[#20262D]">Sicurezza e accesso</h2>
          <p className="text-sm text-[#66717D]">Come proteggi e sblocchi il tuo account</p>
        </div>

        <div className="divide-y divide-[#C7CED6]/30 mt-2">
          {/* 1. Password */}
          <div className="py-3.5 flex items-center justify-between text-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F6F7F9] border border-[#C7CED6]/40 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#0066FF]" />
              </div>
              <div>
                <span className="font-bold text-[#20262D] block">Password</span>
                <span className="text-xs text-[#66717D]">Attiva e sempre valida</span>
              </div>
            </div>

            <button
              onClick={onChangePassword}
              className="bg-[#EAF2FF] hover:bg-[#d8e8ff] text-[#0066FF] font-bold text-xs px-3.5 py-1.5 rounded-xl transition-colors"
            >
              Cambia
            </button>
          </div>

          {/* 2. Passkey / Impronta / Viso */}
          <div className="py-3.5 flex items-center justify-between text-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F6F7F9] border border-[#C7CED6]/40 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5 text-[#0066FF]" />
              </div>
              <div>
                <span className="font-bold text-[#20262D] block">Passkey (Impronta o Viso)</span>
                <span className="text-xs text-[#66717D]">
                  {hasPasskey ? `${passkeys.length} configurata` : 'Accesso rapido senza digitare la password'}
                </span>
              </div>
            </div>

            <button
              onClick={onManagePasskeys}
              className="bg-[#EAF2FF] hover:bg-[#d8e8ff] text-[#0066FF] font-bold text-xs px-3.5 py-1.5 rounded-xl transition-colors"
            >
              {hasPasskey ? 'Gestisci' : 'Attiva'}
            </button>
          </div>

          {/* 3. Codice di recupero email */}
          <div className="py-3.5 flex items-center justify-between text-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F6F7F9] border border-[#C7CED6]/40 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5 text-[#0066FF]" />
              </div>
              <div>
                <span className="font-bold text-[#20262D] block">Recupero via email</span>
                <span className="text-xs text-[#66717D]">Ricevi un codice temporaneo in caso di problemi</span>
              </div>
            </div>

            <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
              <Check className="w-3.5 h-3.5" />
              <span>Verificata</span>
            </span>
          </div>

          {/* 4. Domande di sicurezza facoltative */}
          <div className="py-3.5 flex items-center justify-between text-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F6F7F9] border border-[#C7CED6]/40 flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5 text-[#0066FF]" />
              </div>
              <div>
                <span className="font-bold text-[#20262D] block">Domanda di sicurezza</span>
                <span className="text-xs text-[#66717D]">
                  {hasQuestions ? '1 domanda configurata' : 'Opzione aggiuntiva facoltativa'}
                </span>
              </div>
            </div>

            <button
              onClick={onManageQuestions}
              className="bg-[#EAF2FF] hover:bg-[#d8e8ff] text-[#0066FF] font-bold text-xs px-3.5 py-1.5 rounded-xl transition-colors"
            >
              {hasQuestions ? 'Modifica' : 'Imposta'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
