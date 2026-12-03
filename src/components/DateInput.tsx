import React, { useState, useEffect } from 'react';
import { Calendar } from 'lucide-react';

interface DateInputProps {
  value: string; // ISO format: YYYY-MM-DD
  onChange: (isoDate: string, isValid: boolean, age: number | null) => void;
  id?: string;
  label?: string;
  required?: boolean;
  minAge?: number;
}

export const DateInput: React.FC<DateInputProps> = ({
  value,
  onChange,
  id = 'birth-date-input',
  label = 'Data di nascita (GG/MM/AAAA)',
  required = true,
  minAge = 14,
}) => {
  // Convert ISO YYYY-MM-DD to display GG/MM/AAAA
  const isoToDisplay = (iso: string) => {
    if (!iso) return '';
    const parts = iso.split('-');
    if (parts.length === 3) {
      const [y, m, d] = parts;
      return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
    }
    return iso;
  };

  const [displayValue, setDisplayValue] = useState(isoToDisplay(value));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDisplayValue(isoToDisplay(value));
  }, [value]);

  const calculateAge = (day: number, month: number, year: number): number => {
    const today = new Date(); // Local reference: 2026-11-06
    let age = today.getFullYear() - year;
    const m = (today.getMonth() + 1) - month;
    if (m < 0 || (m === 0 && today.getDate() < day)) {
      age--;
    }
    return age;
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value.replace(/[^\d]/g, ''); // Solo cifre
    if (raw.length > 8) raw = raw.slice(0, 8);

    // Formattazione progressiva con slash automatici: GG/MM/AAAA
    let formatted = '';
    if (raw.length > 0) {
      formatted = raw.slice(0, 2);
      if (raw.length > 2) {
        formatted += '/' + raw.slice(2, 4);
        if (raw.length > 4) {
          formatted += '/' + raw.slice(4, 8);
        }
      }
    }

    setDisplayValue(formatted);

    // Se abbiamo 8 cifre (GG/MM/AAAA completo), eseguiamo la validazione
    if (raw.length === 8) {
      const day = parseInt(raw.slice(0, 2), 10);
      const month = parseInt(raw.slice(2, 4), 10);
      const year = parseInt(raw.slice(4, 8), 10);

      // Controllo validità data
      if (month < 1 || month > 12) {
        setErrorMsg('Mese non valido (deve essere compreso tra 01 e 12).');
        onChange('', false, null);
        return;
      }

      const daysInMonth = new Date(year, month, 0).getDate();
      if (day < 1 || day > daysInMonth) {
        setErrorMsg(`Giorno non valido per il mese selezionato (max ${daysInMonth}).`);
        onChange('', false, null);
        return;
      }

      if (year < 1900 || year > new Date().getFullYear()) {
        setErrorMsg('Anno non valido.');
        onChange('', false, null);
        return;
      }

      const age = calculateAge(day, month, year);

      if (minAge && age < minAge) {
        setErrorMsg(`Per creare un Big Account è necessario avere almeno ${minAge} anni compiuti.`);
        onChange('', false, age);
        return;
      }

      // Tutto valido
      setErrorMsg(null);
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      onChange(iso, true, age);
    } else {
      setErrorMsg(raw.length > 0 ? 'Inserisci la data completa nel formato GG/MM/AAAA' : null);
      onChange('', false, null);
    }
  };

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-800 dark:text-[#DCE4F2] mb-1">
        {label} {required && <span className="text-[#C7353F]">*</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          required={required}
          value={displayValue}
          onChange={handleTextChange}
          placeholder="GG/MM/AAAA (es. 22/08/1994)"
          className={`w-full px-3 py-2 text-sm border rounded-xl font-mono tracking-wide focus:outline-none pr-10 bg-white/80 dark:bg-white/[0.07] text-slate-900 dark:text-white ${
            errorMsg
              ? 'border-[#C7353F] focus:border-[#C7353F]'
              : 'border-slate-900/15 dark:border-white/15 focus:border-[#0066FF] focus:ring-1 focus:ring-[#0066FF]'
          }`}
        />
        <Calendar className="w-4 h-4 text-slate-500 dark:text-[#A8B3C5] absolute right-3 top-2.5 pointer-events-none" />
      </div>

      {errorMsg ? (
        <p className="text-xs text-[#C7353F] dark:text-red-300 mt-1 font-medium">{errorMsg}</p>
      ) : (
        <p className="text-[11px] text-slate-600 dark:text-[#A8B3C5] mt-1">
          Digita giorno, mese e anno direttamente con la tastiera (almeno 14 anni).
        </p>
      )}
    </div>
  );
};
