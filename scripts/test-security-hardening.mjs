// ============================================================================
// UJI REGRESI KEAMANAN (OWASP TOP 10 — BATCH A)
// Jalankan: node scripts/test-security-hardening.mjs
// ============================================================================

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { escapeHtml } from '../src/utils/escapeHtml.js'
import { safeAttachmentUrl, parseSupabaseStorageUrl } from '../src/utils/safeUrl.js'
import { validateBackupText, validateBackupObject } from '../src/utils/validateBackup.js'
import { secureRandomInt, secureRandomString, ALNUM } from '../src/utils/secureRandom.js'
import { stripCredentialSecrets, hashPasswordPBKDF2, verifyPasswordPBKDF2 } from '../src/utils/passwordHash.js'
import { generateTotpCode, verifyTotpCode, hashBackupCode } from '../src/utils/totp.js'
import serverTimeHandler from '../api/server-time.js'

let lulus = 0
let gagal = 0

async function uji(nama, fn) {
  try {
    await fn()
    lulus += 1
    console.log(`LULUS  ${nama}`)
  } catch (err) {
    gagal += 1
    console.error(`GAGAL  ${nama}\n       ${err.message}`)
  }
}

// 1. A03 — Escape HTML
await uji('escapeHtml menetralkan payload XSS tag & atribut', () => {
  const payload = '<img src=x onerror="alert(\'xss\')">`'
  const escaped = escapeHtml(payload)
  assert.equal(escaped.includes('<'), false)
  assert.equal(escaped.includes('>'), false)
  assert.equal(escaped.includes('"'), false)
  assert.equal(escaped.includes("'"), false)
  assert.equal(escaped.includes('`'), false)
  assert.equal(escapeHtml(null), '')
  assert.equal(escapeHtml(undefined), '')
})

