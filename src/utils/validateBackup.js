/**
 * Validasi berkas backup sebelum ditulis ke penyimpanan lokal.
 * Whitelist kunci, tipe, ukuran; menolak prototype pollution dan data berbahaya.
 */
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024
const ALLOWED_KEYS = { staff: 'array', units: 'array', leaves: 'array', settings: 'object', holidays: 'array' }
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const MAX_ITEMS = 20000
const MAX_DEPTH = 12

function hasForbiddenKey(value, depth = 0) {
  if (depth > MAX_DEPTH) return true
  if (Array.isArray(value)) return value.some((v) => hasForbiddenKey(v, depth + 1))
  if (value && typeof value === 'object') {
    return Object.keys(value).some((k) => FORBIDDEN_KEYS.has(k) || hasForbiddenKey(value[k], depth + 1))
  }
  return false
}

/** @returns {{ ok: true, data: object } | { ok: false, error: string }} */
export function validateBackupObject(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Format backup tidak valid' }
  }
  if (hasForbiddenKey(parsed)) return { ok: false, error: 'Backup berisi struktur yang tidak diizinkan' }

  const data = {}
  for (const key of Object.keys(ALLOWED_KEYS)) {
    if (parsed[key] === undefined) continue
    const expected = ALLOWED_KEYS[key]
    const v = parsed[key]
    if (expected === 'array') {
      if (!Array.isArray(v)) return { ok: false, error: `Bagian "${key}" harus berupa daftar` }
      if (v.length > MAX_ITEMS) return { ok: false, error: `Bagian "${key}" terlalu besar` }
      if (!v.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
        return { ok: false, error: `Isi "${key}" tidak valid` }
      }
    } else if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return { ok: false, error: `Bagian "${key}" harus berupa objek` }
    }
    data[key] = v
  }
  if (Object.keys(data).length === 0) return { ok: false, error: 'Backup tidak memuat data yang dikenali' }
  return { ok: true, data }
}

export function validateBackupText(text) {
  if (typeof text !== 'string' || text.length === 0) return { ok: false, error: 'Berkas backup kosong' }
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: 'Berkas backup terlalu besar (maks 10 MB)' }
  let parsed
  try { parsed = JSON.parse(text) } catch { return { ok: false, error: 'Berkas bukan JSON yang valid' } }
  return validateBackupObject(parsed)
}
