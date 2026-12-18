import { AnimatePresence, motion } from 'motion/react';
import { Volume2, VolumeX } from 'lucide-react';
import { useCallback, useState } from 'react';
import { DoorListView } from './components/DoorListView';
import { FinaleView } from './components/FinaleView';
import { FoldingSealAnimation } from './components/FoldingSealAnimation';
import { JarStageView } from './components/JarStageView';
import { RevealCeremonyView } from './components/RevealCeremonyView';
import { TitleHeader } from './components/TitleHeader';
import { WaitingAtDoorView } from './components/WaitingAtDoorView';
import { WelcomeView } from './components/WelcomeView';
import { WriteNoteView } from './components/WriteNoteView';
import { soundEngine } from './lib/sound';
import type {
  AppScreen,
  JarDoc,
  JarMember,
  JarPhase,
  MemoryNote,
  PaperTint,
  SealingDraft,
} from './types/jar';

const STAR_FIELD = [
  { top: '7%', left: '12%', size: 3, delay: '0s' },
  { top: '14%', left: '84%', size: 2.5, delay: '1.1s' },
  { top: '24%', left: '22%', size: 2, delay: '2.2s' },
  { top: '29%', left: '76%', size: 3, delay: '0.6s' },
  { top: '46%', left: '9%', size: 2, delay: '1.8s' },
  { top: '54%', left: '91%', size: 2.5, delay: '2.7s' },
  { top: '72%', left: '16%', size: 2.5, delay: '0.9s' },
  { top: '78%', left: '82%', size: 3, delay: '1.5s' },
  { top: '89%', left: '38%', size: 2, delay: '2.4s' },
];

const PAPER_TINTS: PaperTint[] = ['cream', 'warm', 'honey', 'blush'];

function createDemoJar(hostName: string) {
  const jarId = `demo_${Date.now().toString(36)}`;
  const hostUid = 'demo_host';
  const jar: JarDoc = {
    id: jarId,
    title: `${hostName}’s December Jar`,
    joinCode: 'COZY24',
    hostUid,
    hostName,
    phase: 'door',
    unlockDate: `${new Date().getFullYear()}-12-31`,
    noteCount: 2,
    correctGuesses: 0,
    totalGuesses: 0,
    currentNoteIndex: 0,
    memberUids: [hostUid],
  };
  const members: JarMember[] = [
    {
      id: hostUid,
      jarId,
      userUid: hostUid,
      displayName: hostName,
      avatarSeed: 2,
      greeting: 'Host of the jar',
      role: 'host',
      status: 'allowed',
    },
    {
      id: 'demo_maya',
      jarId,
      userUid: hostUid,
      displayName: 'Maya',
      avatarSeed: 0,
      greeting: 'I have the funniest summer story!',
      role: 'friend',
      status: 'waiting',
    },
    {
      id: 'demo_leo',
      jarId,
      userUid: hostUid,
      displayName: 'Leo',
      avatarSeed: 1,
      greeting: 'Knock knock — brought hot chocolate!',
      role: 'friend',
      status: 'waiting',
    },
  ];
  const notes: MemoryNote[] = [
    {
      id: 'demo_note_maya',
      jarId,
      authorUid: 'demo_maya',
      authorName: 'Maya',
      aboutName: hostName,
      visibility: 'everyone',
      content:
        'You stayed up with me after the fireworks, sharing the last cup of cocoa and making up stories about the stars.',
      paperTint: 'warm',
      foldAngle: -8,
      dropOrder: 0,
      revealed: false,
      guessedName: '',
      wasCorrect: false,
    },
    {
      id: 'demo_note_leo',
      jarId,
      authorUid: 'demo_leo',
      authorName: 'Leo',
      aboutName: 'Maya',
      visibility: 'everyone',
      content:
        'That rainy walk home turned into an accidental dance party under the tiny café awning.',
      paperTint: 'honey',
      foldAngle: 7,
      dropOrder: 1,
      revealed: false,
      guessedName: '',
      wasCorrect: false,
    },
  ];

  return { jar, members, notes };
}

