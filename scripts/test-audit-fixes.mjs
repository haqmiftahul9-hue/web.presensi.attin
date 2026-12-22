// ============================================================================
// UJI PERBAIKAN AUDIT MENYELURUH (CRUD LINTAS ROLE, STORAGE, SETTINGS, WIB)
//
// Jalankan: node scripts/test-audit-fixes.mjs
// ============================================================================

import assert from 'node:assert/strict'
import { createTestServer } from './_test-server.mjs'

const memory = new Map()
const storageApi = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
  clear: () => memory.clear(),
}
globalThis.window = {
  localStorage: storageApi,
  sessionStorage: storageApi,
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
}
globalThis.localStorage = storageApi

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

const server = await createTestServer()

const photoStorage = await server.ssrLoadModule('/src/services/photoStorageService.js')
const unitSettingsSync = await server.ssrLoadModule('/src/services/unitSettingsSyncService.js')
const jamKerja = await server.ssrLoadModule('/src/data/jamKerja.js')
const dateWib = await server.ssrLoadModule('/src/utils/dateWib.js')
const approvalMod = await server.ssrLoadModule('/src/services/attendanceApprovalService.js')
const announcementMod = await server.ssrLoadModule('/src/services/announcementService.js')
const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')

await uji('extractAvatarStoragePath: signed URL dengan ?token=... & hash', () => {
  const url = 'https://xyz.supabase.co/storage/v1/object/sign/avatars/sd/12/avatar-123.webp?token=abc.def&expires=999#top'
  assert.equal(photoStorage.extractAvatarStoragePath(url), 'sd/12/avatar-123.webp')
})

await uji('extractAvatarStoragePath: public URL & encoded spaces', () => {
  const url = 'https://xyz.supabase.co/storage/v1/object/public/avatars/tk/5/foto%20guru.jpg'
  assert.equal(photoStorage.extractAvatarStoragePath(url), 'tk/5/foto guru.jpg')
})

await uji('extractAvatarStoragePath: relative path, avatars/ prefix, data URL, kosong', () => {
  assert.equal(photoStorage.extractAvatarStoragePath('avatars/smp/9/a.png'), 'smp/9/a.png')
  assert.equal(photoStorage.extractAvatarStoragePath('/sma/3/b.jpg?v=2'), 'sma/3/b.jpg')
  assert.equal(photoStorage.extractAvatarStoragePath('data:image/png;base64,AAAA'), '')
  assert.equal(photoStorage.extractAvatarStoragePath('blob:http://localhost/123'), '')
  assert.equal(photoStorage.extractAvatarStoragePath(''), '')
})

await uji('rowToSettingsPatch: pertahankan null/kosong eksplisit & hydrate permission_matrix', () => {
  const patch = unitSettingsSync.rowToSettingsPatch({
    logo_yayasan_url: null,
    alamat_yayasan: '',
    no_whatsapp: null,
    email_sekretariat: '',
    permission_matrix: { 'Admin Unit': { tambahPegawai: true } },
    updated_at: '2026-12-22T12:00:00Z',
  })
  assert.equal(patch.logo, '')
  assert.equal(patch.alamatYayasan, '')
  assert.equal(patch.noWhatsapp, '')
  assert.equal(patch.emailSekretariat, '')
  assert.deepEqual(patch.permissionMatrix, { 'Admin Unit': { tambahPegawai: true } })
  assert.equal('namaAplikasi' in patch, false)
  assert.equal('namaYayasan' in patch, false)
})

await uji('jamKerjaRules & calculateAttendanceStatus: override holidays', () => {
  const settings = {
    zonaWaktu: 'WIB',
    holidays: [{ id: 'h-1', date: '2026-10-05', name: 'Libur Uji' }],
  }
  const rules = jamKerja.jamKerjaRules('2026-10-05', 'sd', settings)
  assert.equal(rules.hariKerja, false)
  assert.equal(rules.isHoliday, true)
  assert.equal(rules.holidayName, 'Libur Uji')
  const st = jamKerja.calculateAttendanceStatus('2026-10-05', '08:00', { unitId: 'sd', settings })
  assert.equal(st.status, 'Hari Libur')
  assert.equal(st.lateMinutes, 0)
})

