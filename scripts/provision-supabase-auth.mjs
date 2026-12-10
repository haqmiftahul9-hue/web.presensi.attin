#!/usr/bin/env node
// ==============================================================================
// SKRIP PROVISIONING SUPABASE AUTH (DIJALANKAN SECARA LOKAL OLEH SUPERADMIN)
// ==============================================================================
// Kegunaan: Membuat akun `auth.users` & `public.users` secara idempotent dari
// data master pegawai & admin untuk mengaktifkan mode autentikasi server penuh.
//
// PENTING KEAMANAN (OWASP A02):
// - JANGAN PERNAH meng-commit SUPABASE_SERVICE_ROLE_KEY ke Git atau menamainya VITE_*.
// - Jalankan skrip ini hanya di mesin lokal/aman dengan env sementara:
//   $env:SUPABASE_URL="https://xxxx.supabase.co"
//   $env:SUPABASE_SERVICE_ROLE_KEY="eyJ..."
//   node scripts/provision-supabase-auth.mjs
// ==============================================================================

import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { createTestServer } from './_test-server.mjs'

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !serviceRoleKey) {
  console.error('GAGAL: Variabel lingkungan SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi.')
  process.exit(1)
}

function generateTempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%'
  let out = ''
  for (let i = 0; i < 14; i += 1) {
    out += chars[crypto.randomInt(0, chars.length)]
  }
  return out
}

const server = await createTestServer()
const seed = await server.ssrLoadModule('/src/data/seed.js')
await server.close()

const { ADMIN_USERS, buildFullStaff } = seed
const adminClient = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const staffList = buildFullStaff()
const targets = []

for (const admin of ADMIN_USERS) {
  targets.push({
    email: (admin.email || `${admin.username}@simpres.sch.id`).toLowerCase(),
    username: admin.username,
    niy: admin.niy || null,
    name: admin.name,
    role: admin.role,
    unit_id: admin.unitId || null,
    staff_id: admin.staffId ?? null,
    status: admin.status || 'Aktif',
  })
}

for (const s of staffList) {
  const email = (s.email || `${s.niy}@simpres.sch.id`).toLowerCase()
  if (targets.some((t) => t.email === email || (s.niy && t.niy === s.niy))) continue
  const isKepsek = String(s.role || '').toLowerCase().includes('kepala')
  targets.push({
    email,
    username: s.niy,
    niy: s.niy,
    name: s.name,
    role: isKepsek ? 'Kepala Sekolah' : 'Guru',
    unit_id: s.unitId || null,
    staff_id: s.id,
    status: s.status || 'Aktif',
  })
}

const { data: existingList, error: listErr } = await adminClient.auth.admin.listUsers({ perPage: 1000 })
if (listErr) {
  console.error('Gagal mengambil daftar auth.users:', listErr.message)
  process.exit(1)
}
const existingByEmail = new Map((existingList?.users || []).map((u) => [String(u.email).toLowerCase(), u]))

let created = 0
let synced = 0

for (const user of targets) {
  const existing = existingByEmail.get(user.email)
  let authId = existing?.id

  if (!existing) {
    const tempPassword = generateTempPassword()
    const { data, error } = await adminClient.auth.admin.createUser({
      email: user.email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { name: user.name },
      app_metadata: {
        username: user.username,
        niy: user.niy,
        role: user.role,
        unit_id: user.unit_id,
        staff_id: user.staff_id,
      },
    })
    if (error) {
      console.error(`GAGAL membuat akun ${user.email}:`, error.message)
      continue
    }
    authId = data.user.id
    created += 1
    // Sandi sementara TIDAK dicetak utuh di stdout agar tidak masuk log CI
    console.log(`BARU     ${user.niy || user.username} | ${user.role} | Reset sandi wajib (must_change_password=true)`)
  } else {
    synced += 1
  }

  if (authId) {
    const { error: upsertErr } = await adminClient.from('users').upsert(
      {
        id: authId,
        email: user.email,
        username: user.username,
        niy: user.niy,
        name: user.name,
        role: user.role,
        unit_id: user.unit_id,
        staff_id: user.staff_id,
        status: user.status,
        must_change_password: !existing,
      },
      { onConflict: 'id' },
    )
    if (upsertErr) {
      console.error(`GAGAL sinkron public.users untuk ${user.email}:`, upsertErr.message)
    }
  }
}

console.log(`Selesai. Akun baru: ${created}, tersinkronisasi: ${synced}.`)
console.log('Kirimkan tautan Reset Password (Supabase Auth recovery) ke masing-masing pengguna aktif.')
