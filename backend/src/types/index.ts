/**
 * Central type definitions for the CSV -> CRM import pipeline.
 * Keeping these in one file makes the "shape" of the system easy to audit -
 * every service and route imports from here rather than redefining shapes.
 */

// ---------------------------------------------------------------------------
// CRM schema (from the assignment's "CRM Fields" table)
// ---------------------------------------------------------------------------

export const CRM_FIELDS = [
  'created_at',
  'name',
  'email',
  'country_code',
  'mobile_without_country_code',
  'company',
  'city',
  'state',
  'country',
  'lead_owner',
  'crm_status',
  'crm_note',
  'data_source',
  'possession_time',
  'description',
] as const;

export type CrmField = (typeof CRM_FIELDS)[number];

/** Every value is a string so the record can always round-trip to CSV cleanly. */
export type CrmRecord = Record<CrmField, string>;

export function emptyCrmRecord(): CrmRecord {
  const record = {} as CrmRecord;
  for (const field of CRM_FIELDS) record[field] = '';
  return record;
}

// Allowed enums (AI Instructions #1 and #2 in the assignment).
export const CRM_STATUS_VALUES = [
  'GOOD_LEAD_FOLLOW_UP',
  'DID_NOT_CONNECT',
  'BAD_LEAD',
  'SALE_DONE',
] as const;
export type CrmStatus = (typeof CRM_STATUS_VALUES)[number] | '';

export const DATA_SOURCE_VALUES = [
  'leads_on_demand',
  'meridian_tower',
  'eden_park',
  'varah_swamy',
  'sarjapur_plots',
] as const;
export type DataSource = (typeof DATA_SOURCE_VALUES)[number] | '';

// ---------------------------------------------------------------------------
// Raw CSV rows
// ---------------------------------------------------------------------------

/** A single parsed CSV row, keyed by its (deduplicated) original headers. */
export interface RawRow {
  rowIndex: number;
  data: Record<string, string>;
}

export interface ParsedCsv {
  headers: string[];
  rows: RawRow[];
}

// ---------------------------------------------------------------------------
// AI provider contracts
// ---------------------------------------------------------------------------

/** Result of the one-time "which source column feeds which CRM field" pass. */
export interface ColumnMapping {
  /** crm field -> best-matching raw header, or '' if nothing maps confidently */
  mapping: Record<CrmField, string>;
  /** raw headers that weren't confidently mapped to any CRM field */
  unmappedColumns: string[];
  /** short human-readable rationale, surfaced in the UI for transparency */
  reasoning: string;
}

export interface RowExtractionResult {
  rowIndex: number;
  skipped: boolean;
  skipReason?: string;
  record?: CrmRecord;
}

export interface AIProvider {
  /** One call per job: figure out which raw column feeds which CRM field. */
  analyzeColumns(headers: string[], sampleRows: Record<string, string>[]): Promise<ColumnMapping>;
  /** One call per batch: apply the mapping + row-level judgment calls. */
  extractBatch(
    rows: RawRow[],
    mapping: ColumnMapping
  ): Promise<RowExtractionResult[]>;
}

// ---------------------------------------------------------------------------
// Job lifecycle (in-memory, single-process job store)
// ---------------------------------------------------------------------------

export type JobStatus = 'pending' | 'mapping' | 'processing' | 'completed' | 'failed';

export interface BatchFailure {
  batchIndex: number;
  rowIndexes: number[];
  reason: string;
}

export interface Job {
  id: string;
  status: JobStatus;
  createdAt: number;
  originalFilename: string;
  headers: string[];
  rows: RawRow[];
  totalRows: number;
  batchSize: number;
  totalBatches: number;
  batchesCompleted: number;
  columnMapping: ColumnMapping | null;
  results: Map<number, RowExtractionResult>;
  batchFailures: BatchFailure[];
  error?: string;
}

/** Public snapshot of a job's progress, sent over SSE / returned by the API. */
export interface JobProgress {
  jobId: string;
  status: JobStatus;
  totalRows: number;
  totalBatches: number;
  batchesCompleted: number;
  recordsProcessed: number;
  imported: number;
  skipped: number;
  /** Present once phase 1 (column mapping) resolves, so the UI can show it early. */
  columnMapping?: ColumnMapping;
}

export function emptyColumnMapping(): ColumnMapping {
  return {
    mapping: Object.fromEntries(CRM_FIELDS.map((f) => [f, ''])) as Record<CrmField, string>,
    unmappedColumns: [],
    reasoning: '',
  };
}

/** Final response shape once a job finishes (matches Step 4 of the spec). */
export interface ImportSummary {
  jobId: string;
  columnMapping: ColumnMapping;
  records: CrmRecord[];
  skippedRecords: Array<{
    rowIndex: number;
    reason: string;
    original: Record<string, string>;
  }>;
  totalRows: number;
  totalImported: number;
  totalSkipped: number;
  batchFailures: BatchFailure[];
}
