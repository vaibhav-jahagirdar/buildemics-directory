import { pool } from '../db/pool.js';
import { getProfileQueue, stopProfileQueue } from '../generation/queue.js';
import { registerProfileGenerationWorker } from '../generation/worker.js';
import { readAzureOpenAIConfig, readR2Config } from '../integrations/config.js';
import { purgeGenerationPayloads } from '../generation/checkpoints.js';

import { directoryEmbeddingProvider } from '../directory/embeddings.js';
import { startDirectoryEmbeddingWorker } from '../directory/worker.js';

let stopDirectory: (() => Promise<void>) | undefined;
let maintenance: NodeJS.Timeout | undefined;

function purgeOldPayloads() {
  void purgeGenerationPayloads().catch(() => console.error('Could not expire old generation payloads.'));
}

async function shutdown() {
  if (maintenance) clearInterval(maintenance);
  try { await stopDirectory?.(); await stopProfileQueue(); }
  finally { await pool.end(); }
}

try {
  readR2Config();
  readAzureOpenAIConfig();
  const boss = await getProfileQueue();
  await registerProfileGenerationWorker(boss);
  try {
    const provider = directoryEmbeddingProvider(20000);
    if (provider) {
      stopDirectory = await startDirectoryEmbeddingWorker(boss, provider);
      console.log('Directory embedding worker is ready.');
    }
  } catch {
    console.error('Directory embeddings are unavailable. Check the embedding deployment configuration.');
  }
  purgeOldPayloads();
  maintenance = setInterval(purgeOldPayloads, 60 * 60 * 1000).unref();
  console.log('Profile generation worker is ready.');
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
} catch {
  console.error('Could not start the profile generation worker. Check its environment and database setup.');
  process.exitCode = 1;
  await shutdown();
}

function onSignal() {
  void shutdown().catch(() => {
    console.error('Could not shut down the profile generation worker cleanly.');
    process.exitCode = 1;
  });
}
