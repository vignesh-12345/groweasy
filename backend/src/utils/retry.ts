export interface RetryOptions {
  retries: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  onRetry?: (attempt: number, error: unknown) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Parses the retry-after delay (in ms) from a Gemini or Anthropic 429 error.
 * Gemini: error message contains "Please retry in X.XXXs"
 * Anthropic: typically no retry-after, falls through to null.
 */
function parseRetryAfterMs(err: unknown): number | null {
  if (!(err instanceof Error)) return null;
  // Gemini: "Please retry in 20.682919373s."
  const match = err.message.match(/Please retry in (\d+(?:\.\d+)?)s/i);
  if (match) {
    const seconds = parseFloat(match[1]);
    return Math.ceil(seconds * 1000);
  }
  return null;
}

/**
 * Runs `fn`, retrying on failure.
 * Delay strategy (in priority order):
 *   1. Retry-after from API error message (respects Gemini/Anthropic rate-limit headers)
 *   2. Exponential backoff + jitter (baseDelayMs × 2^attempt, capped at maxDelayMs)
 *
 * Throws the last error once retries are exhausted so the caller can decide
 * how to handle a permanently-failed unit of work.
 */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions): Promise<T> {
  const { retries, baseDelayMs = 500, maxDelayMs = 30_000, onRetry } = opts;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        onRetry?.(attempt + 1, err);

        // Honour explicit retry-after from rate-limit responses first.
        const retryAfterMs = parseRetryAfterMs(err);
        if (retryAfterMs !== null) {
          await sleep(Math.min(retryAfterMs + 500, maxDelayMs)); // +500ms buffer
        } else {
          // Fallback: exponential backoff with ±30 % jitter.
          const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
          const jitter = Math.random() * exp * 0.3;
          await sleep(exp + jitter);
        }
      }
    }
  }

  throw lastError;
}
