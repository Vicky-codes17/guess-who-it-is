import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Paperclip, X } from 'lucide-react';
import { MemoryJarIllustration } from './MemoryJarIllustration';
import { FriendAvatar } from './FriendAvatar';
import { JarMember, MemoryNote, PaperTint } from '../types/jar';
import { soundEngine } from '../lib/sound';

const TINT_BG: Record<PaperTint, string> = {
  cream: '#fdf6e3',
  warm: '#faefd2',
  honey: '#f8e8be',
  blush: '#fbeee6',
};

const CONFETTI_STARS = [
  { left: '8%', delay: 0, duration: 5.5, size: 10 },
  { left: '19%', delay: 0.8, duration: 6.2, size: 8 },
  { left: '31%', delay: 0.3, duration: 5.8, size: 12 },
  { left: '46%', delay: 1.1, duration: 6.4, size: 9 },
  { left: '61%', delay: 0.5, duration: 5.4, size: 11 },
  { left: '74%', delay: 1.3, duration: 6.1, size: 8 },
  { left: '86%', delay: 0.2, duration: 5.9, size: 10 },
  { left: '93%', delay: 0.9, duration: 6.5, size: 9 },
];

interface FinaleViewProps {
  notes: MemoryNote[];
  members: JarMember[];
  correctGuesses: number;
  isOwner: boolean;
  onLoadPhotoClip: (note: MemoryNote) => Promise<{ dataUrl: string; caption: string } | null>;
  onStartNewJar: () => void;
  onBackHome: () => void;
}

