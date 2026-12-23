import assert from 'node:assert/strict'
import fs from 'node:fs'
import React from 'react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { createTestServer, loadRender } from './_test-server.mjs'

const navObj = { userAgent: 'iPhone', maxTouchPoints: 5, onLine: true, standalone: false }
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navObj })
globalThis.window = {
  innerWidth: 390,
  navigator: navObj,
  location: { pathname: '/mobile/home' },
  addEventListener: () => {},
  removeEventListener: () => {},
  scrollTo: () => {},
  atob: globalThis.atob.bind(globalThis),
  btoa: globalThis.btoa.bind(globalThis),
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}

const server = await createTestServer()

const { renderToString } = await loadRender(server)
const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const schemaMod = await server.ssrLoadModule('/src/data/employeeSchema.js')
const importMod = await server.ssrLoadModule('/src/data/employeeImport.js')
const approvalMod = await server.ssrLoadModule('/src/services/attendanceApprovalService.js')
const { default: ProtectedRoute } = await server.ssrLoadModule('/src/components/ProtectedRoute.jsx')
const { default: MobileLayout } = await server.ssrLoadModule('/src/components/mobile/MobileLayout.jsx')
const { default: MobileBerandaPage } = await server.ssrLoadModule('/src/pages/mobile/MobileBerandaPage.jsx')
const { default: MobileAdminRekapPage } = await server.ssrLoadModule('/src/pages/mobile/MobileAdminRekapPage.jsx')
const { default: MobileAdminPresensiManualPage } = await server.ssrLoadModule('/src/pages/mobile/MobileAdminPresensiManualPage.jsx')
const { default: MobileAdminStaffPage } = await server.ssrLoadModule('/src/pages/mobile/MobileAdminStaffPage.jsx')
const { MotionConfig } = await server.ssrLoadModule('framer-motion')
const { ThemeProvider } = await server.ssrLoadModule('/src/context/ThemeContext.jsx')
const { AppearanceProvider } = await server.ssrLoadModule('/src/context/AppearanceContext.jsx')

await server.close()

const {
  initialState,
  simPresReducer,
  ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT,
  ROLE_KEPALA_SEKOLAH,
  ROLE_GURU,
  ROLE_PETUGAS_PRESENSI,
  canAccessPath,
  hasPermission,
  hasMenuPermission,
  canAdminUnitManageStaff,
  canActOnManualAttendanceApproval,
  selectScopedAttendanceApprovals,
  selectPendingManualApprovalsCount,
  selectRekapReportData,
  selectActiveUnitId,
  selectCanSwitchUnit,
  selectScopedStaff,
  enforceRoleMenuBoundaries,
} = store

const { toEmptyEmployee, validateEmployee } = schemaMod
const { validateImport } = importMod
const { attendanceApprovalService } = approvalMod

console.log('================================================================================')
console.log('UJI PEMISAHAN MENU ADMIN UNIT (3 MENU), MANAJEMEN PEGAWAI UNIT & APPROVAL KEPSEK')
console.log('================================================================================\n')

let passed = 0
function test(name, fn) {
  try {
    fn()
    console.log(`✅ LULUS: ${name}`)
    passed++
  } catch (err) {
    console.error(`❌ GAGAL: ${name}\n   ${err.message}`)
    process.exitCode = 1
  }
}

const adminSdUser = {
  id: 8,
  name: 'Elisa Pitriani, S.Pd',
  username: 'adminsd1',
  niy: '021720004',
  role: ROLE_ADMIN_UNIT,
  unitId: 'sd',
  staffId: 104,
  status: 'Aktif',
}

const kepsekSdUser = {
  id: 13,
  name: 'Yulmaidar, S.Pd',
  username: 'kepalasd',
  niy: '021717001',
  role: ROLE_KEPALA_SEKOLAH,
  unitId: 'sd',
  staffId: 101,
  status: 'Aktif',
}

const kepsekSmpUser = {
  id: 99,
  name: 'Kepala SMP',
  username: 'kepalasmp',
  niy: '031717001',
  role: ROLE_KEPALA_SEKOLAH,
  unitId: 'smp',
  staffId: 999,
  status: 'Aktif',
}

const superadminUser = {
  id: 1,
  name: 'Superadmin',
  username: 'superadmin',
  role: ROLE_SUPERADMIN,
  unitId: null,
  status: 'Aktif',
}

const stateAdminSD = { ...initialState, currentUser: adminSdUser, isAuthenticated: true, selectedUnitId: 'sd' }
const stateKepsekSD = { ...initialState, currentUser: kepsekSdUser, isAuthenticated: true, selectedUnitId: 'sd' }
const stateKepsekSMP = { ...initialState, currentUser: kepsekSmpUser, isAuthenticated: true, selectedUnitId: 'smp' }
const stateSuper = { ...initialState, currentUser: superadminUser, isAuthenticated: true, selectedUnitId: 'all' }

