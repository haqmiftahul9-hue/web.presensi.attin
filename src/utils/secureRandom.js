/**
 * Acak kriptografis (CSPRNG). Gunakan untuk sandi sementara, secret, dan token.
 * JANGAN memakai Math.random() untuk nilai yang bersifat rahasia.
 */
function getCrypto() {
  const c = globalThis.crypto
  if (!c || typeof c.getRandomValues !== 'function') {
    throw new Error('Web Crypto tidak tersedia: tidak dapat membuat nilai acak yang aman.')
  }
  return c
}

/** Bilangan bulat acak seragam di [0, max) tanpa modulo bias. */
export function secureRandomInt(max) {
  if (!Number.isInteger(max) || max <= 0 || max > 0xffffffff) throw new RangeError('max tidak valid')
  const c = getCrypto()
  const limit = Math.floor(0x100000000 / max) * max
  const buf = new Uint32Array(1)
  do { c.getRandomValues(buf) } while (buf[0] >= limit)
  return buf[0] % max
}

/** String acak dari himpunan karakter `chars` sepanjang `length`. */
export function secureRandomString(length, chars) {
  let out = ''
  for (let i = 0; i < length; i += 1) out += chars.charAt(secureRandomInt(chars.length))
  return out
}

export const ALNUM = 'abcdefghijklmnopqrstuvwxyz0123456789'
