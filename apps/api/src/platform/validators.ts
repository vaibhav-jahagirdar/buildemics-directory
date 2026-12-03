import { z } from 'zod';

export const invitationCodeBody = z.object({ code: z.string().regex(/^[a-zA-Z0-9_-]{43}$/) });

export const inviteAdminBody = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) });

export const resourceIdParams = z.object({ id: z.uuid() });

export const researcherBadgeBody = z.object({
  slug: z.string().max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  isResearcher: z.boolean(),
});
