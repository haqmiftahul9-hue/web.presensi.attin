/**
 * Escape karakter khusus HTML. Wajib dipakai untuk SETIAP nilai dinamis yang
 * disisipkan ke string HTML (mis. jendela cetak laporan). Untuk JSX, React sudah
 * melakukannya otomatis.
 */
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"'`]/g, (c) => HTML_ESCAPES[c])
}

export default escapeHtml