await uji('jamKerjaRules: override jamKerjaPerUnit hanya berlaku pada unit terkait', () => {
  const settings = {
    zonaWaktu: 'WIB',
    presensi: {
      jamKerjaPerUnit: {
        tk: { 1: { jamMasuk: '07:30', jamPulang: '13:30' } },
      },
    },
  }
  const stTk = jamKerja.calculateAttendanceStatus('2026-10-05', '07:20', { unitId: 'tk', settings })
  const stSd = jamKerja.calculateAttendanceStatus('2026-10-05', '07:20', { unitId: 'sd', settings })
  assert.equal(stTk.status, 'Tepat Waktu')
  assert.equal(stTk.lateMinutes, 0)
  assert.equal(stSd.status, 'Terlambat')
  assert.equal(stSd.lateMinutes, 10)
})

await uji('dateWib: konversi UTC 18:00 -> hari berikutnya WIB', () => {
  const boundary = new Date('2026-12-22T18:00:00Z')
  assert.equal(dateWib.todayWibISO(boundary, 'WIB'), '2026-12-23')
  assert.equal(dateWib.currentMonthWib(boundary, 'WIB'), '2026-12')
  assert.equal(dateWib.currentTimeWib(boundary, 'WIB'), '01:00')
})

await uji('attendanceApprovalService fallback: filter eq., upsert on_conflict, dan delete', async () => {
  storageApi.clear()
  const svc = approvalMod.attendanceApprovalService
  const [a1] = await svc.createApproval({ staff_id: 101, unit_id: 'sd', tanggal: '2026-12-22', status: 'pending' })
  await svc.createApproval({ staff_id: 102, unit_id: 'smp', tanggal: '2026-12-22', status: 'approved' })
  const filtered = await svc.listApprovals({ unit_id: 'sd', status: 'pending' })
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].staff_id, 101)

  await svc.upsertAttendance({ presensi_id: '101-2026-12-22', staff_id: 101, tanggal: '2026-12-22', jam_masuk: '07:05' })
  await svc.upsertAttendance({ presensi_id: '101-2026-12-22', staff_id: 101, tanggal: '2026-12-22', jam_pulang: '16:00' })
  const attRows = JSON.parse(storageApi.getItem('simpres.attendanceTable') || '[]')
  assert.equal(attRows.length, 1)
  assert.equal(attRows[0].jam_masuk, '07:05')
  assert.equal(attRows[0].jam_pulang, '16:00')

  await svc.deleteApproval(a1.id)
  const afterDel = await svc.listApprovals({ unit_id: 'sd' })
  assert.equal(afterDel.length, 0)
})

await uji('announcementService: target "unit" terlihat oleh unit cocok dan tersembunyi dari unit lain', async () => {
  storageApi.clear()
  await announcementMod.addAnnouncement({ title: 'Info Unit SD', body: 'Rapat', target: 'unit', targetUnit: 'sd' })
  await announcementMod.addAnnouncement({ title: 'Personal', body: 'Pesan', target: 'NIY-999', targetUnit: 'sd' })
  const sdList = await announcementMod.loadAnnouncements({ unitId: 'sd', niy: 'NIY-111' })
  const smpList = await announcementMod.loadAnnouncements({ unitId: 'smp', niy: 'NIY-111' })
  const personalList = await announcementMod.loadAnnouncements({ unitId: 'sd', niy: 'NIY-999' })
  assert.deepEqual(sdList.map((a) => a.title), ['Info Unit SD'])
  assert.deepEqual(smpList, [])
  assert.equal(personalList.length, 2)
})

await uji('simPresReducer: ADD_HOLIDAY, UPDATE_HOLIDAY, DELETE_HOLIDAY & selectPresensiRules', () => {
  storageApi.clear()
  let st = store.simPresReducer(store.initialState, {
    type: 'ADD_HOLIDAY',
    payload: { id: 'hol-test', date: '2026-12-25', name: 'Natal', description: 'Uji' },
  })
  assert.equal(st.holidays.some((h) => h.date === '2026-12-25' && h.name === 'Natal'), true)
  const ruleHoliday = store.selectPresensiRules(st, 'sd', '2026-12-25')
  assert.equal(ruleHoliday.hariKerja, false)
  assert.equal(ruleHoliday.isHoliday, true)
  assert.equal(ruleHoliday.holidayName, 'Natal')
  st = store.simPresReducer(st, {
    type: 'UPDATE_HOLIDAY',
    payload: { originalDate: '2026-12-25', date: '2026-12-25', name: 'Libur Natal' },
  })
  assert.equal(st.holidays.find((h) => h.date === '2026-12-25').name, 'Libur Natal')
  st = store.simPresReducer(st, {
    type: 'DELETE_HOLIDAY',
    payload: '2026-12-25',
  })
  assert.equal(st.holidays.some((h) => h.date === '2026-12-25'), false)
})

