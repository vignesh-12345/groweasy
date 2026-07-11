import Anthropic from '@anthropic-ai/sdk';
import { CRM_FIELDS, CRM_STATUS_VALUES, DATA_SOURCE_VALUES, ColumnMapping, RawRow } from '../types';

type Tool = Anthropic.Tool;

/**
 * Why two AI calls instead of one prompt per batch?
 *
 * A CSV's column layout doesn't change row to row - "Phone Number" means the
 * same thing on row 3 as it does on row 3,003. If we asked the model to
 * *rediscover* the mapping on every batch, two things go wrong: batches can
 * disagree with each other on ambiguous columns (row 1-25 map "Contact" to
 * mobile, row 26-50 second-guess it into crm_note), and every batch prompt
 * has to re-litigate the same ambiguous-column reasoning, burning tokens.
 *
 * So we resolve the mapping once (`analyzeColumns`, cheap - headers + a
 * handful of sample rows) and hand that resolved mapping to every batch call
 * as settled context. Batches still see the *raw* row data too, so the model
 * can still use judgment on anything the mapping pass didn't cover (e.g. a
 * second "Alternate Phone" column) - the mapping is a strong hint, not a
 * rigid filter that could cascade a phase-1 mistake across the whole file.
 */

const FIELD_DESCRIPTIONS: Record<(typeof CRM_FIELDS)[number], string> = {
  created_at: 'Lead creation date/time.',
  name: 'Lead (contact person) full name.',
  email: 'Primary email address.',
  country_code: "Phone country code, e.g. '+91'. Only fill if explicit in the source.",
  mobile_without_country_code: 'Mobile number, digits only, without the country code prefix.',
  company: 'Company / organisation name associated with the lead.',
  city: 'City.',
  state: 'State / province.',
  country: 'Country.',
  lead_owner: 'The salesperson/agent/user the lead is assigned to (e.g. an "Assigned To" or "Owner" column).',
  crm_status: `Lead disposition/status. Must be exactly one of: ${CRM_STATUS_VALUES.join(', ')}, or '' if nothing in the row confidently matches.`,
  crm_note: 'Remarks, follow-up notes, extra phone numbers/emails, or any useful info that has nowhere else to go.',
  data_source: `Lead source/campaign. Must be exactly one of: ${DATA_SOURCE_VALUES.join(', ')}, or '' if nothing matches confidently.`,
  possession_time: 'Real-estate property possession date/timeframe, if this is a property lead.',
  description: "Free-text description of the lead's requirement/interest (distinct from crm_note - see rules).",
};

function fieldDescriptionBlock(): string {
  return CRM_FIELDS.map((f) => `- ${f}: ${FIELD_DESCRIPTIONS[f]}`).join('\n');
}

const SHARED_RULES = `
Business rules (apply exactly, do not improvise around them):
1. crm_status must be one of [${CRM_STATUS_VALUES.join(', ')}] or ''. Never invent a
   value outside this list. If the row's status/disposition text doesn't map
   confidently to one of these four (e.g. "New", "Untouched", or no status
   column exists at all), leave it ''. A confidently-wrong classification is
   worse than a blank one.
2. data_source must be one of [${DATA_SOURCE_VALUES.join(', ')}] or ''. Same rule:
   leave it '' unless a source/campaign/project value confidently matches.
3. created_at: normalise to "YYYY-MM-DDTHH:mm:ss" (24-hour, no timezone
   suffix) so it always parses with JavaScript's new Date(...). If the row
   only has a date with no time, use "T00:00:00". If the row has genuinely no
   date/time information anywhere, return '' - the backend will fall back to
   the import timestamp, so never invent a date.
4. crm_note vs description: crm_note is for operational remarks - follow-up
   notes, agent comments, and overflow contact info (extra emails/phones that
   don't fit the primary email/mobile fields). description is for what the
   lead actually wants (a property requirement, budget, enquiry text). If
   there is only one ambiguous free-text column and it reads as a comment/
   remark, prefer crm_note; if it reads as the lead's own requirement/enquiry,
   prefer description.
5. Multiple emails or mobile numbers in a row: use the first one found for
   email / mobile_without_country_code, and append any additional ones to
   crm_note (e.g. "Alt email: x@y.com"). Never drop extra contact info.
6. country_code: only fill this when the source explicitly shows one (a
   dedicated column, or a phone value with a "+.." / "00.." prefix). Do not
   guess a country code from the country/city name - leave it '' rather than
   assume.
7. Skip rule: a row must be skipped (skipped: true) if it has neither a
   usable email NOR a usable mobile number, after considering every column
   (not just the ones the mapping points at) - contact info sometimes hides
   in an unmapped or oddly-named column. Give a short, specific skipReason.
8. Never fabricate values. An empty string is always preferable to a guess
   presented as fact, for every field except the skip rule and date fallback
   above.`.trim();

// ---------------------------------------------------------------------------
// Phase 1: column mapping
// ---------------------------------------------------------------------------

