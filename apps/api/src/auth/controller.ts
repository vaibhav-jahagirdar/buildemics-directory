import { ApiError } from '../api-error.js';
import { requireSameOrigin, sessionUserId } from './http.js';
import { confirmPasswordAccount, createPasswordAccount, exchangeGoogleCode, googleSignInUrl, loginWithPassword,
  replacePassword, resolveLocalUser, sendEmailCode, signOut } from './service.js';
import { isolatedEmailAuth } from './supabase.js';
import type { AuthRequest, AuthResponse } from './types.js';
import { callbackQuery, confirmEmailBody, emailBody, loginQuery, passwordLoginBody, passwordSignupBody,
  resetPasswordBody } from './validators.js';
import type { ZodType } from 'zod';

export async function login(req: AuthRequest, res: AuthResponse) {
  const query = loginQuery.safeParse(req.query);
  if (!query.success) throw new ApiError('VALIDATION_ERROR', 'Invalid sign-in destination.');

  const { appOrigin, auth } = res.locals;
  const isPlatform = query.data.portal === 'platform';
  const callbackPath = isPlatform ? '/api/auth/platform/callback' : '/api/auth/callback';
  const url = await googleSignInUrl(auth, `${appOrigin}${callbackPath}`);
  return res.redirect(303, url ?? `${isPlatform ? '/platform' : '/sign-in'}?auth=failed`);
}

export function callbackFor(destination: '/profile' | '/platform') {
  return async function callback(req: AuthRequest, res: AuthResponse) {
    const query = callbackQuery.safeParse(req.query);
    const failure = `${destination === '/platform' ? '/platform' : '/sign-in'}?auth=failed`;
    if (!query.success) return res.redirect(303, failure);

    const { code, sb_flow_id: flowId } = query.data;
    const signedIn = await exchangeGoogleCode(res.locals.auth, code, flowId);
    return res.redirect(303, signedIn ? destination : failure);
  };
}

export async function session(_req: AuthRequest, res: AuthResponse) {
  const user = await resolveLocalUser(sessionUserId(res));
  return res.json({ user });
}

export async function logout(req: AuthRequest, res: AuthResponse) {
  requireSameOrigin(req, res);
  await signOut(res.locals.auth);
  return res.sendStatus(204);
}

function readEmailRequest<T>(req: AuthRequest, res: AuthResponse, schema: ZodType<T>, message: string): T {
  requireSameOrigin(req, res);
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw new ApiError('VALIDATION_ERROR', message);
  return parsed.data;
}

const invalidCredentials = 'Enter a valid email address and password.';
const invalidNewPassword = 'Enter a valid email and a password of at least 12 characters and at most 72 bytes.';

export async function emailSignup(req: AuthRequest, res: AuthResponse) {
  const { email, password } = readEmailRequest(req, res, passwordSignupBody, invalidNewPassword);
  const signedIn = await createPasswordAccount(res.locals.auth, email, password);
  res.status(signedIn ? 200 : 202).json({ signedIn });
}

export async function emailLogin(req: AuthRequest, res: AuthResponse) {
  const { email, password } = readEmailRequest(req, res, passwordLoginBody, invalidCredentials);
  await loginWithPassword(res.locals.auth, email, password);
  res.sendStatus(204);
}

export async function emailConfirm(req: AuthRequest, res: AuthResponse) {
  const { email, token } = readEmailRequest(req, res, confirmEmailBody, 'Enter your email address and the code from your email.');
  await confirmPasswordAccount(res.locals.auth, email, token);
  res.sendStatus(204);
}

export function requestEmailCode(purpose: 'confirmation' | 'recovery') {
  return async (req: AuthRequest, res: AuthResponse) => {
    const { email } = readEmailRequest(req, res, emailBody, 'Enter a valid email address.');
    await sendEmailCode(isolatedEmailAuth(res), email, purpose);
    res.sendStatus(202);
  };
}

export async function emailReset(req: AuthRequest, res: AuthResponse) {
  const { email, token, password } = readEmailRequest(req, res, resetPasswordBody,
    'Enter your email, password reset code, and a new password of at least 12 characters and at most 72 bytes.');
  await replacePassword(isolatedEmailAuth(res), email, token, password);
  res.sendStatus(204);
}
