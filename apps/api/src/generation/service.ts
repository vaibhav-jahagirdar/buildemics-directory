import { createHash, randomUUID } from 'node:crypto';
import type { JobAttempt, PgBoss } from 'pg-boss';
import type { PoolClient } from 'pg';
import type { ProfileDraft } from '@buildemics/contracts/profile';
import { ApiError } from '../api-error.js';
import { pool } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { getR2Uploads, privateUploadKey } from '../integrations/r2.js';
import type { UploadRef } from '../integrations/r2.js';
import { validateSources } from './inputs.js';
import type { GenerationInput } from './inputs.js';
import { getProfileQueue, profileQueue, queueDb } from './queue.js';

export const promptVersion = 'profile-evidence-v4';
export type FailureCode = 'unreadable_pdf' | 'pdf_missing' | 'pdf_integrity_failed' | 'invalid_model_output' | 'generation_unavailable';
export type Evidence = { fieldPath: string; sourceId: string };
export type GenerationOutcome = { result: ProfileDraft; evidence: Evidence[]; omittedClaims: number; providerResponseId?: string } | { failureCode: FailureCode };
export type Stage = 'queued' | 'extracting' | 'generating' | 'verifying' | 'finished';
export type Phase = 'generate' | 'verify';

export interface RunRow {
  id: string; user_id: string; base_draft_revision: number; stage: Stage; prompt_version: string | null;
  parent_run_id: string | null; refinement_note: string | null; previous_response_id: string | null; provider_response_id: string | null;
  result: ProfileDraft | null; failure_code: FailureCode | null; omitted_claims: number;
  created_at: Date; finished_at: Date | null;
}
export interface SourceRow {
  id: string; run_id: string; position: number; kind: 'resume' | 'document' | 'text' | 'link';
  filename: string | null; context_note: string | null; object_key: string | null;
  size_bytes: number | null; file_sha256: Buffer | null; raw_text: string | null; source_url: string | null;
  clean_text: string | null; extracted: boolean;
}
type RequestRow = { id: string; request_fingerprint: Buffer };
type UploadWriter = Pick<ReturnType<typeof getR2Uploads>, 'put' | 'remove'>;

export function sha256(value: string | Uint8Array): Buffer {
  return createHash('sha256').update(value).digest();
}

function matchingRequest(row: RequestRow, fingerprint: Buffer): string {
  if (!row.request_fingerprint.equals(fingerprint)) {
    throw new ApiError('CONFLICT', 'This request ID was already used for different materials.');
  }
  return row.id;
}

async function discardUploads(storage: UploadWriter | undefined, refs: UploadRef[]): Promise<void> {
  if (!storage) return;
  const results = await Promise.allSettled(refs.map((ref) => storage.remove(ref)));
  if (results.some((result) => result.status === 'rejected')) console.error('Could not delete some unclaimed profile uploads.');
}

type ValidatedSources = ReturnType<typeof validateSources>;

