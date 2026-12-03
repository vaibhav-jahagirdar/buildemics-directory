import type { ErrorRequestHandler, RequestHandler } from 'express';
import pg from 'pg';
import { ZodError } from 'zod';
import { ApiError } from '../api-error.js';
import { requestIdHeader } from './request-id.js';

const connectionFailures = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'ENOTFOUND', 'EAI_AGAIN',
]);

function classifyError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) return new ApiError('VALIDATION_ERROR');

  if (error instanceof pg.DatabaseError) {
    switch (error.code) {
      case '23505':
      case '23P01':
        return new ApiError('CONFLICT');
      case '23503':
        return new ApiError('CONFLICT', 'A related record prevents this change.');
      case '23502':
      case '23514':
      case '22P02':
        return new ApiError('VALIDATION_ERROR', 'The supplied data is invalid.');
      case '40001':
      case '40P01':
        return new ApiError('TRANSACTION_RETRY');
      case '53300':
      case '57P01':
      case '57P02':
      case '57P03':
        return new ApiError('DEPENDENCY_UNAVAILABLE');
      default:
        return new ApiError(error.code?.startsWith('08') ? 'DEPENDENCY_UNAVAILABLE' : 'INTERNAL_ERROR');
    }
  }

  if (error instanceof Error) {
    if ('type' in error) {
      switch (error.type) {
        case 'entity.parse.failed': return new ApiError('INVALID_JSON');
        case 'entity.too.large': return new ApiError('PAYLOAD_TOO_LARGE');
        case 'charset.unsupported':
        case 'encoding.unsupported': return new ApiError('UNSUPPORTED_MEDIA_TYPE');
        case 'request.aborted':
        case 'request.size.invalid': return new ApiError('BAD_REQUEST');
      }
    }
    if (error instanceof URIError && 'status' in error && error.status === 400) return new ApiError('BAD_REQUEST');
    if ('code' in error && typeof error.code === 'string' && connectionFailures.has(error.code)) {
      return new ApiError('DEPENDENCY_UNAVAILABLE');
    }
    // pg-pool does not attach an error code when a connection attempt times out.
    if (error.message === 'timeout exceeded when trying to connect' ||
        error.message === 'Connection terminated due to connection timeout') {
      return new ApiError('DEPENDENCY_UNAVAILABLE');
    }
  }

  return new ApiError('INTERNAL_ERROR');
}

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new ApiError('NOT_FOUND'));
};

export const handleApiError: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) return next(error);
  if (res.destroyed) return;

  const { status, code, message } = classifyError(error);
  const requestId = res.get(requestIdHeader);

  if (status >= 500) {
    console.error('API request failed', {
      requestId, method: req.method, status, code,
      sqlState: error instanceof pg.DatabaseError ? error.code : undefined,
    });
  }

  res.set('Cache-Control', 'no-store');
  return res.status(status).json({ error: message, code, requestId });
};
