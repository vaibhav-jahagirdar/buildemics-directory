import { allowSignedOut, api } from '../../lib/api';

type Role = 'owner' | 'admin';
type Admin = { user_id: string; email: string };
type Invitation = { id: string; email: string; expires_at: string };
type Access = { admins: Admin[]; invitations: Invitation[] };

export function getPlatformSession(signal: AbortSignal) {
  return allowSignedOut(api.get<{ role: Role | null }>('/platform/session', { signal }));
}

export async function getPlatformAccess(signal: AbortSignal) {
  return (await api.get<Access>('/platform/access', { signal })).data;
}

export const acceptInvitation = (code: string) => api.post('/platform/invitations/accept', { code });
export const updateResearcherBadge = (body: { slug: string; isResearcher: boolean }) =>
  api.patch('/platform/researcher-badge', body);
export const createInvitation = async (email: string) =>
  (await api.post<{ invitation: Invitation; code: string }>('/platform/invitations', { email })).data;
export const cancelInvitation = (id: string) => api.delete(`/platform/invitations/${id}`);
export const revokeAdmin = (id: string) => api.delete(`/platform/admins/${id}`);
