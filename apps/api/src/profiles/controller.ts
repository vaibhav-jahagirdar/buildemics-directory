import type { ZodType } from 'zod';
import { ApiError } from '../api-error.js';
import { requireSameOrigin, sessionUserId } from '../auth/http.js';
import { resolveLocalUser } from '../auth/service.js';
import type { AuthRequest, AuthResponse } from '../auth/types.js';
import { getPublicProfile } from './public.js';
import { getEditor, publishDraft, saveDraft, setConsent } from './service.js';
import { consentBody, profileSlug, publishBody, saveDraftBody } from './validators.js';

async function owner(res: AuthResponse): Promise<string> {
  return (await resolveLocalUser(sessionUserId(res))).id;
}

function input<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new ApiError('VALIDATION_ERROR', issue?.code === 'custom' ? issue.message : 'Check the profile fields and try again.');
}

export async function loadProfileEditor(_req: AuthRequest, res: AuthResponse) {
  return res.json(await getEditor(await owner(res)));
}

export async function saveProfileDraft(req: AuthRequest, res: AuthResponse) {
  requireSameOrigin(req, res);
  const { content, revision } = input(saveDraftBody, req.body);
  return res.json(await saveDraft(await owner(res), content, revision));
}

export async function updateProfileConsent(req: AuthRequest, res: AuthResponse) {
  requireSameOrigin(req, res);
  const { consent } = input(consentBody, req.body);
  return res.json(await setConsent(await owner(res), consent));
}

export async function publishProfile(req: AuthRequest, res: AuthResponse) {
  requireSameOrigin(req, res);
  const { revision } = input(publishBody, req.body);
  return res.json(await publishDraft(await owner(res), revision));
}

export async function showPublicProfile(req: AuthRequest, res: AuthResponse) {
  res.set('Cache-Control', 'no-store');
  const slug = profileSlug.safeParse(req.params.slug);
  if (!slug.success) throw new ApiError('NOT_FOUND', 'Student profile not found.');
  const profile = await getPublicProfile(slug.data);
  if (!profile) throw new ApiError('NOT_FOUND', 'Student profile not found.');
  return res.json(profile);
}
