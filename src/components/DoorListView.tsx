import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, Copy, DoorClosed, Link2 } from 'lucide-react';
import { FriendAvatar } from './FriendAvatar';
import { JarDoc, JarMember } from '../types/jar';
import { soundEngine } from '../lib/sound';

interface DoorListViewProps {
  jar: JarDoc;
  members: JarMember[];
  isHost: boolean;
  onAllow: (member: JarMember) => Promise<void>;
  onReject: (member: JarMember) => Promise<void>;
  onRefresh: () => Promise<void>;
  onProceedToJar: () => void;
}

export const DoorListView: React.FC<DoorListViewProps> = ({
  jar,
  members,
  isHost,
  onAllow,
  onReject,
  onRefresh,
  onProceedToJar,
}) => {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [exitingDirection, setExitingDirection] = useState<Record<string, 'allow' | 'reject'>>({});
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  // Host Access
  const waitingMembers = isHost ? members.filter((m) => m.status === 'waiting') : [];
  const allowedMembers = members.filter((m) => m.status === 'allowed');

  // Host count in the UI
  const sortedAllowed = [...allowedMembers].sort((a, b) =>
    a.role === 'host' ? -1 : b.role === 'host' ? 1 : 0,
  );
  const myProfile = sortedAllowed[0] || null;
  const nextPerson = sortedAllowed[1] || null;
  const remainingCount = Math.max(0, sortedAllowed.length - 2);

  const handleCopyCode = () => {
    soundEngine.playTap();
    navigator.clipboard?.writeText(jar.joinCode).catch(() => {});
    setCopiedType('code');
    window.setTimeout(() => setCopiedType(null), 1800);
  };

  const handleCopyLink = () => {
    soundEngine.playTap();
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('code', jar.joinCode);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setCopiedType('link');
    window.setTimeout(() => setCopiedType(null), 2000);
  };

  const triggerDecision = async (member: JarMember, decision: 'allow' | 'reject') => {
    if (!isHost || busyMemberId) return;
    setBusyMemberId(member.id);
    setDecisionError(null);
    try {
      if (decision === 'allow') await onAllow(member);
      else await onReject(member);
      setExitingDirection((prev) => ({ ...prev, [member.id]: decision }));
      if (decision === 'allow') soundEngine.playJarClink();
      else soundEngine.playPaperFold();
    } catch (reason) {
      setDecisionError(
        reason instanceof Error ? reason.message : 'Could not update this request.',
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-lg mx-auto px-5 pt-4 pb-16 flex flex-col items-center"
    >
      <div className="text-center mb-5">
        <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#fdf6e3]">
          At the door
        </h2>
        <p className="mt-1.5 text-sm text-[#fdf6e3]/75">
          {isHost
            ? 'Only you can admit friends knocking outside your jar.'
            : 'People inside this memory jar.'}
        </p>
      </div>
      {decisionError && (
        <p className="mt-3 text-sm text-red-300" role="alert">
          {decisionError}
        </p>
      )}

      {/* Compact Profile Strip: Your profile + next person + "+N" */}
      <div className="mb-6 flex items-center justify-center gap-3">
        <div className="flex items-center -space-x-2.5">
          {myProfile && (
            <div className="relative flex flex-col items-center">
              <FriendAvatar
                seed={myProfile.avatarSeed}
                name={myProfile.displayName}
                size={48}
                className="ring-2 ring-[#ffc857] rounded-full"
              />
            </div>
          )}
          {nextPerson && (
            <div className="relative flex flex-col items-center">
              <FriendAvatar
                seed={nextPerson.avatarSeed}
                name={nextPerson.displayName}
                size={48}
                className="ring-2 ring-[#141b3c] rounded-full"
              />
            </div>
          )}
          {remainingCount > 0 && (
            <div className="w-12 h-12 rounded-full bg-[#fdf6e3] text-[#141b3c] border-2 border-[#141b3c] ring-2 ring-[#ffc857]/70 flex items-center justify-center font-serif text-base font-bold tabular-nums shadow-md">
              +{remainingCount}
            </div>
          )}
        </div>

        <div className="text-left text-xs text-[#fdf6e3]/80 leading-snug">
          <div className="font-medium text-[#fdf6e3]">
            {myProfile?.displayName || 'You'}
            {nextPerson ? `, ${nextPerson.displayName}` : ''}
            {remainingCount > 0 ? ` +${remainingCount} more` : ''}
          </div>
          <div className="text-[#fdf6e3]/60 tabular-nums">
            {sortedAllowed.length} {sortedAllowed.length === 1 ? 'person' : 'people'} inside the jar
          </div>
        </div>
      </div>

      {/* Host-only Private Share Actions (code kept hidden on screen) */}
      {isHost && (
        <div className="mb-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-[#fdf6e3]/80">
          <button
            type="button"
            onClick={handleCopyLink}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#ffc857]/16 hover:bg-[#ffc857]/26 border border-[#ffc857]/40 px-3.5 py-1.5 text-xs font-semibold text-[#ffc857] transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedType === 'link' ? (
              <Check className="w-3.5 h-3.5 text-[#ffc857]" />
            ) : (
              <Link2 className="w-3.5 h-3.5" />
            )}
            {copiedType === 'link' ? 'Invite link copied' : 'Copy invite link'}
          </button>
          <button
            type="button"
            onClick={handleCopyCode}
            className="min-h-[36px] inline-flex items-center gap-1.5 text-xs text-[#fdf6e3]/75 hover:text-[#ffc857] underline underline-offset-4 cursor-pointer whitespace-nowrap"
          >
            {copiedType === 'code' ? (
              <Check className="w-3.5 h-3.5 text-[#ffc857]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedType === 'code' ? 'Code copied' : 'Copy code'}
          </button>
        </div>
      )}
      {isHost && (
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
                reason instanceof Error ? reason.message : 'Could not refresh the door.',
              );
            } finally {
              setRefreshing(false);
            }
          }}
          className="mb-5 min-h-[38px] px-4 rounded-xl border border-[#fdf6e3]/25 text-xs text-[#fdf6e3]/75 hover:text-[#ffc857] hover:border-[#ffc857]/50 disabled:opacity-60 cursor-pointer"
        >
          {refreshing ? 'Checking the door…' : 'Refresh door requests'}
        </button>
      )}
      {refreshError && (
        <p className="mb-4 text-sm text-red-300" role="alert">
          {refreshError}
        </p>
      )}

      {/* HOST ONLY: Outside-the-door waiting cards */}
      {isHost && (
        <div className="w-full">
          <div className="flex items-center justify-between text-xs text-[#fdf6e3]/65 mb-2.5 px-1">
            <span className="inline-flex items-center gap-1.5">
              <DoorClosed className="w-3.5 h-3.5 text-[#ffc857]" />
              Knocking outside (only visible to you)
            </span>
            <span className="tabular-nums">{waitingMembers.length} waiting</span>
          </div>

          <div className="w-full space-y-4">
            <AnimatePresence mode="popLayout">
              {waitingMembers.map((person, index) => {
                const dir = exitingDirection[person.id];
                const tilt = index % 2 === 0 ? -0.9 : 0.9;

                return (
                  <motion.div
                    key={person.id}
                    layout
                    initial={{ opacity: 0, y: 18, rotate: tilt * 2, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, rotate: tilt, scale: 1 }}
                    exit={{
                      opacity: 0,
                      x: dir === 'reject' ? -130 : 130,
                      rotate: dir === 'reject' ? -10 : 8,
                      scale: 0.92,
                    }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    className="paper-surface rounded-2xl p-5 text-[#1e2442]"
                  >
                    <div className="flex items-center gap-4">
                      <FriendAvatar
                        seed={person.avatarSeed}
                        name={person.displayName}
                        size={54}
                        className="shrink-0"
                      />
                      <div className="min-w-0 flex-1 text-left">
                        <h3 className="font-serif text-xl font-bold leading-tight truncate">
                          {person.displayName}
                        </h3>
                        <p className="text-sm text-[#4c5372] mt-0.5 truncate">
                          “{person.greeting || 'Waiting outside the door'}”
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center gap-3">
                      <button
                        type="button"
                        disabled={busyMemberId !== null}
                        onClick={() => void triggerDecision(person, 'allow')}
                        className="btn-gold flex-1 min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Allow
                      </button>
                      <button
                        type="button"
                        disabled={busyMemberId !== null}
                        onClick={() => void triggerDecision(person, 'reject')}
                        className="btn-paper flex-1 min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Reject
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {waitingMembers.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[#fdf6e3]/20 px-6 py-6 text-center">
                <p className="font-serif text-lg text-[#fdf6e3]/90">Quiet outside the door</p>
                <p className="text-xs text-[#fdf6e3]/60 mt-1">
                  Share your invite code. New requests will appear here for approval.
                </p>
              </div>
            )}
          </div>

        </div>
      )}

      {/* Move forward to the jar */}
      <div className="mt-9">
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            soundEngine.playTap();
            onProceedToJar();
          }}
          className="btn-gold min-h-[50px] px-9 py-3 rounded-2xl text-base font-semibold cursor-pointer whitespace-nowrap"
        >
          Go to the jar
        </motion.button>
      </div>
    </motion.section>
  );
};
