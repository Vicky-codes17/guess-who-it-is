import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, Paperclip, Plus, Search, X } from 'lucide-react';
import {
  JarMember,
  NoteVisibility,
  PaperTint,
  SCHEMA_LIMITS,
  SealingDraft,
} from '../types/jar';
import { FriendAvatar } from './FriendAvatar';
import { compressPhotoToDataUrl } from '../lib/photoClip';
import { soundEngine } from '../lib/sound';

interface WriteNoteViewProps {
  members: JarMember[];
  isHost: boolean;
  defaultAuthorName: string;
  defaultTint: PaperTint;
  onAddQuickFriend: (name: string) => void;
  onSealNote: (draft: SealingDraft) => void;
  onCancel: () => void;
}

const TINT_STYLES: Record<PaperTint, { bg: string; label: string; dot: string }> = {
  cream: { bg: '#fdf6e3', label: 'Cream', dot: '#fdf6e3' },
  warm: { bg: '#faefd2', label: 'Parchment', dot: '#f3dfab' },
  honey: { bg: '#f8e8be', label: 'Honey', dot: '#f0cf7b' },
  blush: { bg: '#fbeee6', label: 'Warm Rose', dot: '#f3d1be' },
};

const VISIBILITY_OPTIONS: { value: NoteVisibility; label: string }[] = [
  { value: 'everyone', label: 'Everyone at NYE' },
  { value: 'recipient', label: 'Only who it’s about' },
  { value: 'anonymous', label: 'Secret until flip' },
];

