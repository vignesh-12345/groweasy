import 'dotenv/config';

function int(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export const config = {
  port: int(process.env.PORT, 4000),
  corsOrigin: process.env.CORS_ORIGIN ?? '*',

  aiProvider: (process.env.AI_PROVIDER ?? 'claude').toLowerCase() as 'claude' | 'gemini' | 'mock',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  aiModel: process.env.AI_MODEL ?? '',

  aiBatchSize: int(process.env.AI_BATCH_SIZE, 25),
  aiConcurrency: int(process.env.AI_CONCURRENCY, 3),
  aiMaxRetries: int(process.env.AI_MAX_RETRIES, 3),

  maxUploadBytes: int(process.env.MAX_UPLOAD_MB, 5) * 1024 * 1024,

  jobTtlMs: int(process.env.JOB_TTL_MINUTES, 60) * 60 * 1000,
} as const;

export function assertAiConfigured(): void {
  if (config.aiProvider === 'claude' && !config.anthropicApiKey) {
    throw new Error(
      'ANTHROPIC_API_KEY is not set. Add it to backend/.env, or set AI_PROVIDER=gemini / AI_PROVIDER=mock.'
    );
  }
}

export function assertGeminiConfigured(): void {
  if (config.aiProvider === 'gemini' && !config.geminiApiKey) {
    throw new Error(
      'GEMINI_API_KEY is not set. Add it to backend/.env (get a free key at https://aistudio.google.com/apikey).'
    );
  }
}
