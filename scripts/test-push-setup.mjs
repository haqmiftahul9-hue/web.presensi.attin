// ============================================================================
// UJI KONFIGURASI WEB PUSH (VAPID P-256, SERVICE, SQL HARDENING, GITIGNORE)
//
// Jalankan: node scripts/test-push-setup.mjs
// ============================================================================

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { createTestServer } from './_test-server.mjs'

function parseEnvFile(filePath) {
  const map = {}
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/)
  for (const line of lines) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (m) map[m[1]] = m[2].trim()
  }
  return map
}

let lulus = 0
let gagal = 0

async function uji(nama, fn) {
  try {
    await fn()
    lulus += 1
    console.log(`LULUS  ${nama}`)
  } catch (err) {
    gagal += 1
    console.error(`GAGAL  ${nama}\n       ${err?.stack || err?.message}`)
  }
}

const env = parseEnvFile('.env')
const pushSecrets = parseEnvFile('.env.push.secrets')

await uji('VAPID public & private key valid dan berpasangan (P-256)', () => {
  assert.ok(env.VITE_VAPID_PUBLIC_KEY, 'VITE_VAPID_PUBLIC_KEY wajib ada di .env')
  assert.equal(env.VITE_VAPID_PUBLIC_KEY, pushSecrets.VAPID_PUBLIC_KEY)
  assert.ok(pushSecrets.VAPID_PRIVATE_KEY, 'VAPID_PRIVATE_KEY wajib ada di .env.push.secrets')
  assert.ok(pushSecrets.VAPID_SUBJECT?.startsWith('mailto:'), 'VAPID_SUBJECT wajib format mailto:')

  const pubRaw = Buffer.from(env.VITE_VAPID_PUBLIC_KEY, 'base64url')
  const privRaw = Buffer.from(pushSecrets.VAPID_PRIVATE_KEY, 'base64url')
  assert.equal(pubRaw.length, 65, 'Public key harus 65 byte uncompressed')
  assert.equal(pubRaw[0], 0x04, 'Public key harus diawali 0x04')
  assert.equal(privRaw.length, 32, 'Private key harus 32 byte')

  // Buktikan pasangan kunci sah menggunakan tanda tangan ECDSA SHA-256.
  const privObj = crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: pubRaw.subarray(1, 33).toString('base64url'),
      y: pubRaw.subarray(33, 65).toString('base64url'),
      d: privRaw.toString('base64url'),
    },
    format: 'jwk',
  })
  const pubObj = crypto.createPublicKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: pubRaw.subarray(1, 33).toString('base64url'),
      y: pubRaw.subarray(33, 65).toString('base64url'),
    },
    format: 'jwk',
  })
  const payload = Buffer.from('simpres-vapid-check')
  const sig = crypto.sign('sha256', payload, privObj)
  assert.equal(crypto.verify('sha256', payload, pubObj, sig), true)
})

await uji('PushNotificationService.urlBase64ToUint8Array & isConfigured()', async () => {
  const server = await createTestServer()
  try {
    const mod = await server.ssrLoadModule('/src/services/PushNotificationService.js')
    const arr = mod.pushService.urlBase64ToUint8Array(env.VITE_VAPID_PUBLIC_KEY)
    assert.ok(arr instanceof Uint8Array)
    assert.equal(arr.length, 65)
    assert.equal(arr[0], 0x04)
    assert.equal(mod.pushService.isConfigured(), true)
    assert.equal(typeof mod.sendPushNotification, 'function')
    assert.equal(typeof mod.sendNotificationToAll, 'function')
    assert.equal(typeof mod.sendNotificationToUser, 'function')
  } finally {
    await server.close()
  }
})

await uji('Migrasi 021 aman: tanpa auth.role() deprecated, punya TO authenticated & WITH CHECK', () => {
  const sql = fs.readFileSync('supabase/migrations/021_push_subscriptions_hardening.sql', 'utf8')
  assert.equal(/auth\.role\s*\(/i.test(sql), false)
  assert.equal(/TO authenticated/i.test(sql), true)
  assert.equal(/WITH CHECK/i.test(sql), true)
  assert.equal(/UNIQUE\s*\(\s*endpoint\s*\)/i.test(sql), true)
})

await uji('Edge Function send-push ada dan memuat verifikasi JWT & pembersihan 404/410', () => {
  const code = fs.readFileSync('supabase/functions/send-push/index.ts', 'utf8')
  const codeWithoutComments = code.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.equal(/auth\.getUser/.test(codeWithoutComments), true)
  assert.equal(/VAPID_PRIVATE_KEY/.test(codeWithoutComments), true)
  assert.equal(/404|410/.test(codeWithoutComments), true)
  assert.equal(/user_metadata/.test(codeWithoutComments), false)
})

console.log(`\nTotal: ${lulus} lulus, ${gagal} gagal`)
process.exit(gagal > 0 ? 1 : 0)
