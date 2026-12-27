import React from 'react';
import { X } from 'lucide-react';
import { BigHorizontalWordmark } from '../BigIllustrations';
import { BigAuthFlow, BigAuthStep } from '../BigAuthFlow';
import { MorphingDialog } from './MorphingDialog';

export type BigAuthModalMode = 'login' | 'passkeys' | 'register' | 'recovery';

interface BigAuthModalProps {
  isOpen: boolean;
  initialMode?: BigAuthModalMode;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onRecoveryFlowChange?: (active: boolean) => void;
}

function mapModeToStep(mode: BigAuthModalMode): BigAuthStep {
  switch (mode) {
    case 'passkeys':
      return 'login_passkeys';
    case 'register':
      return 'register_name';
    case 'recovery':
      return 'recovery_choose';
    default:
      return 'login_email';
  }
}

export const BigAuthModal: React.FC<BigAuthModalProps> = ({
  isOpen,
  initialMode = 'login',
  onClose,
  onSuccess,
  onRecoveryFlowChange,
}) => {
  const handleClose = () => {
    onRecoveryFlowChange?.(false);
    onClose();
  };

  return (
    <MorphingDialog isOpen={isOpen} onClose={handleClose} maxWidthClass="max-w-md">
      <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div className="inline-flex items-center gap-1.5 bg-[#E3EEFF] rounded-full px-3.5 py-1 border border-[#0066FF]/15">
          <BigHorizontalWordmark className="h-6 w-auto" />
          <span className="text-[15px] font-medium text-[#062B63] leading-none pb-0.5">account</span>
        </div>

        <button
          type="button"
          onClick={handleClose}
          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-900/[0.06] dark:text-[#A8B3C5] dark:hover:bg-white/[0.08]"
          aria-label="Chiudi"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {isOpen && (
        <BigAuthFlow
          initialStep={mapModeToStep(initialMode)}
          compact
          onRecoveryFlowChange={onRecoveryFlowChange}
          onComplete={msg => {
            onRecoveryFlowChange?.(false);
            onSuccess(msg);
            onClose();
          }}
        />
      )}
    </MorphingDialog>
  );
};
