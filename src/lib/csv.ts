/**
 * Utilitas CSV bersama (RFC 4180) — dipakai Export & Import transaksi.
 * Parser menangani: field ber-kutip, kutip ganda (""), \r\n, BOM UTF-8.
 */

/**
 * Escape satu sel CSV teks.
 * - Mengurutkan tanda kutip ganda menjadi "" (RFC 4180)
 * - Menetralkan formula injection: karakter = + - @ { } ! $ di awal (setelah whitespace/control chars)
 *   dengan menambahkan tab di depan agar tidak diinterpretasi spreadsheet
 *   sebagai formula saat dibuka Excel/LibreOffice.
 * Selalu dikembalikan terbungkus kutip ganda.
 */
export function escapeCsvCell(value: unknown): string {
  let s = value == null ? '' : String(value);

  // Netralisasi formula injection: cek karakter formula setelah trim whitespace/control chars
  const trimmed = s.replace(/^[\s\u0000-\u001F]+/, '');
  if (/^[=+\-@{}!$]/.test(trimmed)) {
    s = `\t${s}`;
  }

  s = s.replace(/"/g, '""');
  return `"${s}"`;
}

/**
 * Escape nilai numerik untuk CSV.
 * - Angka valid (finite) dikembalikan sebagai string tanpa kutip (valid per RFC 4180).
 * - NaN / Infinity / non-number di-escape sebagai teks biasa (dengan kutip).
 */
export function escapeCsvNumber(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : escapeCsvCell(value);
}

/** Gabungkan baris-baris CSV menjadi string (separator \r\n). */
export function toCsv(rows: string[][]): string {
  return rows.map((row) => row.join(',')).join('\r\n');
}

/**
 * Parse teks CSV menjadi baris-baris string.
 * - Menghapus BOM UTF-8
 * - Mendukung field ber-kutip, kutip ganda "" sebagai escape
 * - Baris kosong di-skip
 */
export function parseCsv(text: string): string[][] {
  let input = text;
  if (input.charCodeAt(0) === 0xfeff) input = input.slice(1);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      i++;
      continue;
    }
    if (ch === '\r') {
      // \r\n dihitung sebagai satu akhir baris
      if (input[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      i++;
      continue;
    }
    if (ch === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      i++;
      continue;
    }

    field += ch;
    i++;
  }

  // Field/baris terakhir tanpa newline penutup
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Skip baris yang benar-benar kosong
  return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0].trim() !== ''));
}
