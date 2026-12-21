import { AnimatePresence, motion } from 'motion/react';
import { Volume2, VolumeX } from 'lucide-react';
import { useAuth } from 'react-oidc-context';
import { useCallback, useEffect, useState } from 'react';
import { DoorListView } from './components/DoorListView';
import { FinaleView } from './components/FinaleView';
import { FoldingSealAnimation } from './components/FoldingSealAnimation';
import { JarStageView } from './components/JarStageView';
import { RevealCeremonyView } from './components/RevealCeremonyView';
import { TitleHeader } from './components/TitleHeader';
import { WaitingAtDoorView } from './components/WaitingAtDoorView';
import { WelcomeView } from './components/WelcomeView';
import { WriteNoteView } from './components/WriteNoteView';
import {
  apiRequest,
  loadNotePhoto,
  uploadNotePhoto,
  type ApiJar,
  type ApiMember,
  type ApiNote,
  type ApiScore,
} from './lib/api';
import {
  confirmAccount,
  getAuthenticatedUser,
  registerAccount,
  signInAccount,
  signOutAccount,
  type AuthUser,
} from './lib/auth';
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

interface LoadedJar {
  jar: JarDoc;
  members: JarMember[];
  notes: MemoryNote[];
  isOwner: boolean;
}

interface ResultsResponse {
  scores: ApiScore[];
  notes: ApiNote[];
}

function avatarSeed(name: string): number {
  return Array.from(name).reduce((seed, character) => (seed * 31 + character.charCodeAt(0)) % 12, 0);
}

function mapJar(apiJar: ApiJar, userId: string): JarDoc {
  return {
    id: apiJar.jarId,
    title: apiJar.title,
    joinCode: apiJar.joinCode || '',
    hostUid: apiJar.hostUid || (apiJar.role === 'owner' ? userId : ''),
    hostName: apiJar.hostName || 'Jar host',
    phase: apiJar.phase === 'opened' ? 'ended' : 'door',
    unlockDate: apiJar.unlockDate || '',
    noteCount: apiJar.noteCount || 0,
    correctGuesses: 0,
    totalGuesses: 0,
    currentNoteIndex: 0,
    memberUids: [],
  };
}

function mapMember(member: ApiMember, jarId: string, hostUid: string): JarMember {
  const status =
    member.status === 'approved'
      ? 'allowed'
      : member.status === 'rejected'
        ? 'rejected'
        : 'waiting';
  return {
    id: member.userId,
    jarId,
    userUid: member.userId,
    displayName: member.displayName,
    avatarSeed: avatarSeed(member.displayName),
    greeting: member.greeting || '',
    role: member.userId === hostUid || member.role === 'owner' ? 'host' : 'friend',
    status,
  };
}

function mapNotes(
  apiNotes: ApiNote[],
  members: JarMember[],
  currentUser: AuthUser,
): MemoryNote[] {
  const names = new Map(members.map((member) => [member.userUid, member.displayName]));
  return [...apiNotes]
    .sort((left, right) => (left.createdAt || '').localeCompare(right.createdAt || ''))
    .map((note, index) => {
      const authorUid = note.authorId || '';
      const guessedName = note.guess
        ? names.get(note.guess.guessedAuthorId) || ''
        : '';
      return {
        id: note.noteId,
        jarId: '',
        authorUid,
        authorName: names.get(authorUid) || (note.isOwnNote ? currentUser.name : ''),
        aboutName: note.aboutName || 'Everyone',
        visibility: note.anonymous
          ? 'anonymous'
          : note.visibility === 'recipients'
            ? 'recipient'
            : 'everyone',
        content: note.content,
        paperTint: note.paperTint || 'cream',
        hasPhoto: note.hasPhoto,
        photoDataUrl: null,
        photoCaption: note.photoCaption || '',
        foldAngle: index % 2 === 0 ? -8 : 7,
        dropOrder: index,
        revealed: note.isOwnNote || Boolean(note.guess),
        guessedName,
        wasCorrect: note.guess?.correct || false,
      };
    });
}

function apiPath(id: string): string {
  return encodeURIComponent(id);
}

