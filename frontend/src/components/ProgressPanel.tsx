import { Loader2 } from 'lucide-react';
import { JobProgress } from '@/lib/types';

export function ProgressPanel({ progress }: { progress: JobProgress }) {
  const pct =
    progress.totalBatches === 0 ? 0 : Math.round((progress.batchesCompleted / progress.totalBatches) * 100);

  const label =
    progress.status === 'mapping'
      ? 'Analysing column layout...'
      : `Extracting leads (batch ${Math.min(progress.batchesCompleted + 1, progress.totalBatches)} of ${progress.totalBatches})...`;

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center gap-3">
        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-ember-500" />
        <div className="min-w-0">
          <p className="font-display text-sm font-medium text-zinc-900 dark:text-zinc-100">{label}</p>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {progress.recordsProcessed} of {progress.totalRows} rows processed &middot; {progress.imported} imported
            &middot; {progress.skipped} skipped
          </p>
        </div>
      </div>
      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div
          className="h-full rounded-full bg-ember-500 transition-all duration-500 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
