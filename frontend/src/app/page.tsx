'use client';

import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  RotateCcw,
  Rows3,
  SkipForward,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useImportFlow } from '@/hooks/useImportFlow';
import { Dropzone } from '@/components/Dropzone';
import { CsvPreviewTable } from '@/components/CsvPreviewTable';
import { ResultsTable } from '@/components/ResultsTable';
import { ProgressPanel } from '@/components/ProgressPanel';
import { MappingPanel } from '@/components/MappingPanel';
import { StatCard } from '@/components/StatCard';
import { Stepper, StepIndex } from '@/components/Stepper';
import { ThemeToggle } from '@/components/ThemeToggle';
import { downloadCsv } from '@/lib/csvExport';

const STAGE_TO_STEP: Record<string, StepIndex> = {
  idle: 0,
  previewing: 1,
  uploading: 2,
  processing: 2,
  results: 3,
};

export default function Home() {
  const { state, selectFile, confirmImport, reset, dismissError } = useImportFlow();
  const currentStep = STAGE_TO_STEP[state.stage] ?? 0;

  const successRate = useMemo(() => {
    if (!state.summary || state.summary.totalRows === 0) return null;
    return Math.round((state.summary.totalImported / state.summary.totalRows) * 100);
  }, [state.summary]);

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-ember-500 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <p className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">GrowEasy</p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">AI CSV Importer</p>
            </div>
          </div>
          <div className="hidden md:block">
            <Stepper current={currentStep} />
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="mb-6 md:hidden">
          <Stepper current={currentStep} />
        </div>

        {state.error && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1">{state.error}</p>
            <button
              onClick={dismissError}
              aria-label="Dismiss"
              className="shrink-0 text-red-400 hover:text-red-600 dark:hover:text-red-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {state.stage === 'idle' && (
          <section>
            <h1 className="font-display text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              Import leads from any CSV
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-zinc-500 dark:text-zinc-400">
              Facebook Lead Ads, Google Ads, a real-estate CRM export, or a spreadsheet someone built by hand -
              upload it as-is. The AI figures out the column mapping.
            </p>
            <div className="mt-6">
              <Dropzone onFileAccepted={selectFile} />
            </div>
          </section>
        )}

        {(state.stage === 'previewing' || state.stage === 'uploading') && state.preview && state.file && (
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">Preview</h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {state.file.name} &middot; {state.preview.rows.length} rows &middot; {state.preview.headers.length}{' '}
                  columns detected
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={reset}
                  disabled={state.stage === 'uploading'}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3.5 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Change file
                </button>
                <button
                  onClick={confirmImport}
                  disabled={state.stage === 'uploading'}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ember-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-ember-600 disabled:opacity-60"
                >
                  {state.stage === 'uploading' ? 'Uploading...' : 'Confirm Import'}
                </button>
              </div>
            </div>

            <div className="mt-5">
              <CsvPreviewTable headers={state.preview.headers} rows={state.preview.rows} />
            </div>
          </section>
        )}

        {state.stage === 'processing' && state.progress && (
          <section>
            <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">Importing</h2>
            <p className="mb-5 text-sm text-zinc-500 dark:text-zinc-400">
              This runs in batches through Claude - larger files may take a minute or two.
            </p>
            <div className="grid gap-5">
              <ProgressPanel progress={state.progress} />
              {state.progress.columnMapping && <MappingPanel mapping={state.progress.columnMapping} />}
            </div>
          </section>
        )}

        {state.stage === 'results' && state.summary && (
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-zinc-900 dark:text-zinc-100">Import complete</h2>
              <div className="flex gap-2">
                <button
                  onClick={() => downloadCsv(state.summary!.records)}
                  disabled={state.summary.records.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3.5 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Download className="h-3.5 w-3.5" /> Download CRM CSV
                </button>
                <button
                  onClick={reset}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-ember-500 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-ember-600"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Import another file
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard label="Total rows" value={state.summary.totalRows} icon={Rows3} />
              <StatCard label="Imported" value={state.summary.totalImported} icon={CheckCircle2} tone="good" />
              <StatCard
                label="Skipped"
                value={state.summary.totalSkipped}
                icon={SkipForward}
                tone={state.summary.totalSkipped > 0 ? 'bad' : 'default'}
              />
              <StatCard label="Success rate" value={successRate !== null ? `${successRate}%` : '—'} icon={Users} />
            </div>

            {state.summary.batchFailures.length > 0 && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  {state.summary.batchFailures.length} batch(es) failed after retries and were marked as skipped
                  rather than blocking the rest of the import. Re-uploading the same file will retry those rows.
                </p>
              </div>
            )}

            <div className="mt-6">
              <MappingPanel mapping={state.summary.columnMapping} />
            </div>

            <div className="mt-6">
              <ResultsTable records={state.summary.records} skippedRecords={state.summary.skippedRecords} />
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
