import type { JobAttempt, PgBoss } from 'pg-boss';
import type { PoolClient } from 'pg';
import { pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { profileQueue, queueDb } from './queue.js';
import { sha256 } from './service.js';
import type { Phase, Stage } from './service.js';

export function withActiveAttempt<T>(boss: PgBoss, attempt: JobAttempt, work: (client: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction(async (client) => {
    // Holding the job row for this short transaction prevents a concurrent attempt from superseding the write.
    if ((await boss.touch(profileQueue, attempt, { db: queueDb(client) })).affected !== 1) {
      throw new Error('Profile generation claim was superseded.');
    }
    return work(client);
  });
}

export async function enterStage(boss: PgBoss, attempt: JobAttempt, stage: Stage): Promise<void> {
  await withActiveAttempt(boss, attempt, async (client) => {
    await client.query(
      `UPDATE profile_generation_runs SET stage = $2 WHERE id = $1 AND finished_at IS NULL
       AND array_position(ARRAY['queued','extracting','generating','verifying','finished'], stage)
         < array_position(ARRAY['queued','extracting','generating','verifying','finished'], $2)`, [attempt.id, stage],
    );
  });
}

export async function saveExtraction(
  boss: PgBoss, attempt: JobAttempt, sourceId: string, rawText: string, cleanText: string, truncated: boolean,
): Promise<void> {
  await withActiveAttempt(boss, attempt, async (client) => {
    await client.query(
      `INSERT INTO profile_generation_extractions (source_id, parser_version, raw_text, clean_text, clean_sha256, truncated)
       SELECT id, 'pdf-parse-2.4.5/profile-clean-v1', $3, $4, $5, $6
       FROM profile_generation_sources WHERE id = $2 AND run_id = $1
       ON CONFLICT (source_id) DO NOTHING`,
      [attempt.id, sourceId, rawText, cleanText, sha256(cleanText), truncated],
    );
  });
}

export async function findResponse(runId: string, phase: Phase): Promise<Buffer | null> {
  const { rows: [row] } = await pool.query<{ response_body: Buffer | null }>(
    'SELECT response_body FROM profile_generation_model_responses WHERE run_id = $1 AND phase = $2', [runId, phase],
  );
  return row?.response_body ?? null;
}

export async function saveResponse(
  boss: PgBoss, attempt: JobAttempt, phase: Phase, deployment: string, context: string, bytes: Buffer,
): Promise<void> {
  await withActiveAttempt(boss, attempt, async (client) => {
    await client.query(
      `INSERT INTO profile_generation_model_responses (run_id, phase, deployment, request_context, response_body, response_sha256)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (run_id, phase) DO NOTHING`,
      [attempt.id, phase, deployment, context, bytes, sha256(bytes)],
    );
  });
}

export async function purgeGenerationPayloads(): Promise<void> {
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE profile_generation_extractions e SET raw_text = NULL, clean_text = NULL
       FROM profile_generation_sources s JOIN profile_generation_runs r ON r.id = s.run_id
       WHERE e.source_id = s.id AND e.raw_text IS NOT NULL AND r.created_at < now() - interval '7 days'`,
    );
    await client.query(
      `UPDATE profile_generation_sources s SET raw_text = NULL, context_note = NULL, source_url = NULL, purged_at = now()
       FROM profile_generation_runs r WHERE r.id = s.run_id AND s.purged_at IS NULL AND r.created_at < now() - interval '7 days'`,
    );
    await client.query(
      `UPDATE profile_generation_model_responses m SET request_context = NULL, response_body = NULL
       FROM profile_generation_runs r WHERE r.id = m.run_id AND m.response_body IS NOT NULL AND r.created_at < now() - interval '7 days'`,
    );
    await client.query(
      `UPDATE profile_generation_runs SET refinement_note = NULL, previous_response_id = NULL, provider_response_id = NULL
       WHERE created_at < now() - interval '7 days'
         AND (refinement_note IS NOT NULL OR previous_response_id IS NOT NULL OR provider_response_id IS NOT NULL)`,
    );
  });
}
