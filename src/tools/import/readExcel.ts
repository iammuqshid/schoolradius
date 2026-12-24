import ExcelJS from 'exceljs';
import { headerScore } from './columnMap';

export interface SheetData {
  sheetName: string;
  /** 1-based row number of the header row in the sheet. */
  headerRowNumber: number;
  headers: string[];
  /** Data rows with their 1-based sheet row numbers. */
  rows: { rowNumber: number; values: unknown[] }[];
}

/** Convert an ExcelJS cell value (rich text, formula, hyperlink, date…) to a plain value. */
export function cellToValue(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    const o = v as unknown as Record<string, unknown>;
    if ('richText' in o && Array.isArray(o.richText)) {
      return (o.richText as { text: string }[]).map((r) => r.text).join('');
    }
    if ('result' in o) return cellToValue(o.result as ExcelJS.CellValue);
    if ('text' in o) return o.text;
    if ('error' in o) return null;
    return String(v);
  }
  return v;
}

/**
 * Read every non-empty worksheet. The header row is detected automatically by
 * scanning the first 20 rows for the one that best matches known column names,
 * so title rows above the table are tolerated.
 */
export async function readWorkbook(path: string): Promise<SheetData[]> {
  const wb = new ExcelJS.Workbook();
  if (path.toLowerCase().endsWith('.csv')) await wb.csv.readFile(path);
  else await wb.xlsx.readFile(path);

  const sheets: SheetData[] = [];
  wb.eachSheet((ws) => {
    const all: { rowNumber: number; values: unknown[] }[] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      // row.values is 1-indexed with an empty slot at 0.
      // Array.from fills the holes ExcelJS leaves for empty cells (map() would skip them).
      const raw = Array.from((row.values as ExcelJS.CellValue[]).slice(1), (v) => cellToValue(v ?? null));
      // A merged range repeats its text in every cell it covers; keep it only in the first cell,
      // so a footer merged across A:C is not read as a census number and a school name.
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        if (cell.isMerged && cell.master.address !== cell.address) raw[col - 1] = null;
      });
      if (raw.some((x) => x !== null && String(x).trim() !== '')) all.push({ rowNumber, values: raw });
    });
    if (all.length === 0) return;

    let best = 0;
    let bestScore = -1;
    all.slice(0, 20).forEach((r, i) => {
      const s = headerScore(r.values);
      if (s > bestScore) {
        bestScore = s;
        best = i;
      }
    });
    const headerRow = all[best];
    const width = Math.max(...all.map((r) => r.values.length));
    const headers = Array.from({ length: width }, (_, i) =>
      String(headerRow.values[i] ?? '').trim(),
    );
    sheets.push({
      sheetName: ws.name,
      headerRowNumber: headerRow.rowNumber,
      headers,
      rows: all.slice(best + 1).map((r) => ({
        rowNumber: r.rowNumber,
        values: Array.from({ length: width }, (_, i) => r.values[i] ?? null),
      })),
    });
  });
  return sheets;
}