export function columnMappingSystemPrompt(): string {
  return `You are a data-integration engine for GrowEasy, a CRM. Your only job in \
this step is to figure out which column in an arbitrary, messily-labelled lead \
export corresponds to which field in GrowEasy's fixed CRM schema - you are NOT \
extracting row data yet.

CRM schema:
${fieldDescriptionBlock()}

You'll be shown the file's column headers and a few sample rows (Facebook Lead \
Ads exports, Google Ads exports, real-estate CRM exports, manually-built \
spreadsheets, and marketing agency sheets all use wildly different column \
names for the same concepts - e.g. "Full Name" / "Lead Name" / "Contact" all \
mean "name"; "Phone" / "Mobile No" / "WhatsApp Number" all mean \
mobile_without_country_code). Match by meaning, not by exact string.

For each CRM field, return the single raw header that is the best source for \
it, or '' if no column confidently corresponds. List any headers that don't \
map to any CRM field under unmappedColumns (these are still useful - they may \
feed crm_note or description per the extraction rules later). Briefly justify \
any non-obvious calls in reasoning (1-3 sentences).

${SHARED_RULES}

Call the submit_column_mapping tool exactly once with your answer.`;
}

export function columnMappingUserMessage(
  headers: string[],
  sampleRows: Record<string, string>[]
): string {
  return `Column headers (${headers.length} total):\n${JSON.stringify(headers)}\n\nSample rows:\n${JSON.stringify(sampleRows, null, 2)}`;
}

export const columnMappingTool: Tool = {
  name: 'submit_column_mapping',
  description: "Submit the detected mapping from this CSV's raw columns to GrowEasy's CRM fields.",
  input_schema: {
    type: 'object',
    properties: {
      mapping: {
        type: 'object',
        description: 'CRM field -> best-matching raw column header (or "" if none matches confidently).',
        properties: Object.fromEntries(
          CRM_FIELDS.map((f) => [f, { type: 'string', description: FIELD_DESCRIPTIONS[f] }])
        ),
        required: [...CRM_FIELDS],
      },
      unmappedColumns: {
        type: 'array',
        items: { type: 'string' },
        description: 'Raw headers that do not correspond to any CRM field.',
      },
      reasoning: {
        type: 'string',
        description: 'Brief rationale for any non-obvious mapping decisions.',
      },
    },
    required: ['mapping', 'unmappedColumns', 'reasoning'],
  },
};

// ---------------------------------------------------------------------------
// Phase 2: batch extraction
// ---------------------------------------------------------------------------

export function extractionSystemPrompt(): string {
  return `You are a data-extraction engine for GrowEasy, a CRM. You map raw CSV lead \
rows into GrowEasy's fixed CRM schema, one input row producing exactly one \
output result (either an extracted record, or a skip with a reason).

CRM schema:
${fieldDescriptionBlock()}

You will be given a column mapping that was already resolved for this file \
(source column -> CRM field) plus the raw data for every column in each row - \
use the mapping as your primary guide, but still look at every column, since \
a row can carry useful info (like a second phone number) the mapping didn't \
single out.

${SHARED_RULES}

Process every row you are given, in order, and call submit_extracted_leads \
exactly once with one entry per input row (matching rowIndex). Do not skip \
calling the tool for a row - if it should be skipped, say so explicitly with \
skipped: true rather than omitting it.`;
}

export function extractionUserMessage(mapping: ColumnMapping, rows: RawRow[]): string {
  const mappingLines = CRM_FIELDS.map((f) => `  ${f}: ${mapping.mapping[f] || '(no confident match)'}`).join('\n');
  const rowsPayload = rows.map((r) => ({ rowIndex: r.rowIndex, columns: r.data }));
  return `Resolved column mapping for this file:\n${mappingLines}\n${
    mapping.unmappedColumns.length ? `\nUnmapped columns (still visible in row data below): ${JSON.stringify(mapping.unmappedColumns)}` : ''
  }\n\nRows to extract (${rows.length}):\n${JSON.stringify(rowsPayload, null, 2)}`;
}

export const extractBatchTool: Tool = {
  name: 'submit_extracted_leads',
  description: 'Submit the extracted/mapped CRM records (or skip decisions) for this batch of raw rows.',
  input_schema: {
    type: 'object',
    properties: {
      results: {
        type: 'array',
        description: 'Exactly one entry per input row, in any order, correlated by rowIndex.',
        items: {
          type: 'object',
          properties: {
            rowIndex: { type: 'integer', description: 'Must match the input row it corresponds to.' },
            skipped: { type: 'boolean' },
            skipReason: {
              type: 'string',
              description: 'Required and specific when skipped is true (e.g. "No email or mobile number found").',
            },
            record: {
              type: 'object',
              description: 'Required when skipped is false.',
              properties: Object.fromEntries(
                CRM_FIELDS.map((f) => [f, { type: 'string', description: FIELD_DESCRIPTIONS[f] }])
              ),
              required: [...CRM_FIELDS],
            },
          },
          required: ['rowIndex', 'skipped'],
        },
      },
    },
    required: ['results'],
  },
};
