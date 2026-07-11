'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { DataTable, DataTableColumn } from './DataTable';
import { StatusBadge } from './StatusBadge';
import { CRM_FIELDS, CRM_FIELD_LABELS, CrmRecord, SkippedRecord } from '@/lib/types';

interface ResultsTableProps {
  records: CrmRecord[];
  skippedRecords: SkippedRecord[];
}

const WIDE_FIELDS = new Set(['description', 'crm_note']);
const MONO_FIELDS = new Set(['created_at', 'mobile_without_country_code', 'country_code']);

export function ResultsTable({ records, skippedRecords }: ResultsTableProps) {
  const [tab, setTab] = useState<'imported' | 'skipped'>('imported');

  const importedColumns: DataTableColumn<CrmRecord>[] = CRM_FIELDS.map((field) => ({
    key: field,
    label: CRM_FIELD_LABELS[field],
    width: WIDE_FIELDS.has(field) ? 240 : field === 'email' ? 200 : 140,
    mono: MONO_FIELDS.has(field),
    render: field === 'crm_status' ? (row) => <StatusBadge status={row.crm_status} /> : undefined,
  }));

  const skippedColumnKeys = Array.from(new Set(skippedRecords.flatMap((s) => Object.keys(s.original))));
  const skippedRows: Record<string, string>[] = skippedRecords.map((s) => ({
    __rowIndex: String(s.rowIndex + 1),
    __reason: s.reason,
    ...s.original,
  }));
  const skippedColumns: DataTableColumn<Record<string, string>>[] = [
    { key: '__rowIndex', label: 'Row #', width: 64, mono: true },
    { key: '__reason', label: 'Reason skipped', width: 260 },
    ...skippedColumnKeys.map((key) => ({ key, label: key, width: 160 })),
  ];

  return (
    <div>
      <div className="mb-3 flex w-fit gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
        <button
          type="button"
          onClick={() => setTab('imported')}
          className={clsx(
            'rounded-md px-3 py-1.5 text-xs font-medium transition',
            tab === 'imported'
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100'
              : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200'
          )}
        >
          Imported ({records.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('skipped')}
          className={clsx(
            'rounded-md px-3 py-1.5 text-xs font-medium transition',
            tab === 'skipped'
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100'
              : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200'
          )}
        >
          Skipped ({skippedRecords.length})
        </button>
      </div>

      {tab === 'imported' ? (
        <DataTable
          columns={importedColumns}
          rows={records}
          rowKey={(_row, i) => String(i)}
          maxHeightClassName="max-h-[32rem]"
          emptyMessage="No records were imported."
        />
      ) : (
        <DataTable
          columns={skippedColumns}
          rows={skippedRows}
          rowKey={(_row, i) => String(i)}
          maxHeightClassName="max-h-[32rem]"
          emptyMessage="Nothing was skipped - clean import."
        />
      )}
    </div>
  );
}
