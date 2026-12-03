import { Router } from 'express';
import { attachAuth, requireSupabaseUser } from '../auth/supabase.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { acceptInvitation, access, cancelInvitation, createInvitation, removeAdmin, session, updateResearcherBadge } from './controller.js';

export const platformRouter = Router();

const verifyStaffRequest = [attachAuth, requireSupabaseUser];

platformRouter.get('/session', ...verifyStaffRequest, asyncHandler(session));
platformRouter.post('/invitations/accept', ...verifyStaffRequest, asyncHandler(acceptInvitation));
platformRouter.get('/access', ...verifyStaffRequest, asyncHandler(access));
platformRouter.post('/invitations', ...verifyStaffRequest, asyncHandler(createInvitation));
platformRouter.delete('/invitations/:id', ...verifyStaffRequest, asyncHandler(cancelInvitation));
platformRouter.delete('/admins/:id', ...verifyStaffRequest, asyncHandler(removeAdmin));
platformRouter.patch('/researcher-badge', ...verifyStaffRequest, asyncHandler(updateResearcherBadge));
