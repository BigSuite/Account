import React from 'react';

/**
 * Icone vettoriali originali e illustrazioni coerenti con lo stile Big:
 * contorni grafite uniformi, curve morbide e riempimenti puliti in bianco, grigio chiaro e azzurro tenue.
 */

export const FourDotsIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="7.5" cy="7.5" r="2.6" fill="currentColor" />
    <circle cx="16.5" cy="7.5" r="2.6" fill="currentColor" />
    <circle cx="7.5" cy="16.5" r="2.6" fill="currentColor" />
    <circle cx="16.5" cy="16.5" r="2.6" fill="currentColor" />
  </svg>
);

export const BigAccountLogoMark: React.FC<{ className?: string; alt?: string }> = ({
  className = 'w-7 h-7',
  alt = 'Logo Big Account',
}) => (
  <span
    className={`${className} inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 select-none`}
  >
    <img
      src="./assets/aistudio/Big-Account-App-Icon-Concept-A_0a2c712a.png"
      alt={alt}
      className="w-full h-full object-cover scale-[1.16]"
      referrerPolicy="no-referrer"
    />
  </span>
);

export const BigHorizontalWordmark: React.FC<{ className?: string; alt?: string }> = ({
  className = 'h-7 w-auto',
  alt = 'Big',
}) => (
  <img
    src="./assets/aistudio/c3e85040-d9eb-11f1-ad62-3dc7dd841d7b_79e21640.png"
    alt={alt}
    className={`${className} object-contain shrink-0 select-none mix-blend-multiply`}
    referrerPolicy="no-referrer"
  />
);

export const SecurityShieldIllust: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path
      d="M14 3.5L5.5 7V13.4C5.5 18.8 9.1 23.4 14 25C18.9 23.4 22.5 18.8 22.5 13.4V7L14 3.5Z"
      fill="currentColor"
      fillOpacity="0.08"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path
      d="M10.5 14.2L13 16.7L18 11.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const PasswordPencilIllust: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4.5 19.5L8.2 18.7L18.4 8.5C19.2 7.7 19.2 6.4 18.4 5.6L18.4 5.6C17.6 4.8 16.3 4.8 15.5 5.6L5.3 15.8L4.5 19.5Z"
      fill="#DCE6F5"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path d="M13.8 7.3L16.7 10.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const PasskeyKeyIllust: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="8.5" cy="12" r="4.2" fill="#DCE6F5" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="8" cy="12" r="1.2" fill="currentColor" />
    <path
      d="M12.7 12H20V15M17.2 12V14.6"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const BigServicesCloudIllust: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <circle cx="10.5" cy="15.5" r="5" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.9" />
    <circle cx="17.5" cy="15.5" r="5" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.9" />
    <circle cx="14" cy="10.5" r="4.8" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.9" />
  </svg>
);

export const BigSearchIllust: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    <path
      d="M21.5 21.5L29 29"
      stroke="#E6ECF5"
      strokeWidth="4.2"
      strokeLinecap="round"
    />
    <path
      d="M21.5 21.5L29 29"
      stroke="#1E242E"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <circle cx="15" cy="15" r="9" fill="#FFFFFF" stroke="#1E242E" strokeWidth="1.8" />
    <circle cx="15" cy="15" r="6.2" fill="#BBD6FF" stroke="#1E242E" strokeWidth="1.4" />
    <path d="M11.8 12.2C12.7 11.1 14 10.6 15.4 10.6" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const BigMeteoIllust: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    {/* Raggi sole */}
    <path
      d="M13 4.5V6.8M6.5 7.5L8.2 9.1M4.5 14H6.8M19.5 7.5L17.8 9.1"
      stroke="#F7C948"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <circle cx="13" cy="14" r="5.5" fill="#F7C948" stroke="#1E242E" strokeWidth="1.7" />
    {/* Nuvola */}
    <path
      d="M12.5 26.5H25.2C28 26.5 30 24.4 30 21.8C30 19.3 28.1 17.3 25.7 17.1C25 13.7 22 11.4 18.6 11.4C15 11.4 12.1 14 11.7 17.5C9.5 17.9 8 19.8 8 22C8 24.5 10 26.5 12.5 26.5Z"
      fill="#FFFFFF"
      stroke="#1E242E"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  </svg>
);

export const KittTranslateIllust: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    {/* Tessera posteriore '文' */}
    <rect x="6" y="6.5" width="15" height="15" rx="3.5" fill="#F1F5F9" stroke="#1E242E" strokeWidth="1.8" />
    <path
      d="M13.5 10V11.8M9.5 12.2H17.5M15.8 12.2C15.2 14.5 13.6 16.5 10.6 17.6M11.6 14C12.8 15.6 14.6 16.8 16.8 17.5"
      stroke="#1E242E"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Tessera anteriore 'A' */}
    <rect x="15" y="14.5" width="15" height="15" rx="3.5" fill="#FFFFFF" stroke="#1E242E" strokeWidth="1.8" />
    <path
      d="M19.5 25.5L22.5 18.2L25.5 25.5M20.5 23.2H24.5"
      stroke="#1E242E"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const GenericProductIllust: React.FC<{
  iconType: string;
  logoUrl?: string;
  className?: string;
}> = ({
  iconType,
  logoUrl,
  className = 'w-8 h-8',
}) => {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt=""
        className={`${className} rounded-xl object-contain bg-white/85 dark:bg-white/90 p-0.5 border border-slate-900/10 dark:border-white/20 shadow-xs`}
        referrerPolicy="no-referrer"
      />
    );
  }
  if (iconType === 'search') return <BigSearchIllust className={className} />;
  if (iconType === 'meteo') return <BigMeteoIllust className={className} />;
  if (iconType === 'translate') return <KittTranslateIllust className={className} />;

  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <rect x="7" y="7" width="22" height="22" rx="6" fill="#E3EEFF" stroke="#1E242E" strokeWidth="1.8" />
      <circle cx="18" cy="18" r="5" fill="#0066FF" stroke="#1E242E" strokeWidth="1.4" />
    </svg>
  );
};

