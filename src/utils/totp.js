/**
 * Implementasi RFC 6238 TOTP (HMAC-SHA1) berbasis WebCrypto API
 * serta hashing SHA-256 untuk kode cadangan 2FA (OWASP A07 / A02).
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function decodeBase32(base32) {
  const clean = String(base32 || '').toUpperCase().replace(/=+$/g, '').replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const out = []
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i])
    if (idx < 0) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return new Uint8Array(out)
}

function counterToBytes(counter) {
  const buf = new ArrayBuffer(8)
  const view = new DataView(buf)
  const high = Math.floor(counter / 0x100000000)
  const low = counter >>> 0
  view.setUint32(0, high)
  view.setUint32(4, low)
  return new Uint8Array(buf)
}

/**
 * Menghasilkan kode TOTP 6 digit untuk timestamp tertentu (default: waktu saat ini).
 */
export async function generateTotpCode(base32Secret, timestampMs = Date.now(), stepSeconds = 30, digits = 6) {
  const cryptoApi = globalThis.crypto
  if (!cryptoApi?.subtle) throw new Error('Web Crypto subtle tidak tersedia.')
  const keyBytes = decodeBase32(base32Secret)
  if (keyBytes.length === 0) throw new Error('Secret TOTP Base32 tidak valid.')

  const key = await cryptoApi.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  )
  const counter = Math.floor(timestampMs / 1000 / stepSeconds)
  const hmac = new Uint8Array(await cryptoApi.subtle.sign('HMAC', key, counterToBytes(counter)))
  const offset = hmac[hmac.length - 1] & 0x0f
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)
  const otp = binCode % (10 ** digits)
  return String(otp).padStart(digits, '0')
}

/**
 * Memverifikasi kode 6 digit TOTP dengan toleransi +/- `windowSteps` langkah (default +/- 1 = +-30 detik).
 */
export async function verifyTotpCode(base32Secret, code, { timestampMs = Date.now(), windowSteps = 1, stepSeconds = 30 } = {}) {
  const normalized = String(code || '').replace(/\s+/g, '')
  if (!/^\d{6}$/.test(normalized)) return false
  try {
    for (let offset = -windowSteps; offset <= windowSteps; offset += 1) {
      const candidate = await generateTotpCode(base32Secret, timestampMs + offset * stepSeconds * 1000, stepSeconds, 6)
      if (candidate === normalized) return true
    }
    return false
  } catch {
    return false
  }
}

/**
 * Hash SHA-256 kode cadangan agar tidak disimpan dalam bentuk teks biasa di DB.
 */
export async function hashBackupCode(code) {
  const cryptoApi = globalThis.crypto
  if (!cryptoApi?.subtle) throw new Error('Web Crypto subtle tidak tersedia.')
  const normalized = String(code || '').trim().toUpperCase()
  const digest = await cryptoApi.subtle.digest('SHA-256', new TextEncoder().encode(normalized))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
