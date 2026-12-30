import { format, parse } from 'date-fns';
import { id as localeId } from 'date-fns/locale';

/**
 * Ambil tanggal lokal (YYYY-MM-DD) dari waktu saat ini atau Date yang diberikan.
 * Dipakai sebagai default tanggal agar tidak bergeser ke hari sebelumnya
 * untuk zona waktu di timur UTC (mis. WIB) menjelang tengah malam.
 */
export function getLocalDateISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Format tanggal ke format Indonesia yang mudah dibaca (mis. "29 Des 2026").
 *
 * Menerima string ISO (mis. "2026-12-29T17:00:00.000Z"), string "YYYY-MM-DD",
 * atau objek Date. Hanya bagian tanggal (YYYY-MM-DD di awal string) yang
 * diambil lalu di-parse sebagai waktu lokal, sehingga tidak terjadi pergeseran
 * hari akibat perbedaan zona waktu (mis. UTC vs WIB).
 */
export function formatTanggal(value: unknown, withTime = false): string {
  if (!value) return '';

  let date: Date;

  if (value instanceof Date) {
    date = value;
  } else {
    const s = String(value);
    const match = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return s;
    date = parse(`${match[1]}-${match[2]}-${match[3]}`, 'yyyy-MM-dd', new Date());
  }

  if (withTime) {
    return format(date, 'd MMM yyyy, HH:mm', { locale: localeId });
  }
  return format(date, 'd MMM yyyy', { locale: localeId });
}
