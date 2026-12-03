import { ApiError } from '../api-error.js';
import { requireSameOrigin, sessionUserId } from '../auth/http.js';
import { resolveLocalUser, verifiedSessionEmail } from '../auth/service.js';
import type { AuthRequest, AuthResponse } from '../auth/types.js';
import { acceptAdminInvite, cancelAdminInvite, inviteAdmin, listPlatformAccess, platformRole, revokeAdmin, setResearcherBadge } from './service.js';
import { invitationCodeBody, inviteAdminBody, researcherBadgeBody, resourceIdParams } from './validators.js';

async function actorId(res: AuthResponse): Promise<string> {
  const { id } = await resolveLocalUser(sessionUserId(res));
  return id;
}

export async function session(_req: AuthRequest, res: AuthResponse) {
  return res.json({ role: await platformRole(await actorId(res)) });
}

export async function acceptInvitation(req: AuthRequest, res: AuthResponse) {
  requireSameOrigin(req, res);
  const body = invitationCodeBody.safeParse(req.body);
  if (!body.success) throw new ApiError('VALIDATION_ERROR', 'Enter a valid invitation code.');

  const email = await verifiedSessionEmail(res.locals.auth, sessionUserId(res));
  await acceptAdminInvite(await actorId(res), email, body.data.code);
  return res.sendStatus(204);
}

export async function access(_req: AuthRequest, res: AuthResponse) {
  return res.json(await listPlatformAccess(await actorId(res)));
}

export async function createInvitation(req: AuthRequest, res: AuthResponse) {
  requireSameOrigin(req, res);
  const body = inviteAdminBody.safeParse(req.body);
  if (!body.success) throw new ApiError('VALIDATION_ERROR', 'Enter a valid email address.');

  return res.status(201).json(await inviteAdmin(await actorId(res), body.data.email));
}

export async function cancelInvitation(req: AuthRequest, res: AuthResponse) {
  requireSameOrigin(req, res);
  const params = resourceIdParams.safeParse(req.params);
  if (!params.success) throw new ApiError('VALIDATION_ERROR', 'Invalid invitation ID.');

  await cancelAdminInvite(await actorId(res), params.data.id);
  return res.sendStatus(204);
}

export async function removeAdmin(req: AuthRequest, res: AuthResponse) {
  requireSameOrigin(req, res);
  const params = resourceIdParams.safeParse(req.params);
  if (!params.success) throw new ApiError('VALIDATION_ERROR', 'Invalid admin ID.');

  await revokeAdmin(await actorId(res), params.data.id);
  return res.sendStatus(204);
}

export async function updateResearcherBadge(req: AuthRequest, res: AuthResponse) {
  requireSameOrigin(req, res);
  const body = researcherBadgeBody.safeParse(req.body);
  if (!body.success) throw new ApiError('VALIDATION_ERROR', 'Enter a profile slug and choose whether to grant or remove the badge.');

  await setResearcherBadge(await actorId(res), body.data.slug, body.data.isResearcher);
  return res.sendStatus(204);
}
