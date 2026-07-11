import {
  GoogleGenerativeAI,
  FunctionCallingMode,
  SchemaType,
  type FunctionDeclaration,
} from '@google/generative-ai';
import {
  AIProvider,
  ColumnMapping,
  RawRow,
  RowExtractionResult,
  CRM_FIELDS,
  CRM_STATUS_VALUES,
  DATA_SOURCE_VALUES,
} from '../types';
import {
  columnMappingSystemPrompt,
  columnMappingUserMessage,
  extractionSystemPrompt,
  extractionUserMessage,
} from './prompt';
import {
  columnMappingToolOutputSchema,
  extractBatchToolOutputSchema,
} from '../validation/crmRecord.schema';

/**
 * Why mirror FIELD_DESCRIPTIONS here instead of importing from prompt.ts?
 * prompt.ts imports `type Tool from '@anthropic-ai/sdk'` for its tool
 * definitions, coupling it to Anthropic types. Keeping the Gemini function
 * declarations self-contained avoids that cross-SDK coupling.
 */
const FIELD_DESCRIPTIONS: Record<(typeof CRM_FIELDS)[number], string> = {
  created_at: 'Lead creation date/time.',
  name: 'Lead (contact person) full name.',
  email: 'Primary email address.',
  country_code: "Phone country code, e.g. '+91'. Only fill if explicitly in the source.",
  mobile_without_country_code: 'Mobile number, digits only, without the country code prefix.',
  company: 'Company / organisation name associated with the lead.',
  city: 'City.',
  state: 'State / province.',
  country: 'Country.',
  lead_owner:
    'The salesperson/agent/user the lead is assigned to (Owner / Assigned To / Sales Rep column).',
  crm_status: `Lead disposition/status. Must be exactly one of: ${CRM_STATUS_VALUES.join(', ')}, or '' if nothing matches confidently.`,
  crm_note: 'Remarks, follow-up notes, extra contact info that has nowhere else to go.',
  data_source: `Lead source/campaign. Must be exactly one of: ${DATA_SOURCE_VALUES.join(', ')}, or '' if nothing matches.`,
  possession_time: 'Real-estate property possession date/timeframe, if applicable.',
  description: "Free-text description of the lead's requirement/interest.",
};

// ---------------------------------------------------------------------------
// Gemini function declarations
// ---------------------------------------------------------------------------

/** Converts CRM_FIELDS into a Gemini-compatible properties map of string schemas. */
function crmStringProperties() {
  return Object.fromEntries(
    CRM_FIELDS.map((f) => [
      f,
      { type: SchemaType.STRING, description: FIELD_DESCRIPTIONS[f] },
    ])
  );
}

const columnMappingFunctionDeclaration: FunctionDeclaration = {
  name: 'submit_column_mapping',
  description:
    "Submit the detected mapping from this CSV's raw columns to GrowEasy's CRM fields.",
  parameters: {
    type: SchemaType.OBJECT,
    properties: {
      mapping: {
        type: SchemaType.OBJECT,
        description:
          'CRM field -> best-matching raw column header, or "" if no column maps confidently.',
        properties: crmStringProperties(),
      },
      unmappedColumns: {
        type: SchemaType.ARRAY,
        items: { type: SchemaType.STRING },
        description: 'Raw headers that do not correspond to any CRM field.',
      },
      reasoning: {
        type: SchemaType.STRING,
        description: 'Brief rationale for any non-obvious mapping decisions (1-3 sentences).',
      },
    },
    required: ['mapping', 'unmappedColumns', 'reasoning'],
  },
};

const extractBatchFunctionDeclaration: FunctionDeclaration = {
  name: 'submit_extracted_leads',
  description:
    'Submit the extracted/mapped CRM records (or skip decisions) for this batch of raw rows.',
  parameters: {
    type: SchemaType.OBJECT,
    properties: {
      results: {
        type: SchemaType.ARRAY,
        description: 'Exactly one entry per input row, correlated by rowIndex.',
        items: {
          type: SchemaType.OBJECT,
          properties: {
            rowIndex: {
              type: SchemaType.NUMBER,
              description: 'Must match the rowIndex of the input row this result corresponds to.',
            },
            skipped: { type: SchemaType.BOOLEAN },
            skipReason: {
              type: SchemaType.STRING,
              description: 'Required and specific when skipped is true.',
            },
            record: {
              type: SchemaType.OBJECT,
              description: 'Required when skipped is false.',
              properties: crmStringProperties(),
            },
          },
        },
      },
    },
    required: ['results'],
  },
};

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export class GeminiProvider implements AIProvider {
  private readonly genAI: GoogleGenerativeAI;
  private readonly modelName: string;

  constructor(apiKey: string, model: string) {
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.modelName = model;
  }

  async analyzeColumns(
    headers: string[],
    sampleRows: Record<string, string>[]
  ): Promise<ColumnMapping> {
    const model = this.genAI.getGenerativeModel({
      model: this.modelName,
      systemInstruction: columnMappingSystemPrompt(),
      tools: [{ functionDeclarations: [columnMappingFunctionDeclaration] }],
      toolConfig: {
        functionCallingConfig: {
          mode: FunctionCallingMode.ANY,
          allowedFunctionNames: ['submit_column_mapping'],
        },
      },
    });

    const result = await model.generateContent(
      columnMappingUserMessage(headers, sampleRows)
    );
    const args = extractFunctionCallArgs(result, 'submit_column_mapping');
    return columnMappingToolOutputSchema.parse(args);
  }

  async extractBatch(
    rows: RawRow[],
    mapping: ColumnMapping
  ): Promise<RowExtractionResult[]> {
    const model = this.genAI.getGenerativeModel({
      model: this.modelName,
      systemInstruction: extractionSystemPrompt(),
      tools: [{ functionDeclarations: [extractBatchFunctionDeclaration] }],
      toolConfig: {
        functionCallingConfig: {
          mode: FunctionCallingMode.ANY,
          allowedFunctionNames: ['submit_extracted_leads'],
        },
      },
    });

    const result = await model.generateContent(
      extractionUserMessage(mapping, rows)
    );
    const args = extractFunctionCallArgs(result, 'submit_extracted_leads');
    const parsed = extractBatchToolOutputSchema.parse(args);
    return parsed.results;
  }
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractFunctionCallArgs(result: any, name: string): unknown {
  const candidates = result?.response?.candidates;
  if (!candidates?.length) {
    const blockReason =
      result?.response?.promptFeedback?.blockReason ?? 'unknown';
    throw new Error(
      `Gemini returned no candidates for function "${name}" (blockReason: ${blockReason})`
    );
  }

  const parts: unknown[] = candidates[0]?.content?.parts ?? [];
  const match = parts.find(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (p: any) => p?.functionCall?.name === name
  ) as { functionCall: { args: unknown } } | undefined;

  if (!match?.functionCall?.args) {
    const stopReason = candidates[0]?.finishReason ?? 'unknown';
    const partSummary = parts
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((p: any) => p?.functionCall?.name ?? p?.text?.slice?.(0, 80) ?? typeof p)
      .join(', ');
    throw new Error(
      `Gemini did not call the expected function "${name}" ` +
        `(finishReason: ${stopReason}, parts: [${partSummary}])`
    );
  }

  return match.functionCall.args;
}
