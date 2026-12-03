import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface MorphingDialogProps {
  isOpen: boolean;
  layoutId?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const MorphingDialog: React.FC<MorphingDialogProps> = ({
  isOpen,
  layoutId,
  onClose,
  maxWidthClass = 'max-w-md',
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          {/* Sfondo sfocato (blur) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/35 dark:bg-black/60 backdrop-blur-md"
            aria-hidden="true"
          />

          {/* Contenitore popup che si espande dalla tile verso il centro con effetto blur */}
          <motion.div
            layoutId={layoutId}
            initial={layoutId ? undefined : { opacity: 0, scale: 0.92, y: 16 }}
            animate={layoutId ? undefined : { opacity: 1, scale: 1, y: 0 }}
            exit={layoutId ? undefined : { opacity: 0, scale: 0.94, y: 12 }}
            transition={{
              type: 'spring',
              stiffness: 340,
              damping: 30,
              mass: 0.85,
            }}
            onClick={e => e.stopPropagation()}
            className={`relative z-10 w-full ${maxWidthClass} big-modal-glass rounded-[28px] p-6 sm:p-7 max-h-[90vh] overflow-y-auto`}
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
