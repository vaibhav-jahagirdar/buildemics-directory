import { createAzureEmbeddings } from '../integrations/azure-openai.js';
import { readAzureEmbeddingConfig } from '../integrations/config.js';

export function directoryEmbeddingProvider(timeoutMs: number) {
  const config = readAzureEmbeddingConfig();
  if (!config) return null;
  return {
    model: config.deployment,
    embed: createAzureEmbeddings({ ...config, timeoutMs }),
  };
}

type QueryVector = { model: string; vector: number[] };
const cache = new Map<string, { until: number; result: QueryVector }>();
const pending = new Map<string, Promise<QueryVector | null>>();
let budget = 12;
let refilledAt = Date.now();
let provider: ReturnType<typeof directoryEmbeddingProvider> | undefined;

export async function embedDirectoryQuery(query: string): Promise<QueryVector | null> {
  if (query.length < 3 || !/[\p{L}\p{N}]/u.test(query)) return null;
  try { provider ??= directoryEmbeddingProvider(1500); }
  catch { return null; }
  if (!provider) return null;

  const now = Date.now();
  const key = query.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.until > now) return hit.result;
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;

  // Bound anonymous Azure traffic per API process while keeping PostgreSQL search available.
  budget = Math.min(12, budget + (now - refilledAt) / 1000);
  refilledAt = now;
  if (budget < 1 || pending.size >= 6) return null;
  budget -= 1;

  const { model, embed } = provider;
  const result = embed(query)
    .then((vector) => {
      const found = { model, vector };
      cache.delete(key);
      const oldest = cache.keys().next();
      if (cache.size >= 256 && !oldest.done) cache.delete(oldest.value);
      cache.set(key, { until: Date.now() + 5 * 60_000, result: found });
      return found;
    })
    .catch(() => null)
    .finally(() => pending.delete(key));
  pending.set(key, result);
  return result;
}
