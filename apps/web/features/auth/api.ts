import { allowSignedOut, api } from '../../lib/api';

export function getSession(signal: AbortSignal) {
  return allowSignedOut(api.get<{ user: { id: string } }>('/auth/session', { signal }));
}

export function signOut() {
  return api.post('/auth/logout');
}
