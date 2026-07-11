import { Router, Request, Response } from 'express';
import { parseCsvBuffer } from '../services/csvParser.service';
import { createJob, getJob } from '../services/jobStore.service';
import { processJob, buildSummary } from '../services/extraction.service';
import { csvUpload } from '../middleware/upload';
import { uploadRateLimiter } from '../middleware/rateLimiter';
import { AppError } from '../middleware/errorHandler';
import { config } from '../config';
import { JobProgress } from '../types';
import { logger } from '../utils/logger';

export const importRouter = Router();

/**
 * Step 3 of the frontend flow ("Confirm Import") lands here first. The
 * response is deliberately light (ids/counts only) - the heavy AI work
 * happens in /process or /stream so the browser can show a progress UI
 * before committing to the (slower) extraction call.
 */
importRouter.post('/upload', uploadRateLimiter, csvUpload.single('file'), (req: Request, res: Response) => {
  if (!req.file) {
    throw new AppError(400, 'No file uploaded. Attach a CSV file under the "file" field.');
  }

  const parsed = parseCsvBuffer(req.file.buffer);
  const job = createJob(req.file.originalname, parsed, config.aiBatchSize);

  logger.info('Created import job', { jobId: job.id, totalRows: job.totalRows, totalBatches: job.totalBatches });

  res.status(201).json({
    jobId: job.id,
    originalFilename: job.originalFilename,
    totalRows: job.totalRows,
    totalBatches: job.totalBatches,
    batchSize: job.batchSize,
    columns: job.headers,
    preview: job.rows.slice(0, 10).map((r) => r.data),
  });
});

/** Read-only status/result fetch - also useful for polling if SSE isn't viable on a given network. */
importRouter.get('/:jobId', (req: Request<{ jobId: string }>, res: Response) => {
  const job = getJob(req.params.jobId);
  if (!job) throw new AppError(404, 'Import job not found or expired.');

  res.json({
    jobId: job.id,
    status: job.status,
    totalRows: job.totalRows,
    totalBatches: job.totalBatches,
    batchesCompleted: job.batchesCompleted,
    ...(job.status === 'completed' ? { summary: buildSummary(job) } : {}),
  });
});

/** Non-streaming variant: awaits full completion, then returns the final JSON in one shot. */
importRouter.post('/:jobId/process', async (req: Request<{ jobId: string }>, res: Response) => {
  const job = getJob(req.params.jobId);
  if (!job) throw new AppError(404, 'Import job not found or expired.');

  if (job.status === 'completed') {
    res.json(buildSummary(job));
    return;
  }
  if (job.status === 'mapping' || job.status === 'processing') {
    throw new AppError(409, 'This job is already being processed - use GET /:jobId or /:jobId/stream to follow it.');
  }

  const summary = await processJob(job);
  res.json(summary);
});

/** Streaming variant: emits `progress` events as batches complete, then one `complete` event. */
importRouter.get('/:jobId/stream', async (req: Request<{ jobId: string }>, res: Response) => {
  const job = getJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Import job not found or expired.' });
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  let clientClosed = false;
  const send = (event: string, data: unknown) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  // Keep intermediary proxies/load balancers from timing out an idle connection.
  const heartbeat = setInterval(() => {
    if (!clientClosed && !res.writableEnded) res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => {
    clientClosed = true;
    clearInterval(heartbeat);
    // Deliberately not cancelling processJob: it keeps running so job.results
    // is complete if the client (or a fresh tab) reconnects via GET /:jobId.
  });

  try {
    if (job.status === 'completed') {
      send('complete', buildSummary(job));
    } else if (job.status === 'mapping' || job.status === 'processing') {
      send('error', { error: 'This job is already streaming elsewhere - open only one stream per job.' });
    } else {
      const onProgress = (progress: JobProgress) => {
        send(progress.columnMapping && progress.batchesCompleted === 0 ? 'mapping' : 'progress', progress);
      };
      const summary = await processJob(job, onProgress);
      send('complete', summary);
    }
  } catch (err) {
    send('error', { error: err instanceof Error ? err.message : String(err) });
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
});
