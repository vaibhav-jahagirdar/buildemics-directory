import type { PgBoss } from 'pg-boss';
import { z } from 'zod';
import { ApiError } from '../api-error.js';
import { getR2Uploads } from '../integrations/r2.js';
import { profileQueue } from './queue.js';
import { findGenerationRun, findGenerationSources, finishGenerationRun, markUploadDeleted } from './service.js';
import type { GenerationOutcome } from './service.js';
import { generateProfileSuggestion } from './suggestion.js';
import type { SuggestionDependencies } from './suggestion.js';

const payload = z.strictObject({ runId: z.uuid() });
type Payload = z.infer<typeof payload>;
type WorkerDependencies = SuggestionDependencies & {
  removeUpload?: ReturnType<typeof getR2Uploads>['remove'];
};

export function registerProfileGenerationWorker(boss: PgBoss, dependencies: WorkerDependencies = {}) {
  return boss.work<Payload, void, { includeMetadata: true; localConcurrency: number }>(
    profileQueue, { includeMetadata: true, localConcurrency: 1 }, async ([job]) => {
      if (!job) return;
      const args = payload.safeParse(job.data);
      if (!args.success || args.data.runId !== job.id) throw new Error('Invalid profile generation queue payload.');
      const run = await findGenerationRun(job.id);
      if (!run || run.finished_at) return;
      const attempt = { id: job.id, retryCount: job.retryCount };

      let outcome: GenerationOutcome;
      try {
        outcome = await generateProfileSuggestion(boss, attempt, run, job.signal, dependencies);
      } catch (error) {
        job.signal.throwIfAborted();
        // pg-boss persists thrown errors in its own tables. Never forward provider or document details.
        const rejected = error instanceof ApiError && error.code === 'PROVIDER_REJECTED';
        if (!rejected && job.retryCount < job.retryLimit) throw new Error('Profile generation could not finish; retrying.');
        outcome = { failureCode: 'generation_unavailable' };
      }

      job.signal.throwIfAborted();
      if (!await finishGenerationRun(boss, attempt, outcome)) return;
      const storedFiles = (await findGenerationSources(run.id)).filter((source) => source.object_key);
      for (const source of storedFiles) {
        try {
          await (dependencies.removeUpload ?? getR2Uploads().remove)({ userId: run.user_id, uploadId: source.id });
          await markUploadDeleted(source.id);
        } catch {
          // The result is committed. Leave the source for the bucket lifecycle rather than redelivering this job.
          console.error('Could not delete the source PDF after generation.', { runId: run.id });
        }
      }
    },
  );
}
