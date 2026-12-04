import { PgBoss } from 'pg-boss';
import type { PoolClient } from 'pg';
import { ApiError } from '../api-error.js';

export const profileQueue = 'profile.generate';
export const directoryQueue = 'directory.embed';

export function queueDb(client: PoolClient) {
  return { executeSql: (sql: string, values?: unknown[]) => client.query(sql, values) };
}

let queue: Promise<PgBoss> | undefined;

export function getProfileQueue(): Promise<PgBoss> {
  queue ??= openProfileQueue().catch((error: unknown) => {
    queue = undefined;
    throw error;
  });
  return queue;
}

async function openProfileQueue(): Promise<PgBoss> {
  const timeoutMs = Number(process.env.AI_TIMEOUT_MS ?? 90000);
  const expiry = 3 * Math.ceil(timeoutMs / 1000) + 180;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || expiry > 86400) {
    throw new ApiError('DEPENDENCY_UNAVAILABLE', 'The configured generation timeout cannot be used by the worker.');
  }

  const boss = new PgBoss({
    schema: 'pgboss', application_name: 'buildemics-profile-queue',
    connectionTimeoutMillis: 5000, max: 4, schedule: false,
    createSchema: process.env.PGBOSS_CREATE_SCHEMA !== 'false',
  });
  boss.on('error', () => console.error('Profile generation queue error.'));
  const settings = {
    retryLimit: 2, retryDelay: 15, retryBackoff: true, heartbeatSeconds: 30,
    expireInSeconds: expiry, retentionSeconds: 86400, deleteAfterSeconds: 86400,
  };
  try {
    // pg-boss owns its schema and uses the same PG* settings as the application pool.
    await boss.start();
    await boss.createQueue(profileQueue, settings);
    await boss.updateQueue(profileQueue, settings);
    await boss.createQueue(directoryQueue, { ...settings, expireInSeconds: 90, retryDelay: 20, retryLimit: 4 });
    return boss;
  } catch (error) {
    await boss.stop().catch(() => undefined);
    throw error;
  }
}

export async function stopProfileQueue(): Promise<void> {
  const current = queue;
  queue = undefined;
  if (current) await (await current).stop({ graceful: true, timeout: 10000 });
}
