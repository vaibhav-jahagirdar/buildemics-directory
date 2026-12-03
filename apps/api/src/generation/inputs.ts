import { z } from 'zod';
import { ApiError } from '../api-error.js';

export const maxPdfBytes = 5 * 1024 * 1024;
export type GenerationDocument = { kind: 'resume' | 'document'; filename: string; context?: string; bytes: Uint8Array };
const note = (max: number) => z.string().max(max).refine((value) => !value.includes('\u0000'));
const refinementFields = {
  parentRunId: z.uuid().optional(),
  guidance: note(1500).default(''),
  retainedDocuments: z.array(z.strictObject({ sourceId: z.uuid(), context: note(500) })).max(4).default([]),
};
export type GenerationInput = {
  requestId: string; text?: string; links?: string[]; documents?: GenerationDocument[];
} & Partial<z.infer<z.ZodObject<typeof refinementFields>>>;

export function canonicalUrl(value: string): string | null {
  const url = URL.parse(value.trim());
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) return null;
  return url.href;
}

const sourceFields = z.object({
  ...refinementFields,
  requestId: z.uuid(),
  text: z.string().max(12000).refine((text) => !text.includes('\u0000')).default(''),
  links: z.array(z.string().max(2048).refine((item) => !item.includes('\u0000') && canonicalUrl(item) !== null)).max(8).default([]),
});

export const uploadFields = z.strictObject({
  ...refinementFields,
  requestId: z.uuid(),
  text: z.string().max(12000).default(''),
  links: z.array(z.string().max(2048)).max(8).default([]),
  contexts: z.array(z.string().max(500)).max(3).default([]),
});

export function validateSources(input: GenerationInput) {
  const parsed = sourceFields.safeParse(input);
  if (!parsed.success) throw new ApiError('VALIDATION_ERROR', 'Check the request ID, text, and links. Links must use HTTP or HTTPS.');
  const { parentRunId, retainedDocuments } = parsed.data;
  const guidance = parsed.data.guidance.trim() || null;
  if ((!parentRunId && (guidance || retainedDocuments.length)) ||
      new Set(retainedDocuments.map(({ sourceId }) => sourceId)).size !== retainedDocuments.length) {
    throw new ApiError('VALIDATION_ERROR', 'Choose a prior generation and include each kept PDF once.');
  }
  const kept = retainedDocuments.map(({ sourceId, context }) => ({ sourceId, context: context.trim() || null }));
  const files = input.documents ?? [];
  if (files.filter(({ kind }) => kind === 'resume').length > 1 ||
      files.filter(({ kind }) => kind === 'document').length > 3 || files.length > 4) {
    throw new ApiError('VALIDATION_ERROR', 'Add one resume and up to three supporting PDFs.');
  }
  const documents = files.map((file) => {
    if (file.bytes.byteLength > maxPdfBytes) throw new ApiError('PAYLOAD_TOO_LARGE', 'Each PDF must be at most 5 MB.');
    if (Buffer.from(file.bytes.subarray(0, 5)).toString('ascii') !== '%PDF-') {
      throw new ApiError('VALIDATION_ERROR', 'An uploaded file is not a PDF.');
    }
    const filename = file.filename.replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim().slice(0, 255) || 'Document.pdf';
    if ((file.context?.length ?? 0) > 500 || file.context?.includes('\u0000')) {
      throw new ApiError('VALIDATION_ERROR', 'Document context must contain at most 500 characters of text.');
    }
    return { ...file, filename, context: file.context?.trim() || null };
  });
  const uniqueLinks = new Map<string, string>();
  for (const item of parsed.data.links) {
    const url = canonicalUrl(item);
    if (url && !uniqueLinks.has(url)) uniqueLinks.set(url, item);
  }
  const text = parsed.data.text.trim() ? parsed.data.text : null;
  if (!documents.length && !kept.length && !text && !uniqueLinks.size) throw new ApiError('VALIDATION_ERROR', 'Add a PDF, text, or a link.');
  return { requestId: parsed.data.requestId, parentRunId, guidance, kept, text, links: [...uniqueLinks].map(([url, raw]) => ({ url, raw })), documents };
}
