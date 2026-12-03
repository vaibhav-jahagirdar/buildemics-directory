import { performance } from 'node:perf_hooks';
import { setTimeout } from 'node:timers/promises';
import { queries } from '../demo/directory.mjs';
import { pool } from '../dist/src/db/pool.js';
import { directoryQuery, searchDirectory } from '../dist/src/directory/search.js';
import { directoryEmbeddingProvider } from '../dist/src/directory/embeddings.js';
import { startDirectoryEmbeddingWorker } from '../dist/src/directory/worker.js';
import { getProfileQueue, stopProfileQueue } from '../dist/src/generation/queue.js';
import { seedDirectory } from './seed-directory.mjs';

const round = (value) => Number(value.toFixed(3));
function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return round(sorted[Math.ceil(fraction * sorted.length) - 1]);
}

function summarize(rows) {
  const positives = rows.filter(({ expected }) => expected.length);
  const negatives = rows.filter(({ expected }) => !expected.length);
  const ranks = positives.map(({ top, expected }) => top.findIndex((id) => expected.includes(id)) + 1);
  const ndcg = positives.map(({ top, expected }) => {
    const dcg = top.slice(0, 5).reduce((total, id, i) => total + (expected.includes(id) ? 1 / Math.log2(i + 2) : 0), 0);
    const ideal = expected.slice(0, 5).reduce((total, _, i) => total + 1 / Math.log2(i + 2), 0);
    return dcg / ideal;
  });
  return {
    queries: rows.length,
    hitAt1: ranks.filter((rank) => rank === 1).length,
    hitAt3: ranks.filter((rank) => rank > 0 && rank <= 3).length,
    judgedPositives: positives.length,
    ndcgAt5: positives.length ? round(ndcg.reduce((a, b) => a + b, 0) / positives.length) : null,
    emptyResponses: negatives.filter(({ top }) => !top.length).length,
    judgedNegatives: negatives.length,
    sqlP50Ms: percentile(rows.map(({ sqlMs }) => sqlMs), 0.50),
    sqlP95Ms: percentile(rows.map(({ sqlMs }) => sqlMs), 0.95),
  };
}

let stop;
try {
  const provider = directoryEmbeddingProvider(20000);
  if (!provider) throw new Error('Configure AZURE_OPENAI_EMBEDDING_DEPLOYMENT before running the live benchmark.');
  const slugs = await seedDirectory();
  const demoSlugs = [...slugs.values()];
  const { rows: [dataset] } = await pool.query(
    'SELECT count(*)::int AS other FROM public_student_profiles WHERE NOT (slug = ANY($1))', [demoSlugs],
  );
  if (dataset.other) throw new Error('Run the benchmark in a local database with only the synthetic demo profiles.');
  const ids = new Map([...slugs].map(([id, slug]) => [slug, id]));
  const boss = await getProfileQueue();
  stop = await startDirectoryEmbeddingWorker(boss, provider);
  let ready = 0;
  for (let attempt = 0; attempt < 90 && ready < ids.size; attempt++) {
    const { rows: [row] } = await pool.query(
      `SELECT count(*)::int AS count FROM student_directory_documents d
       JOIN public_student_profiles p ON p.user_id = d.user_id
       WHERE p.slug = ANY($1) AND d.embedding_model = $2`, [demoSlugs, provider.model],
    );
    ready = row.count;
    if (ready < ids.size) await setTimeout(1000);
  }
  if (ready !== ids.size) throw new Error(`Only ${ready} of ${ids.size} demo vectors are indexed.`);

  // Warm the connection and SQL plan cache. Keep Azure latency separate from database retrieval.
  const modes = ['keyword', 'vector', 'hybrid'];
  const rows = { keyword: [], vector: [], hybrid: [] };
  const providerMs = [];
  const warm = await provider.embed('student research');
  for (const mode of modes) await searchDirectory(directoryQuery.parse({ q: 'student research' }),
    async () => ({ model: provider.model, vector: warm }), mode);

  for (let offset = 0; offset < queries.length; offset += 3) {
    const batch = await Promise.all(queries.slice(offset, offset + 3).map(async ([category, q, expected, filters], i) => {
      const remoteStart = performance.now();
      const vector = await provider.embed(q);
      const embeddingMs = performance.now() - remoteStart;
      const input = directoryQuery.parse({ q, ...filters });
      const results = {};
      for (let index = 0; index < modes.length; index++) {
        const mode = modes[(offset + i + index) % modes.length];
        const t = performance.now();
        const page = await searchDirectory(input, async () => ({ model: provider.model, vector }), mode);
        results[mode] = { category, q, expected, sqlMs: performance.now() - t, top: page.students.map(({ slug }) => ids.get(slug) ?? slug) };
      }
      return { embeddingMs, results };
    }));
    for (const { embeddingMs, results } of batch) {
      providerMs.push(embeddingMs);
      for (const mode of modes) rows[mode].push(results[mode]);
    }
  }

  const report = {
    indexedDemoProfiles: ready, model: provider.model, queries: queries.length,
    providerP50Ms: percentile(providerMs, 0.50), providerP95Ms: percentile(providerMs, 0.95),
    scores: Object.fromEntries(modes.map((mode) => [mode, summarize(rows[mode])])),
    categories: Object.fromEntries([...new Set(queries.map(([category]) => category))].map((category) => [
      category, Object.fromEntries(modes.map((mode) => [mode, summarize(rows[mode].filter((row) => row.category === category))])),
    ])),
    hybridMissesAt1: rows.hybrid.filter(({ expected, top }) => expected.length && !expected.includes(top[0]))
      .map(({ q, expected, top }) => ({ q, expected, top: top.slice(0, 3) })),
    unexpectedHybridMatches: rows.hybrid.filter(({ expected, top }) => !expected.length && top.length > 0)
      .map(({ q, top }) => ({ q, top: top.slice(0, 3) })),
  };
  console.log(JSON.stringify(report, null, 2));
} finally {
  await stop?.();
  await stopProfileQueue();
  await pool.end();
}
