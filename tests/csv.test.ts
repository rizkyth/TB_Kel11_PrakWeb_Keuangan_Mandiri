import { describe, it, expect } from 'vitest';
import { parseCsv, toCsv, escapeCsvCell, escapeCsvNumber } from '@/lib/csv';

describe('csv utilities', () => {
  it('CSV-01 parses a plain CSV with BOM and \\r\\n, including escaped quotes', () => {
    const csv =
      '\uFEFFTanggal,Jenis,Kategori,Nominal,Metode,Catatan\r\n' +
      '2026-12-30,Pengeluaran,Makan,15000,cash,"Makan ""siang"""';
    expect(parseCsv(csv)).toEqual([
      ['Tanggal', 'Jenis', 'Kategori', 'Nominal', 'Metode', 'Catatan'],
      ['2026-12-30', 'Pengeluaran', 'Makan', '15000', 'cash', 'Makan "siang"'],
    ]);
  });

  it('CSV-02 skips empty lines (including trailing)', () => {
    expect(parseCsv('a,b\nc,d\n\n')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseCsv('')).toEqual([]);
  });

  it('CSV-03 preserves trailing empty cells', () => {
    expect(parseCsv('a,,\n')).toEqual([['a', '', '']]);
  });

  it('CSV-04 keeps commas and newlines inside quoted fields', () => {
    const rows = parseCsv('"x,y",2\n"line1\nline2",4\n');
    expect(rows).toEqual([
      ['x,y', '2'],
      ['line1\nline2', '4'],
    ]);
  });

  it('CSV-05 escapeCsvCell neutralizes formula injection with a leading tab', () => {
    expect(escapeCsvCell('=SUM(A1)')).toBe(`"${'\t'}=SUM(A1)"`);
    expect(escapeCsvCell('plain')).toBe('"plain"');
  });

  it('CSV-06 escapeCsvNumber returns bare numbers, quoted text otherwise', () => {
    expect(escapeCsvNumber(15000)).toBe('15000');
    expect(escapeCsvNumber(Number.NaN)).toBe('"NaN"');
  });

  it('CSV-07 toCsv joins rows with CRLF', () => {
    expect(toCsv([['a', 'b'], ['c', 'd']])).toBe('a,b\r\nc,d');
  });
});
