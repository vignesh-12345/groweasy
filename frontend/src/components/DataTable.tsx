'use client';

import { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import clsx from 'clsx';

export interface DataTableColumn<T> {
  key: string;
  label: string;
  /** px */
  width?: number;
  render?: (row: T) => React.ReactNode;
  mono?: boolean;
}

interface DataTableProps<T extends Record<string, string>> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  maxHeightClassName?: string;
  emptyMessage?: string;
  rowHeight?: number;
}

/**
 * Virtualizes rows so a multi-thousand-row CSV doesn't choke the DOM, while
 * staying a real <table> (sticky <thead>, native horizontal/vertical
 * scrolling) rather than a div-grid pretending to be one - spacer <tr>s
 * absorb the height of rows that are scrolled out of view instead of
 * absolutely-positioning cells, which native tables don't lay out well.
 */
export function DataTable<T extends Record<string, string>>({
  columns,
  rows,
  rowKey,
  maxHeightClassName = 'max-h-[28rem]',
  emptyMessage = 'No rows to show.',
  rowHeight = 42,
}: DataTableProps<T>) {
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
  });

  const virtualRows = virtualizer.getVirtualItems();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0;
  const paddingBottom =
    virtualRows.length > 0 ? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end : 0;

  return (
    <div
      ref={parentRef}
      className={clsx(
        'thin-scrollbar overflow-auto rounded-xl border border-zinc-200 dark:border-zinc-800',
        maxHeightClassName
      )}
    >
      <table className="w-full min-w-max border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-zinc-50/95 backdrop-blur dark:bg-zinc-900/95">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                style={{ minWidth: col.width ?? 160 }}
                className="whitespace-nowrap border-b border-zinc-200 px-3 py-2.5 text-left font-mono text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400"
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-10 text-center text-zinc-400 dark:text-zinc-500">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            <>
              {paddingTop > 0 && (
                <tr aria-hidden="true" style={{ height: paddingTop }}>
                  <td colSpan={columns.length} style={{ padding: 0, border: 'none' }} />
                </tr>
              )}
              {virtualRows.map((virtualRow) => {
                const row = rows[virtualRow.index];
                return (
                  <tr
                    key={rowKey(row, virtualRow.index)}
                    className="border-b border-zinc-100 last:border-0 hover:bg-zinc-50 dark:border-zinc-900 dark:hover:bg-zinc-900/60"
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={clsx(
                          'px-3 py-2 align-top text-zinc-700 dark:text-zinc-300',
                          col.mono && 'font-mono text-xs'
                        )}
                      >
                        {col.render ? col.render(row) : (row[col.key] ?? '')}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {paddingBottom > 0 && (
                <tr aria-hidden="true" style={{ height: paddingBottom }}>
                  <td colSpan={columns.length} style={{ padding: 0, border: 'none' }} />
                </tr>
              )}
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}
