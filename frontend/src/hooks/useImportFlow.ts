'use client';

import { useCallback, useRef, useState } from 'react';
import { parseCsvFile, ParsedCsvPreview } from '@/lib/csv';
import { uploadCsv, streamImport } from '@/lib/api';
import { ImportSummary, JobProgress } from '@/lib/types';

export type FlowStage = 'idle' | 'previewing' | 'uploading' | 'processing' | 'results';

interface FlowState {
  stage: FlowStage;
  file: File | null;
  preview: ParsedCsvPreview | null;
  progress: JobProgress | null;
  summary: ImportSummary | null;
  error: string | null;
}

const INITIAL_STATE: FlowState = {
  stage: 'idle',
  file: null,
  preview: null,
  progress: null,
  summary: null,
  error: null,
};

export function useImportFlow() {
  const [state, setState] = useState<FlowState>(INITIAL_STATE);
  const cleanupRef = useRef<(() => void) | null>(null);

  const selectFile = useCallback(async (file: File) => {
    cleanupRef.current?.();
    cleanupRef.current = null;

    try {
      const preview = await parseCsvFile(file);
      if (preview.rows.length === 0) {
        setState({ ...INITIAL_STATE, error: 'This CSV has no data rows to import.' });
        return;
      }
      setState({ ...INITIAL_STATE, stage: 'previewing', file, preview });
    } catch (err) {
      setState({ ...INITIAL_STATE, error: err instanceof Error ? err.message : 'Could not read this file.' });
    }
  }, []);

  const confirmImport = useCallback(async () => {
    const file = state.file;
    if (!file) return;

    setState((s) => ({ ...s, stage: 'uploading', error: null }));

    try {
      const uploadRes = await uploadCsv(file);

      setState((s) => ({
        ...s,
        stage: 'processing',
        progress: {
          jobId: uploadRes.jobId,
          status: 'pending',
          totalRows: uploadRes.totalRows,
          totalBatches: uploadRes.totalBatches,
          batchesCompleted: 0,
          recordsProcessed: 0,
          imported: 0,
          skipped: 0,
        },
      }));

      cleanupRef.current = streamImport(uploadRes.jobId, {
        onMapping: (progress) => setState((s) => ({ ...s, progress })),
        onProgress: (progress) => setState((s) => ({ ...s, progress })),
        onComplete: (summary) => setState((s) => ({ ...s, stage: 'results', summary, error: null })),
        onError: (message) => setState((s) => ({ ...s, stage: 'previewing', error: message })),
      });
    } catch (err) {
      setState((s) => ({
        ...s,
        stage: 'previewing',
        error: err instanceof Error ? err.message : 'Upload failed. Is the backend running?',
      }));
    }
  }, [state.file]);

  const reset = useCallback(() => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    setState(INITIAL_STATE);
  }, []);

  const dismissError = useCallback(() => {
    setState((s) => ({ ...s, error: null }));
  }, []);

  return { state, selectFile, confirmImport, reset, dismissError };
}