// 2. A10 / A03 — Allowlist URL lampiran
await uji('safeAttachmentUrl mengizinkan HTTPS Supabase, blob, dan data gambar/PDF yang aman', () => {
  assert.equal(
    safeAttachmentUrl('https://xyzabc.supabase.co/storage/v1/object/public/leave-attachments/surat.pdf'),
    'https://xyzabc.supabase.co/storage/v1/object/public/leave-attachments/surat.pdf',
  )
  assert.equal(safeAttachmentUrl('blob:https://app.example.com/1234-5678'), 'blob:https://app.example.com/1234-5678')
  assert.equal(safeAttachmentUrl('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=')
  assert.equal(safeAttachmentUrl('data:application/pdf;base64,JVBERi0='), 'data:application/pdf;base64,JVBERi0=')
})

await uji('safeAttachmentUrl menolak javascript:, data:text/html, file:, http:, dan domain asing', () => {
  assert.equal(safeAttachmentUrl('javascript:alert(1)'), null)
  assert.equal(safeAttachmentUrl('  JAVASCRIPT:alert(document.cookie) '), null)
  assert.equal(safeAttachmentUrl('data:text/html,<script>alert(1)</script>'), null)
  assert.equal(safeAttachmentUrl('file:///etc/passwd'), null)
  assert.equal(safeAttachmentUrl('http://xyzabc.supabase.co/test.pdf'), null)
  assert.equal(safeAttachmentUrl('https://evil.example.com/payload.pdf'), null)
  assert.equal(safeAttachmentUrl(''), null)
})

// 3. A08 — Validator Backup JSON
await uji('validateBackupText menerima backup valid dan mengabaikan kunci tak dikenal', () => {
  const raw = JSON.stringify({
    staff: [{ id: 1, name: 'Guru Uji' }],
    units: [{ id: 'sd', nama: 'SD' }],
    extraRogueKey: { admin: true },
  })
  const res = validateBackupText(raw)
  assert.equal(res.ok, true)
  assert.equal(Array.isArray(res.data.staff), true)
  assert.equal('extraRogueKey' in res.data, false)
})

await uji('validateBackupText menolak prototype pollution (__proto__/constructor) dan tipe salah', () => {
  const polluted = '{"staff":[{"id":1}],"__proto__":{"polluted":true}}'
  assert.equal(validateBackupText(polluted).ok, false)

  const constructorPolluted = { staff: [{ id: 1, constructor: { prototype: {} } }] }
  assert.equal(validateBackupObject(constructorPolluted).ok, false)

  assert.equal(validateBackupText('{"staff":"bukan-array"}').ok, false)
  assert.equal(validateBackupText('{}').ok, false)
  assert.equal(validateBackupText('not json').ok, false)
})

// 4. A02 — CSPRNG
await uji('secureRandomInt dan secureRandomString menghasilkan nilai dalam batas dan himpunan karakter', () => {
  for (let i = 0; i < 50; i += 1) {
    const n = secureRandomInt(10)
    assert.ok(Number.isInteger(n) && n >= 0 && n < 10)
  }
  const s = secureRandomString(16, ALNUM)
  assert.equal(s.length, 16)
  assert.match(s, /^[a-z0-9]{16}$/)
})

// 5. A05 — Serverless endpoint & header konfigurasi
await uji('api/server-time.js hanya mengizinkan GET/HEAD dan menyertakan header keamanan', () => {
  const makeRes = () => {
    const headers = {}
    return {
      headers,
      statusCode: 0,
      body: null,
      setHeader(k, v) { headers[k] = v },
      status(code) { this.statusCode = code; return this },
      json(data) { this.body = data; return this },
    }
  }

  const resPost = makeRes()
  serverTimeHandler({ method: 'POST' }, resPost)
  assert.equal(resPost.statusCode, 405)
  assert.equal(resPost.headers.Allow, 'GET, HEAD')

  const resGet = makeRes()
  serverTimeHandler({ method: 'GET' }, resGet)
  assert.equal(resGet.statusCode, 200)
  assert.equal(typeof resGet.body?.epochMs, 'number')
  assert.equal(resGet.headers['X-Content-Type-Options'], 'nosniff')
  assert.ok(String(resGet.headers['Cache-Control']).includes('no-store'))
})

await uji('vercel.json dan halaman kritis menerapkan hardening Batch A', () => {
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'))
  const globalHeaders = vercel.headers.find((h) => h.source === '/(.*)')?.headers || []
  const keys = new Set(globalHeaders.map((h) => h.key))
  for (const required of [
    'X-Frame-Options',
    'Content-Security-Policy',
    'Strict-Transport-Security',
    'X-Content-Type-Options',
    'Referrer-Policy',
    'Permissions-Policy',
    'Cross-Origin-Opener-Policy',
  ]) {
    assert.ok(keys.has(required), `Header ${required} wajib ada di vercel.json`)
  }

  const rekapSrc = readFileSync('src/pages/RekapLaporanPage.jsx', 'utf8')
  assert.ok(rekapSrc.includes('escapeHtml('), 'RekapLaporanPage memakai escapeHtml')
  assert.ok(rekapSrc.includes('safeAttachmentUrl('), 'RekapLaporanPage memakai safeAttachmentUrl')

  const pengaturanSrc = readFileSync('src/pages/PengaturanGlobalPage.jsx', 'utf8')
  assert.ok(pengaturanSrc.includes('validateBackupText('), 'PengaturanGlobalPage memakai validateBackupText')

  const twoFaVerifySrc = readFileSync('src/pages/TwoFactorVerifyPage.jsx', 'utf8')
  assert.ok(twoFaVerifySrc.includes('encodeURIComponent(userId)') || twoFaVerifySrc.includes('encodeURIComponent(authUid)'), 'TwoFactorVerifyPage mengenkode userId/authUid')
})

// 6. Batch B — Password Stripping, PBKDF2, RFC 6238 TOTP, Storage Signed URL & Migrasi 013
await uji('stripCredentialSecrets menghapus seluruh field password dari objek akun sebelum ke storage', async () => {
  const sanitized = stripCredentialSecrets([
    { id: 'USR-1', niy: '049005069', password: 'RahasiaPassword123', credentials: { password: 'Hidden', mustChangePassword: true } },
  ])
  assert.equal('password' in sanitized[0], false)
  assert.equal('password' in sanitized[0].credentials, false)
  assert.equal(sanitized[0].credentials.mustChangePassword, true)

  const hash = await hashPasswordPBKDF2('UjiKeamanan#2026')
  assert.ok(hash.startsWith('pbkdf2$100000$'))
  assert.equal(await verifyPasswordPBKDF2('UjiKeamanan#2026', hash), true)
  assert.equal(await verifyPasswordPBKDF2('SalahPassword', hash), false)
})

await uji('RFC 6238 TOTP verifier menerima kode tepat waktu dan menolak kode salah/asal', async () => {
  const secret = 'JBSWY3DPEHPK3PXP'
  const now = 1796889600000
  const validCode = await generateTotpCode(secret, now)
  assert.match(validCode, /^\d{6}$/)
  assert.equal(await verifyTotpCode(secret, validCode, { timestampMs: now }), true)
  assert.equal(await verifyTotpCode(secret, '000000', { timestampMs: now }), false)
  assert.equal(await verifyTotpCode(secret, '12345', { timestampMs: now }), false)

  const h1 = await hashBackupCode('abcd-1234')
  const h2 = await hashBackupCode('ABCD-1234')
  assert.equal(h1, h2)
  assert.equal(h1.length, 64)
})

await uji('parseSupabaseStorageUrl mengenali URL public dan signed dari bucket Supabase', () => {
  const parsedSigned = parseSupabaseStorageUrl('https://xyz.supabase.co/storage/v1/object/sign/leave-attachments/sd/2026-12/surat.pdf?token=abc')
  assert.deepEqual(parsedSigned, { bucket: 'leave-attachments', path: 'sd/2026-12/surat.pdf' })
  assert.equal(parseSupabaseStorageUrl('https://evil.com/storage/v1/object/public/leave-attachments/a.pdf'), null)
})

await uji('Migrasi 013 dan store/authService menegakkan hardening Batch B', () => {
  const sql = readFileSync('supabase/migrations/013_security_hardening_batch_b.sql', 'utf8')
  for (const marker of [
    'SET search_path = public',
    'public.auth_login_attempts',
    'public.check_login_lockout',
    'public.record_login_attempt',
    'public.lookup_login_email',
    'REVOKE ALL ON',
    'public.enforce_leave_dual_approval',
    'public.enforce_activity_log_integrity',
    'SET public = false',
  ]) {
    assert.ok(sql.includes(marker), `Migrasi 013 wajib memuat ${marker}`)
  }

  const storeSrc = readFileSync('src/store/simPresStore.jsx', 'utf8')
  assert.ok(storeSrc.includes('stripCredentialSecrets('), 'simPresStore membersihkan secret saat menulis ke storage')
  assert.ok(storeSrc.includes('signInWithSupabase('), 'performLogin memanggil signInWithSupabase')
  assert.ok(storeSrc.includes('isStrictSupabaseAuthEnabled('), 'store mendukung mode ketat Supabase Auth')

  const twoFaSetupSrc = readFileSync('src/pages/TwoFactorSetupPage.jsx', 'utf8')
  assert.ok(twoFaSetupSrc.includes('verifyTotpCode('), 'TwoFactorSetupPage memverifikasi TOTP asli')
  assert.ok(twoFaSetupSrc.includes('hashBackupCode('), 'TwoFactorSetupPage meng-hash backup codes')

  const twoFaVerifySrc = readFileSync('src/pages/TwoFactorVerifyPage.jsx', 'utf8')
  assert.ok(twoFaVerifySrc.includes('verifyTotpCode('), 'TwoFactorVerifyPage memverifikasi TOTP asli')
  assert.ok(!twoFaVerifySrc.includes('Simplified verification'), 'Tidak ada lagi bypass Simplified verification di 2FA')
})

console.log('='.repeat(72))
console.log(`Total: ${lulus + gagal}  |  Lulus: ${lulus}  |  Gagal: ${gagal}`)
if (gagal > 0) process.exit(1)
