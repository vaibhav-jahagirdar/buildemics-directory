import { z } from 'zod';

export const loginQuery = z.object({ portal: z.literal('platform').optional() });

export const callbackQuery = z.object({
  code: z.string().min(1).max(2048),
  sb_flow_id: z.string().min(1).max(128).optional(),
});

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const token = z.string().trim().regex(/^\d{6,10}$/);
const password = z.string().min(12).max(72)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72);

export const emailBody = z.object({ email }).strict();
export const passwordLoginBody = emailBody.extend({ password: z.string().min(1).max(256) });
export const passwordSignupBody = emailBody.extend({ password });
export const confirmEmailBody = emailBody.extend({ token });
export const resetPasswordBody = passwordSignupBody.extend({ token });