export default function App() {
  const oidcAuth = useAuth();
  const [screen, setScreen] = useState<AppScreen>('welcome');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authBusy, setAuthBusy] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [appError, setAppError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [jar, setJar] = useState<JarDoc | null>(null);
  const [jarIsOwner, setJarIsOwner] = useState(false);
  const [myJars, setMyJars] = useState<JarDoc[]>([]);
  const [members, setMembers] = useState<JarMember[]>([]);
  const [notes, setNotes] = useState<MemoryNote[]>([]);
  const [sealingDraft, setSealingDraft] = useState<SealingDraft | null>(null);
  const [pendingNote, setPendingNote] = useState<MemoryNote | null>(null);
  const [waitingMember, setWaitingMember] = useState<JarMember | null>(null);
  const [waitingCode, setWaitingCode] = useState('');
  const [waitingJarId, setWaitingJarId] = useState('');
  const [ceremonyNoteId, setCeremonyNoteId] = useState<string | null>(null);
  const [bounceKey, setBounceKey] = useState(0);
  const [muted, setMuted] = useState(false);
  const [myScore, setMyScore] = useState(0);

  const userId = authUser?.id || '';
  const isHost = jarIsOwner;
  const initialJoinCode =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('code') || ''
      : '';
  const defaultAuthorName = authUser?.name || 'Friend';
  const guessableNotes = notes.filter((note) => note.authorUid !== userId);
  const activeCeremonyNote =
    guessableNotes.find((note) => note.id === ceremonyNoteId && !note.revealed) ||
    guessableNotes.find((note) => !note.revealed) ||
    null;
  const correctTotal = guessableNotes.filter(
    (note) => note.revealed && note.wasCorrect,
  ).length;
  const activeCeremonyIndex = activeCeremonyNote
    ? guessableNotes.findIndex((note) => note.id === activeCeremonyNote.id) + 1
    : 1;

  const loadMyJars = async (user: AuthUser): Promise<JarDoc[]> => {
    const result = await apiRequest<{ jars: ApiJar[] }>(
      `/users/${apiPath(user.id)}/jars`,
    );
    const jars = result.jars.map((item) => mapJar(item, user.id));
    setMyJars(jars);
    return jars;
  };

  const loadJarData = async (summary: ApiJar, user: AuthUser): Promise<LoadedJar> => {
    const ownerFromSummary =
      summary.role === 'owner' || summary.hostUid === user.id;
    const id = summary.jarId;
    const [details, memberResult, noteResult] = await Promise.all([
      apiRequest<ApiJar>(`/jars/${apiPath(id)}`),
      apiRequest<{ members: ApiMember[] }>(
        `/jars/${apiPath(id)}/members?includeHost=true`,
      ),
      apiRequest<{ notes: ApiNote[] }>(`/jars/${apiPath(id)}/notes`),
    ]);
    const isOwner = ownerFromSummary || details.hostUid === user.id;
    const requests = isOwner
      ? await apiRequest<{ requests: ApiMember[] }>(
          `/jars/${apiPath(id)}/requests`,
        )
      : { requests: [] };
    const hostUid = details.hostUid || (isOwner ? user.id : '');
    const uniqueMembers = new Map<string, ApiMember>();
    memberResult.members.forEach((member) => uniqueMembers.set(member.userId, member));
    requests.requests.forEach((member) => uniqueMembers.set(member.userId, member));
    const loadedMembers = [...uniqueMembers.values()].map((member) =>
      mapMember(member, id, hostUid),
    );
    const loadedNotes = mapNotes(noteResult.notes, loadedMembers, user).map((note) => ({
      ...note,
      jarId: id,
    }));
    const loadedJar = mapJar(details, user.id);
    loadedJar.memberUids = loadedMembers
      .filter((member) => member.status === 'allowed')
      .map((member) => member.userUid);

    return { jar: loadedJar, members: loadedMembers, notes: loadedNotes, isOwner };
  };

  const showResults = async (
    jarId: string,
    participants: JarMember[],
    user: AuthUser,
  ) => {
    const result = await apiRequest<ResultsResponse>(
      `/jars/${apiPath(jarId)}/results`,
    );
    const finalNotes = mapNotes(result.notes, participants, user).map((note) => ({
      ...note,
      jarId,
    }));
    setNotes(finalNotes);
    setMyScore(result.scores.find((score) => score.userId === user.id)?.score || 0);
    setJar((current) => (current ? { ...current, phase: 'ended' } : current));
    setScreen('end');
  };

  useEffect(() => {
    if (oidcAuth.isLoading) return;

    let active = true;
    (async () => {
      try {
        const user = await getAuthenticatedUser();
        if (!active) return;
        setAuthUser(user);
        if (user) {
          const response = await apiRequest<{ jars: ApiJar[] }>(
            `/users/${apiPath(user.id)}/jars`,
          );
          if (active) setMyJars(response.jars.map((item) => mapJar(item, user.id)));
        }
      } catch (reason) {
        if (active) {
          setAuthError(
            reason instanceof Error ? reason.message : 'Could not load your account.',
          );
        }
      } finally {
        if (active) setAuthBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [oidcAuth.isLoading, oidcAuth.user]);

  const handleSignIn = async (email: string, password: string): Promise<void> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const user = await signInAccount(email, password);
      setAuthUser(user);
      await loadMyJars(user);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignUp = async (
    email: string,
    name: string,
    password: string,
  ): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const needsConfirmation = await registerAccount(email, name, password);
      if (!needsConfirmation) {
        const user = await signInAccount(email, password);
        setAuthUser(user);
        await loadMyJars(user);
      }
      return needsConfirmation;
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfirmSignUp = async (
    email: string,
    code: string,
    password: string,
  ) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const user = await confirmAccount(email, code, password);
      setAuthUser(user);
      await loadMyJars(user);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = () => {
    void signOutAccount()
      .then(() => {
        setAuthUser(null);
        setMyJars([]);
        setJar(null);
        setMembers([]);
        setNotes([]);
        setScreen('welcome');
        setAuthError(null);
        setAppError(null);
      })
      .catch((reason: unknown) => {
        setAppError(reason instanceof Error ? reason.message : 'Could not sign out.');
      });
  };

  const refreshMyJars = async () => {
    if (!authUser) return;
    await loadMyJars(authUser);
  };

  const deleteJar = async (target: JarDoc) => {
    if (!authUser || target.hostUid !== authUser.id) {
      setAppError('Only the jar owner can delete it.');
      return;
    }

    setBusy(true);
    setAppError(null);
    try {
      await apiRequest(`/jars/${apiPath(target.id)}`, { method: 'DELETE' });
      setMyJars((current) => current.filter((item) => item.id !== target.id));
      if (jar?.id === target.id) {
        setJar(null);
        setJarIsOwner(false);
        setMembers([]);
        setNotes([]);
        setScreen('welcome');
      }
    } catch (reason) {
      setAppError(reason instanceof Error ? reason.message : 'Could not delete the jar.');
    } finally {
      setBusy(false);
    }
  };

  const startJar = (hostName: string) => {
    if (!authUser) return;
    setBusy(true);
    setAppError(null);
    void (async () => {
      try {
        const created = await apiRequest<ApiJar>('/jars', {
          method: 'POST',
          body: JSON.stringify({
            title: `${hostName.trim() || authUser.name}'s December Jar`,
            hostName: hostName.trim() || authUser.name,
            unlockDate: '',
          }),
        });
        const loaded = await loadJarData(created, authUser);
        setJar(loaded.jar);
        setJarIsOwner(loaded.isOwner);
        setMembers(loaded.members);
        setNotes(loaded.notes);
        setScreen('door');
        await refreshMyJars();
      } catch (reason) {
        setAppError(reason instanceof Error ? reason.message : 'Could not create the jar.');
      } finally {
        setBusy(false);
      }
    })();
  };

  const activateLoadedJar = async (
    loaded: LoadedJar,
    user: AuthUser,
    memberLandingScreen: 'door' | 'jar',
  ) => {
    setJar(loaded.jar);
    setJarIsOwner(loaded.isOwner);
    setMembers(loaded.members);
    setNotes(loaded.notes);
    setWaitingMember(null);
    setWaitingJarId('');

    if (loaded.jar.phase === 'ended') {
      const next = loaded.notes.find(
        (note) => note.authorUid !== user.id && !note.revealed,
      );
      if (next) {
        setCeremonyNoteId(next.id);
        setScreen('ceremony');
      } else {
        await showResults(loaded.jar.id, loaded.members, user);
      }
    } else {
      setScreen(loaded.isOwner ? 'door' : memberLandingScreen);
    }
  };

  const openExistingJar = (existingJar: JarDoc) => {
    if (!authUser) return;
    setBusy(true);
    setAppError(null);
    void (async () => {
      try {
        const loaded = await loadJarData(
          {
            jarId: existingJar.id,
            title: existingJar.title,
            joinCode: existingJar.joinCode,
            hostUid: existingJar.hostUid,
            hostName: existingJar.hostName,
            phase: existingJar.phase === 'ended' ? 'opened' : 'door',
            unlockDate: existingJar.unlockDate,
            noteCount: existingJar.noteCount,
            role: existingJar.hostUid === authUser.id ? 'owner' : 'member',
          },
          authUser,
        );
        await activateLoadedJar(loaded, authUser, 'jar');
      } catch (reason) {
        setAppError(reason instanceof Error ? reason.message : 'Could not open this jar.');
      } finally {
        setBusy(false);
      }
    })();
  };

  const handleKnockWithCode = async (code: string, greeting: string) => {
    if (!authUser) throw new Error('Sign in before joining a jar.');
    const member = await apiRequest<ApiMember>('/join', {
      method: 'POST',
      body: JSON.stringify({ joinCode: code, greeting }),
    });
    if (member.status === 'approved') {
      const loaded = await loadJarData(
        {
          jarId: member.jarId,
          title: '',
          hostName: '',
          phase: 'door',
          unlockDate: '',
          noteCount: 0,
          role: 'member',
        },
        authUser,
      );
      await activateLoadedJar(loaded, authUser, 'jar');
      await refreshMyJars();
      return;
    }

    const waiting = mapMember(member, member.jarId, '');
    setWaitingCode(code);
    setWaitingJarId(member.jarId);
    setWaitingMember(waiting);
    setScreen('waiting_at_door');
  };

  const refreshWaitingRequest = async () => {
    if (!authUser || !waitingJarId) return;
    const result = await apiRequest<{ membership: ApiMember; jar: ApiJar }>(
      `/jars/${apiPath(waitingJarId)}/membership`,
    );
    const updatedMember = mapMember(result.membership, waitingJarId, '');
    setWaitingMember(updatedMember);
    if (result.membership.status === 'approved') {
      const loaded = await loadJarData(result.jar, authUser);
      await activateLoadedJar(loaded, authUser, 'jar');
      await refreshMyJars();
    }
  };

  const handleAllowMember = async (member: JarMember) => {
    if (!jar) return;
    const updated = await apiRequest<ApiMember>(
      `/jars/${apiPath(jar.id)}/members/${apiPath(member.userUid)}`,
      { method: 'PUT', body: JSON.stringify({ status: 'approved' }) },
    );
    setMembers((current) =>
      current.map((item) =>
        item.id === member.id
          ? { ...item, status: 'allowed', greeting: updated.greeting || item.greeting }
          : item,
      ),
    );
  };

  const handleRejectMember = async (member: JarMember) => {
    if (!jar) return;
    await apiRequest<ApiMember>(
      `/jars/${apiPath(jar.id)}/members/${apiPath(member.userUid)}`,
      { method: 'PUT', body: JSON.stringify({ status: 'rejected' }) },
    );
    setMembers((current) =>
      current.map((item) =>
        item.id === member.id ? { ...item, status: 'rejected' } : item,
      ),
    );
  };

  const refreshDoorList = async () => {
    if (!jar || !authUser) return;
    const summary: ApiJar = {
      jarId: jar.id,
      title: jar.title,
      joinCode: jar.joinCode,
      hostUid: jar.hostUid,
      hostName: jar.hostName,
      phase: jar.phase === 'ended' ? 'opened' : 'door',
      unlockDate: jar.unlockDate,
      noteCount: jar.noteCount,
      role: isHost ? 'owner' : 'member',
    };
    const loaded = await loadJarData(summary, authUser);
    setJar(loaded.jar);
    setMembers(loaded.members);
    setNotes(loaded.notes);
  };

  const handleSealNote = async (draft: SealingDraft) => {
    if (!jar || !authUser) throw new Error('Choose a jar before writing a note.');
    const recipientIds =
      draft.visibility === 'recipient'
        ? members
            .filter(
              (member) =>
                member.status === 'allowed' &&
                member.displayName === draft.aboutName,
            )
            .map((member) => member.userUid)
        : [];
    if (draft.visibility === 'recipient' && recipientIds.length === 0) {
      throw new Error('Choose an approved jar member for this private note.');
    }

    const created = await apiRequest<ApiNote>(`/jars/${apiPath(jar.id)}/notes`, {
      method: 'POST',
      body: JSON.stringify({
        content: draft.content,
        visibility: draft.visibility === 'recipient' ? 'recipients' : 'everyone',
        recipientIds,
        aboutName: draft.aboutName,
        anonymous: draft.visibility === 'anonymous',
        paperTint: draft.paperTint,
        photoCaption: draft.photoCaption || '',
      }),
    });
    let savedNote = created;
    if (draft.photoDataUrl) {
      try {
        await uploadNotePhoto(created.noteId, draft.photoDataUrl);
        savedNote = { ...created, hasPhoto: true };
      } catch (reason) {
        try {
          await apiRequest(`/notes/${apiPath(created.noteId)}`, { method: 'DELETE' });
        } catch (cleanupReason) {
          const cleanupMessage =
            cleanupReason instanceof Error
              ? cleanupReason.message
              : 'The saved note could not be removed.';
          throw new Error(
            `Photo upload failed; note cleanup also failed: ${cleanupMessage}`,
          );
        }
        throw reason;
      }
    }

    const note = {
      ...mapNotes([savedNote], members, authUser)[0],
      jarId: jar.id,
      photoDataUrl: draft.photoDataUrl || null,
    };
    setSealingDraft(draft);
    setPendingNote(note);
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
    guessedAuthorId: string,
  ): Promise<boolean> => {
    if (!authUser || !jar) throw new Error('Sign in before guessing.');
    const result = await apiRequest<{
      correct: boolean;
      authorId: string;
      guessedAuthorId: string;
    }>(`/notes/${apiPath(note.id)}/guess`, {
      method: 'POST',
      body: JSON.stringify({ guessedAuthorId }),
    });
    const people = new Map(members.map((member) => [member.userUid, member.displayName]));
    setNotes((current) =>
      current.map((item) =>
        item.id === note.id
          ? {
              ...item,
              authorUid: result.authorId,
              authorName: people.get(result.authorId) || 'Jar member',
              revealed: true,
              guessedName: people.get(guessedAuthorId) || '',
              wasCorrect: result.correct,
            }
          : item,
      ),
    );
    setJar((current) =>
      current
        ? {
            ...current,
            totalGuesses: current.totalGuesses + 1,
            correctGuesses: current.correctGuesses + (result.correct ? 1 : 0),
            currentNoteIndex: current.currentNoteIndex + 1,
          }
        : current,
    );
    return result.correct;
  };

  const finishCeremony = async () => {
    if (!jar || !authUser) return;
    setBusy(true);
    setAppError(null);
    try {
      await showResults(jar.id, members, authUser);
    } catch (reason) {
      setAppError(reason instanceof Error ? reason.message : 'Could not load the results.');
    } finally {
      setBusy(false);
    }
  };

  const handleNextCeremonyNote = () => {
    const nextNote = guessableNotes.find((note) => !note.revealed);
    if (nextNote) {
      setCeremonyNoteId(nextNote.id);
    } else {
      void finishCeremony();
    }
  };

  const handleOpenJar = () => {
    if (!jar || !authUser) return;
    setBusy(true);
    setAppError(null);
    void (async () => {
      try {
        await apiRequest(`/jars/${apiPath(jar.id)}/open`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        const result = await apiRequest<{ notes: ApiNote[] }>(
          `/jars/${apiPath(jar.id)}/notes`,
        );
        const openedNotes = mapNotes(result.notes, members, authUser).map((note) => ({
          ...note,
          jarId: jar.id,
        }));
        setNotes(openedNotes);
        setJar((current) => (current ? { ...current, phase: 'ended' } : current));
        const next = openedNotes.find(
          (note) => note.authorUid !== authUser.id && !note.revealed,
        );
        if (next) {
          setCeremonyNoteId(next.id);
          setScreen('ceremony');
        } else {
          await showResults(jar.id, members, authUser);
        }
      } catch (reason) {
        setAppError(reason instanceof Error ? reason.message : 'Could not open this jar.');
      } finally {
        setBusy(false);
      }
    })();
  };

  const handleStartFresh = () => {
    setJar(null);
    setJarIsOwner(false);
    setMembers([]);
    setNotes([]);
    setWaitingMember(null);
    setWaitingCode('');
    setWaitingJarId('');
    setCeremonyNoteId(null);
    setMyScore(0);
    setScreen('welcome');
  };

  const handleLoadPhotoClip = useCallback(
    async (note: MemoryNote) => {
      if (!note.hasPhoto) return null;
      return {
        dataUrl: note.photoDataUrl || (await loadNotePhoto(note.id)),
        caption: note.photoCaption || '',
      };
    },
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

      {appError && (
        <div
          role="alert"
          className="relative z-20 mx-auto mt-3 flex max-w-xl items-center gap-3 rounded-xl border border-red-300/30 bg-red-950/70 px-4 py-3 text-sm text-red-100"
        >
          <span className="flex-1">{appError}</span>
          <button
            type="button"
            onClick={() => setAppError(null)}
            className="min-h-[32px] px-2 underline underline-offset-2 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="relative z-10 flex-1 flex items-center justify-center w-full">
        <AnimatePresence mode="wait">
          {screen === 'welcome' && (
            <WelcomeView
              key="welcome"
              isOwner={Boolean(authUser)}
              currentUserId={authUser?.id || ''}
              userName={authUser?.name || 'Friend'}
              myJars={myJars}
              initialJoinCode={initialJoinCode}
              busy={busy}
              authBusy={authBusy}
              authError={authError}
              onSignIn={handleSignIn}
              onSignUp={handleSignUp}
              onConfirmSignUp={handleConfirmSignUp}
              onSignOut={handleSignOut}
              onStartCloudJar={startJar}
              onOpenExistingJar={openExistingJar}
              onDeleteJar={(target) => void deleteJar(target)}
              onKnockWithCode={handleKnockWithCode}
            />
          )}

          {screen === 'waiting_at_door' && (
            <WaitingAtDoorView
              key="waiting"
              member={waitingMember}
              joinCode={waitingCode}
              onRefresh={refreshWaitingRequest}
              onBack={() => {
                setWaitingMember(null);
                setWaitingJarId('');
                setScreen('welcome');
              }}
            />
          )}

          {screen === 'door' && jar && (
            <DoorListView
              key="door"
              jar={jar}
              members={members}
              isHost={isHost}
              onAllow={handleAllowMember}
              onReject={handleRejectMember}
              onRefresh={refreshDoorList}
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
              onStartNewYearsEve={handleOpenJar}
              onViewFinale={() => void finishCeremony()}
            />
          )}

          {screen === 'write' && jar && (
            <WriteNoteView
              key="write"
              members={members}
              defaultAuthorName={defaultAuthorName}
              defaultTint={PAPER_TINTS[notes.length % PAPER_TINTS.length]}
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

          {screen === 'ceremony' && jar && activeCeremonyNote && authUser && (
            <RevealCeremonyView
              key="ceremony"
              notes={notes}
              members={members}
              currentNote={activeCeremonyNote}
              currentUserId={authUser.id}
              noteNumber={activeCeremonyIndex}
              totalNotes={guessableNotes.length}
              correctCount={correctTotal}
              onLoadPhotoClip={handleLoadPhotoClip}
              onSubmitGuess={handleSubmitGuess}
              onNextNote={handleNextCeremonyNote}
              onFinishCeremony={() => void finishCeremony()}
            />
          )}

          {screen === 'end' && jar && (
            <FinaleView
              key="end"
              notes={notes}
              members={members}
              correctGuesses={myScore || correctTotal}
              isOwner={isHost}
              onLoadPhotoClip={handleLoadPhotoClip}
              onStartNewJar={handleStartFresh}
              onBackHome={() => setScreen('welcome')}
            />
          )}
        </AnimatePresence>
      </main>

      {busy && (
        <p className="relative z-10 pb-3 text-center text-xs text-[#fdf6e3]/60">
          Saving your jar…
        </p>
      )}
      {screen !== 'welcome' && (
        <footer className="relative z-10 py-3 text-center text-[10px] tracking-wide text-[#fdf6e3]/20">
          A little jar for the moments that stay.
        </footer>
      )}
    </div>
  );
}
