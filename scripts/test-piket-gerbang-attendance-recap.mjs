import assert from 'node:assert/strict'
import { createTestServer } from './_test-server.mjs'

const server = await createTestServer()

const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const recapSvc = await server.ssrLoadModule('/src/services/gateDutyRecapService.js')
const geofenceData = await server.ssrLoadModule('/src/data/presensiMobile.js')
const clockSvc = await server.ssrLoadModule('/src/services/antiFakeTimeService.js')

const {
  simPresReducer,
  initialState,
  ROLE_GURU_PEGAWAI,
  ROLE_KEPALA_SEKOLAH,
  normalisasiRole,
  selectCanManageGateDuty,
  selectEffectiveGateGeofenceTarget,
  selectSelfScheduledGateDutiesForDate,
  selectTodaySelfGateDutyStatus,
  selectAuthorizedSafeSchoolReports,
} = store

const {
  validateGateDutyCheckInWindow,
  buildUnitGateDutyRecap,
  buildPersonalGateDutyRecap,
  exportPersonalGateDutyPdf,
  exportUnitGateDutyPdf,
} = recapSvc

await server.close()

console.log('UJI PIKET GERBANG: JADWAL MULTI-HARI, BATAS 07:15 WIB TANPA TOLERANSI, LOKASI & PDF')
console.log('='.repeat(85))

let passed = 0
let failed = 0

async function test(name, fn) {
  try {
    await fn()
    console.log(`✅ LULUS: ${name}`)
    passed++
  } catch (err) {
    console.error(`❌ GAGAL: ${name}`)
    console.error(`   Pesan: ${err.message}`)
    failed++
    process.exitCode = 1
  }
}

await test('1. Wakil Kepala Sekolah berwenang kelola piket & rekap tanpa membuka Sekolah Aman', () => {
  // Jabatan Wakil Kepala Sekolah / Wakasek tidak tereskalasi menjadi ROLE_KEPALA_SEKOLAH
  assert.equal(normalisasiRole('Wakil Kepala Sekolah'), ROLE_GURU_PEGAWAI)
  assert.equal(normalisasiRole('Wakasek Kurikulum'), ROLE_GURU_PEGAWAI)
  assert.equal(normalisasiRole('Waka Kesiswaan'), ROLE_GURU_PEGAWAI)

  const vpStaff = { id: 99, niy: '029099099', name: 'Ahmad Wakil, S.Pd', role: 'Wakil Kepala Sekolah', unitId: 'sd', status: 'Aktif' }
  const stateVp = {
    ...initialState,
    staff: [...initialState.staff, vpStaff],
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 99, niy: '029099099', name: vpStaff.name },
  }

  assert.equal(selectCanManageGateDuty(stateVp), true, 'Wakil Kepala Sekolah dapat mengelola piket unit')
  assert.equal(selectAuthorizedSafeSchoolReports(stateVp).length, 0, 'Wakil Kepala Sekolah tetap diblokir dari Sekolah Aman')

  // Guru biasa yang ditunjuk di gateDutySettings.vicePrincipalStaffIds juga mendapat akses kelola piket
  const stateKepsek = {
    ...initialState,
    currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', staffId: 12, name: 'Kepsek SD' },
  }
  const updatedByKepsek = simPresReducer(stateKepsek, {
    type: 'UPDATE_GATE_DUTY_SETTINGS',
    payload: {
      unitId: 'sd',
      vicePrincipalStaffIds: [2],
      vicePrincipalTitle: 'Wakil Kepala Sekolah',
    },
  })
  const stateAppointed = {
    ...updatedByKepsek,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 2, niy: '049097021' },
  }
  assert.equal(selectCanManageGateDuty(stateAppointed), true, 'Pegawai yang ditunjuk Wakasek berwenang kelola piket')

  // Wakasek membagi jadwal multi-hari (Senin, Rabu, Jumat) dengan batas 07:15 WIB
  const items = [1, 3, 5].map((day) => ({
    id: `gds-vp-test-${day}`,
    unitId: 'sd',
    staffId: 9,
    staffNiy: '029045122',
    staffName: 'Rizal Ramli, S.Pd.I',
    dayOfWeek: day,
    dayName: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][day],
    shiftName: 'Pagi',
    startTime: '06:30',
    endTime: '07:45', // Harus otomatis dikunci maksimal 07:15 oleh reducer
    isActive: true,
  }))
  const afterAssign = simPresReducer(stateVp, { type: 'BULK_ADD_GATE_DUTY_SCHEDULES', payload: items })
  const assignedRizal = afterAssign.gateDutySchedules.filter((g) => g.staffId === 9 && g.id.startsWith('gds-vp-test-'))
  assert.equal(assignedRizal.length, 3, 'Wakasek berhasil membagi 3 hari piket dalam seminggu')
  assert.ok(assignedRizal.every((g) => g.endTime === '07:15'), 'Batas piket dikunci maksimal 07:15 WIB tanpa toleransi')
})

