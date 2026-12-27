import React from 'react';
import { useLiveStatus } from '../context/LiveStatusContext';

interface LiveAvatarProps {
  userId?: string | null;
  src: string;
  alt: string;
  sizeClass?: string;
  badgeSize?: 'xs' | 'sm' | 'md';
  hideBadge?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
  imgClassName?: string;
}

export const LiveAvatar: React.FC<LiveAvatarProps> = ({
  userId,
  src,
  alt,
  sizeClass = 'w-10 h-10',
  badgeSize = 'sm',
  hideBadge = false,
  onClick,
  className = '',
  imgClassName = '',
}) => {
  const { getActiveStreamForUser, openLiveStream } = useLiveStatus();
  const activeStream = getActiveStreamForUser(userId);

  if (!activeStream) {
    return (
      <div onClick={onClick} className={`relative inline-flex shrink-0 ${sizeClass} ${className}`}>
        <img
          src={src}
          alt={alt}
          className={`w-full h-full rounded-full object-cover ${imgClassName}`}
        />
      </div>
    );
  }

  const badgeTextClass =
    badgeSize === 'xs'
      ? 'text-[6px] px-1 py-[1px]'
      : badgeSize === 'md'
      ? 'text-[9px] px-2 py-0.5'
      : 'text-[7px] px-1.5 py-[1px]';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openLiveStream(activeStream);
      }}
      title={`Ver directo de ${alt} en vivo`}
      className={`relative inline-flex items-center justify-center shrink-0 rounded-full cursor-pointer group focus:outline-none ${sizeClass} ${className}`}
    >
      {/* Pulsación luminosa discreta optimizada con GPU */}
      <span className="kabaly-live-glow absolute -inset-2 rounded-full pointer-events-none" />

      {/* Aro circular luminoso rotatorio con degradado corporativo de KABALY (Oro + Púrpura Cósmico) */}
      <span className="kabaly-live-ring absolute -inset-[3px] rounded-full pointer-events-none shadow-[0_0_14px_rgba(229,181,79,0.55)]" />

      {/* Separador interior limpio para mantener la fotografía fija sin rotar */}
      <span className="relative z-10 w-full h-full rounded-full p-[2px] bg-[#0B0911] block overflow-hidden">
        <img
          src={src}
          alt={alt}
          className={`w-full h-full rounded-full object-cover transition-transform duration-200 group-hover:scale-105 ${imgClassName}`}
        />
      </span>

      {/* Etiqueta «EN DIRECTO» debajo de la fotografía */}
      {!hideBadge && (
        <span
          className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 z-20 rounded-full bg-gradient-to-r from-[#5A2D82] via-[#9D4EDD] to-[#E5B54F] text-[#FFFDF8] font-extrabold uppercase tracking-wider whitespace-nowrap border border-[#F7E7C1]/80 shadow-[0_2px_8px_rgba(0,0,0,0.65)] ${badgeTextClass}`}
        >
          EN DIRECTO
        </span>
      )}
    </button>
  );
};
