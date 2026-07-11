import { ImportSummary, JobProgress, UploadResponse } from './types';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {}

async function safeErrorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return body?.error ?? `Request failed with status ${res.status}`;
  } catch {
    return `Request failed with status ${res.status}`;
  }
}

export async function uploadCsv(file: File): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_BASE}/api/import/upload`, { method: 'POST', body: formData });
  if (!res.ok) throw new ApiError(await safeErrorMessage(res));
  return res.json();
}

export async function getJobStatus(jobId: string): Promise<{ status: string; summary?: ImportSummary }> {
  const res = await fetch(`${API_BASE}/api/import/${jobId}`);
  if (!res.ok) throw new ApiError(await safeErrorMessage(res));
  return res.json();
}

export interface StreamHandlers {
  onMapping?: (progress: JobProgress) => void;
  onProgress?: (progress: JobProgress) => void;
  onComplete?: (summary: ImportSummary) => void;
  onError?: (message: string) => void;
}

/**
 * Opens the SSE connection for a job's processing and wires up handlers.
 * Returns a cleanup function to close the connection (e.g. on unmount).
 *
 * EventSource quirk this works around: a server-sent `event: error` message
 * and a native connection failure are both delivered to an 'error' listener,
 * but only the former is a MessageEvent with `.data` - that's the only
 * reliable way to tell them apart, so we branch on it below.
 */
export function streamImport(jobId: string, handlers: StreamHandlers): () => void {
  const source = new EventSource(`${API_BASE}/api/import/${jobId}/stream`);

  source.addEventListener('mapping', (event) => {
    handlers.onMapping?.(JSON.parse((event as MessageEvent).data));
  });

  source.addEventListener('progress', (event) => {
    handlers.onProgress?.(JSON.parse((event as MessageEvent).data));
  });

  source.addEventListener('complete', (event) => {
    handlers.onComplete?.(JSON.parse((event as MessageEvent).data));
    source.close();
  });

  source.addEventListener('error', (event) => {
    const messageEvent = event as MessageEvent;
    if (messageEvent.data) {
      try {
        handlers.onError?.(JSON.parse(messageEvent.data).error ?? 'Import failed.');
      } catch {
        handlers.onError?.('Import failed.');
      }
      source.close();
    } else if (source.readyState === EventSource.CLOSED) {
      handlers.onError?.('Connection to the server was lost. Check that the backend is running and reachable.');
    }
  });

  return () => source.close();
}