async function prepareRefinement(client: PoolClient, userId: string, input: ValidatedSources) {
  if (!input.parentRunId) return { retained: [], previousResponseId: null };
  const { rows: [parent] } = await client.query<RunRow & { expired: boolean }>(
    `SELECT *, created_at <= now() - interval '7 days' AS expired
     FROM profile_generation_runs WHERE id = $1 AND user_id = $2`, [input.parentRunId, userId],
  );
  if (!parent) throw new ApiError('NOT_FOUND', 'Generation run was not found.');
  if (!parent.finished_at) throw new ApiError('CONFLICT', 'Wait for the prior generation to finish.');

  const { rows: prior } = await client.query<SourceRow>(
    'SELECT * FROM profile_generation_sources WHERE run_id = $1 ORDER BY position', [parent.id],
  );
  const { rows: extractions } = await client.query<{ source_id: string }>(
    `SELECT source_id FROM profile_generation_extractions
     WHERE source_id = ANY($1::uuid[]) AND clean_text <> '' FOR SHARE`, [input.kept.map(({ sourceId }) => sourceId)],
  );
  const retained = input.kept.map(({ sourceId, context }) => {
    const source = prior.find(({ id, kind }) => id === sourceId && (kind === 'resume' || kind === 'document'));
    if (!source) throw new ApiError('VALIDATION_ERROR', 'Each kept PDF must belong to the prior run.');
    if (parent.expired || !extractions.some(({ source_id }) => source_id === sourceId)) {
      throw new ApiError('CONFLICT', 'A kept PDF can no longer be reused. Replace it or remove it and try again.');
    }
    return { ...source, context_note: context };
  });

  const pdfs = [...retained, ...input.documents];
  if (pdfs.filter(({ kind }) => kind === 'resume').length > 1 || pdfs.filter(({ kind }) => kind === 'document').length > 3) {
    throw new ApiError('VALIDATION_ERROR', 'Keep or upload one resume and up to three supporting PDFs.');
  }
  const oldPdfs = prior.filter(({ kind }) => kind === 'resume' || kind === 'document');
  const samePdfs = input.documents.length === 0 && retained.length === oldPdfs.length &&
    oldPdfs.every(({ id, context_note }, index) => id === retained[index]?.id && context_note === retained[index].context_note);
  const oldLinks = prior.filter(({ kind }) => kind === 'link');
  const sameLinks = oldLinks.length === input.links.length && oldLinks.every(({ raw_text, source_url }, index) =>
    raw_text === input.links[index]?.raw && source_url === input.links[index]?.url);
  const sameText = (prior.find(({ kind }) => kind === 'text')?.raw_text ?? null) === input.text;
  const previousResponseId = !parent.expired && parent.prompt_version === promptVersion && samePdfs && sameLinks && sameText
    ? parent.provider_response_id : null;
  return { retained, previousResponseId };
}