export const FinaleView: React.FC<FinaleViewProps> = ({
  notes,
  members,
  correctGuesses,
  isOwner,
  onLoadPhotoClip,
  onStartNewJar,
  onBackHome,
}) => {
  const [focusedNote, setFocusedNote] = useState<MemoryNote | null>(null);
  const [focusedPhoto, setFocusedPhoto] = useState<{ dataUrl: string; caption: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    soundEngine.playReveal(true);
  }, []);

  useEffect(() => {
    let active = true;
    setFocusedPhoto(null);
    setPhotoError(null);
    if (!focusedNote) return;
    if (focusedNote.photoDataUrl) {
      setFocusedPhoto({
        dataUrl: focusedNote.photoDataUrl,
        caption: focusedNote.photoCaption || '',
      });
    } else if (focusedNote.hasPhoto) {
      onLoadPhotoClip(focusedNote)
        .then((res) => {
          if (active && res) setFocusedPhoto(res);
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
  }, [focusedNote, onLoadPhotoClip]);

  const findSeed = (name: string): number => {
    const found = members.find(
      (m) => m.displayName.toLowerCase() === name.toLowerCase(),
    );
    if (found) return found.avatarSeed;
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 12;
    return Math.abs(hash);
  };

  // Split notes of the empty jar on wide screens
  const leftNotes = notes.filter((_, i) => i % 2 === 0);
  const rightNotes = notes.filter((_, i) => i % 2 === 1);

  const renderOpenNoteCard = (note: MemoryNote, idx: number) => {
    const tilt = idx % 2 === 0 ? -2.2 : 2.1;
    const bg = TINT_BG[note.paperTint] || '#fdf6e3';
    return (
      <motion.button
        key={note.id}
        type="button"
        initial={{ opacity: 0, y: 18, rotate: tilt * 1.5 }}
        animate={{ opacity: 1, y: 0, rotate: tilt }}
        whileHover={{ y: -4, rotate: 0, scale: 1.02 }}
        transition={{ duration: 0.55, delay: Math.min(idx * 0.08, 0.5), ease: [0.16, 1, 0.3, 1] }}
        onClick={() => {
          soundEngine.playPaperFold();
          setFocusedNote(note);
        }}
        className="lined-paper w-full rounded-2xl p-5 text-left text-[#1e2442] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffc857]"
        style={{ backgroundColor: bg }}
      >
        <div className="pl-5">
          <p className="text-sm leading-relaxed text-[#1e2442] line-clamp-3">
            “{note.content}”
          </p>
          <div className="mt-3.5 flex items-center justify-between gap-2 text-xs text-[#4c5372]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#141b3c] truncate">
              <FriendAvatar seed={findSeed(note.authorName)} name={note.authorName} size={22} />
              {note.authorName}
              {(note.hasPhoto || note.photoDataUrl) && (
                <Paperclip className="w-3.5 h-3.5 text-[#b87b0f] shrink-0" aria-label="Has clipped photo" />
              )}
            </span>
            <span className="shrink-0 text-[#4c5372]/80">
              {note.wasCorrect ? 'Guessed right' : `About ${note.aboutName}`}
            </span>
          </div>
        </div>
      </motion.button>
    );
  };

  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.6 }}
      className="relative w-full max-w-5xl mx-auto px-5 pt-4 pb-20 flex flex-col items-center text-center overflow-hidden"
    >
      {/* Gentle drifting warm-gold paper confetti stars */}
      <div className="absolute inset-x-0 top-0 h-80 pointer-events-none overflow-hidden" aria-hidden="true">
        {CONFETTI_STARS.map((star, idx) => (
          <motion.svg
            key={idx}
            width={star.size}
            height={star.size}
            viewBox="0 0 16 16"
            fill="#ffc857"
            initial={{ y: -20, opacity: 0, rotate: 0 }}
            animate={{ y: 260, opacity: [0, 0.85, 0.7, 0], rotate: 220 }}
            transition={{
              duration: star.duration,
              delay: star.delay,
              repeat: Infinity,
              ease: 'linear',
            }}
            style={{ position: 'absolute', left: star.left }}
          >
            <path d="M8 0L9.9 6.1L16 8L9.9 9.9L8 16L6.1 9.9L0 8L6.1 6.1L8 0Z" />
          </motion.svg>
        ))}
      </div>

      {/* Step 10 Headline & Score */}
      <motion.div
        initial={{ y: 14, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 mb-8"
      >
        <h2 className="font-serif text-4xl sm:text-5xl md:text-6xl font-bold text-[#ffc857] tracking-tight">
          Happy New Year
        </h2>
        <p className="mt-3 text-base sm:text-lg text-[#fdf6e3]/90 tabular-nums">
          You guessed <strong className="font-semibold text-[#ffc857]">{correctGuesses}</strong> of{' '}
          <strong className="font-semibold text-[#fdf6e3]">{notes.length}</strong>{' '}
          {notes.length === 1 ? 'memory' : 'memories'} right.
        </p>
      </motion.div>

      {/* All notes resting open around the empty glowing glass jar */}
      <div className="relative z-10 w-full grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] items-center gap-6 lg:gap-8">
        <div className="hidden lg:flex flex-col gap-5">
          {leftNotes.map((note, idx) => renderOpenNoteCard(note, idx))}
        </div>

        <div className="flex flex-col items-center justify-center py-2">
          <MemoryJarIllustration
            notes={[]}
            lidState="aside"
            emptyJar
            glowIntensity="soft"
            compact
          />
          <p className="mt-2 text-xs text-[#fdf6e3]/60">
            Every secret note is open
          </p>
        </div>

        <div className="hidden lg:flex flex-col gap-5">
          {rightNotes.map((note, idx) => renderOpenNoteCard(note, idx + 1))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:hidden w-full max-w-xl mx-auto">
          {notes.map((note, idx) => renderOpenNoteCard(note, idx))}
        </div>
      </div>

      {/* Finale Actions */}
      <div className="relative z-10 mt-12 flex flex-col sm:flex-row items-center gap-4">
        {isOwner && (
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              soundEngine.playTap();
              onStartNewJar();
            }}
            className="btn-gold min-h-[52px] px-9 py-3.5 rounded-2xl text-base font-semibold cursor-pointer whitespace-nowrap"
          >
            Start next year’s jar
          </motion.button>
        )}
        <button
          type="button"
          onClick={() => {
            soundEngine.playTap();
            onBackHome();
          }}
          className={
            isOwner
              ? 'min-h-[44px] px-4 text-sm text-[#fdf6e3]/75 hover:text-[#ffc857] underline underline-offset-4 cursor-pointer whitespace-nowrap'
              : 'btn-gold min-h-[52px] px-9 py-3.5 rounded-2xl text-base font-semibold cursor-pointer whitespace-nowrap'
          }
        >
          Back to welcome
        </button>
      </div>

      {/* Tactile close-up sheet when tapping any resting note */}
      <AnimatePresence>
        {focusedNote && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setFocusedNote(null)}
            className="fixed inset-0 z-50 bg-[#0a0f26]/75 backdrop-blur-xs flex items-center justify-center p-5"
          >
            <motion.div
              initial={{ scale: 0.92, y: 14, rotate: -1.5 }}
              animate={{ scale: 1, y: 0, rotate: -0.6 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="lined-paper rounded-2xl max-w-md w-full p-7 text-left text-[#1e2442] relative max-h-[88vh] overflow-y-auto"
              style={{ backgroundColor: TINT_BG[focusedNote.paperTint] || '#fdf6e3' }}
            >
              <button
                type="button"
                aria-label="Close note"
                onClick={() => setFocusedNote(null)}
                className="absolute top-3.5 right-3.5 w-10 h-10 rounded-full flex items-center justify-center text-[#4c5372] hover:text-[#141b3c] hover:bg-[#141b3c]/8 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="pl-6">
                <p className="text-xs text-[#4c5372] mb-2">About {focusedNote.aboutName}</p>
                <p className="text-base sm:text-lg leading-[32px] text-[#1e2442] whitespace-pre-wrap">
                  “{focusedNote.content}”
                </p>

                {focusedPhoto && (
                  <div className="mt-4 inline-block relative bg-white p-2 pb-3 rounded-xl border border-[#1e2442]/18 shadow-md rotate-[-1.2deg]">
                    <img
                      src={focusedPhoto.dataUrl}
                      alt={focusedPhoto.caption || 'Clipped memory photo'}
                      className="max-h-48 rounded-lg object-cover"
                    />
                    {focusedPhoto.caption && (
                      <p className="mt-1.5 text-xs text-[#4c5372] text-center">
                        {focusedPhoto.caption}
                      </p>
                    )}
                  </div>
                )}
                {photoError && (
                  <p className="mt-3 text-xs text-red-700" role="alert">
                    {photoError}
                  </p>
                )}

                <div className="mt-6 pt-3 border-t border-[#1e2442]/12 flex items-center gap-3">
                  <FriendAvatar
                    seed={findSeed(focusedNote.authorName)}
                    name={focusedNote.authorName}
                    size={40}
                  />
                  <div>
                    <p className="font-serif text-lg font-bold text-[#141b3c]">
                      {focusedNote.authorName}
                    </p>
                    <p className="text-xs text-[#4c5372]">
                      {focusedNote.wasCorrect
                        ? 'Guessed right on New Year’s Eve'
                        : `Guessed as ${focusedNote.guessedName || 'someone else'}`}
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
};
