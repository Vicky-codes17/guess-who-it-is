import { configureAuth } from './auth';

export interface ApiJar {
  jarId: string;
  title: string;
  joinCode?: string;
  hostUid?: string;
  hostName: string;
  phase: 'door' | 'opened';
  unlockDate: string;
  noteCount: number;
  role?: 'owner' | 'member';
  createdAt?: string;
}

export interface ApiMember {
  jarId: string;
  userId: string;
  status: 'pending' | 'approved' | 'rejected';
  displayName: string;
  greeting?: string;
  role?: 'owner';
  requestedAt?: string;
  reviewedAt?: string;
  joinedAt?: string;
}

export interface ApiNote {
  noteId: string;
  content: string;
  visibility: 'everyone' | 'recipients';
  recipientIds?: string[];
  aboutName: string;
  anonymous: boolean;
  paperTint: 'cream' | 'warm' | 'honey' | 'blush';
  hasPhoto: boolean;
  photoCaption: string;
  createdAt?: string;
  authorId?: string;
  isOwnNote: boolean;
  guess?: {
    guessedAuthorId: string;
    correct: boolean;
    points: number;
  };
}

export interface ApiScore {
  userId: string;
  displayName: string;
  score: number;
}

export interface PhotoUpload {
  url: string;
  fields: Record<string, string>;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, '');

async function idToken(): Promise<string> {
  await configureAuth();
  const { fetchAuthSession } = await import('aws-amplify/auth');
  const session = await fetchAuthSession();
  const token = session.tokens?.idToken?.toString();
  if (!token) throw new Error('Sign in before using the memory jar.');
  return token;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  if (!API_BASE_URL) throw new Error('Set VITE_API_BASE_URL in .env.local.');
  const token = await idToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', token);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });
  const text = await response.text();
  let payload: unknown = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`API returned an invalid response (${response.status}).`);
    }
  }
  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'message' in payload &&
      typeof payload.message === 'string'
        ? payload.message
        : `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return payload as T;
}

export async function uploadNotePhoto(
  noteId: string,
  dataUrl: string,
): Promise<void> {
  const photo = await fetch(dataUrl).then((response) => response.blob());
  const upload = await apiRequest<PhotoUpload>(
    `/notes/${encodeURIComponent(noteId)}/photo-upload`,
    {
      method: 'POST',
      body: JSON.stringify({
        contentType: photo.type || 'image/jpeg',
        contentLength: photo.size,
      }),
    },
  );
  const form = new FormData();
  Object.entries(upload.fields).forEach(([key, value]) => form.append(key, value));
  form.append('file', photo, 'memory.jpg');

  const stored = await fetch(upload.url, { method: 'POST', body: form });
  if (!stored.ok) throw new Error(`Photo upload failed (${stored.status}).`);
  await apiRequest(`/notes/${encodeURIComponent(noteId)}/photo`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function loadNotePhoto(noteId: string): Promise<string> {
  const { url } = await apiRequest<{ url: string }>(
    `/notes/${encodeURIComponent(noteId)}/photo-url`,
  );
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Photo download failed (${response.status}).`);
  const blob = await response.blob();
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read the downloaded photo.'));
    };
    reader.onerror = () => reject(new Error('Could not read the downloaded photo.'));
    reader.readAsDataURL(blob);
  });
}
