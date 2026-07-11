import {
  AIProvider,
  CrmRecord,
  ImportSummary,
  Job,
  JobProgress,
  RawRow,
  emptyColumnMapping,
} from '../types';
import { getAIProvider } from '../ai/provider';
import { applySafetyNet } from '../validation/postProcess';
import { withRetry } from '../utils/retry';
import { runWithConcurrency } from '../utils/concurrencyLimiter';
import { config } from '../config';
import { logger } from '../utils/logger';

function chunk<T>(items: T[], size: number): T[][] {
  if (size <= 0) return items.length ? [items] : [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/** ISO-ish "YYYY-MM-DDTHH:mm:ss" - always convertible via `new Date(...)`. */
function isoSeconds(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19);
}

/**
 * Runs the full two-phase AI pipeline for a job and returns the final
 * summary. `onProgress` (used by the SSE route) is called after phase 1
 * resolves and after every batch settles - success or failure - so the
 * caller always sees monotonically increasing `batchesCompleted`.
 */
export async function processJob(
  job: Job,
  onProgress?: (progress: JobProgress) => void,
  provider: AIProvider = getAIProvider()
): Promise<ImportSummary> {
  const fallbackCreatedAt = isoSeconds(job.createdAt);

  if (job.totalRows === 0) {
    job.status = 'completed';
    job.columnMapping = emptyColumnMapping();
    emitProgress(job, onProgress);
    return buildSummary(job);
  }

  // --- Phase 1: resolve the column mapping once for the whole file. ---
  job.status = 'mapping';
  const sampleRows = job.rows.slice(0, 5).map((r) => r.data);
  try {
    job.columnMapping = await withRetry(() => provider.analyzeColumns(job.headers, sampleRows), {
      retries: config.aiMaxRetries,
      onRetry: (attempt, err) =>
        logger.warn('Retrying column mapping', { jobId: job.id, attempt, error: String(err) }),
    });
  } catch (err) {
    // The mapping step is a hint for phase 2, not a hard dependency - fall
    // back to an empty mapping so every row still gets a full pass of the
    // per-row judgment logic in phase 2, rather than failing the whole job.
    logger.error('Column mapping failed permanently, continuing with empty mapping', {
      jobId: job.id,
      error: err instanceof Error ? err.message : String(err),
    });
    job.columnMapping = emptyColumnMapping();
  }
  emitProgress(job, onProgress);

  // --- Phase 2: batched extraction, bounded concurrency, isolated failures. ---
  job.status = 'processing';
  const batches = chunk(job.rows, job.batchSize);

  const tasks = batches.map((batch: RawRow[], batchIndex: number) => async () => {
    try {
      const results = await withRetry(() => provider.extractBatch(batch, job.columnMapping!), {
        retries: config.aiMaxRetries,
        onRetry: (attempt, err) =>
          logger.warn('Retrying extraction batch', { jobId: job.id, batchIndex, attempt, error: String(err) }),
      });

      const byRowIndex = new Map(results.map((r) => [r.rowIndex, r]));
      for (const row of batch) {
        const result = byRowIndex.get(row.rowIndex) ?? {
          rowIndex: row.rowIndex,
          skipped: true as const,
          skipReason: 'Model did not return a result for this row',
        };
        job.results.set(row.rowIndex, applySafetyNet(result, fallbackCreatedAt));
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      logger.error('Batch permanently failed after retries', { jobId: job.id, batchIndex, reason });
      job.batchFailures.push({ batchIndex, rowIndexes: batch.map((r) => r.rowIndex), reason });
      for (const row of batch) {
        job.results.set(row.rowIndex, {
          rowIndex: row.rowIndex,
          skipped: true,
          skipReason: `AI extraction failed after ${config.aiMaxRetries + 1} attempt(s): ${reason}`,
        });
      }
    } finally {
      job.batchesCompleted += 1;
      emitProgress(job, onProgress);
    }
  });

  await runWithConcurrency(tasks, config.aiConcurrency);

  job.status = 'completed';
  emitProgress(job, onProgress);

  return buildSummary(job);
}

function countResults(job: Job): { imported: number; skipped: number } {
  let imported = 0;
  let skipped = 0;
  for (const result of job.results.values()) {
    if (result.skipped) skipped += 1;
    else imported += 1;
  }
  return { imported, skipped };
}

function emitProgress(job: Job, onProgress?: (progress: JobProgress) => void): void {
  if (!onProgress) return;
  const { imported, skipped } = countResults(job);
  onProgress({
    jobId: job.id,
    status: job.status,
    totalRows: job.totalRows,
    totalBatches: job.totalBatches,
    batchesCompleted: job.batchesCompleted,
    recordsProcessed: job.results.size,
    imported,
    skipped,
    columnMapping: job.columnMapping ?? undefined,
  });
}

export function buildSummary(job: Job): ImportSummary {
  const records: CrmRecord[] = [];
  const skippedRecords: ImportSummary['skippedRecords'] = [];
  const rowByIndex = new Map(job.rows.map((r) => [r.rowIndex, r]));

  const orderedIndexes = [...job.results.keys()].sort((a, b) => a - b);
  for (const idx of orderedIndexes) {
    const result = job.results.get(idx);
    if (!result) continue;
    if (result.skipped) {
      skippedRecords.push({
        rowIndex: idx,
        reason: result.skipReason ?? 'Skipped',
        original: rowByIndex.get(idx)?.data ?? {},
      });
    } else if (result.record) {
      records.push(result.record);
    }
  }

  return {
    jobId: job.id,
    columnMapping: job.columnMapping ?? emptyColumnMapping(),
    records,
    skippedRecords,
    totalRows: job.totalRows,
    totalImported: records.length,
    totalSkipped: skippedRecords.length,
    batchFailures: job.batchFailures,
  };
}
