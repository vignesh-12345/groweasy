import { parse } from 'csv-parse/sync';
import { ParsedCsv, RawRow } from '../types';

export class CsvParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvParseError';
  }
}

/**
 * De-duplicates a raw header row so no column silently overwrites another.
 * Real-world exports frequently have repeated or blank headers (e.g. two
 * "Email" columns for a primary + alternate address, or a trailing blank
 * column from a stray comma). If we naively parsed with `columns: true`,
 * csv-parse would use a plain object per row and the second "Email" would
 * clobber the first, silently losing data before the AI ever sees it.
 */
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
 * Parses a CSV buffer into headers + row objects, keyed by the (deduplicated)
 * original header text. Deliberately permissive: ragged rows, stray BOM
 * bytes, and surrounding whitespace should never crash an import - the
 * assignment's whole premise is that real-world exports are messy.
 */
export function parseCsvBuffer(buffer: Buffer): ParsedCsv {
  let raw: string[][];
  try {
    raw = parse(buffer, {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      relax_column_count: true,
      relax_quotes: true,
    }) as string[][];
  } catch (err) {
    throw new CsvParseError(
      `Could not parse this file as CSV: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (raw.length === 0) {
    throw new CsvParseError('The CSV file is empty.');
  }

  const headers = dedupeHeaders(raw[0]);
  const dataLines = raw.slice(1);

  if (dataLines.length === 0) {
    throw new CsvParseError('The CSV file only contains a header row - no lead data to import.');
  }

  const rows: RawRow[] = dataLines.map((line, i) => {
    const data: Record<string, string> = {};
    headers.forEach((header, colIndex) => {
      data[header] = line[colIndex] ?? '';
    });
    // If a row has *more* values than we have headers for (e.g. an unescaped
    // comma in the source system), keep the overflow instead of discarding
    // it - it's exactly the kind of stray contact info AI Instruction #5
    // expects to end up in crm_note.
    if (line.length > headers.length) {
      for (let extra = headers.length; extra < line.length; extra++) {
        data[`Extra column ${extra - headers.length + 1}`] = line[extra] ?? '';
      }
    }
    return { rowIndex: i, data };
  });

  return { headers, rows };
}
