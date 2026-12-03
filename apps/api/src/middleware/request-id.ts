import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

export const requestIdHeader = 'X-Request-Id';

export const assignRequestId: RequestHandler = (_req, res, next) => {
  res.set(requestIdHeader, randomUUID());
  next();
};
