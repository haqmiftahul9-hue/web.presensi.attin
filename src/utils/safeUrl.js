/**
 * Allowlist URL untuk dokumen/lampiran yang berasal dari data pengguna (OWASP A10).
 * Hanya mengizinkan HTTPS ke host Supabase proyek ini (storage), serta blob:/data:
 * lokal yang dibuat oleh aplikasi untuk pratinjau (gambar/PDF saja).
 * Menolak javascript:, file:, http: biasa, dan host lain.
 */
function allowedHosts() {
  const hosts = new Set()
  try {
    const raw = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_URL : ''
    if (raw) hosts.add(new URL(raw).hostname)
  } catch { /* abaikan konfigurasi tidak valid */ }
  return hosts
}

const SAFE_DATA_URL = /^data:(image\/(png|jpe?g|webp|gif|svg\+xml)|application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document))[;,]/i

export function safeAttachmentUrl(input) {
  const value = String(input ?? '').trim()
  if (!value) return null
  if (/^blob:/i.test(value)) return value
  if (SAFE_DATA_URL.test(value)) return value
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:') return null
    const hosts = allowedHosts()
    const ok = hosts.size > 0 ? hosts.has(url.hostname) : url.hostname.endsWith('.supabase.co')
    return ok ? url.href : null
  } catch {
    return null
  }
}

/**
 * Ekstrak { bucket, path } dari URL Supabase Storage (/storage/v1/object/public|sign|authenticated/...).
 */
export function parseSupabaseStorageUrl(input) {
  const safe = safeAttachmentUrl(input)
  if (!safe || !/^https:/i.test(safe)) return null
  try {
    const url = new URL(safe)
    const m = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/)
    if (!m) return null
    return { bucket: decodeURIComponent(m[1]), path: decodeURIComponent(m[2]) }
  } catch {
    return null
  }
}

/**
 * Buat signed URL dari bucket privat Supabase Storage (fallback ke public URL bila belum privat/mock).
 */
export async function createStorageSignedUrl(supabaseClient, bucket, filePath, expiresInSeconds = 60 * 60 * 24 * 7) {
  if (!supabaseClient?.storage || !bucket || !filePath) return null
  try {
    if (typeof supabaseClient.storage.from(bucket).createSignedUrl === 'function') {
      const { data, error } = await supabaseClient.storage.from(bucket).createSignedUrl(filePath, expiresInSeconds)
      if (!error && data?.signedUrl) return data.signedUrl
    }
  } catch { /* fallback ke public URL */ }
  try {
    const { data: pub } = supabaseClient.storage.from(bucket).getPublicUrl(filePath)
    return pub?.publicUrl || null
  } catch {
    return null
  }
}

/**
 * Segarkan signed URL saat membuka lampiran dari bucket privat.
 */
export async function resolveReadableStorageUrl(supabaseClient, inputUrl, expiresInSeconds = 3600) {
  const safe = safeAttachmentUrl(inputUrl)
  if (!safe) return null
  const parsed = parseSupabaseStorageUrl(safe)
  if (!parsed || !supabaseClient?.storage) return safe
  try {
    if (typeof supabaseClient.storage.from(parsed.bucket).createSignedUrl === 'function') {
      const { data, error } = await supabaseClient.storage.from(parsed.bucket).createSignedUrl(parsed.path, expiresInSeconds)
      if (!error && data?.signedUrl) return data.signedUrl
    }
  } catch { /* kembalikan safe URL asli */ }
  return safe
}

export default safeAttachmentUrl
