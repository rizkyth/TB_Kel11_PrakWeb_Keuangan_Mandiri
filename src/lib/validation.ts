/**
 * Validasi format email yang praktis untuk registrasi/login.
 * Menerima bentuk umum: local-part@domain.tld (contoh: nama@domain.com)
 * Menolak: kosong, ada spasi, tanpa @, tanpa titik di domain, dll.
 * Panjang maksimal 150 karakter mengikuti kolom users.email (VARCHAR(150)).
 */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 150;

export function isValidEmail(email: string): boolean {
  if (typeof email !== 'string') return false;
  const value = email.trim();
  if (value.length === 0 || value.length > MAX_EMAIL_LENGTH) return false;
  return EMAIL_REGEX.test(value);
}
