import { applySafetyNet, isJsDateConvertible } from '../src/validation/postProcess';
import { emptyCrmRecord, RowExtractionResult } from '../src/types';

const FALLBACK = '2026-07-09T10:00:00';

describe('isJsDateConvertible', () => {
  it('accepts ISO-style timestamps', () => {
    expect(isJsDateConvertible('2026-05-13T14:20:48')).toBe(true);
  });
  it('rejects blank strings', () => {
    expect(isJsDateConvertible('')).toBe(false);
    expect(isJsDateConvertible('   ')).toBe(false);
  });
  it('rejects non-date garbage', () => {
    expect(isJsDateConvertible('not-a-date')).toBe(false);
  });
});

describe('applySafetyNet', () => {
  it('passes through an already-skipped result unchanged', () => {
    const result: RowExtractionResult = { rowIndex: 5, skipped: true, skipReason: 'no contact info' };
    expect(applySafetyNet(result, FALLBACK)).toEqual(result);
  });

  it('forces skipped=true when the AI extracted a record with neither email nor mobile', () => {
    const record = emptyCrmRecord();
    record.name = 'Ghost Lead';
    const result: RowExtractionResult = { rowIndex: 2, skipped: false, record };

    const safe = applySafetyNet(result, FALLBACK);

    expect(safe.skipped).toBe(true);
    expect(safe.skipReason).toMatch(/no email or mobile/i);
  });

  it('keeps a record that has only a mobile number (no email)', () => {
    const record = emptyCrmRecord();
    record.mobile_without_country_code = '9876543210';
    record.created_at = '2026-05-13T14:20:48';
    const result: RowExtractionResult = { rowIndex: 3, skipped: false, record };

    const safe = applySafetyNet(result, FALLBACK);
    expect(safe.skipped).toBe(false);
    expect(safe.record?.mobile_without_country_code).toBe('9876543210');
  });

  it('falls back created_at to the job import timestamp when the AI left it blank/invalid', () => {
    const record = emptyCrmRecord();
    record.email = 'lead@example.com';
    record.created_at = '';
    const result: RowExtractionResult = { rowIndex: 1, skipped: false, record };

    const safe = applySafetyNet(result, FALLBACK);
    expect(safe.record?.created_at).toBe(FALLBACK);
  });

  it('leaves a valid created_at untouched', () => {
    const record = emptyCrmRecord();
    record.email = 'lead@example.com';
    record.created_at = '2026-05-13T14:20:48';
    const result: RowExtractionResult = { rowIndex: 1, skipped: false, record };

    const safe = applySafetyNet(result, FALLBACK);
    expect(safe.record?.created_at).toBe('2026-05-13T14:20:48');
  });
});
