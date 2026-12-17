import React from 'react';
import { Mail, Smartphone, LayoutGrid, KeyRound, Check } from 'lucide-react';
import { UserProfile, DeviceSession, ProductGrant, PasskeyCredential } from '../types/account';
import { isProductConnectedOnAnyDevice } from '../services/bigEcosystemService';

interface SummaryWidgetsProps {
  user: UserProfile;
  sessions: DeviceSession[];
  products: ProductGrant[];
  passkeys: PasskeyCredential[];
}

export const SummaryWidgets: React.FC<SummaryWidgetsProps> = ({
  user,
  sessions,
  products,
  passkeys,
}) => {
  const activeSessionsCount = sessions.filter(s => s.sessionStatus === 'active').length;
  const authorizedProductsCount = products.filter(p => isProductConnectedOnAnyDevice(p, sessions)).length;
  const hasPasskey = passkeys.length > 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {/* 1. Email */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#C7CED6]/60 shadow-xs flex items-center gap-3.5">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
          <Mail className="w-5 h-5 sm:w-6 sm:h-6" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-[#66717D] font-medium">Email di accesso</p>
          <div className="flex items-center gap-1 mt-0.5">
            <span className="text-sm sm:text-base font-bold text-[#20262D]">Verificata</span>
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
        </div>
      </div>

      {/* 2. Dispositivi */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#C7CED6]/60 shadow-xs flex items-center gap-3.5">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#EAF2FF] text-[#0066FF] flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5 sm:w-6 sm:h-6" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-[#66717D] font-medium">Dispositivi</p>
          <p className="text-sm sm:text-base font-bold text-[#20262D] mt-0.5">
            {activeSessionsCount} {activeSessionsCount === 1 ? 'collegato' : 'collegati'}
          </p>
        </div>
      </div>

      {/* 3. Prodotti Big */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#C7CED6]/60 shadow-xs flex items-center gap-3.5">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#EAF2FF] text-[#0066FF] flex items-center justify-center shrink-0">
          <LayoutGrid className="w-5 h-5 sm:w-6 sm:h-6" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-[#66717D] font-medium">Prodotti Big</p>
          <p className="text-sm sm:text-base font-bold text-[#20262D] mt-0.5">
            {authorizedProductsCount} autorizzati
          </p>
        </div>
      </div>

      {/* 4. Passkey / Impronta */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#C7CED6]/60 shadow-xs flex items-center gap-3.5">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-blue-50 text-[#0066FF] flex items-center justify-center shrink-0">
          <KeyRound className="w-5 h-5 sm:w-6 sm:h-6" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-[#66717D] font-medium">Accesso rapido</p>
          <p className="text-sm sm:text-base font-bold text-[#20262D] mt-0.5">
            {hasPasskey ? 'Passkey attiva' : 'Password attiva'}
          </p>
        </div>
      </div>
    </div>
  );
};
