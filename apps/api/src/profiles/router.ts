import { Router } from 'express';
import { attachAuth, requireSupabaseUser } from '../auth/supabase.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { loadProfileEditor, publishProfile, saveProfileDraft, showPublicProfile, updateProfileConsent } from './controller.js';
import { latestGeneration, parseGenerationUpload, readGeneration, submitGeneration } from '../generation/controller.js';

export const profileRouter = Router();
const studentSession = [attachAuth, requireSupabaseUser];

profileRouter.get('/me', ...studentSession, asyncHandler(loadProfileEditor));
profileRouter.put('/me/draft', ...studentSession, asyncHandler(saveProfileDraft));
profileRouter.patch('/me/consent', ...studentSession, asyncHandler(updateProfileConsent));
profileRouter.post('/me/publish', ...studentSession, asyncHandler(publishProfile));
profileRouter.post('/me/generations', ...studentSession, parseGenerationUpload, asyncHandler(submitGeneration));
profileRouter.get('/me/generations/latest', ...studentSession, asyncHandler(latestGeneration));
profileRouter.get('/me/generations/:id', ...studentSession, asyncHandler(readGeneration));
profileRouter.get('/public/:slug', asyncHandler(showPublicProfile));