export async function enqueueProfileGeneration(userId: string, input: GenerationInput, uploadStorage?: UploadWriter): Promise<string> {
  const validated = validateSources(input);
  const { requestId, parentRunId, guidance, kept, text, links, documents } = validated;
  const files = documents.map((file) => ({ ...file, hash: sha256(file.bytes), id: randomUUID() }));
  const materials = [text, links, files.map(({ kind, filename, context, hash }) => [kind, filename, context, hash.toString('hex')])];
  const fingerprint = sha256(JSON.stringify(parentRunId ? [...materials, parentRunId, guidance, kept] : materials));
  const lookup = 'SELECT id, request_fingerprint FROM profile_generation_runs WHERE user_id = $1 AND request_id = $2';
  const { rows: [existing] } = await pool.query<RequestRow>(lookup, [userId, requestId]);
  if (existing) return matchingRequest(existing, fingerprint);

  // These are cheap early checks. The same rules are rechecked with a per-user lock before enqueueing.
  try { await checkGenerationBudget(userId, pool); }
  catch (error) {
    const { rows: [concurrent] } = await pool.query<RequestRow>(lookup, [userId, requestId]);
    if (concurrent) return matchingRequest(concurrent, fingerprint);
    throw error;
  }
  const boss = await getProfileQueue();
  const id = randomUUID();
  const storage = files.length ? uploadStorage ?? getR2Uploads() : undefined;
  const refs = files.map((file) => ({ userId, uploadId: file.id }));
  let mayHaveCommitted = false;

  try {
    if (storage) {
      const uploads = await Promise.allSettled(files.map((file) => storage.put({ userId, uploadId: file.id }, file.bytes, 'application/pdf')));
      const failed = uploads.find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
    }
    const runId = await withTransaction(async (client) => {
      await client.query('SELECT id FROM users WHERE id = $1 FOR NO KEY UPDATE', [userId]);
      const { rows: [winner] } = await client.query<RequestRow>(lookup, [userId, requestId]);
      if (winner) return matchingRequest(winner, fingerprint);
      await checkGenerationBudget(userId, client);
      const { retained, previousResponseId } = await prepareRefinement(client, userId, validated);
      await client.query(
        `INSERT INTO profile_generation_runs (id, user_id, request_id, request_fingerprint, base_draft_revision, prompt_version,
           parent_run_id, refinement_note, previous_response_id)
         VALUES ($1, $2, $3, $4, COALESCE((SELECT revision FROM student_profile_drafts WHERE user_id = $2), 0), $5, $6, $7, $8)`,
        [id, userId, requestId, fingerprint, promptVersion, parentRunId ?? null, guidance, previousResponseId],
      );
      let documentSlot = 1;
      for (const source of retained) {
        const sourceId = randomUUID();
        await client.query(
          `INSERT INTO profile_generation_sources (id, run_id, position, kind, filename, context_note,
             copied_from_source_id, size_bytes, file_sha256)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [sourceId, id, source.kind === 'resume' ? 0 : documentSlot++, source.kind, source.filename, source.context_note,
            source.id, source.size_bytes, source.file_sha256],
        );
        await client.query(
          `INSERT INTO profile_generation_extractions (source_id, parser_version, raw_text, clean_text, clean_sha256, truncated)
           SELECT $1, parser_version, raw_text, clean_text, clean_sha256, truncated
           FROM profile_generation_extractions WHERE source_id = $2`, [sourceId, source.id],
        );
      }
      for (const file of files) {
        await client.query(
          `INSERT INTO profile_generation_sources (id, run_id, position, kind, filename, context_note, object_key, size_bytes, file_sha256)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [file.id, id, file.kind === 'resume' ? 0 : documentSlot++, file.kind, file.filename, file.context,
            privateUploadKey({ userId, uploadId: file.id }), file.bytes.byteLength, file.hash],
        );
      }
      if (text) await client.query("INSERT INTO profile_generation_sources (run_id, position, kind, raw_text) VALUES ($1, 4, 'text', $2)", [id, text]);
      for (const [index, link] of links.entries()) {
        await client.query("INSERT INTO profile_generation_sources (run_id, position, kind, raw_text, source_url) VALUES ($1, $2, 'link', $3, $4)",
          [id, index + 5, link.raw, link.url]);
      }
      if (await boss.send(profileQueue, { runId: id }, { id, db: queueDb(client) }) !== id) throw new Error('Could not enqueue the generation run.');
      mayHaveCommitted = true;
      return id;
    });
    if (runId !== id) await discardUploads(storage, refs);
    return runId;
  } catch (error) {
    if (!mayHaveCommitted) await discardUploads(storage, refs);
    throw error;
  }
}

async function checkGenerationBudget(userId: string, db: Pick<PoolClient, 'query'>) {
  const { rows: [counts] } = await db.query<{ recent: number; active: boolean }>(
    `SELECT count(*)::int AS recent, coalesce(bool_or(finished_at IS NULL), false) AS active
     FROM profile_generation_runs WHERE user_id = $1 AND created_at > now() - interval '24 hours'`, [userId],
  );
  if (counts?.active) throw new ApiError('CONFLICT', 'A draft is already generating. Wait for it to finish.');
  if ((counts?.recent ?? 0) >= 5) throw new ApiError('RATE_LIMITED', 'You can start up to five generations in 24 hours.');
}

export async function findGenerationRun(id: string): Promise<RunRow | null> {
  const { rows: [row] } = await pool.query<RunRow>('SELECT * FROM profile_generation_runs WHERE id = $1', [id]);
  return row ?? null;
}

export async function findGenerationSources(runId: string): Promise<SourceRow[]> {
  const { rows } = await pool.query<SourceRow>(
    `SELECT s.*, e.clean_text, (e.source_id IS NOT NULL) AS extracted
     FROM profile_generation_sources s LEFT JOIN profile_generation_extractions e ON e.source_id = s.id
     WHERE s.run_id = $1 ORDER BY s.position`, [runId],
  );
  return rows;
}

