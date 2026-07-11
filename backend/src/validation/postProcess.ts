import { RowExtractionResult } from '../types';

/**
 * `new Date(value)` must not be Invalid Date - this is a hard requirement
 * from the assignment ("created_at must be convertible using JavaScript").
 */
export function isJsDateConvertible(value: string): boolean {
  if (!value || !value.trim()) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime());
}

/**
 * Applies the assignment's hard business rules *after* the AI has spoken,
 * so a model mistake can't silently violate a rule the spec says must always
 * hold. This runs on every row regardless of how confident the AI was:
 *
 *  - Rule 7: skip a row that has neither an email nor a mobile number.
 *  - Date format rule: created_at must parse with `new Date()`. If the
 *    source row had no usable date at all, we fall back to the job's import
 *    timestamp rather than emitting a blank/invalid string, since the spec
 *    treats convertibility as non-negotiable.
 */
export function applySafetyNet(
  result: RowExtractionResult,
  fallbackCreatedAt: string
): RowExtractionResult {
  if (result.skipped || !result.record) {
    return result;
  }

  const record = { ...result.record };

  const hasEmail = record.email.trim().length > 0;
  const hasMobile = record.mobile_without_country_code.trim().length > 0;
  if (!hasEmail && !hasMobile) {
    return {
      rowIndex: result.rowIndex,
      skipped: true,
      skipReason: 'No email or mobile number found in this row',
    };
  }

  if (!isJsDateConvertible(record.created_at)) {
    record.created_at = fallbackCreatedAt;
  }

  return { rowIndex: result.rowIndex, skipped: false, record };
}
