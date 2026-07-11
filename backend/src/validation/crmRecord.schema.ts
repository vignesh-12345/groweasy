import { z } from 'zod';
import { CrmField, CRM_STATUS_VALUES, DATA_SOURCE_VALUES } from '../types';

// Claude's tool_choice forces the *shape* of the response, but we still
// validate it at runtime here - defense in depth against SDK/model edge
// cases, and it gives every other module a fully and correctly typed value
// to work with instead of `any`.
//
// Note: each shape below is written out as an explicit object literal (not
// built via CRM_FIELDS.map(...) + a type cast) on purpose. Building it
// dynamically and casting to Record<CrmField, z.ZodTypeAny> collapses every
// field to the supertype ZodTypeAny, which makes zod infer `unknown` for
// every property instead of the real per-field type. `satisfies` here keeps
// each field's specific Zod type so z.infer<...> comes out fully typed.

const crmStatusSchema = z.enum(['', ...CRM_STATUS_VALUES]);
const dataSourceSchema = z.enum(['', ...DATA_SOURCE_VALUES]);

const crmRecordShape = {
  created_at: z.string().default(''),
  name: z.string().default(''),
  email: z.string().default(''),
  country_code: z.string().default(''),
  mobile_without_country_code: z.string().default(''),
  company: z.string().default(''),
  city: z.string().default(''),
  state: z.string().default(''),
  country: z.string().default(''),
  lead_owner: z.string().default(''),
  crm_status: crmStatusSchema,
  crm_note: z.string().default(''),
  data_source: dataSourceSchema,
  possession_time: z.string().default(''),
  description: z.string().default(''),
} satisfies Record<CrmField, z.ZodTypeAny>;

export const crmRecordSchema = z.object(crmRecordShape);

export const rowExtractionResultSchema = z.discriminatedUnion('skipped', [
  z.object({
    rowIndex: z.number().int().nonnegative(),
    skipped: z.literal(true),
    skipReason: z.string().min(1).default('No email or mobile number found'),
  }),
  z.object({
    rowIndex: z.number().int().nonnegative(),
    skipped: z.literal(false),
    record: crmRecordSchema,
  }),
]);

export const extractBatchToolOutputSchema = z.object({
  results: z.array(rowExtractionResultSchema),
});

const columnMappingValueShape = {
  created_at: z.string().default(''),
  name: z.string().default(''),
  email: z.string().default(''),
  country_code: z.string().default(''),
  mobile_without_country_code: z.string().default(''),
  company: z.string().default(''),
  city: z.string().default(''),
  state: z.string().default(''),
  country: z.string().default(''),
  lead_owner: z.string().default(''),
  crm_status: z.string().default(''),
  crm_note: z.string().default(''),
  data_source: z.string().default(''),
  possession_time: z.string().default(''),
  description: z.string().default(''),
} satisfies Record<CrmField, z.ZodTypeAny>;

export const columnMappingToolOutputSchema = z.object({
  mapping: z.object(columnMappingValueShape),
  unmappedColumns: z.array(z.string()).default([]),
  reasoning: z.string().default(''),
});
