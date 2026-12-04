import { Worker } from 'node:worker_threads';
import type { JobAttempt, PgBoss } from 'pg-boss';
import { ApiError } from '../api-error.js';
import { createAzureRawResponses } from '../integrations/azure-openai.js';
import { readAzureOpenAIConfig } from '../integrations/config.js';
import { getR2Uploads } from '../integrations/r2.js';
import { enterStage, findResponse, saveExtraction, saveResponse } from './checkpoints.js';
import {
  cleanForModel, formatFor, generatedShape, generationInstructions, groundedProfile, legacyGeneratedShape,
  legacyGenerationInstructions, linkOnlyDraft, projectGenerationInstructions, projectVerificationInstructions,
  refinementInstructions, researchGeneratedShape, researchGenerationInstructions, showcaseVerificationInstructions,
  storedResponseId, submittedLinks, validateCandidate, verificationInstructions, verificationShape, verifyDecisions,
  visibleClaimPath,
} from './model.js';
import type { Material } from './model.js';
import { findGenerationSources, promptVersion, sha256 } from './service.js';
import type { FailureCode, GenerationOutcome, Phase, RunRow } from './service.js';

type Respond = ReturnType<typeof createAzureRawResponses>;
export interface SuggestionDependencies {
  getUpload?: ReturnType<typeof getR2Uploads>['get'];
  respond?: Respond;
  deployment?: string;
  readPdf?: typeof readPdf;
}

export function readPdf(bytes: Uint8Array, signal: AbortSignal): Promise<{ rawText: string; truncated: boolean } | null> {
  if (signal.aborted) return Promise.reject(signal.reason);
  const script = import.meta.url.endsWith('.ts') ? './pdf-runtime.ts' : './pdf-runtime.js';
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(script, import.meta.url), {
      workerData: bytes, resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    const timer = setTimeout(() => finish(null), 20000);
    const abort = () => { cleanup(); reject(signal.reason); };
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      void worker.terminate();
    };
    const finish = (result: { rawText: string; truncated: boolean } | null) => { cleanup(); resolve(result); };
    signal.addEventListener('abort', abort, { once: true });
    worker.once('message', finish);
    worker.once('error', () => finish(null));
    worker.once('exit', () => finish(null));
  });
}

async function prepareDocuments(
  boss: PgBoss, attempt: JobAttempt, userId: string, signal: AbortSignal, sources: Awaited<ReturnType<typeof findGenerationSources>>,
  dependencies: SuggestionDependencies,
): Promise<FailureCode | null> {
  for (const source of sources) {
    if (!source.object_key || source.extracted) continue;
    signal.throwIfAborted();
    let pdf;
    try {
      pdf = await (dependencies.getUpload ?? getR2Uploads().get)({ userId, uploadId: source.id });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'NOT_FOUND') return 'pdf_missing';
      throw error;
    }
    if (!pdf.Body || pdf.ContentLength !== source.size_bytes) return 'pdf_integrity_failed';
    const bytes = await pdf.Body.transformToByteArray();
    if (bytes.length !== source.size_bytes || !source.file_sha256?.equals(sha256(bytes))) return 'pdf_integrity_failed';
    const extracted = await (dependencies.readPdf ?? readPdf)(bytes, signal);
    const clean = cleanForModel(extracted?.rawText ?? '');
    const cleanText = clean.slice(0, 12000);
    // Save even an empty extraction so a retry does not repeat a permanent failure.
    await saveExtraction(boss, attempt, source.id, extracted?.rawText ?? '', cleanText,
      Boolean(extracted?.truncated) || clean.length > cleanText.length);
  }
  return null;
}

const isPdf = ({ kind }: { kind: Material['kind'] }) => kind === 'resume' || kind === 'document';
const materialId = (source: { id: string; position: number }, stableIds: boolean) =>
  stableIds ? `source_${source.position}` : source.id;

function assembleContext(sources: Awaited<ReturnType<typeof findGenerationSources>>, stableIds: boolean): Material[] {
  const fileCount = sources.filter(isPdf).length;
  const pdfBudget = Math.min(12000, Math.floor(20000 / Math.max(1, fileCount)));
  return sources.map((source) => ({
    sourceId: materialId(source, stableIds),
    kind: source.kind,
    note: cleanForModel(source.context_note ?? '').slice(0, 500),
    text: isPdf(source) ? (source.clean_text ?? '').slice(0, pdfBudget)
      : source.kind === 'text' ? cleanForModel(source.raw_text ?? '').slice(0, 6000) : '',
    url: source.source_url,
  }));
}

