import multer from 'multer';
import type { NextFunction } from 'express';
import { z } from 'zod';
import { ApiError } from '../api-error.js';
import { requireSameOrigin, sessionUserId } from '../auth/http.js';
import { resolveLocalUser } from '../auth/service.js';
import type { AuthRequest, AuthResponse } from '../auth/types.js';
import { maxPdfBytes, uploadFields } from './inputs.js';
import type { GenerationDocument } from './inputs.js';
import { enqueueProfileGeneration, getProfileGenerationRun } from './service.js';

const acceptMaterials = multer({
  storage: multer.memoryStorage(),
  limits: { files: 4, fileSize: maxPdfBytes, fields: 1, fieldSize: 45000, parts: 6, headerPairs: 16 },
  fileFilter: (_req, file, done) => {
    if (!/\.pdf$/i.test(file.originalname) || !['application/pdf', 'application/octet-stream', 'application/x-pdf'].includes(file.mimetype)) {
      return done(new ApiError('VALIDATION_ERROR', 'Only PDF attachments are supported.'));
    }
    done(null, true);
  },
}).fields([{ name: 'resume', maxCount: 1 }, { name: 'documents', maxCount: 3 }]);

export function parseGenerationUpload(req: AuthRequest, res: AuthResponse, next: NextFunction) {
  requireSameOrigin(req, res);
  if (!req.is('multipart/form-data')) throw new ApiError('UNSUPPORTED_MEDIA_TYPE', 'Send the materials as multipart form data.');
  acceptMaterials(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof ApiError) return next(error);
    if (error instanceof multer.MulterError && ['LIMIT_FILE_SIZE', 'LIMIT_FIELD_VALUE'].includes(error.code)) {
      return next(new ApiError('PAYLOAD_TOO_LARGE', 'Each PDF must be at most 5 MB, and the text and links must fit their limits.'));
    }
    return next(new ApiError('VALIDATION_ERROR', 'Add one resume and up to three supporting PDFs.'));
  });
}

async function owner(res: AuthResponse) {
  return (await resolveLocalUser(sessionUserId(res))).id;
}

export async function submitGeneration(req: AuthRequest, res: AuthResponse) {
  const envelope = z.strictObject({ materials: z.string() }).safeParse(req.body);
  if (!envelope.success) throw new ApiError('VALIDATION_ERROR', 'Add a materials form before generating.');
  let value: unknown;
  try { value = JSON.parse(envelope.data.materials); }
  catch { throw new ApiError('INVALID_JSON', 'The materials form could not be read.'); }
  const fields = uploadFields.safeParse(value);
  if (!fields.success) throw new ApiError('VALIDATION_ERROR', 'Check the request ID, text, links, and document notes.');
  const files = req.files && !Array.isArray(req.files) ? req.files : {};
  const resume = files.resume?.[0];
  const documents: GenerationDocument[] = (files.documents ?? []).map((file, index) => ({
    kind: 'document', filename: file.originalname, bytes: file.buffer, context: fields.data.contexts[index],
  }));
  if (fields.data.contexts.length > documents.length) throw new ApiError('VALIDATION_ERROR', 'A document note has no matching PDF.');
  if (resume) documents.unshift({ kind: 'resume', filename: resume.originalname, bytes: resume.buffer });

  const runId = await enqueueProfileGeneration(await owner(res), {
    ...fields.data, documents,
  });
  return res.status(202).json({ runId });
}

export async function latestGeneration(_req: AuthRequest, res: AuthResponse) {
  return res.set('Cache-Control', 'private, no-store').json(await getProfileGenerationRun(await owner(res)));
}

export async function readGeneration(req: AuthRequest, res: AuthResponse) {
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) throw new ApiError('NOT_FOUND', 'Generation run was not found.');
  const run = await getProfileGenerationRun(await owner(res), id.data);
  if (!run) throw new ApiError('NOT_FOUND', 'Generation run was not found.');
  return res.set('Cache-Control', 'private, no-store').json(run);
}