// 1. Hak akses Admin Unit: HANYA Dashboard + 3 menu tambahan + 8 menu mobile pribadi
test('Admin Unit hanya memiliki 3 menu tambahan di Mobile maupun Portal Desktop', () => {
  assert.equal(selectCanSwitchUnit(stateAdminSD), false)
  assert.equal(selectActiveUnitId(stateAdminSD), 'sd')

  // Boleh
  const allowedPaths = [
    '/dashboard',
    '/rekap-dan-laporan',
    '/presensi-manual',
    '/data-guru-dan-pegawai',
    '/mobile/home',
    '/mobile/admin-rekap',
    '/mobile/admin-presensi-manual',
    '/mobile/admin-staff',
    '/mobile/presensi',
    '/mobile/riwayat',
    '/mobile/izin-cuti',
    '/mobile/slip',
    '/mobile/kartu-id',
    '/mobile/qr',
    '/mobile/profil',
  ]
  for (const p of allowedPaths) {
    assert.equal(canAccessPath(stateAdminSD, ROLE_ADMIN_UNIT, p), true, `Seharusnya boleh: ${p}`)
  }

  // Wajib ditolak
  const deniedPaths = [
    '/unit-sd-islam-rj',
    '/manajemen-admin-user',
    '/pengaturan-global',
    '/cetak-kartu-id',
    '/presensi',
    '/presensi-scan',
    '/attendance-approvals',
    '/edit-presensi',
    '/ranking-kehadiran',
    '/pengajuan-izin-dan-cuti',
    '/log-aktivitas',
    '/akademik/kelas',
    '/akademik/mata-pelajaran',
    '/akademik/jadwal-pelajaran',
    '/akademik/jurnal-mengajar',
    '/akademik/rpp-rpm',
    '/kesiswaan/data-siswa',
    '/kesiswaan/kehadiran-siswa',
    '/kesiswaan/sekolah-aman',
    '/piket-gerbang',
    '/mobile/admin-monitoring',
    '/mobile/admin-scan',
    '/mobile/persetujuan-izin',
    '/mobile/persetujuan-presensi-manual',
    '/mobile/akademik',
    '/mobile/jurnal-mengajar',
    '/mobile/jurnal-harian',
    '/mobile/supervisi-jurnal',
    '/mobile/rpp-rpm',
    '/mobile/supervisi-rpp-rpm',
    '/mobile/kehadiran-siswa',
    '/mobile/piket-gerbang',
    '/mobile/sekolah-aman',
  ]
  for (const p of deniedPaths) {
    assert.equal(canAccessPath(stateAdminSD, ROLE_ADMIN_UNIT, p), false, `Seharusnya ditolak: ${p}`)
  }

  assert.equal(hasPermission(stateAdminSD, ROLE_ADMIN_UNIT, 'dataGuruPegawai', 'view'), true)
  assert.equal(hasPermission(stateAdminSD, ROLE_ADMIN_UNIT, 'dataGuruPegawai', 'add'), true)
  assert.equal(hasPermission(stateAdminSD, ROLE_ADMIN_UNIT, 'dataGuruPegawai', 'edit'), true)
  assert.equal(hasPermission(stateAdminSD, ROLE_ADMIN_UNIT, 'dataGuruPegawai', 'delete'), false)
  assert.equal(hasMenuPermission(stateAdminSD, 'pengajuanIzinCuti'), false)
})

// 2. Kepala Sekolah memiliki akses persetujuan presensi manual unitnya
test('Kepala Sekolah memiliki akses persetujuan presensi manual & tidak terganggu menu lainnya', () => {
  assert.equal(canAccessPath(stateKepsekSD, ROLE_KEPALA_SEKOLAH, '/attendance-approvals'), true)
  assert.equal(canAccessPath(stateKepsekSD, ROLE_KEPALA_SEKOLAH, '/mobile/persetujuan-presensi-manual'), true)
  assert.equal(hasPermission(stateKepsekSD, ROLE_KEPALA_SEKOLAH, 'attendanceApprovals', 'edit'), true)
  assert.equal(canAccessPath(stateKepsekSD, ROLE_KEPALA_SEKOLAH, '/mobile/persetujuan-izin'), true)
  assert.equal(canAccessPath(stateKepsekSD, ROLE_KEPALA_SEKOLAH, '/kesiswaan/sekolah-aman'), true)
  assert.equal(canAccessPath(stateKepsekSD, ROLE_KEPALA_SEKOLAH, '/data-guru-dan-pegawai'), false)
  assert.equal(canAccessPath(stateKepsekSD, ROLE_KEPALA_SEKOLAH, '/rekap-dan-laporan'), false)
})

