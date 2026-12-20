import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MemoryJarIllustration } from './MemoryJarIllustration';
import { MemoryNote, PaperTint, SealingDraft } from '../types/jar';
import { soundEngine } from '../lib/sound';

type SealStage =
  | 'lid_open'
  | 'fold_half'
  | 'fold_small'
  | 'spin_drop'
  | 'bounce_close';

const TINT_HEX: Record<PaperTint, string> = {
  cream: '#fdf6e3',
  warm: '#faefd2',
  honey: '#f8e8be',
  blush: '#fbeee6',
};

interface FoldingSealAnimationProps {
  draft: SealingDraft;
  existingNotes: MemoryNote[];
  pendingNote: MemoryNote | null;
  onComplete: () => void;
}

export const FoldingSealAnimation: React.FC<FoldingSealAnimationProps> = ({
  draft,
  existingNotes,
  pendingNote,
  onComplete,
}) => {
  const [stage, setStage] = useState<SealStage>('lid_open');
  const [bounceKey, setBounceKey] = useState(0);

  const onCompleteRef = React.useRef(onComplete);
  onCompleteRef.current = onComplete;

  const baseCountRef = React.useRef(
    existingNotes.filter((n) => n.id !== pendingNote?.id).length,
  );
  const [displayCount, setDisplayCount] = useState(baseCountRef.current);

  // One movement at a time animation
  useEffect(() => {
    soundEngine.playLidPop(true);

    const t1 = window.setTimeout(() => {
      setStage('fold_half');
      soundEngine.playPaperFold();
    }, 750);

    const t2 = window.setTimeout(() => {
      setStage('fold_small');
      soundEngine.playPaperFold();
    }, 1600);

    const t3 = window.setTimeout(() => {
      setStage('spin_drop');
    }, 2400);

    const t4 = window.setTimeout(() => {
      setStage('bounce_close');
      setBounceKey((k) => k + 1);
      setDisplayCount(baseCountRef.current + 1);
      soundEngine.playJarClink();
      window.setTimeout(() => soundEngine.playLidPop(false), 320);
    }, 3300);

    const t5 = window.setTimeout(() => {
      onCompleteRef.current();
    }, 4350);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.clearTimeout(t5);
    };
  }, []);

  const baseNotes = existingNotes.filter((n) => n.id !== pendingNote?.id);
  const notesToRender =
    stage === 'bounce_close' && pendingNote
      ? [...baseNotes, pendingNote]
      : baseNotes;

  const lidState = stage === 'bounce_close' ? 'closed' : 'open';
  const paperColor = TINT_HEX[draft.paperTint] || '#fdf6e3';

  const caption =
    stage === 'lid_open'
      ? 'Opening the jar…'
      : stage === 'fold_half'
        ? 'Folding your memory in half…'
        : stage === 'fold_small'
          ? 'Tucking it neat and sealing with gold…'
          : stage === 'spin_drop'
            ? 'Dropping inside…'
            : 'Safe until New Year’s Eve!';

  return (
    <section className="w-full max-w-lg mx-auto px-5 pt-2 pb-16 flex flex-col items-center text-center">
      {/* Stage container with note floating right above the open jar mouth */}
      <div className="relative w-full flex flex-col items-center pt-40 sm:pt-44">
        {/* Animated folding paper note above the jar */}
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 perspective-1200 pointer-events-none">
          <AnimatePresence>
            {stage !== 'bounce_close' && (
              <motion.div
                key="folding-note"
                initial={{ y: 0, rotate: -2, scale: 1, opacity: 1 }}
                animate={
                  stage === 'lid_open'
                    ? { y: 0, rotate: -1.5, scale: 1, opacity: 1 }
                    : stage === 'fold_half'
                      ? { y: 16, rotate: 0, scale: 0.92, opacity: 1 }
                      : stage === 'fold_small'
                        ? { y: 24, rotate: -4, scale: 0.72, opacity: 1 }
                        : {
                            y: [20, -10, 195],
                            rotate: [-4, 18, 395],
                            scale: [0.72, 0.75, 0.32],
                            opacity: [1, 1, 0],
                          }
                }
                transition={
                  stage === 'spin_drop'
                    ? { duration: 0.85, times: [0, 0.22, 1], ease: [0.36, 0, 0.66, 1] }
                    : { duration: 0.65, ease: [0.22, 1, 0.36, 1] }
                }
                className="relative flex items-center justify-center"
              >
                {/* Stage 1 & 2: Full note folding in half vertically */}
                {(stage === 'lid_open' || stage === 'fold_half') && (
                  <div className="relative w-[228px] h-[138px] preserve-3d">
                    {/* Bottom stationary half */}
                    <div
                      className="absolute inset-x-0 bottom-0 h-1/2 rounded-b-xl border-2 border-t-0 border-[#1e2442] overflow-hidden px-4 py-2 text-left text-[11px] text-[#1e2442]/75 flex items-center justify-between gap-2"
                      style={{ backgroundColor: paperColor }}
                    >
                      <div className="line-clamp-2 leading-relaxed flex-1">{draft.content}</div>
                      {draft.photoDataUrl && (
                        <img
                          src={draft.photoDataUrl}
                          alt="Clipped memory snapshot"
                          className="w-10 h-10 rounded-md object-cover border border-[#1e2442]/20 shrink-0 rotate-2"
                        />
                      )}
                    </div>

                    {/* Top folding flap hinges smoothly downward */}
                    <motion.div
                      initial={{ rotateX: 0 }}
                      animate={{ rotateX: stage === 'fold_half' ? -175 : 0 }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        transformOrigin: '50% 100%',
                        backgroundColor: paperColor,
                      }}
                      className="absolute inset-x-0 top-0 h-1/2 rounded-t-xl border-2 border-[#1e2442] px-4 py-2 text-left text-[11px] text-[#1e2442] shadow-md preserve-3d"
                    >
                      <div className="backface-hidden font-serif font-semibold text-xs text-[#1e2442]/85 flex items-center justify-between">
                        <span>For {draft.aboutName}</span>
                        {draft.photoDataUrl && (
                          <span className="text-[10px] font-sans font-medium text-[#b87b0f]">
                            1 photo clipped
                          </span>
                        )}
                      </div>
                      {/* Back of folded flap */}
                      <div
                        className="absolute inset-0 rounded-t-xl backface-hidden flex items-center justify-center"
                        style={{
                          transform: 'rotateX(180deg)',
                          backgroundColor: '#efe1bd',
                        }}
                      >
                        <div className="w-3/4 h-[1.5px] bg-[#1e2442]/15 rounded-full" />
                      </div>
                    </motion.div>
                  </div>
                )}

                {/* Stage 3 & 4: Compact origami square/envelope packet with gold wax seal */}
                {(stage === 'fold_small' || stage === 'spin_drop') && (
                  <motion.div
                    initial={{ scaleX: 1.55, scaleY: 0.85 }}
                    animate={{ scaleX: 1, scaleY: 1 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 16 }}
                    className="relative w-[112px] h-[74px] rounded-xl border-2 border-[#1e2442] shadow-xl flex items-center justify-center overflow-visible"
                    style={{ backgroundColor: paperColor }}
                  >
                    {draft.photoDataUrl && (
                      <svg
                        width="18"
                        height="26"
                        viewBox="0 0 20 28"
                        fill="none"
                        className="absolute -top-3 right-3 pointer-events-none"
                        aria-hidden="true"
                      >
                        <path
                          d="M6 19V7C6 4.2 8.2 2 11 2C13.8 2 16 4.2 16 7V21C16 24.3 13.3 27 10 27C6.7 27 4 24.3 4 21V10"
                          stroke="#ffc857"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                        />
                      </svg>
                    )}
                    <svg viewBox="0 0 112 74" className="w-full h-full rounded-xl overflow-hidden" aria-hidden="true">
                      <path
                        d="M2 4L56 42L110 4"
                        fill="#efe1bd"
                        stroke="#1e2442"
                        strokeWidth="2.2"
                        strokeLinejoin="round"
                      />
                      <line
                        x1="14"
                        y1="56"
                        x2="98"
                        y2="56"
                        stroke="#c9b486"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                    {/* Gold wax seal pops onto the fold */}
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ delay: 0.16, type: 'spring', stiffness: 360, damping: 14 }}
                      className="absolute w-6 h-6 rounded-full bg-[#ffc857] border-2 border-[#141b3c] shadow-sm"
                    />
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Glowing glass jar receiving the note */}
        <MemoryJarIllustration
          notes={notesToRender}
          lidState={lidState}
          bounceKey={bounceKey}
          glowIntensity={stage === 'bounce_close' ? 'bright' : 'soft'}
          includeRevealedNotes
        />
      </div>

      {/* Live count ticking up cleanly on bounce_close */}
      <motion.p
        key={`seal-count-${displayCount}`}
        initial={{ scale: 1.15, opacity: 0.7 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.35 }}
        className="mt-3 font-serif text-2xl font-semibold text-[#fdf6e3] tabular-nums"
      >
        {displayCount} {displayCount === 1 ? 'memory' : 'memories'} sealed
      </motion.p>
      <p className="mt-1.5 text-sm text-[#ffc857]/90 min-h-[22px]">{caption}</p>
    </section>
  );
};
