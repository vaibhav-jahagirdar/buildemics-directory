import { readAzureOpenAIConfig, readR2Config } from '../src/integrations/config.js';

for (const [label, validate] of [
  ['Cloudflare R2', readR2Config], ['Azure OpenAI', readAzureOpenAIConfig],
] as const) {
  try {
    validate();
    console.log(`${label}: local configuration is valid.`);
  } catch {
    console.error(`${label}: local configuration is missing or invalid. Check apps/api/.env.example.`);
    process.exitCode = 1;
  }
}