// 3. Guard manajemen data guru/pegawai Admin Unit
test('Admin Unit hanya bisa kelola pegawai non-struktural unitnya (tanpa hapus permanen & tanpa ubah role struktural)', () => {
  const guruSD = stateAdminSD.staff.find((s) => s.unitId === 'sd' && s.role.toLowerCase().includes('guru'))
  const otherUnitStaff = stateAdminSD.staff.find((s) => s.unitId !== 'sd' && s.role.toLowerCase().includes('guru'))
  const kepsekSDStaff = stateAdminSD.staff.find((s) => s.unitId === 'sd' && s.role.toLowerCase().includes('kepala'))

  assert.ok(guruSD && otherUnitStaff, 'Seed harus memiliki guru SD dan guru non-SD')
  assert.equal(canAdminUnitManageStaff(stateAdminSD, guruSD), true)
  assert.equal(canAdminUnitManageStaff(stateAdminSD, otherUnitStaff), false)
  if (kepsekSDStaff) assert.equal(canAdminUnitManageStaff(stateAdminSD, kepsekSDStaff), false)

  // Tambah pegawai baru ke unit 'tk' oleh Admin SD -> unit dipaksa menjadi 'sd'
  const added = simPresReducer(stateAdminSD, {
    type: 'ADD_STAFF',
    payload: {
      id: 999901,
      niy: '021726901',
      name: 'Guru Baru SD',
      role: 'Guru Kelas',
      unitId: 'tk',
      status: 'Aktif',
    },
  })
  const addedRow = added.staff.find((s) => s.id === 999901)
  assert.ok(addedRow, 'Guru baru berhasil ditambahkan')
  assert.equal(addedRow.unitId, 'sd', 'unitId dipaksa ke unit Admin Unit (sd)')

  // Tambah pegawai dengan role Kepala Sekolah oleh Admin SD -> ditolak
  const badAddRole = simPresReducer(stateAdminSD, {
    type: 'ADD_STAFF',
    payload: {
      id: 999902,
      niy: '021726902',
      name: 'Palsu Kepsek',
      role: 'Kepala Sekolah',
      unitId: 'sd',
      status: 'Aktif',
    },
  })
  assert.equal(badAddRole.staff.some((s) => s.id === 999902), false)

  // Edit guru SD -> berhasil; pindah unit -> ditolak; eskalasi role -> ditolak
  const edited = simPresReducer(stateAdminSD, {
    type: 'UPDATE_STAFF',
    payload: { id: guruSD.id, name: `${guruSD.name} Edit` },
  })
  assert.equal(edited.staff.find((s) => s.id === guruSD.id).name, `${guruSD.name} Edit`)

  const moveUnit = simPresReducer(stateAdminSD, {
    type: 'UPDATE_STAFF',
    payload: { id: guruSD.id, unitId: 'smp' },
  })
  assert.equal(moveUnit.staff.find((s) => s.id === guruSD.id).unitId, 'sd')

  const escalateRole = simPresReducer(stateAdminSD, {
    type: 'UPDATE_STAFF',
    payload: { id: guruSD.id, role: 'Admin Unit' },
  })
  assert.equal(escalateRole.staff.find((s) => s.id === guruSD.id).role, guruSD.role)

  // Edit guru unit lain -> ditolak
  const editOtherUnit = simPresReducer(stateAdminSD, {
    type: 'UPDATE_STAFF',
    payload: { id: otherUnitStaff.id, name: 'Diretas' },
  })
  assert.equal(editOtherUnit.staff.find((s) => s.id === otherUnitStaff.id).name, otherUnitStaff.name)

  // Reset sandi & wajah guru SD -> berhasil; unit lain -> ditolak
  const resetOk = simPresReducer(stateAdminSD, {
    type: 'RESET_STAFF_PASSWORD',
    payload: { staffId: guruSD.id, niy: guruSD.niy, password: 'PasswordBaru123!', mustChangePassword: false },
  })
  assert.equal(
    resetOk.userAccounts.find((a) => a.pegawaiId === guruSD.id)?.password,
    'PasswordBaru123!',
  )
  const resetOther = simPresReducer(stateAdminSD, {
    type: 'RESET_STAFF_PASSWORD',
    payload: { staffId: otherUnitStaff.id, niy: otherUnitStaff.niy, password: 'PasswordHack123!', mustChangePassword: false },
  })
  assert.notEqual(
    resetOther.userAccounts.find((a) => a.pegawaiId === otherUnitStaff.id)?.password,
    'PasswordHack123!',
  )

  const faceSeeded = {
    ...stateAdminSD,
    staff: stateAdminSD.staff.map((s) =>
      s.id === guruSD.id || s.id === otherUnitStaff.id ? { ...s, faceRegisteredAt: '2026-01-01T00:00:00Z' } : s,
    ),
  }
  const faceResetOwn = simPresReducer(faceSeeded, { type: 'RESET_FACE', payload: { staffId: guruSD.id } })
  assert.equal(faceResetOwn.staff.find((s) => s.id === guruSD.id).faceRegisteredAt, null)
  assert.equal(faceResetOwn.staff.find((s) => s.id === otherUnitStaff.id).faceRegisteredAt, '2026-01-01T00:00:00Z')

  // DELETE_STAFF oleh Admin Unit -> ditolak; oleh Superadmin -> berhasil
  const adminDelete = simPresReducer(stateAdminSD, { type: 'DELETE_STAFF', payload: guruSD.id })
  assert.equal(adminDelete.staff.some((s) => s.id === guruSD.id), true)
  const superDelete = simPresReducer(stateSuper, { type: 'DELETE_STAFF', payload: guruSD.id })
  assert.equal(superDelete.staff.some((s) => s.id === guruSD.id), false)
})

// 4. Validasi schema & import Excel untuk Admin Unit
test('toEmptyEmployee, validateEmployee, dan validateImport mengunci unit Admin Unit', () => {
  const empty = toEmptyEmployee(stateAdminSD)
  assert.equal(empty.unitId, 'sd', 'Default form Tambah Pegawai Admin SD harus unit sd')

  const badErr = validateEmployee(
    { niy: '031726999', name: 'Tes Salah Unit', unitId: 'smp', role: 'Guru', status: 'Aktif' },
    { staff: stateAdminSD.staff, units: stateAdminSD.units, lockedUnitId: 'sd', forbidStructuralRole: true },
  )
  assert.ok(badErr.unitId, 'Unit berbeda wajib ditolak')

  const badRoleErr = validateEmployee(
    { niy: '021726998', name: 'Tes Role Struktural', unitId: 'sd', role: 'Kepala Sekolah', status: 'Aktif' },
    { staff: stateAdminSD.staff, units: stateAdminSD.units, lockedUnitId: 'sd', forbidStructuralRole: true },
  )
  assert.ok(badRoleErr.role, 'Role struktural wajib ditolak')

  const impResult = validateImport(
    {
      headerRow: ['NIY', 'Nama Lengkap', 'Unit Sekolah', 'Jabatan', 'Status Pegawai'],
      detectedHeaderRow: 1,
      dataRows: [
        { rowNum: 2, cells: ['031726910', 'Guru SMP Impor', 'SMPIT Attin Sumbar', 'Guru', 'Aktif'] },
        { rowNum: 3, cells: ['021726911', 'Kepsek Palsu Impor', 'SDIT Attin Sumbar', 'Kepala Sekolah', 'Aktif'] },
        { rowNum: 4, cells: ['021726912', 'Guru SD Valid', 'SDIT Attin Sumbar', 'Guru Kelas', 'Aktif'] },
      ],
    },
    stateAdminSD,
  )
  assert.equal(impResult.valid.length, 1, 'Hanya baris Guru SD valid yang lolos')
  assert.equal(impResult.valid[0].draft.name, 'Guru SD Valid')
  assert.ok(impResult.errors.length >= 2, 'Baris lintas unit & struktural wajib dilaporkan error')
})

