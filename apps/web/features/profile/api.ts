import type {
  ProfileEditorState, ProfileGenerationRun, Publication, PublishProfileRequest, SaveDraftRequest, UpdateConsentRequest,
} from '@buildemics/contracts/profile';
import { allowSignedOut, api } from '../../lib/api';

export function getProfileEditor(signal: AbortSignal) {
  return allowSignedOut(api.get<ProfileEditorState>('/profiles/me', { signal }));
}

export async function saveProfileDraft(body: SaveDraftRequest) {
  return (await api.put<ProfileEditorState>('/profiles/me/draft', body)).data;
}

export async function updateProfileConsent(body: UpdateConsentRequest) {
  return (await api.patch<Publication>('/profiles/me/consent', body)).data;
}

export async function publishProfile(body: PublishProfileRequest) {
  return (await api.post<Publication>('/profiles/me/publish', body)).data;
}

export async function submitProfileGeneration(materials: FormData) {
  return (await api.post<{ runId: string }>('/profiles/me/generations', materials)).data;
}

export async function getProfileGeneration(runId: string | null, signal: AbortSignal) {
  const path = runId ? encodeURIComponent(runId) : 'latest';
  return (await api.get<ProfileGenerationRun | null>(`/profiles/me/generations/${path}`, { signal })).data;
}
