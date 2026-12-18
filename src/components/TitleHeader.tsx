import React from 'react';
import { motion } from 'motion/react';
import { FriendAvatar } from './FriendAvatar';
import { JarMember } from '../types/jar';

interface TitleHeaderProps {
  variant?: 'hero' | 'compact';
  friends?: JarMember[];
  companionSeed?: number;
  companionLabel?: string;
  onLogoClick?: () => void;
}

export const TitleHeader: React.FC<TitleHeaderProps> = ({
  variant = 'hero',
  friends = [],
  companionSeed = 2,
  companionLabel,
  onLogoClick,
}) => {
  const allowedFriends = friends.filter((f) => f.status === 'allowed');
  const visiblePair = allowedFriends.slice(0, 2);
  const extraCount = Math.max(0, allowedFriends.length - 2);

  const displayCompanion =
    companionLabel ||
    (allowedFriends.length > 1
      ? `With ${allowedFriends[0].displayName} & ${allowedFriends[1].displayName}${
          extraCount > 0 ? ` +${extraCount}` : ''
        }`
      : allowedFriends.length === 1
        ? `${allowedFriends[0].displayName}’s jar`
        : 'With your closest friends');

  if (variant === 'compact') {
    return (
      <header className="w-full max-w-2xl mx-auto flex items-center justify-between gap-4 pt-4 pb-2 px-4">
        {/* Unique signature wordmark in the navbar */}
        <button
          type="button"
          onClick={onLogoClick}
          className="group relative inline-flex items-baseline gap-1 text-left focus-visible:outline-2 focus-visible:outline-[#ffc857] rounded-lg py-1 cursor-pointer shrink-0"
          aria-label="Guess Who It Is?"
        >
          <span className="font-serif text-[21px] sm:text-2xl font-bold tracking-tight text-[#fdf6e3] whitespace-nowrap">
            Guess{' '}
            <span className="italic text-[#ffc857] relative inline-flex items-center">
              Wh
              {/* Mini brass magnifying glass framing the italic 'o' */}
              <span className="relative inline-flex items-center justify-center mx-[1px]">
                <span className="relative z-10 text-[#ffe49e] scale-110 inline-block">o</span>
                <svg
                  viewBox="0 0 38 38"
                  fill="none"
                  className="absolute -inset-1.5 w-[150%] h-[150%] pointer-events-none transition-transform duration-300 group-hover:rotate-12"
                  aria-hidden="true"
                >
                  <circle
                    cx="16"
                    cy="16"
                    r="10"
                    fill="#ffc857"
                    fillOpacity="0.16"
                    stroke="#ffc857"
                    strokeWidth="2.4"
                  />
                  <path
                    d="M11 12.2C12.3 10.3 14.2 9.4 16.4 9.4"
                    stroke="#fdf6e3"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                  />
                  <path
                    d="M23.6 23.6L32 32"
                    stroke="#ffc857"
                    strokeWidth="3.6"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </span>{' '}
            <span className="ml-1 font-serif text-[#fdf6e3]">It Is</span>
            {/* Whimsical tilted question mark with gold star dot */}
            <span className="relative inline-block ml-0.5 text-[#ffc857] rotate-[9deg] group-hover:rotate-[15deg] transition-transform">
              ?
            </span>
          </span>

          {/* Hand-drawn warm gold pen underline flourish */}
          <svg
            viewBox="0 0 180 10"
            fill="none"
            className="absolute -bottom-1 left-0 w-full h-2.5 pointer-events-none opacity-75"
            aria-hidden="true"
          >
            <path
              d="M2 7C42 2 118 1.5 176 6.5"
              stroke="#ffc857"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="180"
            />
          </svg>
        </button>

        {/* Compact friend profile pair + "+N" count */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center -space-x-2">
            {(visiblePair.length > 0
              ? visiblePair
              : [{ id: 'buddy', avatarSeed: companionSeed, displayName: 'Friend' }]
            ).map((f) => (
              <FriendAvatar
                key={f.id}
                seed={f.avatarSeed}
                name={f.displayName}
                size={32}
                className="ring-2 ring-[#141b3c] rounded-full"
              />
            ))}
          </div>
          {extraCount > 0 && (
            <span className="text-xs font-semibold text-[#ffc857] tabular-nums whitespace-nowrap">
              +{extraCount}
            </span>
          )}
        </div>
      </header>
    );
  }

  return (
    <div className="flex flex-col items-center text-center">
      {/* Big magnifying-glass title paired with friendly cartoon companion */}
      <div className="relative flex flex-col sm:flex-row items-center justify-center gap-5 sm:gap-7">
        <div className="relative inline-flex flex-col items-center">
          <h1 className="font-serif text-5xl sm:text-6xl md:text-[4.25rem] font-bold tracking-tight text-[#fdf6e3] leading-[1.06] select-none">
            <span className="block">Guess</span>
            <span className="inline-flex items-center justify-center gap-0.5 mt-0.5">
              <span>Wh</span>
              <motion.span
                initial={{ rotate: -6, scale: 0.96 }}
                animate={{ rotate: [-6, 3, -6] }}
                transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                className="relative inline-flex items-center justify-center mx-0.5"
                style={{ width: '1.12em', height: '1.12em' }}
              >
                <span className="relative z-10 text-[#ffc857] scale-[1.12] inline-block font-bold">
                  o
                </span>
                <svg
                  viewBox="0 0 92 92"
                  fill="none"
                  className="absolute -inset-2.5 w-[138%] h-[138%] pointer-events-none"
                  aria-hidden="true"
                >
                  <circle
                    cx="40"
                    cy="40"
                    r="27"
                    fill="#ffc857"
                    fillOpacity="0.14"
                    stroke="#ffc857"
                    strokeWidth="5.5"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r="30"
                    stroke="#0b1026"
                    strokeWidth="2"
                    strokeOpacity="0.65"
                  />
                  <path
                    d="M24 27C27 21 33 18 40 18"
                    stroke="#fdf6e3"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    opacity="0.85"
                  />
                  <path
                    d="M60.5 60.5L81 81"
                    stroke="#d69824"
                    strokeWidth="11"
                    strokeLinecap="round"
                  />
                  <path
                    d="M60.5 60.5L81 81"
                    stroke="#ffc857"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                  />
                </svg>
              </motion.span>
              <span className="ml-2">It Is?</span>
            </span>
          </h1>
        </div>

        {/* Friendly illustrated companion sitting right next to the title */}
        <motion.div
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center gap-2 shrink-0"
        >
          <motion.div
            animate={{ y: [0, -5, 0], rotate: [-2, 2, -2] }}
            transition={{ duration: 4.4, repeat: Infinity, ease: 'easeInOut' }}
            className="relative"
          >
            <FriendAvatar
              seed={companionSeed}
              name="Friendly companion"
              size={86}
              holdingNote
              className="drop-shadow-[0_10px_22px_rgba(0,0,0,0.45)]"
            />
            <div className="absolute -top-2 -right-5 paper-surface text-[#141b3c] text-[11px] font-medium px-2.5 py-1 rounded-xl border border-[#141b3c]/20 rotate-3 whitespace-nowrap">
              Psst…!
            </div>
          </motion.div>
          <span className="text-xs text-[#fdf6e3]/75 tracking-wide">
            {displayCompanion}
          </span>
        </motion.div>
      </div>
    </div>
  );
};
