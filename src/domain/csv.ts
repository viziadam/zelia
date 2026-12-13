/** Minimal RFC 4180 CSV reader/writer. Framework-independent; no dependencies. */

export type Delimiter = ',' | ';' | '\t';
export type CsvParseResult = {
  rows: string[][];
  delimiter: Delimiter;
  error?: 'unterminated_quote';
};

/** Counts candidate delimiters on the first non-empty line, outside quotes. Ties favour `,`. */
export function detectDelimiter(text: string): Delimiter {
  const counts: Record<Delimiter, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (counts[',']! + counts[';']! + counts['\t']! > 0) break;
    } else if (!inQuotes && ch in counts) counts[ch as Delimiter]++;
  }
  if (counts[';'] > counts[','] && counts[';'] >= counts['\t']) return ';';
  if (counts['\t'] > counts[','] && counts['\t'] > counts[';']) return '\t';
  return ',';
}

export function parseCsv(input: string, delimiter?: Delimiter): CsvParseResult {
  const text = input.replace(/^﻿/, '');
  const delim = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let touched = false; // the current row has content (so a trailing "," still yields an empty last cell)

  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c !== '') || row.length > 1) rows.push(row);
    row = [];
    touched = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') {
      inQuotes = true;
      touched = true;
    } else if (ch === delim) {
      endCell();
      touched = true;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else {
      cell += ch;
      touched = true;
    }
  }
  if (inQuotes) return { rows, delimiter: delim, error: 'unterminated_quote' };
  if (touched || cell !== '' || row.length) endRow();
  return { rows, delimiter: delim };
}

const FORMULA = /^[=+@\t\r]/;
const NUMERIC = /^-?\d+([.,]\d+)?$/;

/** A text cell that a spreadsheet would run as a formula gets a leading apostrophe (CSV injection). */
function safe(cell: string): string {
  if (NUMERIC.test(cell)) return cell;
  return FORMULA.test(cell) || /^-/.test(cell) ? `'${cell}` : cell;
}

/** `;` and a BOM by default, which is what Excel in Romanian/Hungarian locales opens correctly. */
export function toCsv(
  rows: string[][],
  opts: { delimiter?: Delimiter; bom?: boolean } = {},
): string {
  const d = opts.delimiter ?? ';';
  const esc = (raw: string) => {
    const c = safe(raw);
    return /["\r\n]/.test(c) || c.includes(d) ? `"${c.replace(/"/g, '""')}"` : c;
  };
  const body = rows.map((r) => r.map(esc).join(d)).join('\r\n') + '\r\n';
  return (opts.bom === false ? '' : '﻿') + body;
}

/** Reverses `safe()` on import so an exported file imports back to the original text. */
export function unescapeCell(cell: string): string {
  return /^'[=+@\t\r-]/.test(cell) ? cell.slice(1) : cell;
}
