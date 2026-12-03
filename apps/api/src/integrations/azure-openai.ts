import OpenAI from 'openai';
import { ApiError } from '../api-error.js';
import { readAzureOpenAIConfig } from './config.js';
import type { AzureOpenAIConfig } from './config.js';

type ResponseInput = Omit<OpenAI.Responses.ResponseCreateParamsNonStreaming,
  'model' | 'max_output_tokens' | 'store' | 'stream'>;

function azureClient(config: Pick<AzureOpenAIConfig, 'baseURL' | 'apiKey' | 'timeoutMs'>) {
  return new OpenAI({
    baseURL: config.baseURL,
    apiKey: config.apiKey,
    defaultHeaders: { 'api-key': config.apiKey, Authorization: null },
    fetchOptions: { redirect: 'error' },
    timeout: config.timeoutMs,
    maxRetries: 0,
    logLevel: 'off',
  });
}

export function createAzureResponses(config: AzureOpenAIConfig) {
  const client = azureClient(config);
  return async function createResponse(input: ResponseInput, signal?: AbortSignal) {
    try {
      return await client.responses.create({
        ...input,
        model: config.deployment,
        max_output_tokens: config.maxOutputTokens,
        store: false,
        stream: false,
      }, { signal });
    } catch (error) {
      if (error instanceof OpenAI.APIConnectionTimeoutError) {
        throw new ApiError('DEPENDENCY_UNAVAILABLE', 'AI generation timed out. Please try again.');
      }
      if (error instanceof OpenAI.APIError) {
        throw new ApiError('DEPENDENCY_UNAVAILABLE', 'AI generation is temporarily unavailable. Please try again.');
      }
      throw error;
    }
  };
}

export function createAzureRawResponses(config: AzureOpenAIConfig) {
  const client = azureClient(config);
  return async function createResponse(input: ResponseInput & { store?: boolean }, signal?: AbortSignal): Promise<Buffer> {
    try {
      const response = await client.responses.create({
        ...input, model: config.deployment, max_output_tokens: config.maxOutputTokens,
        store: input.store ?? false, stream: false,
      }, { signal }).asResponse();
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (error instanceof OpenAI.APIError) {
        if (input.previous_response_id && [400, 404].includes(error.status ?? 0) &&
            (error.code === 'previous_response_not_found' || error.param === 'previous_response_id')) {
          throw new ApiError('PREVIOUS_RESPONSE_UNAVAILABLE');
        }
        if (error.status !== undefined && error.status < 500 && ![408, 409, 429].includes(error.status)) {
          throw new ApiError('PROVIDER_REJECTED');
        }
        throw new ApiError('DEPENDENCY_UNAVAILABLE', 'AI generation is temporarily unavailable. Please try again.');
      }
      throw error;
    }
  };
}

let responses: ReturnType<typeof createAzureResponses> | undefined;

export function createAzureResponse(input: ResponseInput, signal?: AbortSignal) {
  responses ??= createAzureResponses(readAzureOpenAIConfig());
  return responses(input, signal);
}

export const embeddingDimensions = 1536;

export function createAzureEmbeddings(config: Parameters<typeof azureClient>[0] & { deployment: string }) {
  const client = azureClient(config);
  return async (input: string, signal?: AbortSignal): Promise<number[]> => {
    const { data } = await client.embeddings.create({
      model: config.deployment, input, encoding_format: 'float', dimensions: embeddingDimensions,
    }, { signal });
    const embedding = data[0]?.embedding;
    if (embedding?.length !== embeddingDimensions || !embedding.every(Number.isFinite) ||
        !embedding.some((value) => value !== 0)) {
      throw new ApiError('PROVIDER_REJECTED', 'The search embedding is invalid.');
    }
    return embedding;
  };
}
