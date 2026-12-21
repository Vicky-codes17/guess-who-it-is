import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, DoorClosed, KeyRound, Link2, Trash2 } from 'lucide-react';
import { TitleHeader } from './TitleHeader';
import { AuthPanel } from './AuthPanel';
import { JarDoc } from '../types/jar';
import { soundEngine } from '../lib/sound';

function buildJarShareUrl(joinCode: string): string {
  if (typeof window === 'undefined') return `?code=${joinCode}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('code', joinCode);
  return url.toString();
}

interface WelcomeViewProps {
  isOwner: boolean;
  currentUserId: string;
  userName: string;
  myJars: JarDoc[];
  initialJoinCode?: string;
  busy: boolean;
  authBusy: boolean;
  authError: string | null;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (email: string, name: string, password: string) => Promise<boolean>;
  onConfirmSignUp: (email: string, code: string, password: string) => Promise<void>;
  onSignOut: () => void;
  onStartCloudJar: (hostName: string) => void;
  onOpenExistingJar: (jar: JarDoc) => void;
  onDeleteJar: (jar: JarDoc) => void;
  onKnockWithCode: (code: string, greeting: string) => Promise<void>;
}

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  isOwner,
  currentUserId,
  userName,
  myJars,
  initialJoinCode = '',
  busy,
  authBusy,
  authError,
  onSignIn,
  onSignUp,
  onConfirmSignUp,
  onSignOut,
  onStartCloudJar,
  onOpenExistingJar,
  onDeleteJar,
  onKnockWithCode,
}) => {
  const [showStartSlip, setShowStartSlip] = useState(false);
  const [hostNameInput, setHostNameInput] = useState(userName || '');
  const [showHostJoinBox, setShowHostJoinBox] = useState(false);

  // Join-by-code or invite-link door knock state
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [knockGreeting, setKnockGreeting] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [closingSlip, setClosingSlip] = useState(false);
  const [copiedJarId, setCopiedJarId] = useState<string | null>(null);

  const arrivedViaInviteLink = Boolean(initialJoinCode);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode);
    }
  }, [initialJoinCode]);

  const handleCopyShareLink = (e: React.MouseEvent, jar: JarDoc) => {
    e.stopPropagation();
    soundEngine.playTap();
    const link = buildJarShareUrl(jar.joinCode);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopiedJarId(jar.id);
    window.setTimeout(() => {
      setCopiedJarId((prev) => (prev === jar.id ? null : prev));
    }, 2000);
  };

  const handleConfirmStart = (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.playTap();
    const chosenName = hostNameInput.trim() || userName || 'Host';
    onStartCloudJar(chosenName);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const cleaned = (arrivedViaInviteLink ? initialJoinCode : joinCode).trim().toUpperCase();
    if (cleaned.length !== 8) {
      setJoinError('Enter the 8-character jar code shared by your host.');
      return;
    }
    soundEngine.playPaperFold();
    setClosingSlip(true);

    // Let the paper slip fold shut smoothly before transitioning to the traveling-to-jar screen
    window.setTimeout(async () => {
      try {
        await onKnockWithCode(
          cleaned,
          knockGreeting.trim() || 'Knock knock, let me in!',
        );
      } catch (err) {
        setClosingSlip(false);
        setJoinError(
          err instanceof Error ? err.message : 'Could not find that memory jar.',
        );
      }
    }, 520);
  };

  if (!isOwner) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -12 }}
        className="w-full max-w-xl mx-auto flex flex-col items-center text-center px-5 pt-10 pb-14 sm:pt-14"
      >
        <TitleHeader variant="hero" companionSeed={2} />
        <p className="mt-6 max-w-md text-base sm:text-lg text-[#fdf6e3]/85 leading-relaxed">
          {arrivedViaInviteLink
            ? 'Sign in or create an account to leave your card at the jar’s door.'
            : 'Sign in or create an account to keep your memory jars private.'}
        </p>
        {authError && <p className="mt-3 text-sm text-red-300">{authError}</p>}
        <AuthPanel
          busy={authBusy}
          onSignIn={onSignIn}
          onSignUp={onSignUp}
          onConfirmSignUp={onConfirmSignUp}
        />
      </motion.section>
    );
  }

  // INVITE LINK LANDING: New user clicked a copied share link -> show the Jar Door Entrance directly!
  if (arrivedViaInviteLink) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -12 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-lg mx-auto flex flex-col items-center text-center px-5 pt-8 pb-16"
      >
        {/* Cozy glowing jar icon peeking above the door */}
        <motion.div
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
          className="mb-3"
        >
          <svg width="64" height="76" viewBox="0 0 60 74" fill="none" aria-hidden="true">
            <rect x="16" y="10" width="28" height="8" rx="4" fill="#ffc857" stroke="#141b3c" strokeWidth="2" />
            <path
              d="M19 18H41V22C49 25 53 31 53 40V58C53 65 47 70 39 70H21C13 70 7 65 7 58V40C7 31 11 25 19 22V18Z"
              fill="#ffc857"
              fillOpacity="0.16"
              stroke="#fdf6e3"
              strokeOpacity="0.8"
              strokeWidth="2.2"
            />
            <circle cx="30" cy="48" r="11" fill="#ffc857" fillOpacity="0.3" />
          </svg>
        </motion.div>

        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#fdf6e3]">
          At the jar’s door
        </h1>
        <p className="mt-2 max-w-sm text-sm sm:text-base text-[#fdf6e3]/80 leading-relaxed">
          You’ve been invited to a December memory jar. Leave your name card outside so the host can let you in.
        </p>

        <div className="mt-7 w-full max-w-sm perspective-1200">
          <motion.form
            initial={{ opacity: 0, y: 12, rotate: -0.8 }}
            animate={
              closingSlip
                ? { scaleY: 0.25, scaleX: 0.72, y: -24, rotateX: 55, opacity: 0.15 }
                : { scaleY: 1, scaleX: 1, y: 0, rotate: -0.6, opacity: 1 }
            }
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            onSubmit={handleJoinSubmit}
            className="paper-surface rounded-2xl w-full p-6 text-left text-[#1e2442]"
          >
            <div className="flex items-center gap-2 mb-1">
              <DoorClosed className="w-4 h-4 text-[#b87b0f] shrink-0" />
              <h2 className="font-serif text-xl font-bold">Your door card</h2>
            </div>
            <p className="text-xs text-[#4c5372] mb-4">
              Your slip will travel to the jar and wait outside until the host taps Allow.
            </p>

            <div className="space-y-3">
              <p className="text-xs text-[#4c5372]">
                Your card will use the verified account name: <strong>{userName}</strong>
              </p>
              <div>
                <label htmlFor="invite-note-input" className="block text-xs font-medium text-[#4c5372] mb-1">
                  Little note at the door (optional)
                </label>
                <input
                  id="invite-note-input"
                  type="text"
                  maxLength={80}
                  value={knockGreeting}
                  onChange={(e) => setKnockGreeting(e.target.value)}
                  placeholder="Brought hot cocoa!"
                  className="w-full rounded-xl bg-white/85 border-2 border-[#1e2442]/18 px-3.5 py-2.5 text-sm text-[#1e2442] placeholder:text-[#4c5372]/55 focus:outline-none focus:border-[#d69824]"
                />
              </div>
            </div>

            {(joinError || authError) && (
              <p className="mt-3 text-xs text-red-700 leading-snug">{joinError || authError}</p>
            )}

            <button
              type="submit"
              disabled={busy || closingSlip}
              className="btn-gold mt-5 w-full min-h-[48px] rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              {busy || closingSlip ? 'Folding your slip…' : 'Knock at the door'}
            </button>
          </motion.form>
        </div>

        {myJars.length > 0 && (
          <div className="mt-7 w-full max-w-sm">
            <h2 className="text-sm font-semibold text-[#fdf6e3]/85 mb-3">
              Already inside a jar?
            </h2>
            <div className="space-y-2">
              {myJars.map((jar) => (
                <button
                  key={jar.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    soundEngine.playTap();
                    onOpenExistingJar(jar);
                  }}
                  className="w-full paper-surface rounded-xl px-4 py-3 text-left text-[#1e2442] flex items-center justify-between gap-3 disabled:opacity-60 cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="block font-serif font-semibold truncate">
                      {jar.title}
                    </span>
                    <span className="block text-xs text-[#4c5372]">
                      {jar.noteCount} {jar.noteCount === 1 ? 'memory' : 'memories'} sealed
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-[#b87b0f] shrink-0">
                    Open jar
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </motion.section>
    );
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-xl mx-auto flex flex-col items-center text-center px-5 pt-10 pb-14 sm:pt-14"
    >
      <TitleHeader variant="hero" companionSeed={2} />

      <p className="mt-6 max-w-md text-base sm:text-lg text-[#fdf6e3]/85 leading-relaxed font-normal">
        Seal secret notes in December and open them together on New Year’s Eve.
      </p>
      <div className="mt-4 flex items-center gap-3 text-xs text-[#fdf6e3]/65">
        <span>Signed in as {userName}</span>
        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[36px] underline underline-offset-4 hover:text-[#ffc857] cursor-pointer"
        >
          Sign out
        </button>
      </div>

      {/* OWNER-ONLY SECTION: Host starts jars; no raw codes displayed on the host page */}
      {isOwner && (
        <div className="mt-8 flex flex-col items-center gap-3 w-full">
          {!showStartSlip ? (
            <div className="flex flex-col items-center gap-3">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={busy}
                onClick={() => {
                  soundEngine.playTap();
                  setHostNameInput(userName || '');
                  setShowStartSlip(true);
                }}
                className="btn-gold min-h-[52px] px-9 py-3.5 rounded-2xl text-base font-semibold tracking-tight cursor-pointer whitespace-nowrap"
              >
                {busy ? 'Preparing your jar…' : 'Start a jar'}
              </motion.button>

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[#fdf6e3]/70">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    setShowHostJoinBox((v) => !v);
                  }}
                  className="min-h-[38px] hover:text-[#ffc857] underline decoration-[#fdf6e3]/25 underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  {showHostJoinBox ? 'Hide join box' : 'Join with a code'}
                </button>
              </div>
            </div>
          ) : (
            <motion.form
              initial={{ opacity: 0, y: 12, rotate: -1 }}
              animate={{ opacity: 1, y: 0, rotate: -0.6 }}
              onSubmit={handleConfirmStart}
              className="paper-surface rounded-2xl w-full max-w-sm p-6 text-left text-[#1e2442]"
            >
              <label
                htmlFor="host-name-input"
                className="block font-serif text-lg font-semibold mb-1"
              >
                Name your jar as host
              </label>
              <p className="text-xs text-[#4c5372] mb-3.5">
                Creates a private memory jar with an invite code only you control at the door.
              </p>
              <input
                id="host-name-input"
                type="text"
                maxLength={40}
                value={hostNameInput}
                onChange={(e) => setHostNameInput(e.target.value)}
                placeholder="Your first name"
                autoFocus
                className="w-full rounded-xl bg-white/85 border-2 border-[#1e2442]/18 px-3.5 py-2.5 text-sm text-[#1e2442] placeholder:text-[#4c5372]/60 focus:outline-none focus:border-[#d69824]"
              />
              <div className="mt-4 flex items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="btn-gold flex-1 min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  {busy ? 'Creating…' : 'Create jar'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowStartSlip(false)}
                  className="min-h-[44px] px-3 text-sm text-[#4c5372] hover:text-[#1e2442] cursor-pointer whitespace-nowrap"
                >
                  Back
                </button>
              </div>
            </motion.form>
          )}
        </div>
      )}

      {/* ENTER JAR CODE SECTION: Shown up front for friends & new users (and toggleable for host) */}
      {(!isOwner || showHostJoinBox) && (
        <div className="mt-8 w-full max-w-sm perspective-1200">
          <AnimatePresence mode="wait">
            <motion.form
              key="enter-code-slip"
              initial={{ opacity: 0, y: 12, rotate: 0.6 }}
              animate={
                closingSlip
                  ? { scaleY: 0.25, scaleX: 0.72, y: -24, rotateX: 55, opacity: 0.15 }
                  : { scaleY: 1, scaleX: 1, y: 0, rotate: 0.5, opacity: 1 }
              }
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              onSubmit={handleJoinSubmit}
              className="paper-surface rounded-2xl w-full p-6 text-left text-[#1e2442]"
            >
              <div className="flex items-center gap-2 mb-1">
                <KeyRound className="w-4 h-4 text-[#b87b0f] shrink-0" />
                <h2 className="font-serif text-xl font-bold">Enter a jar code</h2>
              </div>
              <p className="text-xs text-[#4c5372] mb-4">
                Have a friend’s code? Enter it below to knock outside the memory jar.
              </p>

              <div className="space-y-3">
                <div>
                  <label htmlFor="join-code-input" className="block text-xs font-medium text-[#4c5372] mb-1">
                    8-character jar code
                  </label>
                  <input
                    id="join-code-input"
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) =>
                      setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                    placeholder="Enter code"
                    className="w-full rounded-xl bg-white/85 border-2 border-[#1e2442]/18 px-3.5 py-2.5 text-base font-semibold tracking-[0.22em] uppercase text-[#1e2442] placeholder:text-[#4c5372]/45 placeholder:tracking-normal placeholder:font-normal focus:outline-none focus:border-[#d69824]"
                  />
                </div>

                <p className="text-xs text-[#4c5372]">
                  Your card will use the verified account name: <strong>{userName}</strong>
                </p>

                <div>
                  <label htmlFor="knock-note-input" className="block text-xs font-medium text-[#4c5372] mb-1">
                    Little note at the door (optional)
                  </label>
                  <input
                    id="knock-note-input"
                    type="text"
                    maxLength={80}
                    value={knockGreeting}
                    onChange={(e) => setKnockGreeting(e.target.value)}
                    placeholder="Brought hot cocoa!"
                    className="w-full rounded-xl bg-white/85 border-2 border-[#1e2442]/18 px-3.5 py-2 text-sm text-[#1e2442] placeholder:text-[#4c5372]/55 focus:outline-none focus:border-[#d69824]"
                  />
                </div>
              </div>

              {(joinError || authError) && (
                <p className="mt-3 text-xs text-red-700 leading-snug">{joinError || authError}</p>
              )}

              <button
                type="submit"
                disabled={busy || closingSlip}
                className="btn-gold mt-4 w-full min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                {busy || closingSlip ? 'Folding your slip…' : 'Enter the memory jar'}
              </button>
            </motion.form>
          </AnimatePresence>
        </div>
      )}

      {/* Returning user's saved jars — clean cards (Share link restricted to owner only) */}
      {myJars.length > 0 && (
        <div className="mt-9 w-full max-w-sm">
          <p className="text-xs text-[#fdf6e3]/60 mb-3">
            {isOwner ? 'Your jars' : 'Jars you have entered'}
          </p>
          <div className="space-y-3">
            {myJars.map((jar) => {
              const isLocalJar = jar.id.startsWith('local_');
              const isCopied = copiedJarId === jar.id;
              return (
                <div
                  key={jar.id}
                  onClick={() => {
                    soundEngine.playTap();
                    onOpenExistingJar(jar);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      soundEngine.playTap();
                      onOpenExistingJar(jar);
                    }
                  }}
                  className="w-full paper-surface rounded-2xl px-5 py-3.5 text-left text-[#1e2442] hover:-translate-y-0.5 transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffc857]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-serif text-base font-semibold truncate">
                        {jar.title}
                      </div>
                      <div className="text-xs text-[#4c5372] tabular-nums mt-0.5">
                        {jar.noteCount} {jar.noteCount === 1 ? 'memory' : 'memories'} sealed
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-[#b87b0f] shrink-0">Open</span>
                  </div>

                  {/* Owner-only share link button — copies ?code=... silently without exposing the code on screen */}
                  {isOwner && !isLocalJar && (
                    <div className="mt-3 pt-2.5 border-t border-[#1e2442]/10 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#4c5372] truncate">
                        Invite friends to this jar’s door
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleCopyShareLink(e, jar)}
                        className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-[#ffc857]/30 hover:bg-[#ffc857]/55 border border-[#141b3c]/20 px-2.5 py-1 text-xs font-semibold text-[#141b3c] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#141b3c]" />
                            Link copied
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3.5 h-3.5 text-[#141b3c]" />
                            Share link
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {jar.hostUid === currentUserId && (
                    <div className="mt-3 pt-2.5 border-t border-[#1e2442]/10 flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Delete ${jar.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          soundEngine.playTap();
                          if (
                            window.confirm(
                              `Permanently delete "${jar.title}" and all its memories?`,
                            )
                          ) {
                            onDeleteJar(jar);
                          }
                        }}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-red-800/20 px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-100/70 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete jar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </motion.section>
  );
};
