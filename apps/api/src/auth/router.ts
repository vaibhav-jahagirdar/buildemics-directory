import { Router } from 'express';
import { asyncHandler } from '../middleware/async-handler.js';
import { callbackFor, emailConfirm, emailLogin, emailReset, emailSignup, login, logout,
  requestEmailCode, session } from './controller.js';
import { attachAuth, requireSupabaseUser } from './supabase.js';

export const authRouter = Router();

authRouter.get('/login', attachAuth, asyncHandler(login));
authRouter.get('/callback', attachAuth, asyncHandler(callbackFor('/profile')));
authRouter.get('/platform/callback', attachAuth, asyncHandler(callbackFor('/platform')));
authRouter.get('/session', attachAuth, requireSupabaseUser, asyncHandler(session));
authRouter.post('/email/signup', attachAuth, asyncHandler(emailSignup));
authRouter.post('/email/login', attachAuth, asyncHandler(emailLogin));
authRouter.post('/email/confirm', attachAuth, asyncHandler(emailConfirm));
authRouter.post('/email/resend', attachAuth, asyncHandler(requestEmailCode('confirmation')));
authRouter.post('/email/recover', attachAuth, asyncHandler(requestEmailCode('recovery')));
authRouter.post('/email/reset', attachAuth, asyncHandler(emailReset));
authRouter.post('/logout', attachAuth, asyncHandler(logout));