// 5. Alur persetujuan presensi manual 1 tahap Kepala Sekolah + anti self-approval + masuk Rekap
test('Alur persetujuan presensi manual Kepala Sekolah, isolasi unit, anti self-approval & SYNC_ATTENDANCE', () => {
  const guruSD = stateAdminSD.staff.find((s) => s.unitId === 'sd' && !String(s.role).toLowerCase().includes('kepala'))
  const approvalSd = {
    id: 'appr-sd-1',
    staff_id: guruSD.id,
    staff_name: guruSD.name,
    staff_niy: guruSD.niy,
    unit_id: 'sd',
    tanggal: '2026-12-23',
    jam_masuk: '07:05',
    jam_pulang: '16:00',
    status: 'pending',
    catatan: 'Ponsel rusak saat tiba di sekolah',
  }
  const approvalSelfKepsek = {
    ...approvalSd,
    id: 'appr-sd-self',
    staff_id: kepsekSdUser.staffId,
  }
  const approvalSmp = {
    ...approvalSd,
    id: 'appr-smp-1',
    unit_id: 'smp',
  }

  const withApprovals = {
    ...stateKepsekSD,
    attendanceApprovals: [approvalSd, approvalSelfKepsek, approvalSmp],
  }

  // Isolasi list & counter pending
  assert.equal(selectScopedAttendanceApprovals(withApprovals).length, 2, 'Kepsek SD hanya melihat unit SD')
  assert.equal(selectPendingManualApprovalsCount(withApprovals), 2)

  // Anti self-approval & blokir lintas unit
  assert.equal(canActOnManualAttendanceApproval(withApprovals, approvalSd), true)
  assert.equal(canActOnManualAttendanceApproval(withApprovals, approvalSelfKepsek), false)
  assert.equal(canActOnManualAttendanceApproval(withApprovals, approvalSmp), false)
  assert.equal(canActOnManualAttendanceApproval({ ...withApprovals, currentUser: adminSdUser }, approvalSd), false)
  assert.equal(canActOnManualAttendanceApproval({ ...withApprovals, currentUser: kepsekSmpUser }, approvalSd), false)
  assert.equal(canActOnManualAttendanceApproval({ ...withApprovals, currentUser: superadminUser }, approvalSd), true)

  // Setujui oleh Kepsek SD -> atomic update ke approvals, attendanceHistory, dan Rekap
  const approvedState = simPresReducer(withApprovals, {
    type: 'APPLY_APPROVED_MANUAL_ATTENDANCE',
    payload: {
      approval: approvalSd,
      todayIso: '2026-12-23',
      changes: { status: 'approved', approved_by_role: ROLE_KEPALA_SEKOLAH },
      historyEntry: {
        id: 'approval-appr-sd-1',
        staffId: guruSD.id,
        unitId: 'sd',
        name: guruSD.name,
        niy: guruSD.niy,
        role: guruSD.role,
        date: '2026-12-23',
        tanggal: '2026-12-23',
        masuk: '07:05',
        pulang: '16:00',
        method: 'Manual',
        lateMinutes: 0,
        status: 'Tepat Waktu',
      },
    },
  })
  assert.equal(approvedState.attendanceApprovals.find((a) => a.id === 'appr-sd-1').status, 'approved')
  assert.ok(approvedState.attendanceHistory.some((h) => h.staffId === guruSD.id && h.date === '2026-12-23' && h.method === 'Manual'))
  const rekapSD = selectRekapReportData(approvedState, 'sd', 'Harian', new Date('2026-12-23T08:00:00'), { tanggal: '2026-12-23' })
  assert.ok(rekapSD.some((r) => r.id === guruSD.id && r.hadir === 1), 'Presensi manual disetujui langsung terhitung di Rekap')

  // SYNC_ATTENDANCE dengan format camelCase dari attendanceRealtimeService.js
  const synced = simPresReducer(
    { ...stateAdminSD, attendanceHistory: [] },
    {
      type: 'SYNC_ATTENDANCE',
      payload: [
        {
          staffId: guruSD.id,
          unitId: 'sd',
          tanggal: '2026-12-22',
          jamMasuk: '07:00',
          jamPulang: '16:00',
          status: 'Tepat Waktu',
          lateMinutes: 0,
          method: 'Manual',
        },
      ],
    },
  )
  assert.equal(synced.attendanceHistory.length, 1)
  assert.equal(synced.attendanceHistory[0].staffId, guruSD.id)
  assert.equal(synced.attendanceHistory[0].date, '2026-12-22')
  assert.equal(synced.attendanceHistory[0].masuk, '07:00')
})

