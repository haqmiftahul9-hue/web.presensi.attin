/**
 * Utilitas keamanan kredensial sisi klien (OWASP A02 / A07).
 * - Menyediakan penghapusan field sensitif sebelum penulisan ke localStorage/sessionStorage.
 * - Menyediakan hashing PBKDF2-SHA256 berbasis WebCrypto (ketika diperlukan).
 */

const SENSITIVE_CREDENTIAL_KEYS = new Set(['password', 'passcode', 'secret'])

/**
 * Menghapus `password` dan `credentials.password` dari satu objek akun
 * agar tidak pernah tersimpan sebagai teks biasa di localStorage/sessionStorage.
 */
export function stripAccountSecret(account) {
  if (!account || typeof account !== 'object') return account
  const { password, ...rest } = account
  if (rest.credentials && typeof rest.credentials === 'object') {
    const { password: _cp, ...credRest } = rest.credentials
    rest.credentials = credRest
  }
  return rest
}

/**
 * Membersihkan daftar akun sebelum disimpan ke localStorage/sessionStorage.
 */
export function stripCredentialSecrets(listOrObj) {
  if (Array.isArray(listOrObj)) {
    return listOrObj.map((item) => stripAccountSecret(item))
  }
  if (listOrObj && typeof listOrObj === 'object') {
    const clone = { ...listOrObj }
    for (const key of Object.keys(clone)) {
      if (SENSITIVE_CREDENTIAL_KEYS.has(key)) {
        delete clone[key]
      }
    }
    if (clone.credentials && typeof clone.credentials === 'object') {
      clone.credentials = stripCredentialSecrets(clone.credentials)
    }
    return clone
  }
  return listOrObj
}

function toBase64(bytes) {
  let bin = ''
  bytes.forEach((b) => { bin += String.fromCharCode(b) })
  return btoa(bin)
}

function fromBase64(str) {
  const bin = atob(str)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
  return out
}

/**
 * Hash kata sandi memakai PBKDF2-SHA256 (100.000 iterasi) + salt acak 16 byte.
 * Format: pbkdf2$100000$<saltB64>$<hashB64>
 */
export async function hashPasswordPBKDF2(plainPassword) {
  const cryptoApi = globalThis.crypto
  if (!cryptoApi?.subtle) {
    throw new Error('Web Crypto subtle tidak tersedia untuk hashing kata sandi.')
  }
  const salt = new Uint8Array(16)
  cryptoApi.getRandomValues(salt)
  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(plainPassword ?? '')),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  )
  const bits = await cryptoApi.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256,
  )
  return `pbkdf2$100000$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`
}

/**
 * Verifikasi kata sandi terhadap hash PBKDF2 menggunakan perbandingan waktu konstan.
 */
export async function verifyPasswordPBKDF2(plainPassword, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.startsWith('pbkdf2$')) return false
  const parts = storedHash.split('$')
  if (parts.length !== 4) return false
  const iterations = Number(parts[1])
  if (!Number.isFinite(iterations) || iterations < 10000) return false
  const salt = fromBase64(parts[2])
  const expected = fromBase64(parts[3])
  const cryptoApi = globalThis.crypto
  if (!cryptoApi?.subtle) return false

  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(plainPassword ?? '')),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  )
  const bits = await cryptoApi.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    expected.length * 8,
  )
  const actual = new Uint8Array(bits)
  if (actual.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < actual.length; i += 1) diff |= actual[i] ^ expected[i]
  return diff === 0
}
