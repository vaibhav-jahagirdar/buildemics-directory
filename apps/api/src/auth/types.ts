import type { Request, Response } from 'express';
import type { createServerClient } from '@supabase/ssr';

export type AuthLocals = {
  appOrigin: string;
  authIssuer: string;
  auth: ReturnType<typeof createServerClient>['auth'];
  supabaseUserId?: string;
};

export type AuthRequest = Request<Request['params'], unknown, unknown, Request['query'], AuthLocals>;
export type AuthResponse = Response<unknown, AuthLocals>;