export const EmailEnvelopeIllust: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <rect x="3.5" y="6.5" width="21" height="15" rx="2.8" fill="#FFFFFF" stroke="#1E242E" strokeWidth="1.8" />
    <path
      d="M4.5 8L14 15.2L23.5 8"
      stroke="#1E242E"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const DevicesPairIllust: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    {/* Tablet / Smartphone verticale */}
    <rect x="5" y="5.5" width="12.5" height="20" rx="2.5" fill="#FFFFFF" stroke="#1E242E" strokeWidth="1.7" />
    <rect x="7" y="8" width="8.5" height="13.5" rx="1" fill="#CBE0FF" stroke="#1E242E" strokeWidth="1.2" />
    <circle cx="11.25" cy="23.5" r="0.9" fill="#1E242E" />
    {/* Laptop / Monitor secondario */}
    <rect x="14.5" y="13.5" width="12.5" height="9.5" rx="1.8" fill="#FFFFFF" stroke="#1E242E" strokeWidth="1.6" />
    <rect x="16.3" y="15.2" width="8.9" height="6" rx="0.8" fill="#CBE0FF" />
    <path d="M13 24.5H28.5" stroke="#E6ECF5" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M13 24.5H28.5" stroke="#1E242E" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);

export const RecoveryLifebuoyIllust: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <circle cx="16" cy="16" r="10.5" fill="#FFFFFF" stroke="#1E242E" strokeWidth="1.8" />
    {/* 4 bande rosse del salvagente */}
    <path d="M13 6.2L14 10.6H18L19 6.2C18 6 17 5.8 16 5.8C15 5.8 14 6 13 6.2Z" fill="#E5484D" stroke="#1E242E" strokeWidth="1.2" />
    <path d="M13 25.8L14 21.4H18L19 25.8C18 26 17 26.2 16 26.2C15 26.2 14 26 13 25.8Z" fill="#E5484D" stroke="#1E242E" strokeWidth="1.2" />
    <path d="M6.2 13L10.6 14V18L6.2 19C6 18 5.8 17 5.8 16C5.8 15 6 14 6.2 13Z" fill="#E5484D" stroke="#1E242E" strokeWidth="1.2" />
    <path d="M25.8 13L21.4 14V18L25.8 19C26 18 26.2 17 26.2 16C26.2 15 26 14 25.8 13Z" fill="#E5484D" stroke="#1E242E" strokeWidth="1.2" />
    <circle cx="16" cy="16" r="4.8" fill="#2A313E" stroke="#1E242E" strokeWidth="1.7" />
  </svg>
);

export const ProductDataStackIllust: React.FC<{ className?: string }> = ({ className = 'w-6 h-7' }) => (
  <svg viewBox="0 0 28 32" fill="none" className={className} aria-hidden="true">
    <ellipse cx="14" cy="23.5" rx="8.5" ry="3.2" fill="#DCE6F5" stroke="#1E242E" strokeWidth="1.7" />
    <path d="M5.5 18.5V23.5C5.5 25.3 9.3 26.7 14 26.7C18.7 26.7 22.5 25.3 22.5 23.5V18.5" fill="#DCE6F5" stroke="#1E242E" strokeWidth="1.7" />
    <ellipse cx="14" cy="18.5" rx="8.5" ry="3.2" fill="#EEF4FF" stroke="#1E242E" strokeWidth="1.7" />
    <path d="M5.5 13.5V18.5C5.5 20.3 9.3 21.7 14 21.7C18.7 21.7 22.5 20.3 22.5 18.5V13.5" fill="#EEF4FF" stroke="#1E242E" strokeWidth="1.7" />
    <ellipse cx="14" cy="13.5" rx="8.5" ry="3.2" fill="#FFFFFF" stroke="#1E242E" strokeWidth="1.7" />
    <path d="M5.5 8.5V13.5C5.5 15.3 9.3 16.7 14 16.7C18.7 16.7 22.5 15.3 22.5 13.5V8.5" fill="#FFFFFF" stroke="#1E242E" strokeWidth="1.7" />
    <ellipse cx="14" cy="8.5" rx="8.5" ry="3.2" fill="#FFFFFF" stroke="#1E242E" strokeWidth="1.7" />
    <circle cx="9.5" cy="16" r="0.9" fill="#1E242E" />
    <circle cx="9.5" cy="21" r="0.9" fill="#1E242E" />
  </svg>
);

export const DeleteWarningTriangleIllust: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <path
      d="M12.3 5.4C13.05 4.1 14.95 4.1 15.7 5.4L24.1 20C24.85 21.3 23.9 22.9 22.4 22.9H5.6C4.1 22.9 3.15 21.3 3.9 20L12.3 5.4Z"
      fill="rgba(229, 72, 77, 0.1)"
      stroke="#E5484D"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M14 10.6V15.5" stroke="#E5484D" strokeWidth="2.1" strokeLinecap="round" />
    <circle cx="14" cy="19.1" r="1.2" fill="#E5484D" />
  </svg>
);

export const TileResizeGrip: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path d="M6 14L14 6M10 14L14 10M13.5 14L14 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);