await uji('simPresReducer: RESET_FACE diizinkan untuk Superadmin, ditolak untuk Guru', () => {
  const sampleStaff = store.initialState.staff[0]
  assert.ok(sampleStaff, 'initialState.staff harus memiliki minimal 1 pegawai')
  const base = {
    ...store.initialState,
    staff: store.initialState.staff.map((s) =>
      s.id === sampleStaff.id
        ? { ...s, faceDescriptor: [0.1, 0.2], faceDescriptors: [[0.1]], faceRegisteredAt: '2026-12-01T00:00:00Z', facePhoto: 'data:image/jpeg;base64,abc' }
        : s
    ),
    currentUser: { ...store.initialState.currentUser, role: 'Guru', staffId: sampleStaff.id, unitId: sampleStaff.unitId },
  }
  const blocked = store.simPresReducer(base, { type: 'RESET_FACE', payload: { id: sampleStaff.id } })
  assert.deepEqual(blocked.staff.find((s) => s.id === sampleStaff.id).faceDescriptor, [0.1, 0.2])

  const asSuperadmin = {
    ...base,
    currentUser: { ...base.currentUser, role: 'Superadmin' },
  }
  const cleared = store.simPresReducer(asSuperadmin, { type: 'RESET_FACE', payload: { id: sampleStaff.id } })
  const updated = cleared.staff.find((s) => s.id === sampleStaff.id)
  assert.equal(updated.faceDescriptor, null)
  assert.deepEqual(updated.faceDescriptors, [])
  assert.equal(updated.faceRegisteredAt, null)
  assert.equal(updated.facePhoto, null)
})

await uji('simPresReducer: UPDATE_LEAVE & DELETE_LEAVE', () => {
  const leaveId = 999001
  const base = {
    ...store.initialState,
    leaves: [
      ...store.initialState.leaves,
      { id: leaveId, staffId: store.initialState.staff[0].id, jenis: 'Izin Pribadi', status: 'Menunggu', alasan: 'Awal' },
    ],
  }
  const updated = store.simPresReducer(base, {
    type: 'UPDATE_LEAVE',
    payload: { id: leaveId, alasan: 'Diubah' },
  })
  assert.equal(updated.leaves.find((l) => l.id === leaveId).alasan, 'Diubah')
  const deleted = store.simPresReducer(updated, {
    type: 'DELETE_LEAVE',
    payload: { id: leaveId },
  })
  assert.equal(deleted.leaves.some((l) => l.id === leaveId), false)
})

await uji('simPresReducer: DELETE_STAFF membersihkan adminUsers, userAccounts, employeeCards', () => {
  const target = store.initialState.staff[0]
  const base = {
    ...store.initialState,
    currentUser: { ...store.initialState.currentUser, role: 'Superadmin' },
    adminUsers: [...store.initialState.adminUsers, { id: 'adm-del', staffId: target.id, email: 'del@test.id', name: target.name, role: 'Admin Unit', unitId: target.unitId }],
    userAccounts: [...store.initialState.userAccounts, { id: 'usr-del', pegawaiId: target.id, niy: target.niy, email: 'del@test.id', name: target.name, role: 'Guru', unitId: target.unitId }],
    employeeCards: [...(store.initialState.employeeCards || []), { employee_id: target.id, printed_count: 1 }],
  }
  const next = store.simPresReducer(base, { type: 'DELETE_STAFF', payload: target.id })
  assert.equal(next.staff.some((s) => s.id === target.id), false)
  assert.equal(next.adminUsers.some((a) => a.staffId === target.id), false)
  assert.equal(next.userAccounts.some((u) => u.pegawaiId === target.id), false)
  assert.equal((next.employeeCards || []).some((c) => c.employee_id === target.id), false)
})

await server.close()

console.log(`\nTotal: ${lulus} lulus, ${gagal} gagal`)
process.exit(gagal > 0 ? 1 : 0)
