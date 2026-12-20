import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { MemoryJarIllustration } from './MemoryJarIllustration';
import { JarDoc, JarMember, MemoryNote } from '../types/jar';
import { soundEngine } from '../lib/sound';

interface JarStageViewProps {
  jar: JarDoc;
  notes: MemoryNote[];
  members: JarMember[];
  mode: 'collecting' | 'locked';
  isHost: boolean;
  bounceKey: number;
  onDropMemory: () => void;
  onOpenDoorList: () => void;
  onLockJar: () => void;
  onUnlockToCollect: () => void;
  onStartNewYearsEve: () => void;
  onViewFinale?: () => void;
}

function getCountdownToNYE(unlockDateStr: string) {
  if (!unlockDateStr) {
    return { days: 0, hours: 0, minutes: 0, isReady: true };
  }
  const target = new Date(`${unlockDateStr}T00:00:00Z`);
  const diff = Math.max(0, target.getTime() - Date.now());
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  return { days, hours, minutes, isReady: diff <= 0 };
}

export const JarStageView: React.FC<JarStageViewProps> = ({
  jar,
  notes,
  members,
  mode,
  isHost,
  bounceKey,
  onDropMemory,
  onOpenDoorList,
  onLockJar,
  onUnlockToCollect,
  onStartNewYearsEve,
  onViewFinale,
}) => {
  const [countdown, setCountdown] = useState(() => getCountdownToNYE(jar.unlockDate));
  const waitingCount = isHost
    ? members.filter((m) => m.status === 'waiting').length
    : 0;
  const sealedCount = notes.length;

  useEffect(() => {
    if (mode !== 'locked') return;
    const timer = window.setInterval(() => {
      setCountdown(getCountdownToNYE(jar.unlockDate));
    }, 30000);
    return () => window.clearInterval(timer);
  }, [mode, jar.unlockDate]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-lg mx-auto px-5 pt-4 pb-16 flex flex-col items-center text-center"
    >
      {/* Large glowing glass jar centerpiece */}
      <div className="my-2">
        <MemoryJarIllustration
          notes={notes}
          lidState={mode === 'locked' ? 'locked' : 'closed'}
          bounceKey={bounceKey}
          glowIntensity={sealedCount > 0 ? 'bright' : 'soft'}
          includeRevealedNotes
        />
      </div>

      {/* Count right below the jar — clean typography, no pills */}
      <motion.p
        key={`count-${sealedCount}`}
        initial={{ scale: 1.12, opacity: 0.7 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="mt-3 font-serif text-2xl sm:text-[1.75rem] font-semibold text-[#fdf6e3] tabular-nums"
      >
        {sealedCount === 0
          ? 'The jar is ready'
          : `${sealedCount} ${sealedCount === 1 ? 'memory' : 'memories'} sealed`}
      </motion.p>

      {mode === 'collecting' ? (
        <>
          <p className="mt-1.5 text-sm text-[#fdf6e3]/70 max-w-xs">
            {sealedCount === 0
              ? 'Write a favorite moment from this year and watch it fold inside.'
              : sealedCount >= 7
                ? 'Bursting with memories — the glass is holding strong!'
                : 'Every folded note stays tucked inside until midnight.'}
          </p>

          <div className="mt-7 flex flex-col items-center gap-4 w-full">
            {jar.phase !== 'ended' ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  soundEngine.playPaperFold();
                  onDropMemory();
                }}
                className="btn-gold min-h-[52px] px-9 py-3.5 rounded-2xl text-base font-semibold cursor-pointer whitespace-nowrap"
              >
                Drop a memory
              </motion.button>
            ) : (
              onViewFinale && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    soundEngine.playTap();
                    onViewFinale();
                  }}
                  className="btn-gold min-h-[52px] px-9 py-3.5 rounded-2xl text-base font-semibold cursor-pointer whitespace-nowrap"
                >
                  Open New Year’s Eve memories
                </motion.button>
              )
            )}

            {isHost && (
              <div className="mt-1 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-[#fdf6e3]/70">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    onOpenDoorList();
                  }}
                  className="min-h-[40px] px-2 hover:text-[#ffc857] underline decoration-[#fdf6e3]/25 underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {`Door list${waitingCount > 0 ? ` (${waitingCount} waiting)` : ''}`}
                </button>

                {sealedCount > 0 && jar.phase !== 'ended' && (
                  <>
                    <span aria-hidden="true" className="text-[#fdf6e3]/25">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playLidPop(false);
                        onLockJar();
                      }}
                      className="min-h-[40px] px-2 hover:text-[#ffc857] underline decoration-[#fdf6e3]/25 underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Lock for New Year’s Eve
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        /* Step 6: Locked state — lid stays shut with "Opens on New Year's Eve" */
        <>
          <div className="mt-3">
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#ffc857]">
              Opens on New Year’s Eve
            </h2>
            <p className="mt-2 text-sm text-[#fdf6e3]/75 tabular-nums">
              {countdown.isReady
                ? 'Midnight has arrived — ready to open together.'
                : `${countdown.days} days · ${countdown.hours} hrs · ${countdown.minutes} min to midnight`}
            </p>
          </div>

          <div className="mt-8 flex flex-col items-center gap-4">
            {isHost && sealedCount > 0 && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  soundEngine.playJarShake();
                  onStartNewYearsEve();
                }}
                className="btn-gold min-h-[52px] px-9 py-3.5 rounded-2xl text-base font-semibold cursor-pointer whitespace-nowrap"
              >
                Open the jar now
              </motion.button>
            )}

            {isHost && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playLidPop(true);
                  onUnlockToCollect();
                }}
                className="min-h-[40px] px-2 text-sm text-[#fdf6e3]/70 hover:text-[#ffc857] underline decoration-[#fdf6e3]/25 underline-offset-4 transition-colors cursor-pointer whitespace-nowrap"
              >
                Add another memory first
              </button>
            )}
          </div>
        </>
      )}
    </motion.section>
  );
};
