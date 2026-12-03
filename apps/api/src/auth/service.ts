import { ApiError } from '../api-error.js';
import { pool } from '../db/pool.js';
import type { AuthLocals } from './types.js';

type SupabaseAuth = AuthLocals['auth'];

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
