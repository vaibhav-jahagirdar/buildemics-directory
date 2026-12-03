import type { RequestHandler } from 'express';
import { ApiError } from '../api-error.js';
import { requestIdHeader } from './request-id.js';

const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
const allowedHeaders = ['Content-Type'];

export const allowAppOrigin: RequestHandler = (req, res, next) => {
  res.vary('Origin');
  const origin = req.get('Origin');
  const requestedMethod = req.get('Access-Control-Request-Method');
  const isPreflight = req.method === 'OPTIONS' && Boolean(origin && requestedMethod);
  const appUrl = URL.parse(process.env.APP_ORIGIN ?? '');
  const allowed = appUrl && ['http:', 'https:'].includes(appUrl.protocol) && origin === appUrl.origin;

  if (isPreflight) {
    res.vary('Access-Control-Request-Method');
    res.vary('Access-Control-Request-Headers');
    const headers = (req.get('Access-Control-Request-Headers') ?? '').toLowerCase().split(',')
      .map((header) => header.trim()).filter(Boolean);
    if (!allowed || !methods.includes(requestedMethod ?? '') ||
        headers.some((header) => !allowedHeaders.some((value) => value.toLowerCase() === header))) {
      return next(new ApiError('FORBIDDEN', 'This cross-origin request is not allowed.'));
    }
  }

  if (allowed && origin) {
    res.set({
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Expose-Headers': requestIdHeader,
    });
  }

  if (isPreflight) {
    res.set({
      'Access-Control-Allow-Methods': methods.join(', '),
      'Access-Control-Allow-Headers': allowedHeaders.join(', '),
      'Access-Control-Max-Age': '600',
    });
    res.sendStatus(204);
    return;
  }

  next();
};
