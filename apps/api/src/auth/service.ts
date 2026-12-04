import { ApiError } from '../api-error.js';
import type { AuthError } from '@supabase/supabase-js';
import { pool } from '../db/pool.js';
import type { AuthLocals } from './types.js';

type SupabaseAuth = AuthLocals['auth'];

export function requireAuthSuccess(error: AuthError | null, failure: ApiError): void {
  if (!error) return;
  if (error.status === 429) throw new ApiError('RATE_LIMITED');
  if (!error.status || error.status >= 500) throw new ApiError('AUTH_UNAVAILABLE');
  throw failure;
}

export async function createPasswordAccount(auth: SupabaseAuth, email: string, password: string): Promise<boolean> {
  const { data, error } = await auth.signUp({ email, password });
  if (error?.code === 'user_already_exists' || error?.code === 'email_exists') return false;
  requireAuthSuccess(error, new ApiError('VALIDATION_ERROR', 'Could not create the account. Check your email and password.'));
  return Boolean(data.session && data.user?.email_confirmed_at);
}

export async function loginWithPassword(auth: SupabaseAuth, email: string, password: string): Promise<void> {
  const { data, error } = await auth.signInWithPassword({ email, password });
  const failure = new ApiError('AUTH_REQUIRED', 'Could not sign in. Check your email and password, and confirm your email if you just registered.');
  requireAuthSuccess(error, failure);
  if (!data.session || !data.user?.email_confirmed_at) throw failure;
}

export async function confirmPasswordAccount(auth: SupabaseAuth, email: string, token: string): Promise<void> {
  await verifyEmailCode(auth, email, token, 'email');
}

async function verifyEmailCode(auth: SupabaseAuth, email: string, token: string, type: 'email' | 'recovery') {
  const { data, error } = await auth.verifyOtp({ email, token, type });
  const failure = new ApiError('VALIDATION_ERROR', 'This code is invalid or expired. Request a new code and try again.');
  requireAuthSuccess(error, failure);
  if (!data.session || !data.user?.email_confirmed_at) throw failure;
}

export async function sendEmailCode(auth: SupabaseAuth, email: string, purpose: 'confirmation' | 'recovery'): Promise<void> {
  const { error } = purpose === 'confirmation'
    ? await auth.resend({ type: 'signup', email })
    : await auth.resetPasswordForEmail(email);
  // Both endpoints return the same result whether an email can be sent or the address exists.
  if (error && (!error.status || error.status >= 500)) console.error('Auth email delivery request failed.');
}

export async function replacePassword(auth: SupabaseAuth, email: string, token: string, password: string): Promise<void> {
  await verifyEmailCode(auth, email, token, 'recovery');
  const { error } = await auth.updateUser({ password });
  requireAuthSuccess(error, new ApiError('VALIDATION_ERROR', 'Use a different password. Request a new code if this one was used.'));
  const { error: signOutError } = await auth.signOut({ scope: 'global' });
  if (signOutError) console.error('Could not revoke Supabase sessions after password reset.');
}

export async function googleSignInUrl(auth: SupabaseAuth, callbackUrl: string): Promise<string | null> {
  const { data, error } = await auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: callbackUrl, skipBrowserRedirect: true },
  });
  return error ? null : data?.url || null;
}

export async function exchangeGoogleCode(auth: SupabaseAuth, code: string, flowId?: string): Promise<boolean> {
  const { error } = await auth.exchangeCodeForSession(code, { flowId });
  return !error;
}

export async function signOut(auth: SupabaseAuth): Promise<void> {
  const { error } = await auth.signOut({ scope: 'local' });
  if (error) throw new ApiError('AUTH_UNAVAILABLE', 'Could not sign out. Please try again.');
}

export async function verifySession(auth: SupabaseAuth, issuer: string): Promise<string> {
  const { data, error } = await auth.getClaims();
  if (error && ((error.status ?? 0) >= 500 || error.name === 'AuthRetryableFetchError' || error.name === 'AuthUnknownError')) {
    throw new ApiError('AUTH_UNAVAILABLE');
  }

  const claims = data?.claims;
  if (error || !claims || claims.iss !== issuer || ![claims.aud].flat().includes('authenticated') ||
      claims.role !== 'authenticated' || claims.is_anonymous === true || !claims.sub) {
    throw new ApiError('AUTH_REQUIRED');
  }

  return claims.sub;
}

export async function verifiedSessionEmail(auth: SupabaseAuth, supabaseUserId: string): Promise<string> {
  const { data, error } = await auth.getUser();
  if (error) throw new ApiError('AUTH_UNAVAILABLE', 'Could not verify your account. Try again.');
  const user = data.user;
  if (user?.id !== supabaseUserId || !user.email || !user.email_confirmed_at) {
    throw new ApiError('FORBIDDEN', 'Sign in using the verified email on the invitation.');
  }
  return user.email.trim().toLowerCase();
}

interface LocalUser {
  id: string;
}

export async function resolveLocalUser(supabaseUserId: string): Promise<LocalUser> {
  const { rows: [existing] } = await pool.query<LocalUser>(
    'SELECT id FROM users WHERE supabase_user_id = $1',
    [supabaseUserId],
  );
  if (existing) return existing;

  const { rows: [user] } = await pool.query<LocalUser>(
    `INSERT INTO users (supabase_user_id) VALUES ($1)
     ON CONFLICT (supabase_user_id) DO UPDATE SET supabase_user_id = EXCLUDED.supabase_user_id
     RETURNING id`,
    [supabaseUserId],
  );
  if (!user) throw new Error('Could not resolve the local user.');
  return user;
}
