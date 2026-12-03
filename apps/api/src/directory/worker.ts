import { randomUUID } from 'node:crypto';
import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { directoryQueue, queueDb } from '../generation/queue.js';
import type { directoryEmbeddingProvider } from './embeddings.js';

type Provider = NonNullable<ReturnType<typeof directoryEmbeddingProvider>>;
const payload = z.strictObject({ userId: z.uuid(), model: z.string().min(1) });

export async function enqueueMissingEmbeddings(boss: PgBoss, model: string) {
  await withTransaction(async (client) => {
    const { rows } = await client.query<{ user_id: string }>(
      `SELECT d.user_id FROM student_directory_documents d
       JOIN public_student_profiles p ON p.user_id = d.user_id AND p.published_at = d.publication_time
       WHERE d.embedding_model IS DISTINCT FROM $1 AND (d.requested_model IS DISTINCT FROM $1 OR d.next_dispatch_at <= now())
       ORDER BY d.next_dispatch_at, d.user_id LIMIT 12 FOR UPDATE OF d SKIP LOCKED`, [model],
    );
    for (const { user_id } of rows) {
      const id = randomUUID();
      await client.query(
        `UPDATE student_directory_documents SET pending_job_id = $2, requested_model = $3,
           next_dispatch_at = now() + interval '24 hours' WHERE user_id = $1`, [user_id, id, model],
      );
      if (await boss.send(directoryQueue, { userId: user_id, model }, { id, db: queueDb(client) }) !== id) {
        throw new Error('Could not enqueue directory embedding.');
      }
    }
  });
}

export function registerDirectoryEmbeddingWorker(boss: PgBoss, provider: Provider) {
  return boss.work<z.infer<typeof payload>, void, { includeMetadata: true; localConcurrency: number }>(
    directoryQueue, { includeMetadata: true, localConcurrency: 2 }, async ([job]) => {
      if (!job) return;
      const { userId, model } = payload.parse(job.data);
      if (model !== provider.model) return;
      const { rows: [source] } = await pool.query<{ public_text: string }>(
        `SELECT d.public_text FROM student_directory_documents d
         JOIN public_student_profiles p ON p.user_id = d.user_id AND p.published_at = d.publication_time
         WHERE d.user_id = $1 AND d.pending_job_id = $2 AND d.requested_model = $3`, [userId, job.id, model],
      );
      if (!source) return;
      const input = Buffer.from(source.public_text).subarray(0, 7500).toString('utf8').replace(/\uFFFD$/, '');
      let vector: number[];
      try { vector = await provider.embed(input, job.signal); }
      catch { throw new Error('Directory embedding could not be generated.'); }

      await withTransaction(async (client) => {
        if ((await boss.touch(directoryQueue, { id: job.id, retryCount: job.retryCount }, { db: queueDb(client) })).affected !== 1) {
          throw new Error('Directory embedding claim was superseded.');
        }
        // A republish, edit, or withdrawal invalidates the job ID before releasing the profile transaction.
        await client.query(
          `UPDATE student_directory_documents SET embedding = $4::vector, embedding_model = $3,
             pending_job_id = NULL, requested_model = NULL
           WHERE user_id = $1 AND pending_job_id = $2 AND requested_model = $3`,
          [userId, job.id, model, JSON.stringify(vector)],
        );
      });
    },
  );
}

export async function startDirectoryEmbeddingWorker(boss: PgBoss, provider: Provider) {
  await registerDirectoryEmbeddingWorker(boss, provider);
  let dispatching: Promise<void> | undefined;
  const dispatch = () => {
    dispatching ??= enqueueMissingEmbeddings(boss, provider.model)
      .catch(() => console.error('Could not dispatch directory embeddings.'))
      .finally(() => { dispatching = undefined; });
  };
  const interval = setInterval(dispatch, 5000).unref();
  dispatch();
  return async () => {
    clearInterval(interval);
    await dispatching;
  };
}
