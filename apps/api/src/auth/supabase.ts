import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import type { NextFunction } from 'express';
import { ApiError } from '../api-error.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { verifySession } from './service.js';
import type { AuthRequest, AuthResponse } from './types.js';

export function attachAuth(req: AuthRequest, res: AuthResponse, next: NextFunction) {
  res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });

  const { APP_ORIGIN, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;
  if (!APP_ORIGIN || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new ApiError('AUTH_UNAVAILABLE');
  }

  const appUrl = URL.parse(APP_ORIGIN);
  const authUrl = URL.parse(SUPABASE_URL);
  if (!appUrl || !authUrl || !['http:', 'https:'].includes(appUrl.protocol) ||
      !['http:', 'https:'].includes(authUrl.protocol)) {
    throw new ApiError('AUTH_UNAVAILABLE');
  }
  const cookies = new Map<string, string>();
  for (const { name, value } of parseCookieHeader(req.headers.cookie ?? '')) {
    if (value !== undefined) cookies.set(name, value);
  }

  res.locals.appOrigin = appUrl.origin;
  res.locals.authIssuer = `${authUrl.origin}/auth/v1`;
  const { auth } = createServerClient(authUrl.origin, SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: { httpOnly: true, sameSite: 'lax', secure: appUrl.protocol === 'https:' },
    cookies: {
      encode: 'tokens-only',
      getAll: () => Array.from(cookies, ([name, value]) => ({ name, value })),
      setAll(cookiesToSet, headers) {
        for (const { name, value, options } of cookiesToSet) {
          if (options.maxAge === 0) cookies.delete(name);
          else cookies.set(name, value);
          res.append('Set-Cookie', serializeCookieHeader(name, value, options));
        }
        res.set(headers ?? {});
      },
    },
  });
  res.locals.auth = auth;

  next();
}

export const requireSupabaseUser = asyncHandler(async (_req: AuthRequest, res: AuthResponse, next: NextFunction) => {
  res.locals.supabaseUserId = await verifySession(res.locals.auth, res.locals.authIssuer);
  next();
});

export function isolatedEmailAuth(res: AuthResponse): AuthResponse['locals']['auth'] {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new ApiError('AUTH_UNAVAILABLE');
  // OTP recovery gets its own in-memory session and never writes browser cookies.
  return createClient(new URL(res.locals.authIssuer).origin, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth;
}
