import express from 'express';
import { authRouter } from './auth/router.js';
import { allowAppOrigin } from './middleware/cors.js';
import { handleApiError, notFound } from './middleware/errors.js';
import { assignRequestId } from './middleware/request-id.js';
import { pool } from './db/pool.js';
import { platformRouter } from './platform/router.js';
import { directoryRouter } from './directory/router.js';
import { profileRouter } from './profiles/router.js';

export const app = express();

app.use(assignRequestId);
app.get('/healthz', (_req, res) => res.sendStatus(200));
app.get('/readyz', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await pool.query('SELECT 1 FROM public.student_directory_documents LIMIT 0');
    res.sendStatus(200);
  } catch {
    res.sendStatus(503);
  }
});
app.use('/api', allowAppOrigin);
app.use(express.json());
app.use('/api/auth', authRouter);
app.use('/api/platform', platformRouter);
app.use('/api/profiles', profileRouter);
app.use('/api/directory', directoryRouter);
app.use(notFound);
app.use(handleApiError);
