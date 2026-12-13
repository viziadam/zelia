import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseCsv, toCsv } from './csv';

describe('parseCsv', () => {
  it('parses quotes, escaped quotes, embedded delimiters and newlines', () => {
    const r = parseCsv('a,b,c\r\n1,"x, y","say ""hi"""\n"multi\nline",,3');
    expect(r.rows).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['multi\nline', '', '3'],
    ]);
  });
  it('strips a BOM, detects ; and skips blank lines', () => {
    const r = parseCsv('﻿sku;name\n\nA1;Ghiozdan\n');
    expect(r.delimiter).toBe(';');
    expect(r.rows).toEqual([
      ['sku', 'name'],
      ['A1', 'Ghiozdan'],
    ]);
  });
  it('detects the delimiter outside quotes only', () => {
    expect(detectDelimiter('a;b\n"x,y,z";2')).toBe(';');
    expect(detectDelimiter('a,b\n1,2')).toBe(',');
    expect(detectDelimiter('single')).toBe(',');
  });
  it('reports an unterminated quote', () => {
    expect(parseCsv('a,b\n"oops,1').error).toBe('unterminated_quote');
  });
  it('handles a final line without newline and tabs as delimiter', () => {
    expect(parseCsv('a\tb\n1\t2').rows).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('toCsv', () => {
  it('quotes what needs quoting and round-trips', () => {
    const rows = [
      ['sku', 'name'],
      ['A', 'with; semicolon'],
      ['B', 'quote " and\nnewline'],
    ];
    const text = toCsv(rows);
    expect(text.startsWith('﻿')).toBe(true);
    expect(parseCsv(text).rows).toEqual(rows);
  });
  it('neutralises spreadsheet formulas in text cells but not in numbers', () => {
    const text = toCsv([['=HYPERLINK("x")', '@cmd', '+1', '-5', 'ok']], { bom: false });
    expect(text).toBe(`"'=HYPERLINK(""x"")";'@cmd;'+1;-5;ok\r\n`);
  });
});
