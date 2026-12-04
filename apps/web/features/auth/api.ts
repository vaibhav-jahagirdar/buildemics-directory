import { allowSignedOut, api } from '../../lib/api';

export function getSession(signal: AbortSignal) {
  return allowSignedOut(api.get<{ user: { id: string } }>('/auth/session', { signal }));
}

export function signOut() {
  return api.post('/auth/logout');
}

export function signInWithEmail(email: string, password: string) {
  return api.post('/auth/email/login', { email, password });
}

export async function signUpWithEmail(email: string, password: string) {
  const { data } = await api.post<{ signedIn: boolean }>('/auth/email/signup', { email, password });
  return data.signedIn;
}

export function confirmEmail(email: string, token: string) {
  return api.post('/auth/email/confirm', { email, token });
}

export function resendConfirmation(email: string) {
  return api.post('/auth/email/resend', { email });
}

export function requestPasswordReset(email: string) {
  return api.post('/auth/email/recover', { email });
}

export function resetPassword(email: string, token: string, password: string) {
  return api.post('/auth/email/reset', { email, token, password });
}
