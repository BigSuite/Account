import React, { useEffect, useState } from 'react';
import { X, Check, AlertCircle, Camera, Trash2, Lock } from 'lucide-react';
import { UserProfile } from '../../types/account';
import { resizeImageFileToDataUrl } from '../../services/bigEcosystemService';
import { maskEmail } from '../../services/cryptoVault';
import { validateMinimumAge } from '../../services/firebaseAccountSync';
import { DateInput } from '../DateInput';
import { MorphingDialog } from './MorphingDialog';

interface EditProfileModalProps {
  user: UserProfile;
  isOpen: boolean;
  isCloudAuthenticated: boolean;
  onClose: () => void;
  onSave: (
    updated: Partial<UserProfile>,
    confirmPasswordForEmailChange?: string
  ) => Promise<void> | void;
}

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  user,
  isOpen,
  isCloudAuthenticated,
  onClose,
  onSave,
}) => {
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [email, setEmail] = useState(user.email);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [birthDate, setBirthDate] = useState(user.birthDate);
  const [isBirthDateValid, setIsBirthDateValid] = useState(true);
  const [gender, setGender] = useState(user.gender);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(user.avatarUrl);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [isChangingEmail, setIsChangingEmail] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFirstName(user.firstName);
      setLastName(user.lastName);
      setEmail(user.email);
      setConfirmPassword('');
      setBirthDate(user.birthDate);
      setIsBirthDateValid(true);
      setGender(user.gender);
      setAvatarUrl(user.avatarUrl);
      setFormError(null);
      setIsChangingEmail(false);
    }
  }, [isOpen, user]);

  const emailChanged = isChangingEmail && email.trim() !== user.email.trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!firstName.trim() || !lastName.trim()) {
      setFormError('Inserisci nome e cognome.');
      return;
    }

    if (!isBirthDateValid || !birthDate) {
      setFormError('Inserisci una data di nascita valida (almeno 14 anni).');
      return;
    }

    const ageCheck = validateMinimumAge(birthDate, 14);
    if (!ageCheck.valid) {
      setFormError(ageCheck.error || 'È necessario avere almeno 14 anni.');
      return;
    }

    if (emailChanged && isCloudAuthenticated && !confirmPassword) {
      setFormError('Inserisci la tua password attuale per confermare il cambio email.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave(
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          birthDate,
          gender,
          avatarUrl,
        },
        emailChanged ? confirmPassword : undefined
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Errore durante il salvataggio.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const compactUrl = await resizeImageFileToDataUrl(file, 96, 52000);
      setAvatarUrl(compactUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Immagine profilo non valida.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <MorphingDialog isOpen={isOpen} layoutId="morph-profile" onClose={onClose} maxWidthClass="max-w-lg">
      <div className="flex items-center justify-between pb-4 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
        <div>
          <h3 id="edit-profile-title" className="text-lg font-bold text-slate-900 dark:text-white">
            Modifica profilo
          </h3>
          <p className="text-xs text-slate-600 dark:text-[#A8B3C5]">
            Tutti i dati personali sono cifrati prima del salvataggio nel cloud.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-900/[0.06] dark:text-[#A8B3C5] dark:hover:bg-white/[0.08] transition-colors"
          aria-label="Chiudi"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              Nome <span className="text-[#C7353F]">*</span>
            </label>
            <input
              type="text"
              required
              value={firstName}
              onChange={e => setFirstName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
              Cognome <span className="text-[#C7353F]">*</span>
            </label>
            <input
              type="text"
              required
              value={lastName}
              onChange={e => setLastName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF]"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2]">
              Email di accesso e recupero <span className="text-[#C7353F]">*</span>
            </label>
            {!isChangingEmail ? (
              <button
                type="button"
                onClick={() => setIsChangingEmail(true)}
                className="text-xs text-[#0066FF] dark:text-[#7EB2FF] hover:underline font-medium"
              >
                Cambia email
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsChangingEmail(false);
                  setEmail(user.email);
                  setConfirmPassword('');
                }}
                className="text-xs text-slate-500 dark:text-[#A8B3C5] hover:underline font-medium"
              >
                Annulla cambio
              </button>
            )}
          </div>

          {!isChangingEmail ? (
            <div className="flex items-center justify-between px-3 py-2 bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-900/10 dark:border-white/10 rounded-xl text-sm font-mono text-slate-900 dark:text-white">
              <span className="truncate">{maskEmail(email)}</span>
              <span className="text-xs font-sans text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 shrink-0">
                <Check className="w-3.5 h-3.5" />{' '}
                {user.isEmailPrivate ? 'Cifrata e privata' : user.isEmailVerified ? 'Verificata' : 'In attesa'}
              </span>
            </div>
          ) : (
            <div className="space-y-2.5 p-3 bg-[#0066FF]/[0.07] border border-[#0066FF]/25 rounded-xl">
              <p className="text-xs text-slate-600 dark:text-[#B8C2D1]">
                {user.isEmailPrivate
                  ? 'Conferma con la password attuale per aggiornare l’email di recupero nel tuo vault cifrato (resterà invisibile su Firebase).'
                  : isCloudAuthenticated
                  ? 'Per sicurezza, conferma con la tua password attuale: invieremo un link di verifica al nuovo indirizzo email.'
                  : 'Inserisci il nuovo indirizzo email di recupero.'}
              </p>
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="nuovo-indirizzo@esempio.it"
                className="w-full px-3 py-2 text-sm bg-white/90 dark:bg-white/[0.08] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-lg focus:outline-none focus:border-[#0066FF]"
              />
              {isCloudAuthenticated && email.trim() !== user.email.trim() && (
                <div>
                  <label className="text-[11px] font-semibold text-slate-700 dark:text-[#DCE4F2] mb-1 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-[#0066FF] dark:text-[#7EB2FF]" />
                    <span>Password attuale per confermare il cambio</span>
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="Digita la tua password attuale"
                    className="w-full px-3 py-2 text-sm bg-white/90 dark:bg-white/[0.08] text-slate-900 dark:text-white border border-slate-900/15 dark:border-white/15 rounded-lg focus:outline-none focus:border-[#0066FF]"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl p-0.5 text-slate-900 dark:text-white [&_input]:bg-white/80 dark:[&_input]:bg-white/[0.07] dark:[&_input]:text-white dark:[&_input]:border-white/15 dark:[&_label]:text-[#DCE4F2]">
          <DateInput
            value={birthDate}
            minAge={14}
            onChange={(isoDate, isValid) => {
              setBirthDate(isoDate);
              setIsBirthDateValid(isValid);
            }}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
            Genere <span className="text-[#C7353F]">*</span>
          </label>
          <select
            value={gender}
            onChange={e => setGender(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-900/15 dark:border-white/15 rounded-xl focus:outline-none focus:border-[#0066FF] bg-white/80 dark:bg-[#1E2532] text-slate-900 dark:text-white"
          >
            <option value="Preferisco non specificare">Preferisco non specificare</option>
            <option value="Femminile">Femminile</option>
            <option value="Maschile">Maschile</option>
            <option value="Non binario">Non binario</option>
          </select>
        </div>

        {formError && (
          <div className="p-3 bg-red-500/12 border border-red-500/25 rounded-xl text-xs text-[#C7353F] dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
            Foto profilo <span className="text-slate-500 dark:text-[#A8B3C5] font-normal">(facoltativa)</span>
          </label>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-[#E3EEFF] dark:bg-white/12 flex items-center justify-center overflow-hidden border border-[#0066FF]/20 dark:border-white/15">
              {avatarUrl ? (
                <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                <span className="text-sm font-bold text-[#062B63] dark:text-white select-none">
                  {`${(firstName || '').trim().charAt(0)}${(lastName || '').trim().charAt(0)}`.toUpperCase() || 'B'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer bg-slate-900/[0.06] hover:bg-[#0066FF]/10 dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-slate-800 dark:text-white px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-900/10 dark:border-white/10 transition-colors flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5" />
                <span>Carica foto</span>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl(undefined)}
                  className="text-xs text-[#C7353F] dark:text-red-400 hover:underline flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Rimuovi</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-900/[0.08] dark:border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 dark:text-[#DCE4F2] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] rounded-xl transition-colors"
          >
            Annulla
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0066FF] hover:bg-blue-600 rounded-xl transition-colors disabled:opacity-50"
          >
            {isSaving ? 'Salvataggio...' : 'Salva modifiche'}
          </button>
        </div>
      </form>
    </MorphingDialog>
  );
};
