import React, { useState } from 'react';
import { User, Mail, Calendar, AtSign, Eye, EyeOff, Edit3 } from 'lucide-react';
import { UserProfile } from '../types/account';

interface ProfileCardProps {
  user: UserProfile;
  onEditProfile: () => void;
}

export const ProfileCard: React.FC<ProfileCardProps> = ({ user, onEditProfile }) => {
  const [showMaskedData, setShowMaskedData] = useState(false);

  const maskEmail = (email: string) => {
    if (showMaskedData) return email;
    const [name, domain] = email.split('@');
    if (!name || !domain) return '••••@••••';
    return `${name.slice(0, 3)}••••@${domain}`;
  };

  const formatDate = (dateStr: string) => {
    if (showMaskedData) {
      try {
        const d = new Date(dateStr);
        return d.toLocaleDateString('it-IT');
      } catch {
        return dateStr;
      }
    }
    return '••/••/••••';
  };

  return (
    <div className="bg-white rounded-2xl p-6 sm:p-7 border border-[#C7CED6]/60 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-4 border-b border-[#C7CED6]/40">
          <div>
            <h2 className="text-xl font-bold text-[#20262D]">I tuoi dati</h2>
            <p className="text-sm text-[#66717D]">Informazioni personali dell'account</p>
          </div>
          <button
            onClick={() => setShowMaskedData(!showMaskedData)}
            className="flex items-center gap-1.5 text-xs font-semibold text-[#0066FF] hover:bg-[#EAF2FF] px-3 py-1.5 rounded-xl transition-colors"
            title={showMaskedData ? 'Nascondi' : 'Mostra tutto'}
          >
            {showMaskedData ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{showMaskedData ? 'Nascondi' : 'Mostra'}</span>
          </button>
        </div>

        <div className="divide-y divide-[#C7CED6]/30 mt-2">
          {/* Nome e cognome */}
          <div className="py-3 flex items-center justify-between text-sm">
            <span className="text-[#66717D] font-medium">Nome completo</span>
            <span className="font-bold text-[#20262D]">{user.firstName} {user.lastName}</span>
          </div>

          {/* Email */}
          <div className="py-3 flex items-center justify-between text-sm">
            <span className="text-[#66717D] font-medium">Indirizzo email</span>
            <span className="font-mono font-semibold text-[#20262D]">{maskEmail(user.email)}</span>
          </div>

          {/* Data di nascita */}
          <div className="py-3 flex items-center justify-between text-sm">
            <span className="text-[#66717D] font-medium">Data di nascita</span>
            <span className="font-mono font-semibold text-[#20262D]">{formatDate(user.birthDate)}</span>
          </div>

          {/* Genere */}
          <div className="py-3 flex items-center justify-between text-sm">
            <span className="text-[#66717D] font-medium">Genere</span>
            <span className="font-semibold text-[#20262D]">{user.gender}</span>
          </div>

          {/* Nickname */}
          <div className="py-3 flex items-center justify-between text-sm">
            <span className="text-[#66717D] font-medium">Nickname</span>
            <span className={user.nickname ? 'font-bold text-[#0066FF]' : 'text-[#66717D] italic'}>
              {user.nickname || 'Nessuno'}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-6 pt-4 border-t border-[#C7CED6]/40">
        <button
          onClick={onEditProfile}
          className="w-full bg-[#EAF2FF] hover:bg-[#d8e8ff] active:scale-[0.99] text-[#0066FF] font-bold py-2.5 rounded-xl text-sm transition-all flex items-center justify-center gap-2"
        >
          <Edit3 className="w-4 h-4" />
          <span>Modifica i tuoi dati</span>
        </button>
      </div>
    </div>
  );
};
