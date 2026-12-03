import { app } from './app.js';
import { pool } from './db/pool.js';
import { stopProfileQueue } from './generation/queue.js';

const port = Number(process.env.PORT ?? 4000);
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`API listening on port ${port}`);
});

function shutdown(): void {
  server.close(async () => {
    try { await stopProfileQueue(); }
    finally { await pool.end(); }
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
