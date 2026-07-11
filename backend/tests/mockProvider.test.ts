import { MockAIProvider } from '../src/ai/mockProvider';
import { RawRow } from '../src/types';

describe('MockAIProvider.analyzeColumns', () => {
  const provider = new MockAIProvider();

  it('maps common header variants to the right CRM fields', async () => {
    const headers = ['Full Name', 'E-mail', 'Contact Number', 'Lead Status', 'Source Campaign'];
    const mapping = await provider.analyzeColumns(headers, []);

    expect(mapping.mapping.name).toBe('Full Name');
    expect(mapping.mapping.email).toBe('E-mail');
    expect(mapping.mapping.mobile_without_country_code).toBe('Contact Number');
    expect(mapping.mapping.crm_status).toBe('Lead Status');
    expect(mapping.mapping.data_source).toBe('Source Campaign');
  });

  it('lists genuinely unrelated columns as unmapped rather than forcing a match', async () => {
    const headers = ['Name', 'Email', 'Internal Reference Code'];
    const mapping = await provider.analyzeColumns(headers, []);
    expect(mapping.unmappedColumns).toContain('Internal Reference Code');
  });
});

describe('MockAIProvider.extractBatch', () => {
  const provider = new MockAIProvider();

  it('builds a record using the resolved mapping', async () => {
    const rows: RawRow[] = [{ rowIndex: 0, data: { Name: 'John Doe', Email: 'john@x.com' } }];
    const mapping = await provider.analyzeColumns(['Name', 'Email'], []);

    const results = await provider.extractBatch(rows, mapping);
    expect(results[0].skipped).toBe(false);
    expect(results[0].record?.name).toBe('John Doe');
    expect(results[0].record?.email).toBe('john@x.com');
  });

  it('skips a row with neither email nor mobile', async () => {
    const rows: RawRow[] = [{ rowIndex: 0, data: { Name: 'No Contact' } }];
    const mapping = await provider.analyzeColumns(['Name'], []);

    const results = await provider.extractBatch(rows, mapping);
    expect(results[0].skipped).toBe(true);
  });

  it('coerces an out-of-enum crm_status to blank rather than passing it through', async () => {
    const rows: RawRow[] = [{ rowIndex: 0, data: { Email: 'a@x.com', Status: 'Untouched' } }];
    const mapping = await provider.analyzeColumns(['Email', 'Status'], []);

    const results = await provider.extractBatch(rows, mapping);
    expect(results[0].record?.crm_status).toBe('');
  });
});
