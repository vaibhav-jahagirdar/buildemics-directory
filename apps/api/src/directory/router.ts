import { Router } from 'express';
import { ApiError } from '../api-error.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { discoveryQuery, listDiscoverableProfiles, listSitemapBoundaries } from './discovery.js';
import { directoryQuery, searchDirectory } from './search.js';

export const directoryRouter = Router();

directoryRouter.get('/', asyncHandler(async (req, res) => {
  const query = directoryQuery.safeParse(req.query);
  if (!query.success) throw new ApiError('VALIDATION_ERROR', 'Check your directory search and filters.');
  return res.set('Cache-Control', 'no-store').json(await searchDirectory(query.data));
}));

directoryRouter.get('/discovery', asyncHandler(async (req, res) => {
  const query = discoveryQuery.safeParse(req.query);
  if (!query.success) throw new ApiError('VALIDATION_ERROR', 'Check the discovery range.');
  return res.set('Cache-Control', 'no-store').json(await listDiscoverableProfiles(query.data));
}));

directoryRouter.get('/sitemap-boundaries', asyncHandler(async (_req, res) =>
  res.set('Cache-Control', 'no-store').json(await listSitemapBoundaries())));
