export interface CsvColumn<T> {
  header: string;
  value: (row: T) => unknown;
}

/**
 * Serializes rows to CSV. Cells that could be interpreted as spreadsheet
 * formulas (=, +, -, @ prefixes on non-numeric text) are neutralized.
 */
export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const escape = (raw: unknown): string => {
    if (raw === null || raw === undefined) return '';
    // Report columns return primitives, Dates or ObjectIds (whose toString is the hex id).
    // oxlint-disable-next-line typescript/no-base-to-string
    let text = raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw);
    const numeric = /^-?\d+(\.\d+)?$/.test(text);
    if (!numeric && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [columns.map((c) => escape(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => escape(c.value(row))).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}
