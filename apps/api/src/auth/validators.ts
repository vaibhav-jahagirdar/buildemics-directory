import { z } from 'zod';

export const loginQuery = z.object({ portal: z.literal('platform').optional() });

export const callbackQuery = z.object({
  code: z.string().min(1).max(2048),
  sb_flow_id: z.string().min(1).max(128).optional(),
});
