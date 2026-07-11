import Papa from 'papaparse';

export interface ParsedCsvPreview {
  headers: string[];
  rows: Record<string, string>[];
}

function dedupeHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((raw, i) => {
    const base = raw && raw.trim() ? raw.trim() : `Column ${i + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

/**
 * Client-side preview parse only (Step 2 of the spec: parse + preview, no AI
 * and no backend call yet). Deliberately mirrors the backend's own header
 * de-duplication (see backend/src/services/csvParser.service.ts) so what
 * someone sees in the preview matches what the backend will actually key
 * its extraction off of, rather than the preview silently collapsing a
 * duplicate column that the backend would have preserved.
 */
export function parseCsvFile(file: File): Promise<ParsedCsvPreview> {
  return new Promise((resolve, reject) => {
    Papa.parse<string[]>(file, {
      header: false,
      skipEmptyLines: true,
      complete: (results) => {
        const raw = results.data;
        if (raw.length === 0) {
          resolve({ headers: [], rows: [] });
          return;
        }
        const headers = dedupeHeaders(raw[0].map((h) => (h ?? '').toString().trim()));
        const rows = raw.slice(1).map((line) => {
          const row: Record<string, string> = {};
          headers.forEach((header, i) => {
            row[header] = (line[i] ?? '').toString().trim();
          });
          return row;
        });
        resolve({ headers, rows });
      },
      error: (err: Error) => reject(err),
    });
  });
}
