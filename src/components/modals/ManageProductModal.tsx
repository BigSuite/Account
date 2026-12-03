import React from 'react';
import { X, CheckCircle2, AlertCircle } from 'lucide-react';
import { ProductGrant } from '../../types/account';
import { GenericProductIllust } from '../BigIllustrations';
import { MorphingDialog } from './MorphingDialog';

interface ManageProductModalProps {
  product: ProductGrant | null;
  isOpen: boolean;
  onClose: () => void;
  onRevoke: (productId: string) => void;
  onRestore: (productId: string) => void;
}

export const ManageProductModal: React.FC<ManageProductModalProps> = ({
  product,
  isOpen,
  onClose,
  onRevoke,
  onRestore,
}) => {
  const isAuthorized = product?.status === 'authorized';
  const morphId = product ? `morph-product-${product.id}` : undefined;

  return (
    <MorphingDialog isOpen={isOpen && Boolean(product)} layoutId={morphId} onClose={onClose} maxWidthClass="max-w-md">
      {product && (
        <>
          <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
            <div className="flex items-center gap-3 min-w-0">
              <GenericProductIllust iconType={product.iconType} logoUrl={product.logoUrl} className="w-9 h-9 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white truncate">{product.name}</h3>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">Gestione autorizzazione</p>
              </div>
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

          <div className="my-5 space-y-4">
            <div
              className={`p-4 rounded-2xl flex items-center gap-3.5 border ${
                isAuthorized
                  ? 'bg-emerald-500/12 text-slate-900 dark:text-white border-emerald-500/25'
                  : 'bg-red-500/12 text-slate-900 dark:text-white border-red-500/25'
              }`}
            >
              {isAuthorized ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-6 h-6 text-[#C7353F] dark:text-red-400 shrink-0" />
              )}
              <div>
                <p className="font-bold text-sm">
                  {isAuthorized ? 'Accesso attivo e funzionante' : 'Accesso attualmente sospeso'}
                </p>
                <p className="text-xs text-slate-600 dark:text-[#B8C2D1] mt-0.5">
                  {isAuthorized
                    ? `Puoi usare ${product.name} con un solo clic senza digitare la password ogni volta.`
                    : `Questo prodotto non può più accedere al tuo Big Account finché non lo riattivi.`}
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.05] rounded-2xl border border-slate-900/[0.06] dark:border-white/[0.08] text-xs text-slate-600 dark:text-[#B8C2D1] space-y-1">
              <p className="font-semibold text-slate-900 dark:text-white">Cosa vede questo servizio:</p>
              <p>
                Solo il tuo nome e l'identificativo Big per farti accedere. Non può leggere le tue password e non condivide le tue attività con gli altri prodotti.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-600 dark:text-[#B8C2D1] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] rounded-xl"
            >
              Chiudi
            </button>

            {isAuthorized ? (
              <button
                type="button"
                onClick={() => {
                  onRevoke(product.id);
                  onClose();
                }}
                className="min-h-[44px] px-4 py-2 text-sm font-bold text-white bg-[#C7353F] hover:bg-red-700 rounded-xl transition-colors"
              >
                Sospendi accesso
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onRestore(product.id);
                  onClose();
                }}
                className="min-h-[44px] px-4 py-2 text-sm font-bold text-white bg-[#0066FF] hover:bg-blue-600 rounded-xl transition-colors"
              >
                Riattiva accesso
              </button>
            )}
          </div>
        </>
      )}
    </MorphingDialog>
  );
};
