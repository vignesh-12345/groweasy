import { CRM_FIELDS, CrmRecord } from './types';

/**
 * AI Instruction #6 in the assignment ("CSV Compatibility": each record must
 * remain a single row, escape newlines) only makes sense if these records
 * are meant to eventually become a CSV again - GrowEasy's own dashboard
 * (see the assignment's reference screenshots) imports leads via exactly
 * this column set. So the results screen offers a "Download CRM CSV" button
 * that re-serialises the extracted records into that exact format, properly
 * RFC 4180-escaped, ready to feed back into GrowEasy directly.
 */
function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function recordsToCsv(records: CrmRecord[]): string {
  const header = CRM_FIELDS.join(',');
  const rows = records.map((record) => CRM_FIELDS.map((field) => escapeCsvField(record[field] ?? '')).join(','));
  return [header, ...rows].join('\r\n');
}

export function downloadCsv(records: CrmRecord[], filename = 'groweasy-crm-import.csv'): void {
  const csv = recordsToCsv(records);
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
