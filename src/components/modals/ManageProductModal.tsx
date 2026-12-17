import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, AlertCircle, Smartphone, Globe, Edit2, Check } from 'lucide-react';
import { DeviceSession, ProductGrant } from '../../types/account';
import { GenericProductIllust } from '../BigIllustrations';
import { MorphingDialog } from './MorphingDialog';

interface ManageProductModalProps {
  product: ProductGrant | null;
  sessions: DeviceSession[];
  isOpen: boolean;
  onClose: () => void;
  onRevoke: (productId: string) => void;
  onRestore: (productId: string) => void;
  onRenameDevice: (deviceId: string, newName: string) => Promise<void>;
  onToggleDeviceSession: (
    productId: string,
    deviceId: string,
    disabled: boolean
  ) => Promise<void>;
}

export const ManageProductModal: React.FC<ManageProductModalProps> = ({
  product,
  sessions,
  isOpen,
  onClose,
  onRevoke,
  onRestore,
  onRenameDevice,
  onToggleDeviceSession,
}) => {
  const [editingDeviceId, setEditingDeviceId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [savingDeviceId, setSavingDeviceId] = useState<string | null>(null);
  const [togglingDeviceId, setTogglingDeviceId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setEditingDeviceId(null);
      setDraftName('');
      setSavingDeviceId(null);
      setTogglingDeviceId(null);
      setActionError('');
    }
  }, [isOpen, product?.id]);

  const globalStatus = product?.globalStatus ?? product?.status ?? 'authorized';
  const isGloballyRevoked = globalStatus === 'revoked';
  const revokedDeviceIds = product?.revokedDeviceIds ?? [];
  const currentDevice = sessions.find(s => s.isCurrentDevice);
  const isDisabledOnCurrent = currentDevice ? revokedDeviceIds.includes(currentDevice.id) : false;
  const activeCount = isGloballyRevoked
    ? 0
    : sessions.filter(s => !revokedDeviceIds.includes(s.id)).length;
  const disabledCount = sessions.length - activeCount;
  const isAllDevicesDisabled = sessions.length > 0 && activeCount === 0;
  const isDisabledEverywhere = isGloballyRevoked || isAllDevicesDisabled;

  const morphId = product ? `morph-product-${product.id}` : undefined;

  const handleSaveRename = async (deviceId: string) => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      setActionError('Inserisci un nome valido per questo dispositivo.');
      return;
    }
    setActionError('');
    setSavingDeviceId(deviceId);
    try {
      await onRenameDevice(deviceId, trimmed);
      setEditingDeviceId(null);
      setDraftName('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Impossibile rinominare il dispositivo.');
    } finally {
      setSavingDeviceId(null);
    }
  };

  const handleToggleDevice = async (deviceId: string, shouldDisable: boolean) => {
    if (!product) return;
    setActionError('');
    setTogglingDeviceId(deviceId);
    try {
      await onToggleDeviceSession(product.id, deviceId, shouldDisable);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Impossibile aggiornare la sessione su questo dispositivo.'
      );
    } finally {
      setTogglingDeviceId(null);
    }
  };

  return (
    <MorphingDialog
      isOpen={isOpen && Boolean(product)}
      layoutId={morphId}
      onClose={onClose}
      maxWidthClass="max-w-lg"
    >
      {product && (
        <>
          <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
            <div className="flex items-center gap-3 min-w-0">
              <GenericProductIllust
                iconType={product.iconType}
                logoUrl={product.logoUrl}
                className="w-9 h-9 shrink-0"
              />
              <div className="min-w-0">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white truncate">
                  {product.name}
                </h3>
                <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
                  Gestione autorizzazione e dispositivi
                </p>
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

          <div className="my-4 space-y-4">
            <div
              className={`p-3.5 rounded-2xl flex items-center gap-3 border ${
                !isDisabledEverywhere && !isDisabledOnCurrent
                  ? 'bg-emerald-500/12 text-slate-900 dark:text-white border-emerald-500/25'
                  : 'bg-red-500/12 text-slate-900 dark:text-white border-red-500/25'
              }`}
            >
              {!isDisabledEverywhere && !isDisabledOnCurrent ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-[#C7353F] dark:text-red-400 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="font-bold text-sm">
                  {isDisabledEverywhere
                    ? 'Accesso disabilitato ovunque'
                    : isDisabledOnCurrent
                    ? 'Disabilitato su questo dispositivo'
                    : disabledCount > 0
                    ? `Accesso attivo (${disabledCount} ${disabledCount === 1 ? 'dispositivo disabilitato' : 'dispositivi disabilitati'})`
                    : 'Accesso attivo e funzionante'}
                </p>
                <p className="text-xs text-slate-600 dark:text-[#B8C2D1] mt-0.5 leading-relaxed">
                  {isDisabledEverywhere
                    ? `${product.name} è disabilitato su tutti i dispositivi, ma resta visibile sulla dashboard per permetterti di riattivarlo quando vuoi.`
                    : isDisabledOnCurrent
                    ? `La sessione di ${product.name} è disabilitata su questo dispositivo, ma rimane attiva sugli altri abilitati.`
                    : `Puoi usare ${product.name} con un clic o gestire sotto la sessione dei singoli dispositivi.`}
                </p>
              </div>
            </div>

            {actionError && (
              <div className="p-2.5 rounded-xl bg-red-500/12 border border-red-500/25 text-xs text-[#C7353F] dark:text-red-300">
                {actionError}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Dispositivi con accesso all’account ({sessions.length})
                </p>
                <span className="text-[11px] text-slate-500 dark:text-[#9AA5B7]">
                  Solo per {product.name}
                </span>
              </div>

              {sessions.length === 0 ? (
                <div className="p-3.5 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.06] dark:border-white/[0.08] text-xs text-slate-600 dark:text-[#A8B3C5] text-center">
                  Nessun dispositivo registrato al momento.
                </div>
              ) : (
                <div className="space-y-2 max-h-[34vh] overflow-y-auto pr-0.5">
                  {sessions.map(session => {
                    const isEditing = editingDeviceId === session.id;
                    const isDeviceDisabled =
                      isGloballyRevoked || revokedDeviceIds.includes(session.id);
                    const isBusyToggle = togglingDeviceId === session.id;

                    return (
                      <div
                        key={session.id}
                        className="p-3 rounded-2xl bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="w-8 h-8 rounded-xl bg-slate-900/[0.06] dark:bg-white/[0.08] flex items-center justify-center shrink-0">
                            {session.isCurrentDevice ? (
                              <Smartphone className="w-4 h-4 text-[#0066FF] dark:text-[#7EB2FF]" />
                            ) : (
                              <Globe className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5]" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={draftName}
                                  onChange={e => setDraftName(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveRename(session.id);
                                    } else if (e.key === 'Escape') {
                                      setEditingDeviceId(null);
                                    }
                                  }}
                                  autoFocus
                                  maxLength={80}
                                  className="w-full px-2.5 py-1 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-[#0066FF] rounded-lg focus:outline-none"
                                  placeholder="Nome dispositivo"
                                />
                                <button
                                  type="button"
                                  disabled={savingDeviceId === session.id}
                                  onClick={() => handleSaveRename(session.id)}
                                  className="px-2 py-1 rounded-lg bg-[#0066FF] text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                                  aria-label="Salva nome dispositivo"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1 min-w-0">
                                <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                                  {session.deviceName}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingDeviceId(session.id);
                                    setDraftName(session.deviceName);
                                    setActionError('');
                                  }}
                                  className="p-1 rounded-md text-slate-400 hover:text-[#0066FF] dark:text-[#9AA5B7] dark:hover:text-[#7EB2FF] shrink-0 transition-colors"
                                  title="Rinomina dispositivo"
                                  aria-label={`Rinomina ${session.deviceName}`}
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-[#A8B3C5]">
                              <span className="truncate">
                                {session.isCurrentDevice
                                  ? `Questo dispositivo · ${session.operatingSystem}`
                                  : `${session.operatingSystem} · ${session.browser}`}
                              </span>
                              <span
                                className={`font-semibold ${
                                  isDeviceDisabled
                                    ? 'text-[#C7353F] dark:text-red-300'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {isDeviceDisabled ? 'Sessione disabilitata' : 'Sessione attiva'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isBusyToggle}
                          onClick={() => handleToggleDevice(session.id, !isDeviceDisabled)}
                          title={
                            isDeviceDisabled
                              ? `Riattiva ${product.name} su questo dispositivo`
                              : `Disabilita ${product.name} su questo dispositivo`
                          }
                          className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-colors disabled:opacity-45 ${
                            isDeviceDisabled
                              ? 'bg-[#0066FF]/12 hover:bg-[#0066FF]/20 text-[#0066FF] dark:text-[#7EB2FF]'
                              : 'bg-slate-900/[0.07] hover:bg-red-500/15 dark:bg-white/[0.08] dark:hover:bg-red-500/20 text-slate-700 hover:text-red-600 dark:text-[#DCE4F2] dark:hover:text-red-300'
                          }`}
                        >
                          {isBusyToggle
                            ? '...'
                            : isDeviceDisabled
                            ? 'Riattiva'
                            : 'Disabilita'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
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

            {!isDisabledEverywhere ? (
              <button
                type="button"
                onClick={() => {
                  onRevoke(product.id);
                  onClose();
                }}
                className="min-h-[44px] px-4 py-2 text-sm font-bold text-white bg-[#C7353F] hover:bg-red-700 rounded-xl transition-colors"
              >
                Sospendi ovunque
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
                Riattiva ovunque
              </button>
            )}
          </div>
        </>
      )}
    </MorphingDialog>
  );
};
