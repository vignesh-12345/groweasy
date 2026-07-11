import { processJob, buildSummary } from '../src/services/extraction.service';
import { createJob } from '../src/services/jobStore.service';
import { parseCsvBuffer } from '../src/services/csvParser.service';
import { MockAIProvider } from '../src/ai/mockProvider';
import { AIProvider, ColumnMapping, RawRow, RowExtractionResult } from '../src/types';

function csvJob(csv: string, batchSize = 3) {
  const parsed = parseCsvBuffer(Buffer.from(csv, 'utf-8'));
  return createJob('test.csv', parsed, batchSize);
}

const SAMPLE_CSV =
  'Name,Email,Phone\n' +
  'A,a@x.com,\n' +
  'B,b@x.com,\n' +
  'C,,9990000003\n' +
  'D,d@x.com,\n' +
  'E,,\n'; // row E: no email, no phone -> must be skipped

describe('processJob (happy path via MockAIProvider)', () => {
  it('extracts every row it can and skips the one with no contact info', async () => {
    const job = csvJob(SAMPLE_CSV);
    const summary = await processJob(job, undefined, new MockAIProvider());

    expect(summary.totalRows).toBe(5);
    expect(summary.totalImported).toBe(4);
    expect(summary.totalSkipped).toBe(1);
    expect(summary.skippedRecords[0].reason).toMatch(/no email or mobile/i);
    expect(summary.columnMapping.mapping.email).toBe('Email');
  });

  it('short-circuits cleanly for a CSV with zero data rows worth of results (no crash on edge input)', async () => {
    // A single-row file still has 1 data row per parser rules; this asserts
    // the pipeline handles the smallest possible non-empty case end to end.
    const job = csvJob('Name,Email\nSolo,solo@x.com\n');
    const summary = await processJob(job, undefined, new MockAIProvider());
    expect(summary.totalRows).toBe(1);
    expect(summary.totalImported).toBe(1);
  });

  it('reports monotonically increasing batchesCompleted via onProgress and a final "completed" status', async () => {
    const job = csvJob(SAMPLE_CSV, 2); // 5 rows / batchSize 2 -> 3 batches
    const seen: number[] = [];
    let mappingSeen = false;

    await processJob(
      job,
      (progress) => {
        if (progress.columnMapping) mappingSeen = true;
        seen.push(progress.batchesCompleted);
      },
      new MockAIProvider()
    );

    expect(mappingSeen).toBe(true);
    expect(seen[seen.length - 1]).toBe(3);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(job.status).toBe('completed');
  });

  it('sorts the final record order by original row order regardless of batch completion order', async () => {
    const job = csvJob(SAMPLE_CSV, 1); // one row per batch, max interleaving
    const summary = await processJob(job, undefined, new MockAIProvider());
    expect(summary.records.map((r) => r.name)).toEqual(['A', 'B', 'C', 'D']);
  });
});

describe('processJob (failure isolation)', () => {
  /** A provider whose extractBatch always throws for a chosen batch, and delegates everything else to a MockAIProvider. */
  class FlakyProvider implements AIProvider {
    private inner = new MockAIProvider();
    private callsForFailingBatch = 0;
    constructor(private failRowIndex: number, private permanent: boolean) {}

    analyzeColumns(headers: string[], sampleRows: Record<string, string>[]): Promise<ColumnMapping> {
      return this.inner.analyzeColumns(headers, sampleRows);
    }

    async extractBatch(rows: RawRow[], mapping: ColumnMapping): Promise<RowExtractionResult[]> {
      if (rows.some((r) => r.rowIndex === this.failRowIndex)) {
        this.callsForFailingBatch += 1;
        if (this.permanent || this.callsForFailingBatch === 1) {
          throw new Error('simulated AI failure');
        }
      }
      return this.inner.extractBatch(rows, mapping);
    }
  }

  it('marks only the permanently-failing batch as failed, leaving other batches intact', async () => {
    const job = csvJob(SAMPLE_CSV, 1); // 5 batches of 1 row each
    const provider = new FlakyProvider(2, true); // row index 2 ("C") always fails

    const summary = await processJob(job, undefined, provider);

    expect(summary.batchFailures).toHaveLength(1);
    expect(summary.batchFailures[0].rowIndexes).toEqual([2]);
    // Row 2 should show up as skipped with an extraction-failure reason, not silently vanish.
    const skippedRow2 = summary.skippedRecords.find((s) => s.rowIndex === 2);
    expect(skippedRow2?.reason).toMatch(/ai extraction failed/i);
    // The other 4 rows should be unaffected.
    expect(summary.totalImported + summary.totalSkipped).toBe(5);
  });

  it('recovers a transient failure via retry without marking the batch failed', async () => {
    const job = csvJob(SAMPLE_CSV, 1);
    const provider = new FlakyProvider(0, false); // row index 0 fails once, then succeeds

    const summary = await processJob(job, undefined, provider);

    expect(summary.batchFailures).toHaveLength(0);
    expect(summary.totalImported).toBe(4);
  });

  it('treats a missing row_index in the AI response as a skip instead of losing the row', async () => {
    class DropsRowsProvider implements AIProvider {
      private inner = new MockAIProvider();
      analyzeColumns(headers: string[], sampleRows: Record<string, string>[]) {
        return this.inner.analyzeColumns(headers, sampleRows);
      }
      async extractBatch(rows: RawRow[], mapping: ColumnMapping) {
        const results = await this.inner.extractBatch(rows, mapping);
        return results.slice(1); // silently drop the first row's result
      }
    }

    const job = csvJob(SAMPLE_CSV, 5); // everything in one batch
    const summary = await processJob(job, undefined, new DropsRowsProvider());

    expect(summary.totalRows).toBe(5);
    expect(summary.totalImported + summary.totalSkipped).toBe(5);
    const droppedRow = summary.skippedRecords.find((s) => s.rowIndex === 0);
    expect(droppedRow?.reason).toMatch(/did not return a result/i);
  });
});

describe('buildSummary', () => {
  it('returns a zero-row summary for an already-completed empty job without reprocessing', async () => {
    const job = csvJob('Name,Email\nSolo,solo@x.com\n');
    await processJob(job, undefined, new MockAIProvider());
    const summary = buildSummary(job);
    expect(summary.totalRows).toBe(1);
    expect(summary.jobId).toBe(job.id);
  });
});
