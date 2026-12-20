import React from 'react';
import { motion } from 'motion/react';
import { MemoryNote, PaperTint } from '../types/jar';

const PAPER_FILLS: Record<PaperTint, { body: string; fold: string; shadow: string }> = {
  cream: { body: '#fdf6e3', fold: '#f0e2be', shadow: '#dac89e' },
  warm: { body: '#faefd2', fold: '#ead7a8', shadow: '#d2bc87' },
  honey: { body: '#f8e8be', fold: '#e8d094', shadow: '#cba964' },
  blush: { body: '#fbeee6', fold: '#ebd2c4', shadow: '#d3b2a1' },
};

interface MemoryJarIllustrationProps {
  notes: MemoryNote[];
  lidState?: 'closed' | 'open' | 'locked' | 'aside';
  bounceKey?: number;
  isShaking?: boolean;
  emptyJar?: boolean;
  includeRevealedNotes?: boolean;
  compact?: boolean;
  glowIntensity?: 'soft' | 'bright';
}

export const MemoryJarIllustration: React.FC<MemoryJarIllustrationProps> = ({
  notes,
  lidState = 'closed',
  bounceKey = 0,
  isShaking = false,
  emptyJar = false,
  includeRevealedNotes = false,
  compact = false,
  glowIntensity = 'soft',
}) => {
  const visibleNotes = emptyJar
    ? []
    : notes.filter((n) => includeRevealedNotes || !n.revealed);
  const maxWidthClass = compact ? 'w-[210px] sm:w-[235px]' : 'w-[255px] sm:w-[290px]';

  // Fullness / "almost gonna break — but never breaks!" cartoon pressure tiers
  const noteCount = visibleNotes.length;
  const maxVisualCapacity = 12; // 12 memories fill the jar visibly one-by-one from bottom to the top neck
  const fillRatio = emptyJar ? 0 : Math.min(1, noteCount / maxVisualCapacity);
  const pressureLevel: 'calm' | 'snug' | 'packed' =
    emptyJar || noteCount < 6 ? 'calm' : noteCount < 10 ? 'snug' : 'packed';
  const isLidSealed = lidState === 'closed' || lidState === 'locked';

  // Stack notes one by one from the bottom floor (y = 282) up to the top neck (y = 100)
  const displayNotes = visibleNotes.slice(-36);
  const totalShown = displayNotes.length;
  const bottomY = 282;
  const topY = 100;
  const stepY =
    totalShown <= maxVisualCapacity
      ? (bottomY - topY) / (maxVisualCapacity - 1) // ~16.5px climb per single note!
      : (bottomY - topY) / Math.max(1, totalShown - 1);

  const horizontalPattern = [-28, 28, -4, -36, 36, 6, -24, 26, -8, -20, 20, 0];

  const positionedNotes = displayNotes.map((note, idx) => {
    const y = Math.max(topY, bottomY - idx * stepY);
    // Narrow horizontal spread gently as notes climb into the curved jar shoulders & neck
    const shoulderNarrow = y < 140 ? 0.48 : y < 175 ? 0.78 : 1;
    const xOffset = horizontalPattern[idx % horizontalPattern.length] * shoulderNarrow;
    const x = 130 + xOffset;
    const angle = note.foldAngle ?? (((idx * 23) % 30) - 15);
    return {
      note,
      x,
      y,
      angle,
      isNewest: idx === totalShown - 1,
    };
  });

  // Lid transform presets — when packed & closed, the lid even does a comical micro-hop from memory pressure!
  const getLidAnimate = () => {
    if (lidState === 'open') return { x: 46, y: -44, rotate: 24, opacity: 1 };
    if (lidState === 'aside') return { x: 108, y: 214, rotate: 16, opacity: 0.95 };
    if (pressureLevel === 'packed' && !isShaking) {
      return {
        x: 0,
        y: [0, 0, -5, 0, -3, 0, 0],
        rotate: [0, 0, -2.5, 1.5, -1, 0, 0],
        opacity: 1,
      };
    }
    if (pressureLevel === 'snug' && !isShaking) {
      return {
        x: 0,
        y: [0, 0, -2.2, 0, 0],
        rotate: [0, 0, 1.1, 0, 0],
        opacity: 1,
      };
    }
    return { x: 0, y: 0, rotate: 0, opacity: 1 };
  };

  // Jar body animation: shaking 
  const getJarBodyAnimate = () => {
    if (isShaking) {
      return {
        rotate: [0, -5, 5, -4, 4, -2, 0],
        y: [0, -4, 0, -3, 0],
        scaleX: 1,
        scaleY: 1,
      };
    }
    if (pressureLevel === 'packed' && isLidSealed) {
      return {
        scaleX: [1, 1.045, 0.985, 1.055, 1.01, 1],
        scaleY: [1, 0.965, 1.02, 0.96, 0.995, 1],
        rotate: [0, -1.6, 1.6, -2.1, 1.2, 0],
        y: [0, 2, -1, 2.5, 0, 0],
      };
    }
    if (pressureLevel === 'snug' && isLidSealed) {
      return {
        scaleX: [1, 1.022, 0.995, 1],
        scaleY: [1, 0.984, 1.005, 1],
        rotate: [0, -0.7, 0.7, 0],
        y: 0,
      };
    }
    return { rotate: 0, y: 0, scaleX: 1, scaleY: 1 };
  };

  const getJarBodyTransition = () => {
    if (isShaking) return { duration: 0.75, ease: 'easeInOut' as const };
    if (pressureLevel === 'packed' && isLidSealed) {
      return {
        duration: 2.3,
        repeat: Infinity,
        repeatDelay: 0.9,
        ease: 'easeInOut' as const,
      };
    }
    if (pressureLevel === 'snug' && isLidSealed) {
      return {
        duration: 3.2,
        repeat: Infinity,
        repeatDelay: 1.4,
        ease: 'easeInOut' as const,
      };
    }
    return { type: 'spring' as const, stiffness: 260, damping: 14, mass: 0.9 };
  };

  return (
    <div className={`relative mx-auto select-none ${maxWidthClass}`}>
      {/* Warm firefly/lantern aura behind the glass jar */}
      <motion.div
        animate={{
          opacity:
            pressureLevel === 'packed'
              ? [0.48, 0.82, 0.48]
              : glowIntensity === 'bright'
                ? [0.45, 0.72, 0.45]
                : [0.24, 0.38, 0.24],
          scale:
            pressureLevel === 'packed'
              ? [0.98, 1.08, 0.98]
              : glowIntensity === 'bright'
                ? [0.97, 1.05, 0.97]
                : [0.98, 1.02, 0.98],
        }}
        transition={{
          duration: pressureLevel === 'packed' ? 2.4 : 4.5,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute inset-4 rounded-full blur-3xl pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(255, 200, 87, 0.48) 0%, rgba(255, 200, 87, 0.14) 55%, transparent 75%)',
        }}
      />

      {/* Main jar body with soft bounce, rattle, or packed almost-bursting strain */}
      <motion.div
        key={`jar-bounce-${bounceKey}-${pressureLevel}`}
        initial={bounceKey > 0 ? { scaleX: 1.07, scaleY: 0.93, y: 6 } : false}
        animate={getJarBodyAnimate()}
        transition={getJarBodyTransition()}
        style={{ transformOrigin: '50% 88%' }}
      >
        <svg
          viewBox="0 0 260 330"
          fill="none"
          className="w-full h-auto overflow-visible drop-shadow-[0_22px_36px_rgba(4,7,20,0.62)]"
          role="img"
          aria-label={
            emptyJar
              ? 'Empty glowing glass memory jar'
              : `Glowing glass memory jar holding ${visibleNotes.length} folded paper notes`
          }
        >
          <defs>
            <clipPath id="jar-interior-clip">
              <path d="M84 86H176V94C204 105 218 130 218 162V260C218 287 198 302 168 302H92C62 302 42 287 42 260V162C42 130 56 105 84 94V86Z" />
            </clipPath>

            <linearGradient id="glass-body-fill" x1="42" y1="90" x2="218" y2="305" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fdf6e3" stopOpacity="0.22" />
              <stop offset="48%" stopColor="#9ec2ff" stopOpacity="0.09" />
              <stop offset="100%" stopColor="#ffc857" stopOpacity="0.18" />
            </linearGradient>

            <linearGradient id="lid-gold" x1="65" y1="36" x2="195" y2="86" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffe196" />
              <stop offset="55%" stopColor="#ffc857" />
              <stop offset="100%" stopColor="#d89722" />
            </linearGradient>

            <linearGradient id="jar-fill-glow" x1="130" y1="92" x2="130" y2="302" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffc857" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#ffc857" stopOpacity="0.06" />
            </linearGradient>
          </defs>

          {/* Ground shadow ellipse */}
          <ellipse cx="130" cy="312" rx="84" ry="11" fill="#070b1e" opacity="0.52" />

          {/* Cartoon pressure/wiggle motion lines outside the glass when jam-packed (never actually breaks!) */}
          {pressureLevel !== 'calm' && isLidSealed && (
            <motion.g
              animate={{ opacity: [0, 0.85, 0], scale: [0.94, 1.04, 0.94] }}
              transition={{
                duration: pressureLevel === 'packed' ? 2.3 : 3.2,
                repeat: Infinity,
                repeatDelay: pressureLevel === 'packed' ? 0.9 : 1.4,
              }}
              style={{ transformOrigin: '130px 190px' }}
            >
              {/* Left comic stress marks */}
              <path d="M24 166L33 172" stroke="#ffc857" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M20 186L31 186" stroke="#fdf6e3" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M24 206L33 200" stroke="#ffc857" strokeWidth="2.4" strokeLinecap="round" />
              {/* Right comic stress marks */}
              <path d="M236 166L227 172" stroke="#ffc857" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M240 186L229 186" stroke="#fdf6e3" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M236 206L227 200" stroke="#ffc857" strokeWidth="2.4" strokeLinecap="round" />
              {/* Little playful comic sweat-drop near shoulder when packed */}
              {pressureLevel === 'packed' && (
                <path
                  d="M226 122C226 122 232 131 232 135C232 138.3 229.3 141 226 141C222.7 141 220 138.3 220 135C220 131 226 122 226 122Z"
                  fill="#a5d8ff"
                  stroke="#141b3c"
                  strokeWidth="1.8"
                />
              )}
            </motion.g>
          )}

          {/* Back glass wall */}
          <path
            d="M84 78H176V90C208 102 222 128 222 162V260C222 290 198 308 168 308H92C62 308 38 290 38 260V162C38 128 52 102 84 90V78Z"
            fill="url(#glass-body-fill)"
            stroke="#fdf6e3"
            strokeOpacity="0.65"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />

          {/* Folded paper notes stacking one by one from the bottom all the way to the top neck */}
          <g clipPath="url(#jar-interior-clip)">
            {/* Subtle warm golden aura rising smoothly with the pile height */}
            {fillRatio > 0 && (
              <motion.rect
                x="40"
                width="180"
                rx="16"
                fill="url(#jar-fill-glow)"
                initial={false}
                animate={{
                  y: 302 - fillRatio * 212,
                  height: fillRatio * 212 + 12,
                }}
                transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              />
            )}

            {positionedNotes.map(({ note, x, y, angle, isNewest }, index) => {
              const colors = PAPER_FILLS[note.paperTint] || PAPER_FILLS.cream;
              return (
                <motion.g
                  key={note.id}
                  initial={
                    isNewest
                      ? { y: -110, opacity: 0, scale: 0.85 }
                      : { y: -18, opacity: 0, scale: 0.9 }
                  }
                  animate={
                    pressureLevel === 'packed' && isLidSealed
                      ? {
                          y: [0, index % 2 === 0 ? -3 : 2, 0],
                          opacity: 1,
                          scale: 1,
                        }
                      : { y: 0, opacity: 1, scale: 1 }
                  }
                  transition={
                    pressureLevel === 'packed' && isLidSealed
                      ? {
                          duration: 2.3,
                          repeat: Infinity,
                          repeatDelay: 0.9,
                          delay: (index % 4) * 0.08,
                        }
                      : {
                          type: 'spring',
                          stiffness: 200,
                          damping: 17,
                          delay: isNewest ? 0 : Math.min(index * 0.03, 0.3),
                        }
                  }
                >
                  <g transform={`translate(${x}, ${y}) rotate(${angle})`}>
                    <rect
                      x="-31"
                      y="-15"
                      width="62"
                      height="32"
                      rx="5"
                      fill="#141b3c"
                      opacity="0.18"
                      transform="translate(1.5, 3)"
                    />
                    <rect
                      x="-32"
                      y="-17"
                      width="64"
                      height="34"
                      rx="5"
                      fill={colors.body}
                      stroke="#2a3052"
                      strokeWidth="1.7"
                    />
                    <path
                      d="M-31 -15L0 2L31 -15"
                      fill={colors.fold}
                      stroke="#2a3052"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                    <line
                      x1="-25"
                      y1="9"
                      x2="25"
                      y2="9"
                      stroke={colors.shadow}
                      strokeWidth="1.3"
                      strokeLinecap="round"
                    />
                    <circle
                      cx="0"
                      cy="2"
                      r="3.8"
                      fill="#ffc857"
                      stroke="#2a3052"
                      strokeWidth="1.2"
                    />
                    {/* Tiny brass paperclip peeking off the edge if a photo is clipped! */}
                    {note.hasPhoto && (
                      <path
                        d="M19 -20V-10C19 -8 22.5 -8 22.5 -10V-18"
                        stroke="#ffc857"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                      />
                    )}
                  </g>
                </motion.g>
              );
            })}

            {visibleNotes.length > 0 && (
              <>
                <circle cx="88" cy="148" r="2.2" fill="#ffe49e" opacity="0.65" />
                <circle cx="176" cy="176" r="1.8" fill="#ffe49e" opacity="0.55" />
                <circle cx="132" cy="132" r="2.4" fill="#ffc857" opacity="0.55" />
              </>
            )}
          </g>

          {/* Front curved glass reflections */}
          <path
            d="M57 148C54 176 54 226 58 262"
            stroke="#ffffff"
            strokeWidth="5.5"
            strokeLinecap="round"
            opacity="0.34"
          />
          <path
            d="M66 130C64 136 62 142 61 148"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.48"
          />
          <path
            d="M204 168C206 196 205 232 200 258"
            stroke="#fdf6e3"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.22"
          />
          <path
            d="M78 295C108 301 152 301 182 295"
            stroke="#fdf6e3"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.3"
          />

          {/* Glass neck collar lip */}
          <rect
            x="76"
            y="72"
            width="108"
            height="14"
            rx="7"
            fill="#fdf6e3"
            fillOpacity="0.22"
            stroke="#fdf6e3"
            strokeOpacity="0.72"
            strokeWidth="2.8"
          />

          {/* Locked golden ribbon & charm around jar neck (Step 6) */}
          {lidState === 'locked' && (
            <motion.g
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            >
              <rect
                x="78"
                y="84"
                width="104"
                height="9"
                rx="4.5"
                fill="#ffc857"
                stroke="#141b3c"
                strokeWidth="2"
              />
              <circle
                cx="130"
                cy="104"
                r="13"
                fill="#ffc857"
                stroke="#141b3c"
                strokeWidth="2.2"
              />
              <path
                d="M126 102V99.5C126 97.4 127.8 95.8 130 95.8C132.2 95.8 134 97.4 134 99.5V102"
                stroke="#141b3c"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <rect x="124" y="102" width="12" height="8.5" rx="2" fill="#141b3c" />
              <circle cx="130" cy="106" r="1.3" fill="#ffc857" />
            </motion.g>
          )}

          {/* Animated cartoon brass-and-wood lid */}
          <motion.g
            initial={false}
            animate={getLidAnimate()}
            transition={
              isLidSealed && pressureLevel !== 'calm' && !isShaking
                ? {
                    duration: pressureLevel === 'packed' ? 2.3 : 3.2,
                    repeat: Infinity,
                    repeatDelay: pressureLevel === 'packed' ? 0.9 : 1.4,
                    ease: 'easeInOut',
                  }
                : {
                    duration: 0.65,
                    ease: [0.22, 1, 0.36, 1],
                  }
            }
            style={{ transformOrigin: '180px 72px' }}
          >
            <path
              d="M89 72H171L167 82H93L89 72Z"
              fill="#b97b43"
              stroke="#141b3c"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <rect
              x="71"
              y="50"
              width="118"
              height="24"
              rx="10"
              fill="url(#lid-gold)"
              stroke="#141b3c"
              strokeWidth="2.8"
            />
            <path
              d="M84 57.5H136"
              stroke="#fff7dc"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.72"
            />
            <rect
              x="110"
              y="34"
              width="40"
              height="18"
              rx="9"
              fill="url(#lid-gold)"
              stroke="#141b3c"
              strokeWidth="2.8"
            />
            <path
              d="M119 41H133"
              stroke="#fff7dc"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.75"
            />
          </motion.g>
        </svg>
      </motion.div>
    </div>
  );
};