export async function generateProfileSuggestion(
  boss: PgBoss, attempt: JobAttempt, run: RunRow, signal: AbortSignal, dependencies: SuggestionDependencies = {},
): Promise<GenerationOutcome> {
  let sources = await findGenerationSources(run.id);
  await enterStage(boss, attempt, 'extracting');
  const failure = await prepareDocuments(boss, attempt, run.user_id, signal, sources, dependencies);
  if (failure) return { failureCode: failure };
  sources = await findGenerationSources(run.id);
  if (sources.some((source) => isPdf(source) && !/\p{Letter}/u.test(source.clean_text ?? ''))) {
    return { failureCode: 'unreadable_pdf' };
  }

  const currentPrompt = run.prompt_version === promptVersion;
  const showcasePrompt = currentPrompt || run.prompt_version === 'profile-evidence-v4';
  const researchPrompt = run.prompt_version === 'profile-evidence-v3';
  const stableIds = showcasePrompt || researchPrompt || run.prompt_version === 'profile-evidence-v2';
  const materials = assembleContext(sources, stableIds);
  const sourceIds = new Map(sources.map((source) => [materialId(source, stableIds), source.id]));
  if (!materials.some((source) => source.text || source.note)) {
    return { result: linkOnlyDraft(submittedLinks(materials)), evidence: [], omittedClaims: 0 };
  }

  let responseClient = dependencies.respond;
  let deployment = dependencies.deployment ?? 'test';
  async function model(phase: Phase, instructions: string, context: object, format: ReturnType<typeof formatFor>) {
    const existing = await findResponse(run.id, phase);
    if (existing) return existing.toString('utf8');

    signal.throwIfAborted();
    await enterStage(boss, attempt, phase === 'generate' ? 'generating' : 'verifying');
    if (!responseClient) {
      const config = readAzureOpenAIConfig();
      deployment = config.deployment;
      responseClient = createAzureRawResponses(config);
    }
    const store = phase === 'generate' && stableIds;
    const previousId = store ? run.previous_response_id : null;
    const jsonSchema = { format };
    let request = { instructions, input: JSON.stringify(context), text: jsonSchema, store };
    let bytes: Buffer;
    if (previousId) {
      const followUp = {
        ...request, previous_response_id: previousId,
        input: JSON.stringify({ guidance: cleanForModel(run.refinement_note ?? ''), task: 'Revise the suggestion against the same materials.' }),
      };
      try {
        bytes = await responseClient(followUp, signal);
        request = followUp;
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'PREVIOUS_RESPONSE_UNAVAILABLE') throw error;
        await enterStage(boss, attempt, 'generating');
        bytes = await responseClient(request, signal);
      }
    } else {
      bytes = await responseClient(request, signal);
    }
    // Store the provider body before decoding, JSON parsing, schema validation, or filtering.
    await saveResponse(boss, attempt, phase, deployment, JSON.stringify(request), bytes);
    return bytes.toString('utf8');
  }

  const instructions = currentPrompt ? projectGenerationInstructions : showcasePrompt ? generationInstructions
    : researchPrompt ? researchGenerationInstructions : legacyGenerationInstructions;
  const verification = currentPrompt ? projectVerificationInstructions : showcasePrompt ? showcaseVerificationInstructions
    : verificationInstructions;
  const shape = showcasePrompt ? generatedShape : researchPrompt ? researchGeneratedShape : legacyGeneratedShape;
  const rawCandidate = await model('generate', stableIds ? `${instructions} ${refinementInstructions}` : instructions,
    stableIds ? { materials, guidance: cleanForModel(run.refinement_note ?? '') } : { materials },
    formatFor('profile_candidate', shape));
  const candidate = validateCandidate(rawCandidate, materials, shape, currentPrompt);
  if (!candidate) return { failureCode: 'invalid_model_output' };

  const sourceNotes = materials.filter(({ note }) => note !== '').map(({ sourceId, note }) => ({ sourceId, note }));
  const supported = candidate.availableClaims.length
    ? verifyDecisions(await model('verify', verification, { claims: candidate.availableClaims, sourceNotes },
      formatFor('profile_claim_decisions', verificationShape)), candidate.availableClaims)
    : new Set<string>();
  if (!supported) return { failureCode: 'invalid_model_output' };

  const result = groundedProfile(candidate.draft, supported, materials, showcasePrompt, currentPrompt);
  const evidence = candidate.availableClaims.flatMap((claim) => {
    const fieldPath = visibleClaimPath(claim.fieldPath, supported);
    return fieldPath ? claim.evidence.flatMap(({ sourceId }) => {
      const id = sourceIds.get(sourceId);
      return id ? [{ fieldPath, sourceId: id }] : [];
    }) : [];
  });
  return { result, evidence, providerResponseId: stableIds ? storedResponseId(rawCandidate) : undefined, omittedClaims: candidate.totalClaims - new Set(evidence.map(({ fieldPath }) => fieldPath)).size };
}
