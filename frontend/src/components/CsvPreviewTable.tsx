import { DataTable, DataTableColumn } from './DataTable';

interface CsvPreviewTableProps {
  headers: string[];
  rows: Record<string, string>[];
}

export function CsvPreviewTable({ headers, rows }: CsvPreviewTableProps) {
  const columns: DataTableColumn<Record<string, string>>[] = headers.map((header) => ({
    key: header,
    label: header,
  }));

  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(_row, i) => String(i)}
      maxHeightClassName="max-h-[26rem]"
      emptyMessage="No rows found in this CSV."
    />
  );
}
