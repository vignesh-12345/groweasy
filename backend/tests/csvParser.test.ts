import { parseCsvBuffer, CsvParseError } from '../src/services/csvParser.service';

function buf(text: string): Buffer {
  return Buffer.from(text, 'utf-8');
}

describe('parseCsvBuffer', () => {
  it('parses a well-formed CSV into headers + row objects', () => {
    const csv = 'Name,Email\nJohn,john@x.com\nJane,jane@x.com\n';
    const result = parseCsvBuffer(buf(csv));

    expect(result.headers).toEqual(['Name', 'Email']);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toEqual({ rowIndex: 0, data: { Name: 'John', Email: 'john@x.com' } });
    expect(result.rows[1]).toEqual({ rowIndex: 1, data: { Name: 'Jane', Email: 'jane@x.com' } });
  });

  it('de-duplicates repeated headers instead of silently losing data', () => {
    const csv = 'Name,Email,Email\nJohn,primary@x.com,secondary@x.com\n';
    const result = parseCsvBuffer(buf(csv));

    expect(result.headers).toEqual(['Name', 'Email', 'Email (2)']);
    expect(result.rows[0].data).toEqual({
      Name: 'John',
      Email: 'primary@x.com',
      'Email (2)': 'secondary@x.com',
    });
  });

  it('names blank headers instead of dropping the column', () => {
    const csv = 'Name,,Phone\nJohn,extra,999\n';
    const result = parseCsvBuffer(buf(csv));
    expect(result.headers).toEqual(['Name', 'Column 2', 'Phone']);
  });

  it('handles ragged rows: short rows get blank fill-ins, long rows keep the overflow', () => {
    const csv = 'A,B,C\n1,2\n1,2,3,4\n';
    const result = parseCsvBuffer(buf(csv));

    expect(result.rows[0].data).toEqual({ A: '1', B: '2', C: '' });
    expect(result.rows[1].data).toEqual({ A: '1', B: '2', C: '3', 'Extra column 1': '4' });
  });

  it('trims whitespace and strips a UTF-8 BOM', () => {
    const csv = '\uFEFFName, Email \n John , john@x.com \n';
    const result = parseCsvBuffer(buf(csv));
    expect(result.headers).toEqual(['Name', 'Email']);
    expect(result.rows[0].data).toEqual({ Name: 'John', Email: 'john@x.com' });
  });

  it('throws CsvParseError for an empty file', () => {
    expect(() => parseCsvBuffer(buf(''))).toThrow(CsvParseError);
  });

  it('throws CsvParseError when only a header row is present', () => {
    expect(() => parseCsvBuffer(buf('Name,Email\n'))).toThrow(CsvParseError);
  });

  it('assigns sequential rowIndex values starting at 0', () => {
    const csv = 'A\n1\n2\n3\n';
    const result = parseCsvBuffer(buf(csv));
    expect(result.rows.map((r) => r.rowIndex)).toEqual([0, 1, 2]);
  });
});