// 6. Penegakan matriks izin saat localStorage / Supabase masih menyimpan matriks lama
test('enforceRoleMenuBoundaries membersihkan matriks lama Admin Unit & memulihkan Kepala Sekolah.attendanceApprovals', () => {
  const staleMatrix = {
    'Admin Unit': {
      dashboard: ['view'],
      cetakKartuId: ['view', 'add'],
      presensi: ['view', 'add', 'edit'],
      editPresensi: ['view', 'edit', 'delete'],
      akademikKelas: ['view', 'add'],
      kesiswaanSiswa: ['view', 'add'],
      pengajuanIzinCuti: ['view', 'add'],
      dataGuruPegawai: ['view', 'add', 'edit', 'delete'],
      rekapLaporan: ['view'],
      presensiManual: ['view', 'add'],
      berandaMobile: ['view'],
      akademikMobile: ['view'],
      piketGerbangMobile: ['view', 'add'],
    },
    'Kepala Sekolah': {
      dashboard: ['view'],
      presensi: ['view'],
    },
  }
  const clean = enforceRoleMenuBoundaries(staleMatrix)
  assert.deepEqual(clean['Admin Unit'].cetakKartuId, [])
  assert.deepEqual(clean['Admin Unit'].presensi, [])
  assert.deepEqual(clean['Admin Unit'].editPresensi, [])
  assert.deepEqual(clean['Admin Unit'].akademikKelas, [])
  assert.deepEqual(clean['Admin Unit'].kesiswaanSiswa, [])
  assert.deepEqual(clean['Admin Unit'].pengajuanIzinCuti, [])
  assert.deepEqual(clean['Admin Unit'].akademikMobile, [])
  assert.deepEqual(clean['Admin Unit'].piketGerbangMobile, [])
  assert.deepEqual(clean['Admin Unit'].dataGuruPegawai, ['view', 'add', 'edit'])
  assert.deepEqual(clean['Admin Unit'].rekapLaporan, ['view'])
  assert.deepEqual(clean['Admin Unit'].presensiManual, ['view', 'add'])
  assert.deepEqual(clean['Kepala Sekolah'].attendanceApprovals, ['view', 'edit'])

  // Pastikan HYDRATE_SETTINGS_REMOTE tidak pernah menghidupkan kembali menu lama
  const afterHydrate = simPresReducer(stateAdminSD, {
    type: 'HYDRATE_SETTINGS_REMOTE',
    payload: { namaAplikasi: 'Attin', permissionMatrix: staleMatrix },
  })
  assert.equal(canAccessPath(afterHydrate, ROLE_ADMIN_UNIT, '/akademik/kelas'), false)
  assert.equal(canAccessPath(afterHydrate, ROLE_ADMIN_UNIT, '/edit-presensi'), false)
  assert.equal(canAccessPath(afterHydrate, ROLE_ADMIN_UNIT, '/mobile/admin-rekap'), true)
  assert.equal(canAccessPath(afterHydrate, ROLE_ADMIN_UNIT, '/mobile/admin-staff'), true)
  assert.equal(canAccessPath(afterHydrate, ROLE_ADMIN_UNIT, '/mobile/admin-presensi-manual'), true)
  assert.equal(canAccessPath(afterHydrate, ROLE_KEPALA_SEKOLAH, '/mobile/persetujuan-presensi-manual'), true)
})

