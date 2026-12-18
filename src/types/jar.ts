export type JarPhase = 'door' | 'collecting' | 'locked' | 'opening' | 'ended';
export type MemberRole = 'host' | 'friend';
export type MemberStatus = 'waiting' | 'allowed' | 'rejected';
export type NoteVisibility = 'everyone' | 'recipient' | 'anonymous';
export type PaperTint = 'cream' | 'warm' | 'honey' | 'blush';

export const SCHEMA_LIMITS = {
  DISPLAY_NAME_MAX: 40,
  NOTE_CONTENT_MAX: 400,
  PHOTO_CAPTION_MAX: 80,
  PHOTO_DATA_URL_MAX: 120000,
} as const;

export interface JarDoc {
  id: string;
  title: string;
  joinCode: string;
  hostUid: string;
  hostName: string;
  phase: JarPhase;
  unlockDate: string;
  noteCount: number;
  correctGuesses: number;
  totalGuesses: number;
  currentNoteIndex: number;
  memberUids: string[];
}

export interface JarMember {
  id: string;
  jarId: string;
  userUid: string;
  displayName: string;
  avatarSeed: number;
  greeting: string;
  role: MemberRole;
  status: MemberStatus;
}

export interface MemoryNote {
  id: string;
  jarId: string;
  authorUid: string;
  authorName: string;
  aboutName: string;
  visibility: NoteVisibility;
  content: string;
  paperTint: PaperTint;
  hasPhoto?: boolean;
  photoDataUrl?: string | null;
  photoCaption?: string;
  foldAngle: number;
  dropOrder: number;
  revealed: boolean;
  guessedName: string;
  wasCorrect: boolean;
}

export type AppScreen =
  | 'welcome'
  | 'waiting_at_door'
  | 'door'
  | 'jar'
  | 'write'
  | 'sealing'
  | 'locked'
  | 'ceremony'
  | 'end';

export interface SealingDraft {
  content: string;
  aboutName: string;
  authorName: string;
  visibility: NoteVisibility;
  paperTint: PaperTint;
  photoDataUrl?: string | null;
  photoCaption?: string;
}