function createMember(
  jar: JarDoc,
  displayName: string,
  greeting: string,
  status: JarMember['status'],
): JarMember {
  return {
    id: `friend_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    jarId: jar.id,
    userUid: jar.hostUid,
    displayName,
    avatarSeed: Math.floor(Math.random() * 12),
    greeting,
    role: 'friend',
    status,
  };
}

function makeMemoryNote(jar: JarDoc, draft: SealingDraft, dropOrder: number): MemoryNote {
  return {
    id: `note_${Date.now().toString(36)}`,
    jarId: jar.id,
    authorUid: jar.hostUid,
    authorName: draft.authorName,
    aboutName: draft.aboutName,
    visibility: draft.visibility,
    content: draft.content,
    paperTint: draft.paperTint,
    hasPhoto: Boolean(draft.photoDataUrl),
    photoDataUrl: draft.photoDataUrl || null,
    photoCaption: draft.photoCaption || '',
    foldAngle: Math.round(Math.random() * 36 - 18),
    dropOrder,
    revealed: false,
    guessedName: '',
    wasCorrect: false,
  };
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('welcome');
  const [jar, setJar] = useState<JarDoc | null>(null);
  const [members, setMembers] = useState<JarMember[]>([]);
  const [notes, setNotes] = useState<MemoryNote[]>([]);
  const [sealingDraft, setSealingDraft] = useState<SealingDraft | null>(null);
  const [pendingNote, setPendingNote] = useState<MemoryNote | null>(null);
  const [waitingMember, setWaitingMember] = useState<JarMember | null>(null);
  const [waitingCode, setWaitingCode] = useState('');
  const [ceremonyNoteId, setCeremonyNoteId] = useState<string | null>(null);
  const [bounceKey, setBounceKey] = useState(0);
  const [muted, setMuted] = useState(false);

  const isHost = Boolean(jar);
  const myJars = jar ? [jar] : [];
  const defaultAuthorName = jar?.hostName || 'Friend';
  const activeCeremonyNote =
    notes.find((note) => note.id === ceremonyNoteId) ||
    notes.find((note) => !note.revealed) ||
    notes[0] ||
    null;
  const revealedSoFar = notes.filter((note) => note.revealed).length;
  const correctTotal = notes.filter((note) => note.revealed && note.wasCorrect).length;
  const activeCeremonyIndex = activeCeremonyNote
    ? notes.findIndex((note) => note.id === activeCeremonyNote.id) + 1
    : 1;

  const startJar = (hostName: string) => {
    const demo = createDemoJar(hostName.trim() || 'Friend');
    setJar(demo.jar);
    setMembers(demo.members);
    setNotes(demo.notes);
    setWaitingMember(null);
    setScreen('door');
  };

  const handleOpenExistingJar = (existingJar: JarDoc) => {
    if (!jar || jar.id !== existingJar.id) return;
    setScreen(
      existingJar.phase === 'door'
        ? 'door'
        : existingJar.phase === 'locked'
          ? 'locked'
          : existingJar.phase === 'ended'
            ? 'end'
            : 'jar',
    );
  };

  const handleKnockWithCode = async (
    code: string,
    name: string,
    greeting: string,
  ) => {
    if (!jar || code !== jar.joinCode) {
      throw new Error('No sample memory jar found with that 6-letter code.');
    }
    const member = createMember(jar, name || 'Friend', greeting, 'waiting');
    setWaitingCode(code);
    setWaitingMember(member);
    setMembers((current) => [...current, member]);
    setScreen('waiting_at_door');
  };

  const handleAllowMember = (member: JarMember) => {
    setMembers((current) =>
      current.map((item) => (item.id === member.id ? { ...item, status: 'allowed' } : item)),
    );
    if (waitingMember?.id === member.id) {
      setWaitingMember({ ...member, status: 'allowed' });
    }
  };

  const handleRejectMember = (member: JarMember) => {
    setMembers((current) =>
      current.map((item) => (item.id === member.id ? { ...item, status: 'rejected' } : item)),
    );
    if (waitingMember?.id === member.id) {
      setWaitingMember({ ...member, status: 'rejected' });
    }
  };

  const handleAddKnocker = (name: string, greeting: string) => {
    if (jar) setMembers((current) => [...current, createMember(jar, name, greeting, 'waiting')]);
  };

  const handleAddQuickFriend = (name: string) => {
    if (jar) {
      setMembers((current) =>
        [...current, createMember(jar, name, 'Added to the jar', 'allowed')],
      );
    }
  };

  const handleSealNote = (draft: SealingDraft) => {
    if (!jar) return;
    setSealingDraft(draft);
    setPendingNote(makeMemoryNote(jar, draft, notes.length));
    setScreen('sealing');
  };

  const handleSealAnimationComplete = () => {
    if (pendingNote) {
      setNotes((current) => [...current, pendingNote]);
      setJar((current) =>
        current ? { ...current, noteCount: current.noteCount + 1 } : current,
      );
    }
    setPendingNote(null);
    setSealingDraft(null);
    setBounceKey((current) => current + 1);
    setScreen('jar');
  };

  const handleSubmitGuess = async (
    note: MemoryNote,
    guessedName: string,
  ): Promise<boolean> => {
    const isCorrect = guessedName.trim().toLowerCase() === note.authorName.toLowerCase();
    setNotes((current) =>
      current.map((item) =>
        item.id === note.id
          ? { ...item, revealed: true, guessedName, wasCorrect: isCorrect }
          : item,
      ),
    );
    setJar((current) =>
      current
        ? {
            ...current,
            totalGuesses: current.totalGuesses + 1,
            correctGuesses: current.correctGuesses + (isCorrect ? 1 : 0),
            currentNoteIndex: current.currentNoteIndex + 1,
          }
        : current,
    );
    return isCorrect;
  };

  const handleNextCeremonyNote = () => {
    const nextNote = notes.find((note) => !note.revealed);
    if (nextNote) {
      setCeremonyNoteId(nextNote.id);
    } else {
      setScreen('end');
      setJar((current) => (current ? { ...current, phase: 'ended' } : current));
    }
  };

  const handleStartFresh = () => {
    setJar(null);
    setMembers([]);
    setNotes([]);
    setWaitingMember(null);
    setWaitingCode('');
    setCeremonyNoteId(null);
    setScreen('welcome');
  };

  const handleLoadPhotoClip = useCallback(
    async (note: MemoryNote) =>
      note.photoDataUrl
        ? { dataUrl: note.photoDataUrl, caption: note.photoCaption || '' }
        : null,
    [],
  );

  const handleSetJarPhase = (phase: JarPhase) => {
    setJar((current) => (current ? { ...current, phase } : current));
  };

  const toggleMute = () => {
    const next = !muted;
    soundEngine.muted = next;
    setMuted(next);
    if (!next) soundEngine.playTap();
  };

  return (
    <div className="min-h-screen night-sky-bg relative flex flex-col justify-between overflow-x-hidden">
      <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        {STAR_FIELD.map((star, index) => (
          <span
            key={index}
            className="absolute rounded-full bg-[#fdf6e3] animate-twinkle"
            style={{
              top: star.top,
              left: star.left,
              width: star.size,
              height: star.size,
              animationDelay: star.delay,
            }}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? 'Unmute gentle sounds' : 'Mute gentle sounds'}
        className="fixed top-4 right-4 z-40 w-11 h-11 rounded-full flex items-center justify-center text-[#fdf6e3]/65 hover:text-[#ffc857] hover:bg-[#fdf6e3]/8 transition-colors cursor-pointer"
      >
        {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </button>

      {screen !== 'welcome' && (
        <div className="relative z-10 pr-12">
          <TitleHeader
            variant="compact"
            friends={members}
            onLogoClick={() => {
              soundEngine.playTap();
              if (jar && screen !== 'sealing') {
                setScreen(jar.phase === 'locked' ? 'locked' : 'jar');
              } else {
                setScreen('welcome');
              }
            }}
          />
        </div>
      )}

      <main className="relative z-10 flex-1 flex items-center justify-center w-full">
        <AnimatePresence mode="wait">
          {screen === 'welcome' && (
            <WelcomeView
              key="welcome"
              isOwner
              userName="Friend"
              myJars={myJars}
              busy={false}
              authError={null}
              onStartCloudJar={startJar}
              onStartLocalJar={startJar}
              onOpenExistingJar={handleOpenExistingJar}
              onKnockWithCode={handleKnockWithCode}
            />
          )}

          {screen === 'waiting_at_door' && (
            <WaitingAtDoorView
              key="waiting"
              member={waitingMember}
              joinCode={waitingCode}
              onBack={() => setScreen(jar ? 'door' : 'welcome')}
            />
          )}

          {screen === 'door' && jar && (
            <DoorListView
              key="door"
              jar={jar}
              members={members}
              isHost={isHost}
              isLocalMode
              onAllow={handleAllowMember}
              onReject={handleRejectMember}
              onAddKnocker={handleAddKnocker}
              onProceedToJar={() => {
                handleSetJarPhase('collecting');
                setScreen('jar');
              }}
            />
          )}

          {(screen === 'jar' || screen === 'locked') && jar && (
            <JarStageView
              key={screen}
              jar={jar}
              notes={notes}
              members={members}
              mode={screen === 'locked' ? 'locked' : 'collecting'}
              isHost={isHost}
              bounceKey={bounceKey}
              onDropMemory={() => setScreen('write')}
              onOpenDoorList={() => setScreen('door')}
              onLockJar={() => {
                handleSetJarPhase('locked');
                setScreen('locked');
              }}
              onUnlockToCollect={() => {
                handleSetJarPhase('collecting');
                setScreen('jar');
              }}
              onStartNewYearsEve={() => {
                const firstNote = notes.find((note) => !note.revealed) || notes[0];
                if (!firstNote) return;
                handleSetJarPhase('opening');
                setCeremonyNoteId(firstNote.id);
                setScreen('ceremony');
              }}
              onViewFinale={() => setScreen('end')}
            />
          )}

          {screen === 'write' && jar && (
            <WriteNoteView
              key="write"
              members={members}
              isHost={isHost}
              defaultAuthorName={defaultAuthorName}
              defaultTint={PAPER_TINTS[notes.length % PAPER_TINTS.length]}
              onAddQuickFriend={handleAddQuickFriend}
              onSealNote={handleSealNote}
              onCancel={() => setScreen('jar')}
            />
          )}

          {screen === 'sealing' && sealingDraft && (
            <motion.div
              key="sealing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full"
            >
              <FoldingSealAnimation
                draft={sealingDraft}
                existingNotes={notes}
                pendingNote={pendingNote}
                onComplete={handleSealAnimationComplete}
              />
            </motion.div>
          )}

          {screen === 'ceremony' && jar && activeCeremonyNote && (
            <RevealCeremonyView
              key="ceremony"
              notes={notes}
              members={members}
              currentNote={activeCeremonyNote}
              noteNumber={activeCeremonyIndex}
              totalNotes={notes.length}
              correctCount={correctTotal}
              onLoadPhotoClip={handleLoadPhotoClip}
              onSubmitGuess={handleSubmitGuess}
              onNextNote={handleNextCeremonyNote}
              onFinishCeremony={() => {
                handleSetJarPhase('ended');
                setScreen('end');
              }}
            />
          )}

          {screen === 'end' && jar && (
            <FinaleView
              key="end"
              notes={notes}
              members={members}
              correctGuesses={correctTotal}
              isOwner
              onLoadPhotoClip={handleLoadPhotoClip}
              onStartNewJar={handleStartFresh}
              onBackHome={() => setScreen('welcome')}
            />
          )}
        </AnimatePresence>
      </main>

      <footer className="relative z-10 py-4 text-center text-xs text-[#fdf6e3]/35 flex items-center justify-center gap-3">
        <span>
          {screen === 'ceremony' && revealedSoFar > 0
            ? 'One note at a time'
            : 'Paper & glass · December to New Year’s Eve'}
        </span>
      </footer>
    </div>
  );
}
