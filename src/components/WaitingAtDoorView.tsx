import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { FriendAvatar } from './FriendAvatar';
import { JarMember } from '../types/jar';

interface WaitingAtDoorViewProps {
  member: JarMember | null;
  joinCode: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
}

export const WaitingAtDoorView: React.FC<WaitingAtDoorViewProps> = ({
  member,
  joinCode,
  onBack,
  onRefresh,
}) => {
  const [phase, setPhase] = useState<'traveling' | 'knocking'>('traveling');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const isRejected = member?.status === 'rejected';

  useEffect(() => {
    setPhase('traveling');
    const t = window.setTimeout(() => setPhase('knocking'), 2400);
    return () => window.clearTimeout(t);
  }, [joinCode]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      className="w-full max-w-md mx-auto px-5 pt-6 pb-16 flex flex-col items-center text-center"
    >
      {/* Traveling & Searching for the Jar Cartoon Animation */}
      {!isRejected && (
        <button
          type="button"
          disabled={refreshing}
          onClick={async () => {
            setRefreshing(true);
            setRefreshError(null);
            try {
              await onRefresh();
            } catch (reason) {
              setRefreshError(
                reason instanceof Error ? reason.message : 'Could not refresh the request.',
              );
            } finally {
              setRefreshing(false);
            }
          }}
          className="mt-5 min-h-[44px] px-5 rounded-xl border border-[#ffc857]/45 text-sm text-[#ffc857] hover:bg-[#ffc857]/10 disabled:opacity-60 cursor-pointer"
        >
          {refreshing ? 'Checking…' : 'Check door status'}
        </button>
      )}
      {refreshError && (
        <p className="mt-3 text-sm text-red-300" role="alert">
          {refreshError}
        </p>
      )}

      {!isRejected && (
        <div className="relative w-full h-36 mb-4 flex items-center justify-between px-4 overflow-hidden">
          {/* Dotted starlight flight trail */}
          <svg
            viewBox="0 0 320 90"
            fill="none"
            className="absolute inset-x-4 top-1/2 -translate-y-1/2 w-[calc(100%-2rem)] h-24 pointer-events-none"
            aria-hidden="true"
          >
            <path
              d="M26 58C92 14 214 14 286 52"
              stroke="#ffc857"
              strokeOpacity="0.45"
              strokeWidth="2.4"
              strokeDasharray="6 7"
              strokeLinecap="round"
            />
          </svg>

          {/* Traveling folded cream paper slip gliding along the arc */}
          <motion.div
            animate={
              phase === 'traveling'
                ? { x: [0, 95, 195], y: [8, -24, 2], rotate: [-12, 8, -4] }
                : { x: [188, 198, 188], y: [2, -6, 2], rotate: [-4, 4, -4] }
            }
            transition={
              phase === 'traveling'
                ? { duration: 2.3, ease: [0.22, 1, 0.36, 1] }
                : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }
            }
            className="relative z-10 flex items-center"
          >
            {/* Folded paper packet */}
            <div className="w-16 h-11 rounded-lg bg-[#fdf6e3] border-2 border-[#141b3c] shadow-lg flex items-center justify-center relative">
              <svg viewBox="0 0 64 44" className="w-full h-full" aria-hidden="true">
                <path
                  d="M2 3L32 24L62 3"
                  fill="#efe1bd"
                  stroke="#141b3c"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="absolute w-3.5 h-3.5 rounded-full bg-[#ffc857] border border-[#141b3c]" />
            </div>

            {/* Little searching magnifying glass sweeping ahead of the slip */}
            <motion.svg
              width="34"
              height="34"
              viewBox="0 0 38 38"
              fill="none"
              animate={{ rotate: [-18, 18, -18], y: [-3, 3, -3] }}
              transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut' }}
              className="-ml-2 -mt-6 drop-shadow-md"
              aria-hidden="true"
            >
              <circle
                cx="16"
                cy="16"
                r="10"
                fill="#ffc857"
                fillOpacity="0.22"
                stroke="#ffc857"
                strokeWidth="2.8"
              />
              <path d="M11 12C12.5 10.2 14.5 9.4 16.5 9.4" stroke="#fdf6e3" strokeWidth="1.8" strokeLinecap="round" />
              <path d="M23.5 23.5L32 32" stroke="#ffc857" strokeWidth="4" strokeLinecap="round" />
            </motion.svg>
          </motion.div>

          {/* Glowing destination jar silhouette on the right */}
          <motion.div
            animate={{ scale: [1, 1.05, 1] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
            className="relative z-10 shrink-0"
          >
            <svg width="56" height="68" viewBox="0 0 60 74" fill="none" aria-hidden="true">
              <rect x="16" y="10" width="28" height="8" rx="4" fill="#ffc857" stroke="#141b3c" strokeWidth="2" />
              <path
                d="M19 18H41V22C49 25 53 31 53 40V58C53 65 47 70 39 70H21C13 70 7 65 7 58V40C7 31 11 25 19 22V18Z"
                fill="#ffc857"
                fillOpacity="0.16"
                stroke="#fdf6e3"
                strokeOpacity="0.78"
                strokeWidth="2.2"
              />
              <circle cx="30" cy="48" r="10" fill="#ffc857" fillOpacity="0.28" />
            </svg>
          </motion.div>
        </div>
      )}

      {/* Closed Cream Waiting Slip */}
      <motion.div
        animate={isRejected ? {} : { y: [0, -4, 0] }}
        transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
        className="paper-surface rounded-2xl w-full p-7 text-[#1e2442] rotate-[-0.8deg]"
      >
        <div className="flex flex-col items-center">
          <FriendAvatar
            seed={member?.avatarSeed ?? 4}
            name={member?.displayName || 'You'}
            size={64}
            holdingNote
          />
          <h2 className="font-serif text-2xl font-bold mt-4">
            {isRejected
              ? 'Door stayed closed'
              : phase === 'traveling'
                ? 'Searching for the jar…'
                : 'Waiting outside the door'}
          </h2>
          <p className="mt-2 text-sm text-[#4c5372] leading-relaxed">
            {isRejected
              ? 'The host did not admit this card into the jar.'
              : phase === 'traveling'
                ? 'Your folded slip is traveling to the memory jar right now.'
                : 'Your slip arrived at the jar’s door. As soon as the host taps Allow, the jar will open for you.'}
          </p>
        </div>
      </motion.div>

      <button
        type="button"
        onClick={onBack}
        className="mt-7 min-h-[44px] px-4 text-sm text-[#fdf6e3]/75 hover:text-[#ffc857] underline underline-offset-4 cursor-pointer"
      >
        Enter a different code
      </button>
    </motion.section>
  );
};
