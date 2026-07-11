// Mirrors backend/src/types/index.ts. Kept as a plain duplicate rather than
// a shared workspace package to keep this a two-service repo anyone can
// clone and run independently - see the README for the trade-off.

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
export type CrmRecord = Record<CrmField, string>;

export const CRM_FIELD_LABELS: Record<CrmField, string> = {
  created_at: 'Created At',
  name: 'Name',
  email: 'Email',
  country_code: 'Country Code',
  mobile_without_country_code: 'Mobile',
  company: 'Company',
  city: 'City',
  state: 'State',
  country: 'Country',
  lead_owner: 'Lead Owner',
  crm_status: 'Status',
  crm_note: 'Notes',
  data_source: 'Source',
  possession_time: 'Possession Time',
  description: 'Description',
};

export interface ColumnMapping {
  mapping: Record<CrmField, string>;
  unmappedColumns: string[];
  reasoning: string;
}

export type JobStatus = 'pending' | 'mapping' | 'processing' | 'completed' | 'failed';

export interface BatchFailure {
  batchIndex: number;
  rowIndexes: number[];
  reason: string;
}

export interface JobProgress {
  jobId: string;
  status: JobStatus;
  totalRows: number;
  totalBatches: number;
  batchesCompleted: number;
  recordsProcessed: number;
  imported: number;
  skipped: number;
  columnMapping?: ColumnMapping;
}

export interface SkippedRecord {
  rowIndex: number;
  reason: string;
  original: Record<string, string>;
}

export interface ImportSummary {
  jobId: string;
  columnMapping: ColumnMapping;
  records: CrmRecord[];
  skippedRecords: SkippedRecord[];
  totalRows: number;
  totalImported: number;
  totalSkipped: number;
  batchFailures: BatchFailure[];
}

export interface UploadResponse {
  jobId: string;
  originalFilename: string;
  totalRows: number;
  totalBatches: number;
  batchSize: number;
  columns: string[];
  preview: Record<string, string>[];
}