await test('2. Aturan ketat jadwal harian & batas 07:15 WIB tanpa toleransi', () => {
  // Bustanul (staffId: 2) di seed terjadwal Senin (1) dan Sabtu (6) pukul 06:30 - 07:15
  const stateBustanul = {
    ...initialState,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 2, niy: '049097021' },
  }

  // Senin 2026-12-14 jam 06:50 WIB -> DIIZINKAN
  const seninPagi = new Date('2026-12-14T06:50:00+07:00')
  const winValid = validateGateDutyCheckInWindow({
    schedules: stateBustanul.gateDutySchedules.filter((g) => g.staffId === 2),
    nowDate: seninPagi,
  })
  assert.equal(winValid.allowed, true)
  assert.equal(winValid.code, 'OPEN')

  // Senin 2026-12-14 tepat pukul 07:15:00 WIB -> DIIZINKAN
  const tepatBatas = new Date('2026-12-14T07:15:00+07:00')
  const winExact = validateGateDutyCheckInWindow({
    schedules: stateBustanul.gateDutySchedules.filter((g) => g.staffId === 2),
    nowDate: tepatBatas,
  })
  assert.equal(winExact.allowed, true, 'Tepat 07:15:00 WIB masih diizinkan')

  // Senin 2026-12-14 pukul 07:15:01 WIB / 07:16 WIB -> DITOLAK (TANPA TOLERANSI)
  const lewatBatas = new Date('2026-12-14T07:16:00+07:00')
  const winLate = validateGateDutyCheckInWindow({
    schedules: stateBustanul.gateDutySchedules.filter((g) => g.staffId === 2),
    nowDate: lewatBatas,
  })
  assert.equal(winLate.allowed, false, 'Lewat 07:15 WIB wajib ditolak tanpa toleransi')
  assert.equal(winLate.code, 'PAST_CUTOFF')

  // Selasa 2026-12-15 jam 06:45 WIB -> BUKAN JADWAL BUSTANUL -> DITOLAK
  const selasaPagi = new Date('2026-12-15T06:45:00+07:00')
  const schedSelasa = selectSelfScheduledGateDutiesForDate(stateBustanul, selasaPagi)
  assert.equal(schedSelasa.schedules.length, 0, 'Selasa bukan jadwal Bustanul')
  const winWrongDay = validateGateDutyCheckInWindow({
    schedules: stateBustanul.gateDutySchedules.filter((g) => g.staffId === 2),
    nowDate: selasaPagi,
  })
  assert.equal(winWrongDay.allowed, false)
  assert.equal(winWrongDay.code, 'NOT_SCHEDULED_TODAY')
})

await test('3. Presensi piket berbasis lokasi (tanpa scan wajah/QR) & kejadian opsional tetap 100% hadir', () => {
  const customState = simPresReducer(
    {
      ...initialState,
      currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', staffId: 12 },
    },
    {
      type: 'UPDATE_GATE_DUTY_SETTINGS',
      payload: {
        unitId: 'sd',
        useCustomLocation: true,
        gateLocationName: 'Pos Gerbang Utama SDIT',
        customLatitude: -6.28955,
        customLongitude: 106.79244,
        customRadiusMeters: 60,
      },
    },
  )

  const target = selectEffectiveGateGeofenceTarget(customState, 'sd')
  assert.equal(target.isCustomGateLocation, true)
  assert.equal(target.nama, 'Pos Gerbang Utama SDIT')
  assert.equal(target.radius, 60)

  // Cek jarak dalam radius vs di luar radius
  const distInside = geofenceData.jarakKeUnit({ latitude: -6.2896, longitude: 106.79245 }, target)
  const distOutside = geofenceData.jarakKeUnit({ latitude: -6.292, longitude: 106.795 }, target)
  assert.ok(distInside <= target.radius, `Jarak ${distInside}m berada di dalam radius`)
  assert.ok(distOutside > target.radius, `Jarak ${distOutside}m di luar radius`)

  // Jam server dikunci ke Senin 2026-12-14 (kehadiran piket hanya sah pada hari berjalan)
  clockSvc._setClockAnchorForTest({
    serverEpochMs: Date.parse('2026-12-14T06:40:00+07:00'),
    anchorPerfMs: performance.now(),
    syncedAtDeviceMs: Date.now(),
  })
  // Guru mengisi presensi piket pada Senin 2026-12-14 tanpa scan wajah & tanpa mengisi gateDutyLogs (kejadian opsional)
  const afterCheckIn = simPresReducer(
    {
      ...customState,
      currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 2, niy: '049097021' },
    },
    {
      type: 'RECORD_GATE_DUTY_ATTENDANCE',
      payload: {
        id: 'gda-test-senin-14',
        unitId: 'sd',
        dutyScheduleId: 'gds-1',
        dutyDate: '2026-12-14',
        dayOfWeek: 1,
        shiftName: 'Pagi',
        scheduledStart: '06:30',
        scheduledEnd: '07:15',
        staffId: 2,
        staffNiy: '049097021',
        staffName: 'Bustanul Abidin, S.Pd',
        checkInTime: '2026-12-14T06:40:00+07:00',
        latitude: -6.2896,
        longitude: 106.79245,
        distanceMeters: distInside,
        radiusMeters: 60,
        locationName: target.nama,
        notes: '',
      },
    },
  )

  const statusToday = selectTodaySelfGateDutyStatus(
    { ...afterCheckIn, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 2, niy: '049097021' } },
    new Date('2026-12-14T07:00:00+07:00'),
  )
  assert.equal(statusToday.isScheduledToday, true)
  assert.equal(statusToday.isAttended, true)

  // Rekap harian pada 2026-12-14 meskipun 0 log kejadian tetap Hadir 100%
  const personalDaily = buildPersonalGateDutyRecap({
    schedules: afterCheckIn.gateDutySchedules,
    attendances: afterCheckIn.gateDutyAttendances,
    logs: [], // 0 kejadian gerbang
    leaves: afterCheckIn.leaves,
    holidays: afterCheckIn.holidays,
    staff: afterCheckIn.staff.find((s) => s.id === 2),
    periodType: 'daily',
    date: '2026-12-14',
    nowDate: new Date('2026-12-14T08:00:00+07:00'),
  })
  assert.equal(personalDaily.totals.totalHadir, 1)
  assert.equal(personalDaily.totals.compliancePct, 100)
})