export const WriteNoteView: React.FC<WriteNoteViewProps> = ({
  members,
  isHost,
  defaultAuthorName,
  defaultTint,
  onAddQuickFriend,
  onSealNote,
  onCancel,
}) => {
  // Strictly list people who entered (are allowed inside) this jar
  const allowedMembers = members.filter((m) => m.status === 'allowed');
  const uniqueMembers: JarMember[] = [];
  const seenNames = new Set<string>();
  for (const m of allowedMembers) {
    const key = m.displayName.trim().toLowerCase();
    if (key && !seenNames.has(key)) {
      seenNames.add(key);
      uniqueMembers.push(m);
    }
  }

  const [content, setContent] = useState('');
  const [aboutName, setAboutName] = useState<string>(
    uniqueMembers[0]?.displayName || 'Everyone',
  );
  const [authorName, setAuthorName] = useState<string>(
    defaultAuthorName || uniqueMembers[0]?.displayName || 'Friend',
  );
  const [visibility, setVisibility] = useState<NoteVisibility>('everyone');
  const [paperTint, setPaperTint] = useState<PaperTint>(defaultTint);

  // Searchable "Written secretly by" picker
  const [writerMenuOpen, setWriterMenuOpen] = useState(false);
  const [writerSearch, setWriterSearch] = useState('');
  const [aboutSearch, setAboutSearch] = useState('');

  // Optional single photo paperclip (strictly 1 photo max)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Host-only quick add name
  const [addingName, setAddingName] = useState(false);
  const [newFriendName, setNewFriendName] = useState('');

  const filteredWriters = uniqueMembers.filter((m) =>
    m.displayName.toLowerCase().includes(writerSearch.trim().toLowerCase()),
  );

  const filteredAboutMembers = uniqueMembers.filter((m) =>
    m.displayName.toLowerCase().includes(aboutSearch.trim().toLowerCase()),
  );

  const activeAuthorMember = uniqueMembers.find(
    (m) => m.displayName.toLowerCase() === authorName.toLowerCase(),
  );

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const compressed = await compressPhotoToDataUrl(file);
      setPhotoDataUrl(compressed);
      soundEngine.playPaperFold();
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not clip that photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleAddInlineName = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isHost) return;
    const cleaned = newFriendName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
    if (!cleaned) return;
    soundEngine.playTap();
    onAddQuickFriend(cleaned);
    setAboutName(cleaned);
    setNewFriendName('');
    setAddingName(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) return;
    onSealNote({
      content: trimmed.slice(0, SCHEMA_LIMITS.NOTE_CONTENT_MAX),
      aboutName: aboutName || 'Everyone',
      authorName: authorName || defaultAuthorName || 'Friend',
      visibility,
      paperTint,
      photoDataUrl,
      photoCaption: photoCaption.trim().slice(0, SCHEMA_LIMITS.PHOTO_CAPTION_MAX),
    });
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-lg mx-auto px-5 pt-2 pb-16 flex flex-col items-center"
    >
      <form onSubmit={handleSubmit} className="w-full flex flex-col items-center">
        {/* Step 4: Tilted sheet of lined cream paper + single photo paperclip */}
        <motion.div
          initial={{ rotate: -2.4, scale: 0.97 }}
          animate={{ rotate: -1.2, scale: 1 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="lined-paper w-full rounded-2xl px-6 pt-5 pb-6 sm:px-8 sm:pt-6 relative text-[#1e2442]"
          style={{ backgroundColor: TINT_STYLES[paperTint].bg }}
        >
          {/* Little paper tape strip at top */}
          <div
            aria-hidden="true"
            className="absolute -top-3 left-1/2 -translate-x-1/2 w-20 h-6 rounded-sm bg-[#ffc857]/70 border border-[#141b3c]/15 rotate-[1.5deg]"
          />

          <div className="flex items-center justify-between pl-6 mb-2">
            <span className="font-serif text-base font-semibold text-[#1e2442]/80">
              A December memory
            </span>

            {/* Subtle paper tint swatches */}
            <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Paper shade">
              {(Object.keys(TINT_STYLES) as PaperTint[]).map((tint) => (
                <button
                  key={tint}
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    setPaperTint(tint);
                  }}
                  aria-label={TINT_STYLES[tint].label}
                  aria-checked={paperTint === tint}
                  role="radio"
                  className={`w-5 h-5 rounded-full border cursor-pointer transition-transform ${
                    paperTint === tint
                      ? 'border-[#141b3c] scale-115 ring-2 ring-[#ffc857]'
                      : 'border-[#141b3c]/30 hover:scale-105'
                  }`}
                  style={{ backgroundColor: TINT_STYLES[tint].dot }}
                />
              ))}
            </div>
          </div>

          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={SCHEMA_LIMITS.NOTE_CONTENT_MAX}
            rows={5}
            autoFocus
            placeholder="Remember when we got caught in the rain after midnight and laughed all the way home…"
            aria-label="Write your memory"
            className="w-full pl-6 bg-transparent resize-none text-[16px] leading-[32px] text-[#1e2442] placeholder:text-[#4c5372]/50 focus:outline-none"
          />

          {/* Single Photo Paperclip Area (strictly 1 photo max) */}
          <div className="pl-6 mt-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelect}
              className="hidden"
            />

            {!photoDataUrl ? (
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => {
                  soundEngine.playTap();
                  fileInputRef.current?.click();
                }}
                className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-dashed border-[#1e2442]/30 bg-white/45 hover:bg-white/75 text-xs font-medium text-[#1e2442] transition-colors cursor-pointer"
              >
                <Paperclip className="w-3.5 h-3.5 text-[#b87b0f] -rotate-12" />
                <span>{photoBusy ? 'Clipping photo…' : 'Clip 1 photo to this note (optional)'}</span>
              </button>
            ) : (
              <motion.div
                initial={{ opacity: 0, rotate: -4, scale: 0.92 }}
                animate={{ opacity: 1, rotate: -1.5, scale: 1 }}
                className="relative inline-flex items-start gap-3 bg-white p-2.5 pr-9 rounded-xl border-2 border-[#1e2442]/20 shadow-md max-w-full"
              >
                {/* Illustrated brass paperclip pinned at top-left */}
                <svg
                  width="20"
                  height="28"
                  viewBox="0 0 20 28"
                  fill="none"
                  className="absolute -top-3.5 left-3 pointer-events-none"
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
                  src={photoDataUrl}
                  alt="Clipped memory snapshot"
                  className="w-16 h-16 rounded-lg object-cover border border-[#1e2442]/12 shrink-0"
                />
                <div className="min-w-0 flex-1 text-left">
                  <span className="block text-[11px] font-semibold text-[#4c5372]">
                    1 photo clipped (max 1)
                  </span>
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.PHOTO_CAPTION_MAX}
                    value={photoCaption}
                    onChange={(e) => setPhotoCaption(e.target.value)}
                    placeholder="Tiny photo caption…"
                    className="mt-1 w-full bg-transparent text-xs text-[#1e2442] placeholder:text-[#4c5372]/55 border-b border-[#1e2442]/15 pb-0.5 focus:outline-none focus:border-[#d69824]"
                  />
                </div>
                <button
                  type="button"
                  aria-label="Remove clipped photo"
                  onClick={() => {
                    soundEngine.playTap();
                    setPhotoDataUrl(null);
                    setPhotoCaption('');
                  }}
                  className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full flex items-center justify-center text-[#4c5372] hover:text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            )}

            {photoError && (
              <p className="mt-1.5 text-xs text-red-700">{photoError}</p>
            )}
          </div>

          <div className="pl-6 mt-3 flex items-center justify-between text-xs text-[#4c5372]/80 tabular-nums">
            <span>Sealed until New Year’s Eve</span>
            <span>
              {content.length}/{SCHEMA_LIMITS.NOTE_CONTENT_MAX}
            </span>
          </div>
        </motion.div>

        {/* Below the sheet: Name chips for "Who is it about?" based on who entered this jar */}
        <div className="w-full mt-7 text-left">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <p className="font-serif text-lg font-semibold text-[#fdf6e3]">
              Who is it about?
            </p>
            {uniqueMembers.length > 4 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#fdf6e3]/50 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={aboutSearch}
                  onChange={(e) => setAboutSearch(e.target.value)}
                  placeholder="Find friend…"
                  className="h-8 w-36 rounded-lg bg-[#fdf6e3]/10 border border-[#fdf6e3]/20 pl-8 pr-2.5 text-xs text-[#fdf6e3] placeholder:text-[#fdf6e3]/45 focus:outline-none focus:border-[#ffc857]"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {filteredAboutMembers.map((member) => {
              const active = aboutName === member.displayName;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    setAboutName(member.displayName);
                  }}
                  className={`min-h-[42px] pl-2 pr-3.5 py-1.5 rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap border-2 inline-flex items-center gap-2 ${
                    active
                      ? 'bg-[#ffc857] text-[#141b3c] border-[#141b3c] shadow-[0_3px_0_0_#c98a18]'
                      : 'bg-[#fdf6e3]/10 text-[#fdf6e3] border-[#fdf6e3]/20 hover:bg-[#fdf6e3]/18'
                  }`}
                >
                  <FriendAvatar seed={member.avatarSeed} name={member.displayName} size={24} />
                  <span>{member.displayName}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                soundEngine.playTap();
                setAboutName('Everyone');
              }}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap border-2 ${
                aboutName === 'Everyone'
                  ? 'bg-[#ffc857] text-[#141b3c] border-[#141b3c] shadow-[0_3px_0_0_#c98a18]'
                  : 'bg-[#fdf6e3]/10 text-[#fdf6e3] border-[#fdf6e3]/20 hover:bg-[#fdf6e3]/18'
              }`}
            >
              Everyone
            </button>

            {isHost && !addingName && (
              <button
                type="button"
                onClick={() => setAddingName(true)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl text-sm text-[#ffc857] border-2 border-dashed border-[#ffc857]/45 hover:border-[#ffc857] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add name
              </button>
            )}

            {isHost && addingName && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                  value={newFriendName}
                  onChange={(e) => setNewFriendName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddInlineName(e);
                    }
                  }}
                  placeholder="Friend’s name"
                  autoFocus
                  className="h-[42px] w-36 rounded-xl bg-[#fdf6e3] px-3 text-sm text-[#1e2442] focus:outline-none ring-2 ring-[#ffc857]"
                />
                <button
                  type="button"
                  onClick={handleAddInlineName}
                  className="btn-gold h-[42px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Add
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Choice of who can see it */}
        <div className="w-full mt-6 text-left">
          <p className="font-serif text-lg font-semibold text-[#fdf6e3] mb-2.5">
            Who can see it?
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {VISIBILITY_OPTIONS.map((opt) => {
              const active = visibility === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    setVisibility(opt.value);
                  }}
                  className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer border-2 whitespace-nowrap ${
                    active
                      ? 'bg-[#fdf6e3] text-[#141b3c] border-[#ffc857] shadow-[0_3px_0_0_#cbb98f]'
                      : 'bg-[#fdf6e3]/8 text-[#fdf6e3]/85 border-[#fdf6e3]/18 hover:bg-[#fdf6e3]/14'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive searchable "Written secretly by" selector based on who entered this jar */}
        <div className="w-full mt-6 text-left">
          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              setWriterMenuOpen((open) => !open);
            }}
            aria-expanded={writerMenuOpen}
            className="w-full min-h-[48px] rounded-2xl bg-[#fdf6e3]/10 border-2 border-[#fdf6e3]/20 hover:border-[#ffc857]/60 px-4 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <FriendAvatar
                seed={activeAuthorMember?.avatarSeed ?? 2}
                name={authorName}
                size={32}
                className="shrink-0"
              />
              <div className="min-w-0 text-left">
                <span className="block text-[11px] text-[#fdf6e3]/65">
                  Written secretly by (hidden until New Year’s Eve)
                </span>
                <span className="block text-sm font-semibold text-[#ffc857] truncate">
                  {authorName}
                </span>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[#fdf6e3]/75 transition-transform shrink-0 ${
                writerMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <AnimatePresence>
            {writerMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                className="mt-2 paper-surface rounded-2xl p-3.5 text-[#1e2442]"
              >
                <div className="relative mb-2.5">
                  <Search className="w-4 h-4 text-[#4c5372]/65 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={writerSearch}
                    onChange={(e) => setWriterSearch(e.target.value)}
                    placeholder="Search people who entered this jar…"
                    className="w-full h-10 rounded-xl bg-white/85 border border-[#1e2442]/18 pl-9 pr-3 text-sm text-[#1e2442] placeholder:text-[#4c5372]/55 focus:outline-none focus:border-[#d69824]"
                  />
                </div>

                <div className="max-h-48 overflow-y-auto space-y-1">
                  {filteredWriters.map((member) => {
                    const selected =
                      member.displayName.toLowerCase() === authorName.toLowerCase();
                    return (
                      <button
                        key={`writer-${member.id}`}
                        type="button"
                        onClick={() => {
                          soundEngine.playTap();
                          setAuthorName(member.displayName);
                          setWriterMenuOpen(false);
                          setWriterSearch('');
                        }}
                        className={`w-full min-h-[44px] rounded-xl px-3 py-2 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#ffc857]/35 font-semibold text-[#141b3c]'
                            : 'hover:bg-[#1e2442]/6 text-[#1e2442]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FriendAvatar
                            seed={member.avatarSeed}
                            name={member.displayName}
                            size={30}
                            className="shrink-0"
                          />
                          <span className="text-sm truncate">{member.displayName}</span>
                        </div>
                        <span className="text-xs text-[#4c5372] shrink-0">
                          {member.role === 'host' ? 'Host' : 'Entered jar'}
                        </span>
                      </button>
                    );
                  })}

                  {filteredWriters.length === 0 && (
                    <p className="py-3 text-center text-xs text-[#4c5372]">
                      No one with that name has entered the jar yet.
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Submit & Back */}
        <div className="mt-8 flex items-center gap-4">
          <motion.button
            type="submit"
            whileTap={{ scale: 0.97 }}
            disabled={!content.trim()}
            className="btn-gold min-h-[50px] px-8 py-3 rounded-2xl text-base font-semibold cursor-pointer whitespace-nowrap"
          >
            Seal & drop in jar
          </motion.button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              onCancel();
            }}
            className="min-h-[44px] px-3 text-sm text-[#fdf6e3]/70 hover:text-[#fdf6e3] cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
        </div>
      </form>
    </motion.section>
  );
};
