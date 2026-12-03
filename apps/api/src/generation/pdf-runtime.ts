import { parentPort, workerData } from 'node:worker_threads';
import { PDFParse } from 'pdf-parse';

async function extract(bytes: Uint8Array) {
  const parser = new PDFParse({ data: bytes, isEvalSupported: false });
  try {
    const { pages, total } = await parser.getText({ first: 12 });
    const combined = pages.map(({ text }) => text).join('\n\n').replace(/\u0000/g, '');
    return { rawText: combined.slice(0, 60000), truncated: total > 12 || combined.length > 60000 };
  } finally { await parser.destroy(); }
}

try { parentPort?.postMessage(await extract(workerData)); }
catch { parentPort?.postMessage(null); }
