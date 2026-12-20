import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { MemoryJarIllustration } from './MemoryJarIllustration';
import { FriendAvatar } from './FriendAvatar';
import { JarMember, MemoryNote, PaperTint } from '../types/jar';
import { soundEngine } from '../lib/sound';

type CeremonyStep = 'shake' | 'lift' | 'float_out' | 'unfold' | 'guess' | 'reveal';

const TINT_BG: Record<PaperTint, string> = {
  cream: '#fdf6e3',
  warm: '#faefd2',
  honey: '#f8e8be',
  blush: '#fbeee6',
};

interface RevealCeremonyViewProps {
  notes: MemoryNote[];
  members: JarMember[];
  currentNote: MemoryNote;
  currentUserId: string;
  noteNumber: number;
  totalNotes: number;
  correctCount: number;
  onLoadPhotoClip: (note: MemoryNote) => Promise<{ dataUrl: string; caption: string } | null>;
  onSubmitGuess: (note: MemoryNote, guessedAuthorId: string) => Promise<boolean>;
  onNextNote: () => void;
  onFinishCeremony: () => void;
}

export const RevealCeremonyView: React.FC<RevealCeremonyViewProps> = ({
  notes,
  members,
  currentNote,
  currentUserId,
  noteNumber,
  totalNotes,
  correctCount,
  onLoadPhotoClip,
  onSubmitGuess,
  onNextNote,
  onFinishCeremony,
}) => {
  const [step, setStep] = useState<CeremonyStep>('shake');
  const [selectedGuess, setSelectedGuess] = useState<string | null>(null);
  const [wasCorrect, setWasCorrect] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);
  const [guessError, setGuessError] = useState<string | null>(null);
  const [clipPhoto, setClipPhoto] = useState<{ dataUrl: string; caption: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Build deduplicated list of possible writers (all allowed members + note authors)
  const candidates = members.filter(
    (member, index) =>
      member.status === 'allowed' &&
      member.userUid !== currentUserId &&
      members.findIndex((other) => other.userUid === member.userUid) === index,
  );

  const findSeed = (name: string): number => {
    const found = members.find(
      (m) => m.displayName.toLowerCase() === name.toLowerCase(),
    );
    if (found) return found.avatarSeed;
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 12;
    return Math.abs(hash);
  };

  // Load clipped photo if attached to this note
  useEffect(() => {
    let active = true;
    setClipPhoto(null);
    setPhotoError(null);
    if (currentNote.photoDataUrl) {
      setClipPhoto({
        dataUrl: currentNote.photoDataUrl,
        caption: currentNote.photoCaption || '',
      });
    } else if (currentNote.hasPhoto) {
      onLoadPhotoClip(currentNote)
        .then((res) => {
          if (active && res) setClipPhoto(res);
        })
        .catch((reason: unknown) => {
          if (active) {
            setPhotoError(
              reason instanceof Error ? reason.message : 'Could not load this photo.',
            );
          }
        });
    }
    return () => {
      active = false;
    };
  }, [currentNote.id, currentNote.hasPhoto, currentNote.photoDataUrl, currentNote.photoCaption, onLoadPhotoClip]);

  // Step 7 choreography: One movement at a time — shake -> lift lid -> float out -> unfold -> guess
  useEffect(() => {
    setStep('shake');
    setSelectedGuess(null);
    setWasCorrect(false);
    setSubmitting(false);

    soundEngine.playJarShake();

    const t1 = window.setTimeout(() => {
      setStep('lift');
      soundEngine.playLidPop(true);
    }, 800);

    const t2 = window.setTimeout(() => {
      setStep('float_out');
      soundEngine.playPaperFold();
    }, 1500);

    const t3 = window.setTimeout(() => {
      setStep('unfold');
      soundEngine.playPaperFold();
    }, 2250);

    const t4 = window.setTimeout(() => {
      setStep('guess');
    }, 2950);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [currentNote.id]);

  const handleGuessTap = async (candidate: JarMember) => {
    if (submitting || step !== 'guess') return;
    setSubmitting(true);
    setGuessError(null);
    setSelectedGuess(candidate.displayName);
    try {
      const correct = await onSubmitGuess(currentNote, candidate.userUid);
      setWasCorrect(correct);
      setStep('reveal');
      soundEngine.playReveal(correct);
    } catch (reason) {
      setGuessError(
        reason instanceof Error ? reason.message : 'Could not save your guess.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const remainingNotesInJar = notes.filter(
    (n) => !n.revealed && (step === 'shake' || step === 'lift' ? true : n.id !== currentNote.id),
  );

  const isLastNote = noteNumber >= totalNotes;
  const paperBg = TINT_BG[currentNote.paperTint] || '#fdf6e3';

  return (
    <section className="w-full max-w-lg mx-auto px-5 pt-2 pb-16 flex flex-col items-center text-center">
      {/* Quiet progress line — clean text, no pill badge */}
      <p className="text-xs text-[#fdf6e3]/70 tracking-wide tabular-nums mb-4">
        Memory {noteNumber} of {totalNotes}
        {noteNumber > 1 || step === 'reveal'
          ? ` · ${correctCount} guessed right`
          : ''}
      </p>

      <AnimatePresence mode="wait">
        {(step === 'shake' || step === 'lift' || step === 'float_out') && (
          <motion.div
            key="jar-open-stage"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.94 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full flex flex-col items-center pt-16"
          >
            {/* Floating folded packet rising out of the jar */}
            {step === 'float_out' && (
              <motion.div
                initial={{ y: 135, scale: 0.45, rotate: -14, opacity: 0 }}
                animate={{ y: -22, scale: 1.05, rotate: 6, opacity: 1 }}
                transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
                className="absolute top-6 left-1/2 -translate-x-1/2 z-20 w-[108px] h-[70px] rounded-xl border-2 border-[#1e2442] shadow-2xl flex items-center justify-center overflow-hidden"
                style={{ backgroundColor: paperBg }}
              >
                <svg viewBox="0 0 108 70" className="w-full h-full" aria-hidden="true">
                  <path
                    d="M2 4L54 38L106 4"
                    fill="#efe1bd"
                    stroke="#1e2442"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                </svg>
                <div className="absolute w-5 h-5 rounded-full bg-[#ffc857] border-2 border-[#141b3c]" />
              </motion.div>
            )}

            {/* Golden sparkle dots when lid pops */}
            {(step === 'lift' || step === 'float_out') && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 pointer-events-none">
                {[-38, -12, 18, 42].map((dx, i) => (
                  <motion.span
                    key={dx}
                    initial={{ x: dx * 0.3, y: 30, opacity: 0, scale: 0.4 }}
                    animate={{ x: dx, y: -26 - i * 6, opacity: [0, 1, 0], scale: [0.5, 1.15, 0.4] }}
                    transition={{ duration: 0.9, delay: i * 0.08 }}
                    className="absolute w-2.5 h-2.5 rounded-full bg-[#ffc857]"
                  />
                ))}
              </div>
            )}

            <MemoryJarIllustration
              notes={remainingNotesInJar}
              lidState={step === 'shake' ? 'closed' : 'open'}
              isShaking={step === 'shake'}
              glowIntensity="bright"
              compact
            />

            <p className="mt-4 font-serif text-xl text-[#ffc857]">
              {step === 'shake'
                ? 'Shaking the jar…'
                : step === 'lift'
                  ? 'Lifting the lid…'
                  : 'A secret memory floats out…'}
            </p>
          </motion.div>
        )}

        {(step === 'unfold' || step === 'guess' || step === 'reveal') && (
          <motion.div
            key="note-flip-stage"
            initial={{ opacity: 0, scaleY: 0.35, scaleX: 0.65, rotate: -4 }}
            animate={{ opacity: 1, scaleY: 1, scaleX: 1, rotate: 0 }}
            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'top center' }}
            className="w-full flex flex-col items-center"
          >
            {/* 3D Flippable Cream Memory Note */}
            <div className="w-full perspective-1200">
              <motion.div
                initial={false}
                animate={{ rotateY: step === 'reveal' ? 180 : 0 }}
                transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                className="relative w-full min-h-[260px] preserve-3d"
              >
                {/* FRONT SIDE (Step 8: Guess — NO writer name shown) */}
                <div
                  className="lined-paper backface-hidden rounded-2xl p-6 sm:p-8 text-left text-[#1e2442] w-full min-h-[260px] flex flex-col justify-between"
                  style={{ backgroundColor: paperBg }}
                >
                  <div className="pl-6">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-xs font-medium text-[#4c5372]">
                        About {currentNote.aboutName}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#b87b0f]">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <circle cx="10.5" cy="10.5" r="7" stroke="currentColor" strokeWidth="2.4" />
                          <path d="M16 16L21 21" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
                        </svg>
                        Written by ???
                      </span>
                    </div>

                    <p className="text-[17px] sm:text-[18px] leading-[32px] text-[#1e2442] font-normal whitespace-pre-wrap">
                      “{currentNote.content}”
                    </p>

                    {/* Clipped Polaroid photo if attached */}
                    {clipPhoto && (
                      <div className="mt-4 inline-block relative bg-white p-2 pb-3 rounded-xl border border-[#1e2442]/18 shadow-md rotate-[-1.5deg]">
                        <svg
                          width="18"
                          height="24"
                          viewBox="0 0 20 28"
                          fill="none"
                          className="absolute -top-3 left-3 pointer-events-none"
                          aria-hidden="true"
                        >
                          <path
                            d="M6 19V7C6 4.2 8.2 2 11 2C13.8 2 16 4.2 16 7V21C16 24.3 13.3 27 10 27C6.7 27 4 24.3 4 21V10"
                            stroke="#c98a18"
                            strokeWidth="2.4"
                            strokeLinecap="round"
                          />
                        </svg>
                        <img
                          src={clipPhoto.dataUrl}
                          alt={clipPhoto.caption || 'Clipped memory photo'}
                          className="max-h-40 rounded-lg object-cover"
                        />
                        {clipPhoto.caption && (
                          <p className="mt-1.5 text-xs text-[#4c5372] text-center max-w-[200px] truncate">
                            {clipPhoto.caption}
                          </p>
                        )}
                      </div>
                    )}
                    {photoError && (
                      <p className="mt-3 text-xs text-red-700" role="alert">
                        {photoError}
                      </p>
                    )}
                  </div>

                  <div className="pl-6 pt-5 flex items-center justify-between text-xs text-[#4c5372]/75">
                    <span>
                      {currentNote.visibility === 'recipient'
                        ? `Meant especially for ${currentNote.aboutName}`
                        : currentNote.visibility === 'anonymous'
                          ? 'Sealed secret note'
                          : 'Shared with everyone'}
                    </span>
                    <span>December memory</span>
                  </div>
                </div>

                <div
                  className="paper-surface backface-hidden rotate-y-180 absolute inset-0 rounded-2xl p-6 sm:p-8 text-center text-[#1e2442] flex flex-col items-center justify-center"
                  style={{ backgroundColor: paperBg }}
                >
                  <motion.div
                    initial={{ scale: 0.85 }}
                    animate={{ scale: step === 'reveal' ? 1 : 0.85 }}
                    transition={{ delay: 0.35, type: 'spring', stiffness: 280, damping: 16 }}
                    className="flex flex-col items-center"
                  >
                    <FriendAvatar
                      seed={findSeed(currentNote.authorName)}
                      name={currentNote.authorName}
                      size={74}
                      holdingNote
                      className="mb-3"
                    />
                    <p className="text-xs font-medium text-[#4c5372] tracking-wide">
                      Written by
                    </p>
                    <h3 className="font-serif text-3xl sm:text-4xl font-bold text-[#141b3c] mt-0.5">
                      {currentNote.authorName}
                    </h3>

                    <p className="mt-3 text-sm font-medium text-[#1e2442]">
                      {wasCorrect
                        ? 'Spot on! You guessed it right.'
                        : `Surprise! You guessed ${selectedGuess}.`}
                    </p>

                    <p className="mt-3 text-sm text-[#4c5372] max-w-xs max-h-[30vh] overflow-y-auto whitespace-pre-wrap break-words italic">
                      “{currentNote.content}”
                    </p>
                  </motion.div>
                </div>
              </motion.div>
            </div>

            {step === 'guess' && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4 }}
                className="w-full mt-8"
              >
                <h3 className="font-serif text-2xl font-semibold text-[#fdf6e3] mb-4">
                  Who wrote this note?
                </h3>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  {candidates.map((candidate) => (
                    <motion.button
                      key={candidate.userUid}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      disabled={submitting}
                      onClick={() => void handleGuessTap(candidate)}
                      className="btn-paper min-h-[50px] pl-2.5 pr-5 py-2 rounded-2xl inline-flex items-center gap-2.5 text-sm sm:text-base font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <FriendAvatar
                        seed={candidate.avatarSeed}
                        name={candidate.displayName}
                        size={34}
                      />
                      <span>{candidate.displayName}</span>
                    </motion.button>
                  ))}
                </div>
                {guessError && (
                  <p className="mt-3 text-sm text-red-300" role="alert">
                    {guessError}
                  </p>
                )}
              </motion.div>
            )}

            {step === 'reveal' && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4, duration: 0.45 }}
                className="mt-8 flex flex-col items-center gap-3"
              >
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    soundEngine.playTap();
                    if (isLastNote) {
                      onFinishCeremony();
                    } else {
                      onNextNote();
                    }
                  }}
                  className="btn-gold min-h-[52px] px-9 py-3.5 rounded-2xl text-base font-semibold cursor-pointer whitespace-nowrap"
                >
                  {isLastNote ? 'See our New Year’s finale' : 'Pull the next note'}
                </motion.button>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
