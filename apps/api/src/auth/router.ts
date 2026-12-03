import { Router } from 'express';
import { asyncHandler } from '../middleware/async-handler.js';
import { callbackFor, login, logout, session } from './controller.js';
import { attachAuth, requireSupabaseUser } from './supabase.js';

export const authRouter = Router();

authRouter.get('/login', attachAuth, asyncHandler(login));
authRouter.get('/callback', attachAuth, asyncHandler(callbackFor('/profile')));
authRouter.get('/platform/callback', attachAuth, asyncHandler(callbackFor('/platform')));
authRouter.get('/session', attachAuth, requireSupabaseUser, asyncHandler(session));
authRouter.post('/logout', attachAuth, asyncHandler(logout));
