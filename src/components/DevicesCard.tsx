import React from 'react';
import { Laptop, Smartphone, Globe, Monitor, LogOut } from 'lucide-react';
import { DeviceSession } from '../types/account';

interface DevicesCardProps {
  sessions: DeviceSession[];
  onRevokeSession: (session: DeviceSession) => void;
  onDisconnectAll: () => void;
}

export const DevicesCard: React.FC<DevicesCardProps> = ({
  sessions,
  onRevokeSession,
  onDisconnectAll,
}) => {
  const getDeviceIcon = (session: DeviceSession) => {
    if (session.isCurrentDevice) return <Laptop className="w-5 h-5 text-[#0066FF]" />;
    if (session.deviceType === 'mobile') return <Smartphone className="w-5 h-5 text-[#0066FF]" />;
    return <Globe className="w-5 h-5 text-[#0066FF]" />;
  };

  return (
    <div className="bg-white rounded-2xl p-6 sm:p-7 border border-[#C7CED6]/60 shadow-xs flex flex-col justify-between">
      <div>
        <div className="pb-4 border-b border-[#C7CED6]/40">
          <h2 className="text-xl font-bold text-[#20262D]">Dispositivi connessi</h2>
          <p className="text-sm text-[#66717D]">Controlla dove è aperto il tuo account</p>
        </div>

        <div className="divide-y divide-[#C7CED6]/30 mt-2">
          {sessions.map(session => (
            <div
              key={session.id}
              className="py-3.5 flex items-center justify-between gap-3 text-sm"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F6F7F9] border border-[#C7CED6]/40 flex items-center justify-center shrink-0">
                  {getDeviceIcon(session)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#20262D]">{session.deviceName}</span>
                    {session.isCurrentDevice && (
                      <span className="bg-emerald-50 text-emerald-700 text-xs font-bold px-2 py-0.5 rounded-full">
                        In uso adesso
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#66717D] mt-0.5">
                    {session.browser} {session.operatingSystem ? `· ${session.operatingSystem}` : ''}
                  </p>
                </div>
              </div>

              {!session.isCurrentDevice ? (
                <button
                  onClick={() => onRevokeSession(session)}
                  className="text-xs font-bold text-[#C7353F] hover:bg-red-50 px-3 py-1.5 rounded-lg transition-colors border border-red-200"
                >
                  Disconnetti
                </button>
              ) : (
                <button
                  onClick={() => onRevokeSession(session)}
                  className="text-xs font-semibold text-[#66717D] hover:text-[#C7353F] px-2 py-1"
                >
                  Esci
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 pt-4 border-t border-[#C7CED6]/40">
        <button
          onClick={onDisconnectAll}
          className="w-full bg-[#F6F7F9] hover:bg-[#EAF2FF] text-[#20262D] hover:text-[#0066FF] font-bold py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2 border border-[#C7CED6]/60"
        >
          <LogOut className="w-4 h-4" />
          <span>Disconnetti da tutti gli altri dispositivi</span>
        </button>
      </div>
    </div>
  );
};