export async function getProfileGenerationRun(userId: string, id?: string) {
  const { rows: [row] } = await pool.query<RunRow>(
    `SELECT * FROM profile_generation_runs WHERE user_id = $1 AND ($2::uuid IS NULL OR id = $2)
     ORDER BY created_at DESC, id DESC LIMIT 1`, [userId, id ?? null],
  );
  if (!row) return null;

  let state: 'queued' | 'processing' | 'ready' | 'failed' = 'queued';
  let current = row;
  if (!row.finished_at) {
    const boss = await getProfileQueue();
    const [job] = await boss.findJobs(profileQueue, { id: row.id, limit: 1 });
    if (job?.state === 'active') state = 'processing';
    if (!job || ['completed', 'failed', 'cancelled'].includes(job.state)) {
      const { rows: [settled] } = await pool.query<RunRow>(
        `UPDATE profile_generation_runs SET failure_code = 'generation_unavailable', finished_at = now(), stage = 'finished'
         WHERE id = $1 AND user_id = $2 AND finished_at IS NULL RETURNING *`, [row.id, userId],
      );
      current = settled ?? await findGenerationRun(row.id) ?? row;
    }
  }
  if (current.finished_at) state = current.result ? 'ready' : 'failed';

  const { rows: sources } = await pool.query(
    `SELECT s.id, s.kind, s.filename, s.context_note AS context,
       CASE WHEN s.kind = 'text' THEN s.raw_text END AS text,
       CASE WHEN s.kind = 'link' THEN s.raw_text END AS url,
       coalesce(e.clean_text <> '' AND r.created_at > now() - interval '7 days', false) AS "canReuse"
     FROM profile_generation_sources s JOIN profile_generation_runs r ON r.id = s.run_id
     LEFT JOIN profile_generation_extractions e ON e.source_id = s.id
     WHERE r.id = $1 AND r.user_id = $2 ORDER BY s.position`, [current.id, userId],
  );
  const { rows: evidence } = await pool.query<Evidence>(
    'SELECT field_path AS "fieldPath", source_id AS "sourceId" FROM profile_generation_evidence WHERE run_id = $1 ORDER BY field_path', [current.id],
  );
  return {
    id: current.id, state, stage: current.stage, baseDraftRevision: current.base_draft_revision, result: current.result,
    parentRunId: current.parent_run_id, guidance: current.refinement_note,
    failureCode: current.failure_code, omittedClaims: current.omitted_claims, sources, evidence,
    createdAt: current.created_at.toISOString(), finishedAt: current.finished_at?.toISOString() ?? null,
  };
}

export async function finishGenerationRun(boss: PgBoss, attempt: JobAttempt, outcome: GenerationOutcome): Promise<boolean> {
  return withTransaction(async (client) => {
    const settled = await boss.complete(profileQueue, attempt, null, { db: queueDb(client) });
    if (settled.affected !== 1) return false;
    const success = 'result' in outcome;
    const updated = await client.query(
      `UPDATE profile_generation_runs SET result = $2::jsonb, failure_code = $3, finished_at = now(),
         stage = 'finished', omitted_claims = $4, provider_response_id = $5 WHERE id = $1 AND finished_at IS NULL`,
      [attempt.id, success ? JSON.stringify(outcome.result) : null, success ? null : outcome.failureCode, success ? outcome.omittedClaims : 0, success ? outcome.providerResponseId ?? null : null],
    );
    if (updated.rowCount && success) {
      for (const evidence of outcome.evidence) {
        await client.query('INSERT INTO profile_generation_evidence (run_id, field_path, source_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
          [attempt.id, evidence.fieldPath, evidence.sourceId]);
      }
    }
    return updated.rowCount === 1;
  });
}

export async function markUploadDeleted(id: string): Promise<void> {
  await pool.query('UPDATE profile_generation_sources SET deleted_from_storage_at = now() WHERE id = $1 AND object_key IS NOT NULL', [id]);
}