await test('4. Rekap Harian, Bulanan, Rentang Tanggal & Ekspor PDF Resmi tanpa error', () => {
  const unitDaily = buildUnitGateDutyRecap({
    schedules: initialState.gateDutySchedules,
    attendances: initialState.gateDutyAttendances,
    logs: initialState.gateDutyLogs,
    leaves: initialState.leaves,
    holidays: initialState.holidays,
    staffList: initialState.staff,
    unitId: 'sd',
    periodType: 'daily',
    date: '2026-12-07',
    nowDate: new Date('2026-12-07T08:00:00+07:00'),
  })
  assert.equal(unitDaily.dailyRows.length, 2, 'Senin 2026-12-07 ada 2 petugas SD terjadwal')
  assert.equal(unitDaily.totals.totalHadir, 2)
  assert.equal(unitDaily.totals.compliancePct, 100)

  const unitMonthly = buildUnitGateDutyRecap({
    schedules: initialState.gateDutySchedules,
    attendances: initialState.gateDutyAttendances,
    logs: initialState.gateDutyLogs,
    leaves: initialState.leaves,
    holidays: initialState.holidays,
    staffList: initialState.staff,
    unitId: 'sd',
    periodType: 'monthly',
    month: '2026-12',
    nowDate: new Date('2026-12-10T08:00:00+07:00'),
  })
  assert.ok(unitMonthly.staffSummaryRows.length >= 6, 'Seluruh guru terjadwal SD muncul di rekap bulanan')
  assert.ok(unitMonthly.dailyRows.length > 6, 'Rincian harian bulanan mencakup seluruh tanggal jadwal')

  const unitRange = buildUnitGateDutyRecap({
    schedules: initialState.gateDutySchedules,
    attendances: initialState.gateDutyAttendances,
    logs: initialState.gateDutyLogs,
    leaves: initialState.leaves,
    holidays: initialState.holidays,
    staffList: initialState.staff,
    unitId: 'sd',
    periodType: 'range',
    startDate: '2026-12-07',
    endDate: '2026-12-12',
    nowDate: new Date('2026-12-14T08:00:00+07:00'),
  })
  assert.equal(unitRange.period.startDate, '2026-12-07')
  assert.equal(unitRange.period.endDate, '2026-12-12')
  assert.equal(unitRange.dailyRows.length, 7, 'Rentang Sen-Sab memiliki 7 slot jadwal piket SD')

  // Uji ekspor PDF (Pribadi & Unit Harian + Bulanan) di lingkungan Node (stub save via global URL/Blob aman)
  const bustanul = initialState.staff.find((s) => s.id === 2)
  const personalMonthly = buildPersonalGateDutyRecap({
    schedules: initialState.gateDutySchedules,
    attendances: initialState.gateDutyAttendances,
    logs: initialState.gateDutyLogs,
    leaves: initialState.leaves,
    holidays: initialState.holidays,
    staff: bustanul,
    periodType: 'monthly',
    month: '2026-12',
    nowDate: new Date('2026-12-14T08:00:00+07:00'),
  })
  exportPersonalGateDutyPdf({
    recap: personalMonthly,
    staff: bustanul,
    unitObj: initialState.units.find((u) => u.id === 'sd'),
    settings: initialState.settings,
  })
  exportUnitGateDutyPdf({
    recap: unitDaily,
    meta: {
      unitId: 'sd',
      unitObj: initialState.units.find((u) => u.id === 'sd'),
      settings: initialState.settings,
      vicePrincipalName: 'Ahmad Wakil, S.Pd',
    },
  })
  exportUnitGateDutyPdf({
    recap: unitMonthly,
    meta: {
      unitId: 'sd',
      unitObj: initialState.units.find((u) => u.id === 'sd'),
      settings: initialState.settings,
      vicePrincipalName: 'Ahmad Wakil, S.Pd',
    },
  })
})

console.log('\n' + '='.repeat(85))
console.log(`HASIL AKHIR: ${passed} LULUS, ${failed} GAGAL`)
console.log('='.repeat(85))
