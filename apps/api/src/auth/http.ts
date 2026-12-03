import { ApiError } from '../api-error.js';
import type { AuthRequest, AuthResponse } from './types.js';

export function requireSameOrigin(req: AuthRequest, res: AuthResponse): void {
  if (req.get('Origin') !== res.locals.appOrigin) throw new ApiError('FORBIDDEN', 'Invalid request origin.');
}

export function sessionUserId(res: AuthResponse): string {
  const { supabaseUserId } = res.locals;
  if (!supabaseUserId) throw new ApiError('AUTH_REQUIRED');
  return supabaseUserId;
}
