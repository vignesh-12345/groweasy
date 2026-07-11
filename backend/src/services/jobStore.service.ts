import { randomUUID } from 'node:crypto';
import { Job, ParsedCsv } from '../types';
import { config } from '../config';

/**
 * Deliberately in-memory: the assignment allows a stateless implementation,
 * and a job's data only needs to live for the few seconds/minutes an import
 * takes. This does mean jobs don't survive a server restart and won't scale
 * across multiple instances - a horizontally-scaled deployment would swap
 * this module for Redis (or a DB table) without touching any of its callers,
 * since they only depend on the functions below, not on Map internals.
 */
const jobs = new Map<string, Job>();

export function createJob(originalFilename: string, parsed: ParsedCsv, batchSize: number): Job {
  const id = randomUUID();
  const totalBatches = parsed.rows.length === 0 ? 0 : Math.ceil(parsed.rows.length / batchSize);

  const job: Job = {
    id,
    status: 'pending',
    createdAt: Date.now(),
    originalFilename,
    headers: parsed.headers,
    rows: parsed.rows,
    totalRows: parsed.rows.length,
    batchSize,
    totalBatches,
    batchesCompleted: 0,
    columnMapping: null,
    results: new Map(),
    batchFailures: [],
  };

  jobs.set(id, job);
  return job;
}

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

export function deleteJob(id: string): void {
  jobs.delete(id);
}

export function jobCount(): number {
  return jobs.size;
}

/** Sweeps jobs older than JOB_TTL_MINUTES. Returns the interval handle (unref'd so it never blocks process exit). */
export function startJobReaper(): NodeJS.Timeout {
  const timer = setInterval(() => {
    const cutoff = Date.now() - config.jobTtlMs;
    for (const [id, job] of jobs) {
      if (job.createdAt < cutoff) jobs.delete(id);
    }
  }, 5 * 60 * 1000);
  timer.unref();
  return timer;
}
