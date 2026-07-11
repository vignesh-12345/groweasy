import { ArrowLeft } from 'lucide-react';
import { CRM_FIELD_LABELS, CRM_FIELDS, ColumnMapping } from '@/lib/types';

export function MappingPanel({ mapping }: { mapping: ColumnMapping }) {
  const mappedFields = CRM_FIELDS.filter((field) => mapping.mapping[field]);
  const unmappedFields = CRM_FIELDS.filter((field) => !mapping.mapping[field]);

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">Detected field mapping</h3>
      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
        How the AI matched this file&rsquo;s columns to GrowEasy&rsquo;s CRM fields, resolved once for the whole file.
      </p>

      <div className="mt-4 grid gap-1.5 sm:grid-cols-2">
        {mappedFields.map((field) => (
          <div
            key={field}
            className="flex items-center gap-2.5 rounded-lg bg-zinc-50 px-3 py-2 dark:bg-zinc-800/60"
          >
            <span className="w-28 shrink-0 truncate text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {CRM_FIELD_LABELS[field]}
            </span>
            <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <span className="truncate rounded-md bg-white px-2 py-0.5 font-mono text-xs text-zinc-600 ring-1 ring-inset ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:ring-zinc-700">
              {mapping.mapping[field]}
            </span>
          </div>
        ))}
      </div>

      {unmappedFields.length > 0 && (
        <p className="mt-3 text-xs text-zinc-400 dark:text-zinc-600">
          No confident match for: {unmappedFields.map((field) => CRM_FIELD_LABELS[field]).join(', ')}
        </p>
      )}

      {mapping.unmappedColumns.length > 0 && (
        <div className="mt-4 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Unused source columns (still visible to the AI for notes/description):
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {mapping.unmappedColumns.map((col) => (
              <span
                key={col}
                className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
              >
                {col}
              </span>
            ))}
          </div>
        </div>
      )}

      {mapping.reasoning && (
        <p className="mt-3 border-t border-zinc-100 pt-3 text-xs italic text-zinc-400 dark:border-zinc-800 dark:text-zinc-500">
          {mapping.reasoning}
        </p>
      )}
    </div>
  );
}
