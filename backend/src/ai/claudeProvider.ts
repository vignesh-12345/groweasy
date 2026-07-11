import Anthropic from '@anthropic-ai/sdk';
import { AIProvider, ColumnMapping, RawRow, RowExtractionResult } from '../types';
import {
  columnMappingSystemPrompt,
  columnMappingUserMessage,
  columnMappingTool,
  extractionSystemPrompt,
  extractionUserMessage,
  extractBatchTool,
} from './prompt';
import { columnMappingToolOutputSchema, extractBatchToolOutputSchema } from '../validation/crmRecord.schema';

/**
 * Why tool_choice instead of "please respond with JSON" in the prompt?
 * Forcing a tool call constrains the model's output to a JSON Schema at the
 * API level, so we never have to regex/repair a text blob that might have a
 * code fence, a trailing sentence, or slightly-wrong quoting. The SDK also
 * parses `tool_use.input` for us, so the only parsing left on our side is a
 * zod pass for defense-in-depth (see validation/crmRecord.schema.ts).
 */
export class ClaudeProvider implements AIProvider {
  private readonly client: Anthropic;
  private readonly model: Anthropic.Model;

  constructor(apiKey: string, model: string) {
    this.client = new Anthropic({ apiKey });
    this.model = model as Anthropic.Model;
  }

  async analyzeColumns(headers: string[], sampleRows: Record<string, string>[]): Promise<ColumnMapping> {
    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: 2048,
      system: columnMappingSystemPrompt(),
      messages: [{ role: 'user', content: columnMappingUserMessage(headers, sampleRows) }],
      tools: [columnMappingTool],
      tool_choice: { type: 'tool', name: columnMappingTool.name },
    });

    const toolUse = extractToolUse(response, columnMappingTool.name);
    const parsed = columnMappingToolOutputSchema.parse(toolUse.input);
    return parsed;
  }

  async extractBatch(rows: RawRow[], mapping: ColumnMapping): Promise<RowExtractionResult[]> {
    // ~220 tokens/row of headroom comfortably covers a 14-field record; kept
    // generous since a truncated tool call is treated as a hard failure below.
    const maxTokens = Math.min(8192, 400 + rows.length * 260);

    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: maxTokens,
      system: extractionSystemPrompt(),
      messages: [{ role: 'user', content: extractionUserMessage(mapping, rows) }],
      tools: [extractBatchTool],
      tool_choice: { type: 'tool', name: extractBatchTool.name },
    });

    if (response.stop_reason === 'max_tokens') {
      throw new Error(
        `Response truncated at max_tokens for a batch of ${rows.length} rows - lower AI_BATCH_SIZE.`
      );
    }

    const toolUse = extractToolUse(response, extractBatchTool.name);
    const parsed = extractBatchToolOutputSchema.parse(toolUse.input);
    return parsed.results;
  }
}

function extractToolUse(message: Anthropic.Message, toolName: string): Anthropic.ToolUseBlock {
  const block = message.content.find(
    (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === toolName
  );
  if (!block) {
    throw new Error(`Model did not call the expected tool "${toolName}" (stop_reason: ${message.stop_reason}).`);
  }
  return block;
}
