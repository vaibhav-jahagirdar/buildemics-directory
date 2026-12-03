import { getProfileQueue, stopProfileQueue } from '../src/generation/queue.js';

try {
  await getProfileQueue();
  console.log('pg-boss schema and profile.generate queue are ready.');
} catch {
  console.error('Could not initialise pg-boss. Check your PostgreSQL settings and schema permissions.');
  process.exitCode = 1;
} finally {
  await stopProfileQueue();
}