// 7. Regresi navigasi mobile Admin Unit (trailing slash, alias role, sinkronisasi role & konsistensi Beranda vs ProtectedRoute)
test('Navigasi mobile Admin Unit konsisten antara Beranda, ProtectedRoute, trailing slash, dan sinkronisasi role', () => {
  // Trailing slash & alias role
  assert.equal(canAccessPath(stateAdminSD, ROLE_ADMIN_UNIT, '/mobile/admin-rekap/'), true)
  assert.equal(canAccessPath(stateAdminSD, ROLE_ADMIN_UNIT, '/mobile/admin-presensi-manual/'), true)
  assert.equal(canAccessPath(stateAdminSD, ROLE_ADMIN_UNIT, '/mobile/admin-staff/'), true)
  assert.equal(canAccessPath(stateAdminSD, 'admin_unit', '/mobile/admin-rekap'), true)
  assert.equal(canAccessPath(stateAdminSD, 'Admin SD', '/mobile/admin-staff'), true)
  assert.equal(hasPermission(stateAdminSD, 'admin_unit', 'dataGuruPegawai', 'edit'), true)
  assert.equal(hasPermission(stateAdminSD, 'admin_unit', 'dataGuruPegawai', 'delete'), false)

  const renderRoute = (user, path, staffOverride = null) => {
    const memSession = new Map()
    const memLocal = new Map()
    memLocal.set('simpres.auth.session', JSON.stringify({ user: store.sanitizeSessionUser(user), remember: true, at: Date.now() }))
    if (staffOverride) {
      memLocal.set('simpres.staff', JSON.stringify(staffOverride))
    }
    const localStorageMock = {
      getItem: (k) => memLocal.get(k) ?? null,
      setItem: (k, v) => memLocal.set(k, String(v)),
      removeItem: (k) => memLocal.delete(k),
    }
    const sessionStorageMock = {
      getItem: (k) => memSession.get(k) ?? null,
      setItem: (k, v) => memSession.set(k, String(v)),
      removeItem: (k) => memSession.delete(k),
    }
    globalThis.window.localStorage = localStorageMock
    globalThis.window.sessionStorage = sessionStorageMock
    globalThis.localStorage = localStorageMock
    globalThis.sessionStorage = sessionStorageMock
    globalThis.window.location.pathname = path

    return renderToString(
      React.createElement(ThemeProvider, null,
        React.createElement(AppearanceProvider, null,
          React.createElement(store.SimPresProvider, null,
            React.createElement(MotionConfig, { reducedMotion: 'user' },
              React.createElement(MemoryRouter, { initialEntries: [path] },
                React.createElement(Routes, null,
                  React.createElement(Route, { path: '/login', element: React.createElement('div', null, 'LOGIN_PAGE') }),
                  React.createElement(Route, { element: React.createElement(ProtectedRoute, null, React.createElement(MobileLayout, null)) },
                    React.createElement(Route, { path: '/mobile/home', element: React.createElement(MobileBerandaPage, null) }),
                    React.createElement(Route, { path: '/mobile/admin-rekap', element: React.createElement(MobileAdminRekapPage, null) }),
                    React.createElement(Route, { path: '/mobile/admin-presensi-manual', element: React.createElement(MobileAdminPresensiManualPage, null) }),
                    React.createElement(Route, { path: '/mobile/admin-staff', element: React.createElement(MobileAdminStaffPage, null) }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    )
  }

  // adminsd1 dan admintk: semua 3 menu operasional ter-render di bawah ProtectedRoute + MobileLayout
  for (const accId of ['adminsd1', 'admintk']) {
    const acc = store.findAccountByIdentifier(initialState, accId)
    assert.equal(acc.role, ROLE_ADMIN_UNIT)
    const homeHtml = renderRoute(acc, '/mobile/home')
    assert.ok(homeHtml.includes('Menu Operasional Admin Unit'), `${accId} melihat Menu Operasional Admin Unit`)
    assert.ok(homeHtml.includes('/mobile/admin-rekap'), `${accId} punya tautan /mobile/admin-rekap`)
    assert.ok(homeHtml.includes('/mobile/admin-presensi-manual'), `${accId} punya tautan /mobile/admin-presensi-manual`)
    assert.ok(homeHtml.includes('/mobile/admin-staff'), `${accId} punya tautan /mobile/admin-staff`)
    assert.ok(homeHtml.includes('/dashboard'), `${accId} punya tautan /dashboard`)

    assert.ok(renderRoute(acc, '/mobile/admin-rekap').includes('Rekap Presensi Unit'), `${accId} membuka Rekap Presensi`)
    assert.ok(renderRoute(acc, '/mobile/admin-presensi-manual').includes('Pengajuan Presensi Manual'), `${accId} membuka Presensi Manual`)
    assert.ok(renderRoute(acc, '/mobile/admin-staff').includes('Data Guru &amp; Pegawai'), `${accId} membuka Data Pegawai`)
  }

  // Mismatch case (mis. akun Supabase Auth role='Guru' sementara staff.role='Admin Unit'):
  // Beranda tidak boleh menampilkan kartu operasional yang akan memantul ke Beranda saat diklik.
  const supaGuruMismatchState = {
    ...initialState,
    staff: initialState.staff.map((s) => (s.id === 104 ? { ...s, role: ROLE_ADMIN_UNIT } : s)),
    currentUser: {
      id: 'uid-104',
      username: 'elisa-jwt',
      niy: '021720004',
      staffId: 104,
      pegawaiId: 104,
      role: ROLE_GURU,
      unitId: 'sd',
      status: 'Aktif',
      supabaseAuthenticated: true,
    },
    isAuthenticated: true,
    selectedUnitId: 'sd',
  }
  const afterRemoteForSupa = simPresReducer(supaGuruMismatchState, {
    type: 'HYDRATE_STAFF_REMOTE',
    payload: [{ niy: '021720004', name: 'Elisa Pitriani, S.Pd', role: ROLE_ADMIN_UNIT, unitId: 'sd', status: 'Aktif' }],
  })
  assert.equal(afterRemoteForSupa.currentUser.role, ROLE_GURU, 'Sesi JWT Supabase tidak boleh dinaikkan dari tabel staff')

  // Akun lokal (non-JWT) yang dipromosikan di public.staff -> currentUser tersinkron ke Admin Unit
  const localGuruState = {
    ...initialState,
    currentUser: {
      id: 'USR-105',
      username: '021719005',
      niy: '021719005',
      staffId: 105,
      pegawaiId: 105,
      role: ROLE_GURU,
      unitId: 'sd',
      status: 'Aktif',
      isStaffAccount: true,
    },
    isAuthenticated: true,
    selectedUnitId: 'sd',
  }
  const afterHydratePromote = simPresReducer(localGuruState, {
    type: 'HYDRATE_STAFF_REMOTE',
    payload: [{ niy: '021719005', name: 'Safira Martin, S.Pd', role: ROLE_ADMIN_UNIT, unitId: 'sd', status: 'Aktif' }],
  })
  assert.equal(afterHydratePromote.currentUser.role, ROLE_ADMIN_UNIT)
  assert.equal(canAccessPath(afterHydratePromote, afterHydratePromote.currentUser.role, '/mobile/admin-rekap'), true)

  // SYNC_STORAGE_STAFF juga menyinkronkan akun lokal tanpa menaikkan ke Superadmin
  const afterSyncSuper = simPresReducer(localGuruState, {
    type: 'SYNC_STORAGE_STAFF',
    payload: localGuruState.staff.map((s) => (s.id === 105 ? { ...s, role: ROLE_SUPERADMIN } : s)),
  })
  assert.equal(afterSyncSuper.currentUser.role, ROLE_GURU, 'Tidak boleh otomatis naik ke Superadmin dari staff')

  // adminsd1 (isStaffAccount: false, staff.role: 'Operator/Pegawai') TIDAK boleh turun ke Guru saat HYDRATE_STAFF_REMOTE
  const adminSdLocal = {
    ...stateAdminSD,
    currentUser: { ...adminSdUser, isStaffAccount: false },
  }
  const afterHydrateAdminSd = simPresReducer(adminSdLocal, {
    type: 'HYDRATE_STAFF_REMOTE',
    payload: [{ niy: '021720004', name: 'Elisa Pitriani, S.Pd', role: 'Operator/Pegawai', unitId: 'sd', status: 'Aktif' }],
  })
  assert.equal(afterHydrateAdminSd.currentUser.role, ROLE_ADMIN_UNIT, 'adminsd1 tetap Admin Unit meski jabatan di tabel staff Operator/Pegawai')

  // Pastikan MobileBerandaPage tidak memakai staff.role sebagai override role akses (satu sumber kebenaran selectCurrentUserRole)
  const berandaSrc = fs.readFileSync('src/pages/mobile/MobileBerandaPage.jsx', 'utf8')
  assert.equal(/const\s+staffRole\s*=/.test(berandaSrc), false, 'MobileBerandaPage tidak boleh meng-override role akses dengan staff.role')
  assert.ok(berandaSrc.includes('canAccessPath(state, currentRole, item.to)'), 'MobileBerandaPage memfilter shortcut lewat canAccessPath')

  // UPDATE_ADMIN_USER menyinkronkan sesi aktif lokal
  const withAdminRow = {
    ...localGuruState,
    adminUsers: [
      ...localGuruState.adminUsers,
      { id: 999, niy: '021719005', staffId: 105, role: ROLE_GURU, unitId: 'sd', name: 'Safira Martin, S.Pd', status: 'Aktif' },
    ],
  }
  const afterUpdateAdmin = simPresReducer(withAdminRow, {
    type: 'UPDATE_ADMIN_USER',
    payload: { id: 999, niy: '021719005', staffId: 105, role: ROLE_ADMIN_UNIT, unitId: 'sd', name: 'Safira Martin, S.Pd' },
  })
  assert.equal(afterUpdateAdmin.currentUser.role, ROLE_ADMIN_UNIT)
})

// 8. Login menggunakan NIY guru/pegawai yang dijadikan Admin Unit (seed & hasil promosi UPDATE_STAFF)
test('Login memakai NIY guru/pegawai yang dijadikan Admin Unit tetap berhak membuka seluruh menu operasional', () => {
  // 8a. Akun bawaan Elisa (NIY 021720004, adminsd1): sandi portal memberi role Admin Unit; sandi default NIY tetap Guru
  const loginNiyPortal = store.authenticateCredentials(initialState, '021720004', 'SDit@2026')
  assert.equal(loginNiyPortal.ok, true)
  assert.equal(loginNiyPortal.user.role, ROLE_ADMIN_UNIT)
  assert.equal(loginNiyPortal.user.username, 'adminsd1')
  assert.equal(loginNiyPortal.user.staffId, 104)
  assert.equal(loginNiyPortal.user.isStaffAccount, false)
  assert.equal(store.accountLoginKey(store.sanitizeSessionUser(loginNiyPortal.user)), 'adminsd1')
  assert.equal(store.findAccountByIdentifier(initialState, 'adminsd1').role, ROLE_ADMIN_UNIT)
  assert.equal(canAccessPath(initialState, loginNiyPortal.user.role, '/mobile/admin-rekap'), true)
  assert.equal(canAccessPath(initialState, loginNiyPortal.user.role, '/mobile/admin-presensi-manual'), true)
  assert.equal(canAccessPath(initialState, loginNiyPortal.user.role, '/mobile/admin-staff'), true)
  assert.equal(canAccessPath(initialState, loginNiyPortal.user.role, '/dashboard'), true)

  const loginNiyDefault = store.authenticateCredentials(initialState, '021720004', '021720004')
  assert.equal(loginNiyDefault.ok, true)
  assert.equal(loginNiyDefault.user.role, ROLE_ADMIN_UNIT, 'Akun pegawai Elisa (jabatanAsli Operator/Pegawai, role Admin Unit) login via NIY & sandi sendiri sebagai Admin Unit')
  assert.equal(loginNiyDefault.user.isStaffAccount, true)
  assert.equal(loginNiyDefault.user.staffId, 104)
  assert.equal(initialState.staff.find((s) => s.id === 104).jabatanAsli, 'Operator/Pegawai')

  // 8b. Guru yang dipromosikan ke Admin Unit via UPDATE_STAFF (Safira Martin, NIY 021719005)
  const promotedState = simPresReducer(stateSuper, {
    type: 'UPDATE_STAFF',
    payload: { id: 105, role: ROLE_ADMIN_UNIT },
  })
  assert.equal(promotedState.staff.find((s) => s.id === 105).jabatanAsli, 'Guru Kelas 1', 'Jabatan asli Guru Kelas 1 wajib tersimpan saat dipromosikan')
  assert.equal(
    store.selectStaffJournalKind(promotedState, promotedState.staff.find((s) => s.id === 105)),
    'teaching',
    'Guru yang diberi role Admin Unit tetap memiliki jenis jurnal mengajar (teaching)',
  )
  assert.equal(
    store.selectStaffJournalKind(initialState, initialState.staff.find((s) => s.id === 104)),
    'staff_daily',
    'Elisa (Operator/Pegawai yang diberi role Admin Unit) tetap memiliki jurnal harian pegawai',
  )
  const loginPromoted = store.authenticateCredentials(promotedState, '021719005', '021719005')
  assert.equal(loginPromoted.ok, true)
  assert.equal(loginPromoted.user.role, ROLE_ADMIN_UNIT)
  assert.equal(loginPromoted.user.unitId, 'sd')
  assert.equal(loginPromoted.user.staffId, 105)

  // Tetap Admin Unit walau Supabase mengembalikan role lama (Guru Kelas 1) pada HYDRATE_STAFF_REMOTE
  const loggedInPromoted = {
    ...promotedState,
    currentUser: loginPromoted.user,
    isAuthenticated: true,
    selectedUnitId: 'sd',
  }
  const afterStaleRemote = simPresReducer(loggedInPromoted, {
    type: 'HYDRATE_STAFF_REMOTE',
    payload: [{ niy: '021719005', name: 'Safira Martin, S.Pd', role: 'Guru Kelas 1', unitId: 'sd', status: 'Aktif' }],
  })
  assert.equal(afterStaleRemote.staff.find((s) => s.id === 105).role, ROLE_ADMIN_UNIT)
  assert.equal(afterStaleRemote.currentUser.role, ROLE_ADMIN_UNIT)
  assert.equal(canAccessPath(afterStaleRemote, afterStaleRemote.currentUser.role, '/mobile/admin-rekap'), true)
  assert.equal(canAccessPath(afterStaleRemote, afterStaleRemote.currentUser.role, '/mobile/admin-presensi-manual'), true)
  assert.equal(canAccessPath(afterStaleRemote, afterStaleRemote.currentUser.role, '/mobile/admin-staff'), true)
  assert.equal(canAccessPath(afterStaleRemote, afterStaleRemote.currentUser.role, '/dashboard'), true)

  // Bahkan bila state.staff sudah terlanjur berisi role lama, adminUsers tanpa sandi tetap menjaga hak Admin Unit pada findAccountByIdentifier
  const staffRevertedOnly = {
    ...promotedState,
    staff: promotedState.staff.map((s) => (s.id === 105 ? { ...s, role: 'Guru Kelas 1' } : s)),
  }
  assert.equal(store.findAccountByIdentifier(staffRevertedOnly, '021719005').role, ROLE_ADMIN_UNIT)

  // Pencabutan hak kembali ke Guru lewat dropdown generik memulihkan jabatan asli (Guru Kelas 1)
  const demotedState = simPresReducer({ ...promotedState, currentUser: superadminUser }, {
    type: 'UPDATE_STAFF',
    payload: { id: 105, role: ROLE_GURU },
  })
  assert.equal(demotedState.staff.find((s) => s.id === 105).role, 'Guru Kelas 1', 'Jabatan asli Guru Kelas 1 harus pulih saat dikembalikan ke Guru')
  assert.equal(demotedState.adminUsers.some((u) => u.staffId === 105), false)
  assert.equal(store.authenticateCredentials(demotedState, '021719005', '021719005').user.role, ROLE_GURU)

  // REFRESH_CURRENT_USER memperbarui role JWT lintas perangkat tanpa relogin
  const jwtGuruState = {
    ...initialState,
    currentUser: { id: 'uid-105', authUid: 'uid-105', niy: '021719005', staffId: 105, role: ROLE_GURU, unitId: 'sd', status: 'Aktif', supabaseAuthenticated: true },
    isAuthenticated: true,
    selectedUnitId: 'sd',
  }
  const refreshed = simPresReducer(jwtGuruState, {
    type: 'REFRESH_CURRENT_USER',
    payload: { ...jwtGuruState.currentUser, role: ROLE_ADMIN_UNIT },
  })
  assert.equal(refreshed.currentUser.role, ROLE_ADMIN_UNIT)
  assert.equal(refreshed.selectedUnitId, 'sd')
  assert.equal(canAccessPath(refreshed, refreshed.currentUser.role, '/mobile/admin-rekap'), true)

  // Verifikasi struktur sinkronisasi DB pada migrasi 022
  const sql022 = fs.readFileSync('supabase/migrations/022_admin_unit_scope_and_manual_attendance_approval.sql', 'utf8')
  assert.ok(sql022.includes('ADD COLUMN IF NOT EXISTS jabatan_asli TEXT'), 'Migrasi 022 menambah kolom jabatan_asli')
  assert.ok(sql022.includes('normalize_staff_access_role'), 'Migrasi 022 punya normalizer role SQL')
  assert.ok(sql022.includes('sync_staff_role_to_public_users'), 'Migrasi 022 punya trigger sinkronisasi public.staff -> public.users')
  assert.ok(sql022.includes("u.role::text <> 'Superadmin'"), 'Trigger tidak boleh menurunkan akun Superadmin')
  assert.ok(sql022.includes('REVOKE ALL ON FUNCTION public.sync_staff_role_to_public_users() FROM PUBLIC'), 'Fungsi trigger tidak boleh dapat dipanggil langsung lewat RPC')
  assert.ok(sql022.includes('ALTER PUBLICATION supabase_realtime ADD TABLE public.staff'), 'Publikasi realtime mencakup public.staff')
  assert.ok(sql022.includes('ALTER PUBLICATION supabase_realtime ADD TABLE public.users'), 'Publikasi realtime mencakup public.users')
})

console.log('\n' + '='.repeat(80))
console.log(`Total lulus: ${passed}`)
console.log('='.repeat(80))
