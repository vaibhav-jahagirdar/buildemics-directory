import { z } from 'zod';
import { ApiError } from '../api-error.js';

const secret = z.string().trim().min(1);
const httpsUrl = z.url().transform((value) => new URL(value)).refine((url) => (
  url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
));

const r2Env = z.object({
  R2_ACCOUNT_ID: z.string().regex(/^[a-f0-9]{32}$/i),
  R2_ACCESS_KEY_ID: secret,
  R2_SECRET_ACCESS_KEY: secret,
  R2_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
  R2_ENDPOINT: z.union([z.literal(''), httpsUrl.refine((value) => value.pathname === '/')]).optional(),
  R2_REGION: z.string().trim().min(1).default('auto'),
});

const azureConnection = {
  AZURE_OPENAI_BASE_URL: httpsUrl.refine(({ pathname }) => /^\/openai\/v1\/?$/.test(pathname)),
  AZURE_OPENAI_API_KEY: secret,
};

const azureEnv = z.object({
  ...azureConnection,
  AZURE_OPENAI_DEPLOYMENT: z.string().trim().min(1),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().max(2_147_483_647).default(90000),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(4096),
});

export interface R2Config {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface AzureOpenAIConfig {
  baseURL: string;
  apiKey: string;
  deployment: string;
  timeoutMs: number;
  maxOutputTokens: number;
}

export function readR2Config(env: NodeJS.ProcessEnv = process.env): R2Config {
  const parsed = r2Env.safeParse(env);
  if (!parsed.success) throw new ApiError('DEPENDENCY_UNAVAILABLE', 'Upload storage is not configured.');
  const config = parsed.data;
  return {
    endpoint: config.R2_ENDPOINT ? config.R2_ENDPOINT.origin : `https://${config.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    bucket: config.R2_BUCKET,
    region: config.R2_REGION,
    accessKeyId: config.R2_ACCESS_KEY_ID,
    secretAccessKey: config.R2_SECRET_ACCESS_KEY,
  };
}

export function readAzureOpenAIConfig(env: NodeJS.ProcessEnv = process.env): AzureOpenAIConfig {
  const parsed = azureEnv.safeParse(env);
  if (!parsed.success) throw new ApiError('DEPENDENCY_UNAVAILABLE', 'AI generation is not configured.');
  const config = parsed.data;
  return {
    baseURL: `${config.AZURE_OPENAI_BASE_URL.origin}/openai/v1/`,
    apiKey: config.AZURE_OPENAI_API_KEY,
    deployment: config.AZURE_OPENAI_DEPLOYMENT,
    timeoutMs: config.AI_TIMEOUT_MS,
    maxOutputTokens: config.AI_MAX_OUTPUT_TOKENS,
  };
}

const embeddingEnv = z.object({ ...azureConnection, AZURE_OPENAI_EMBEDDING_DEPLOYMENT: secret });

export function readAzureEmbeddingConfig(env: NodeJS.ProcessEnv = process.env) {
  if (!env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT?.trim()) return null;
  const parsed = embeddingEnv.safeParse(env);
  if (!parsed.success) throw new ApiError('DEPENDENCY_UNAVAILABLE', 'Search embeddings are not configured.');
  const config = parsed.data;
  return {
    baseURL: `${config.AZURE_OPENAI_BASE_URL.origin}/openai/v1/`,
    apiKey: config.AZURE_OPENAI_API_KEY,
    deployment: config.AZURE_OPENAI_EMBEDDING_DEPLOYMENT,
  };
}
