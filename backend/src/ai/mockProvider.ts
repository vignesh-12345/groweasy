import {
  AIProvider,
  CRM_FIELDS,
  CRM_STATUS_VALUES,
  DATA_SOURCE_VALUES,
  CrmField,
  ColumnMapping,
  RawRow,
  RowExtractionResult,
  emptyCrmRecord,
} from '../types';

/**
 * A regex-based stand-in for the real AI. It exists so the entire pipeline
 * (parse -> map -> batch -> validate -> stream) can be exercised in tests and
 * local development without an API key or network access, and so the
 * behavior of the orchestration layer can be asserted deterministically.
 * Select it with AI_PROVIDER=mock.
 */

const HEADER_PATTERNS: Array<[CrmField, RegExp]> = [
  ['email', /e-?mail/i],
  ['mobile_without_country_code', /mobile|phone|contact\s*(no|number)|whatsapp|cell/i],
  ['country_code', /country\s*code|isd/i],
  ['name', /\b(name)\b/i],
  ['company', /compan|organi[sz]ation|business/i],
  ['city', /\bcity\b/i],
  ['state', /\bstate|province\b/i],
  ['country', /\bcountry\b/i],
  ['lead_owner', /owner|assigned\s*to|\bagent\b|sales\s*rep/i],
  ['crm_status', /status|disposition|stage/i],
  ['data_source', /source|campaign|utm/i],
  ['possession_time', /possession/i],
  ['created_at', /date|created|timestamp/i],
  ['description', /description|requirement|enquiry|remark|note|comment/i],
];

export class MockAIProvider implements AIProvider {
  async analyzeColumns(headers: string[], _sampleRows: Record<string, string>[]): Promise<ColumnMapping> {
    const mapping = Object.fromEntries(CRM_FIELDS.map((f) => [f, ''])) as Record<CrmField, string>;
    const used = new Set<string>();
    const unmappedColumns: string[] = [];

    for (const header of headers) {
      const match = HEADER_PATTERNS.find(([field, pattern]) => !mapping[field] && pattern.test(header));
      if (match) {
        mapping[match[0]] = header;
        used.add(header);
      } else {
        unmappedColumns.push(header);
      }
    }

    return {
      mapping,
      unmappedColumns,
      reasoning: 'Mock provider: deterministic regex header matching (AI_PROVIDER=mock, no model was called).',
    };
  }

  async extractBatch(rows: RawRow[], mapping: ColumnMapping): Promise<RowExtractionResult[]> {
    return rows.map((row) => {
      const record = emptyCrmRecord();
      for (const field of CRM_FIELDS) {
        const sourceColumn = mapping.mapping[field];
        if (sourceColumn && row.data[sourceColumn] !== undefined) {
          record[field] = row.data[sourceColumn];
        }
      }

      if (record.crm_status && !(CRM_STATUS_VALUES as readonly string[]).includes(record.crm_status)) {
        record.crm_status = '';
      }
      if (record.data_source && !(DATA_SOURCE_VALUES as readonly string[]).includes(record.data_source)) {
        record.data_source = '';
      }

      const hasEmail = record.email.trim().length > 0;
      const hasMobile = record.mobile_without_country_code.trim().length > 0;
      if (!hasEmail && !hasMobile) {
        return {
          rowIndex: row.rowIndex,
          skipped: true,
          skipReason: 'No email or mobile number found in this row',
        };
      }

      return { rowIndex: row.rowIndex, skipped: false, record };
    });
  }
}
