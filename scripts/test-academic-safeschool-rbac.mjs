import assert from 'node:assert/strict'
import { createTestServer } from './_test-server.mjs'

const server = await createTestServer()

const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const safeSvc = await server.ssrLoadModule('/src/services/safeSchoolService.js')
const modSvc = await server.ssrLoadModule('/src/services/schoolModulesService.js')

const {
  simPresReducer,
  initialState,
  ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT,
  ROLE_GURU_PEGAWAI,
  ROLE_KEPALA_SEKOLAH,
  ROLE_PETUGAS_PRESENSI,
  canAccessPath,
  hasPermission,
  selectTeacherHomeroomClasses,
  selectTeacherSchedules,
  selectTeacherAssignedClasses,
  selectTeacherStudents,
  selectIsStaffOnGateDutyToday,
  selectAuthorizedSafeSchoolReports,
  selectSafeSchoolSettings,
} = store

const {
  submitPublicSafeSchoolReport,
  checkPublicSafeSchoolStatus,
  validateSafeSchoolPayload,
} = safeSvc

await server.close()

console.log('UJI LINTAS-ROLE MODUL AKADEMIK, KESISWAAN, PIKET GERBANG & SEKOLAH AMAN')
console.log('='.repeat(80))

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

await test('RBAC 3 Lapis: Admin Unit dan Guru/Pegawai DIBLOKIR TOTAL dari Sekolah Aman', () => {
  // Route Guard & Permission Matrix
  assert.equal(canAccessPath(initialState, ROLE_SUPERADMIN, '/kesiswaan/sekolah-aman'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/kesiswaan/sekolah-aman'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/mobile/sekolah-aman'), true)

  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/kesiswaan/sekolah-aman'), false)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/mobile/sekolah-aman'), false)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/kesiswaan/sekolah-aman'), false)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/mobile/sekolah-aman'), false)
  assert.equal(canAccessPath(initialState, ROLE_PETUGAS_PRESENSI, '/kesiswaan/sekolah-aman'), false)

  assert.equal(hasPermission(initialState, ROLE_ADMIN_UNIT, 'sekolahAman', 'view'), false)
  assert.equal(hasPermission(initialState, ROLE_GURU_PEGAWAI, 'sekolahAman', 'view'), false)

  // Store Selector Isolation
  const stateAdmin = { ...initialState, currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd' } }
  const stateGuru = { ...initialState, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 2 } }
  const stateKepsekSD = { ...initialState, currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd' } }
  const stateSuper = { ...initialState, currentUser: { role: ROLE_SUPERADMIN }, selectedUnitId: 'all' }

  assert.equal(selectAuthorizedSafeSchoolReports(stateAdmin).length, 0)
  assert.equal(selectSafeSchoolSettings(stateAdmin), null)
  assert.equal(selectAuthorizedSafeSchoolReports(stateGuru).length, 0)
  assert.equal(selectSafeSchoolSettings(stateGuru), null)

  const kepsekReports = selectAuthorizedSafeSchoolReports(stateKepsekSD)
  assert.ok(kepsekReports.length >= 1, 'Kepala Sekolah SD melihat laporan unit SD')
  assert.ok(kepsekReports.every((r) => !r.unitId || r.unitId === 'sd'), 'Kepala Sekolah SD tidak melihat laporan SMP')

  const superReports = selectAuthorizedSafeSchoolReports(stateSuper)
  assert.ok(superReports.length >= kepsekReports.length, 'Superadmin melihat seluruh unit')
})

await test('RBAC Akademik, Kesiswaan & Piket Gerbang sesuai matriks akses', () => {
  // Admin Unit tidak lagi memiliki akses ke Akademik, Kesiswaan, & Piket Gerbang
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/akademik/kelas'), false)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/akademik/mata-pelajaran'), false)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/akademik/jadwal-pelajaran'), false)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/kesiswaan/data-siswa'), false)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/kesiswaan/kehadiran-siswa'), false)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/piket-gerbang'), false)

  // Kepala Sekolah tetap memiliki akses penuh modul unit
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/akademik/kelas'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/akademik/mata-pelajaran'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/akademik/jadwal-pelajaran'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/kesiswaan/data-siswa'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/kesiswaan/kehadiran-siswa'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/piket-gerbang'), true)

  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/mobile/akademik'), true)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/mobile/kehadiran-siswa'), true)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/mobile/piket-gerbang'), true)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/akademik/kelas'), false)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/kesiswaan/data-siswa'), false)
})

await test('Sinkronisasi Akademik ke Guru & Deteksi Peran Ganda (Wali Kelas + Guru Mapel)', () => {
  // Aprilia Sri Wayhuni (id: 110, NIY: 021718010) adalah Wali Kelas 6A sekaligus Guru Mapel Matematika
  const stateAprilia = {
    ...initialState,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 110, niy: '021718010' },
  }
  const homerooms = selectTeacherHomeroomClasses(stateAprilia)
  const schedules = selectTeacherSchedules(stateAprilia)
  const assignedClasses = selectTeacherAssignedClasses(stateAprilia)
  const myStudents = selectTeacherStudents(stateAprilia)

  assert.ok(homerooms.some((c) => c.id === 'cls-sd-6a'), 'Aprilia terdeteksi sebagai Wali Kelas 6A')
  assert.ok(schedules.length >= 2, 'Aprilia memiliki jadwal mengajar tersinkron')
  assert.ok(assignedClasses.length >= 2, 'Aprilia mengampu 6A & 3A')
  assert.ok(myStudents.length >= 4, 'Aprilia hanya melihat siswa di kelas ampuhannya')

  // Nasrul (id: 113, NIY: 021718013) hanya Guru Mapel PAI (bukan Wali Kelas)
  const stateNasrul = {
    ...initialState,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 113, niy: '021718013' },
  }
  assert.equal(selectTeacherHomeroomClasses(stateNasrul).length, 0, 'Nasrul bukan Wali Kelas')
  assert.ok(selectTeacherSchedules(stateNasrul).length >= 1, 'Nasrul punya jadwal mapel')
})

await test('CRUD Kelas, Jadwal, Siswa, Kehadiran Siswa & Piket Gerbang di Store', () => {
  let state = { ...initialState, currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd', name: 'Admin SD' } }

  state = simPresReducer(state, {
    type: 'ADD_CLASS',
    payload: {
      id: 'cls-test-2a',
      unitId: 'sd',
      name: '2B Al-Ikhlas',
      gradeLevel: '2',
      academicYear: '2026/2027',
      homeroomTeacherId: 106,
      homeroomTeacherNiy: '021720006',
      homeroomTeacherName: 'Yesi Dania, S.Pd',
      isActive: true,
    },
  })
  assert.ok(state.classes.some((c) => c.id === 'cls-test-2a'))

  // Yesi Dania otomatis tersinkron menjadi Wali Kelas 2B
  const stateYesi = { ...state, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 106, niy: '021720006' } }
  assert.ok(selectTeacherHomeroomClasses(stateYesi).some((c) => c.id === 'cls-test-2a'))

  state = simPresReducer(state, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: [
      {
        id: 'satt-test-1',
        unitId: 'sd',
        studentId: 'std-sd-01',
        classId: 'cls-sd-6a',
        attendanceMode: 'subject',
        scheduleId: 'sch-sd-1',
        subjectId: 'sub-sd-mtk',
        attendanceDate: '2026-12-07',
        status: 'Izin',
        notes: 'Lomba MTQ',
        recordedByStaffId: 110,
        recordedByName: 'Aprilia Sri Wayhuni, S.Pd',
      },
    ],
  })
  assert.ok(state.studentAttendances.some((a) => a.id === 'satt-test-1' && a.status === 'Izin'))

  state = simPresReducer(state, {
    type: 'ADD_GATE_DUTY_LOG',
    payload: {
      id: 'gdl-test-1',
      unitId: 'sd',
      logDate: '2026-12-07',
      logType: 'Siswa Terlambat',
      studentId: 'std-sd-01',
      studentName: 'Muhammad Farhan Al-Aziz',
      classId: 'cls-sd-6a',
      className: '6A Al-Fatih',
      lateMinutes: 15,
      reason: 'Hujan deras',
      recordedByStaffId: 110,
      recordedByName: 'Aprilia Sri Wayhuni, S.Pd',
    },
  })
  assert.ok(state.gateDutyLogs.some((g) => g.id === 'gdl-test-1'))
  assert.equal(selectIsStaffOnGateDutyToday({ ...state, currentUser: { role: ROLE_GURU_PEGAWAI, staffId: 110, niy: '021718010' } }), true)

  // Kepala Sekolah / Admin menugaskan guru piket > 3 kali dalam seminggu (5 hari/minggu)
  const bulkItems = [1, 2, 3, 4, 5].map((day) => ({
    id: `gds-bulk-nasrul-${day}`,
    unitId: 'sd',
    staffId: 113,
    staffNiy: '021718013',
    staffName: 'Nasrul, S.Pd.I.Gr',
    dayOfWeek: day,
    dayName: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][day],
    shiftName: 'Pagi',
    startTime: '06:30',
    endTime: '07:15',
    isActive: true,
    notes: 'Piket 5x seminggu',
  }))

  // Guru dilarang mengisi jadwal piket sendiri
  const guruAttempt = simPresReducer(
    { ...state, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 113 } },
    { type: 'BULK_ADD_GATE_DUTY_SCHEDULES', payload: bulkItems }
  )
  assert.equal(
    guruAttempt.gateDutySchedules.filter((g) => g.staffId === 113).length,
    state.gateDutySchedules.filter((g) => g.staffId === 113).length,
    'Guru tidak boleh mengatur jadwal piket gerbang'
  )

  // Kepala Sekolah berhasil menugaskan guru piket 5 hari dalam seminggu (> 3x)
  const kepsekAssigned = simPresReducer(
    { ...state, currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', name: 'Yulmaidar, S.Pd' } },
    { type: 'BULK_ADD_GATE_DUTY_SCHEDULES', payload: bulkItems }
  )
  const nasrulCount = kepsekAssigned.gateDutySchedules.filter((g) => g.staffId === 113).length
  assert.ok(nasrulCount >= 5, `Guru bisa dijadwalkan piket > 3x/minggu (tercatat ${nasrulCount}x/minggu)`)
})

await test('Portal Publik Sekolah Aman: Validasi, Kirim Anonim, Tindak Lanjut & Cek Status Tanpa Kebocoran Data', async () => {
  // Validasi menolak kronologi pendek atau non-anonim tanpa identitas
  const badErr = validateSafeSchoolPayload({
    reporterRole: 'Siswa',
    involvementType: 'Terjadi pada saya',
    category: 'Perundungan (Bullying)',
    incidentDate: '2026-12-07',
    location: 'Kantin',
    incidentTimePeriod: 'Siang',
    chronology: 'Pendek',
    isAnonymous: true,
  })
  assert.ok(badErr, 'Kronologi < 10 karakter ditolak')

  const nonAnonErr = validateSafeSchoolPayload({
    reporterRole: 'Orang Tua/Wali',
    involvementType: 'Saya melihat/mendengar',
    category: 'Kekerasan Fisik',
    incidentDate: '2026-12-07',
    location: 'Lapangan',
    incidentTimePeriod: 'Pagi',
    chronology: 'Terjadi dorong-mendorong di lapangan saat jam istirahat.',
    isAnonymous: false,
    reporterName: '',
    reporterPhone: '',
  })
  assert.ok(nonAnonErr, 'Non-anonim tanpa nama & HP wajib ditolak')

  // Kirim laporan anonim + mendesak
  const submitted = await submitPublicSafeSchoolReport({
    unitId: 'sd',
    reporterRole: 'Siswa',
    involvementType: 'Terjadi pada saya',
    category: 'Perundungan (Bullying)',
    incidentDate: '2026-12-07',
    location: 'Kantin',
    incidentTimePeriod: 'Siang',
    locationDetail: 'Dekat meja belakang',
    chronology: 'Saya didorong dan dimintai uang jajan secara paksa saat istirahat.',
    isAnonymous: true,
    reporterName: 'Seharusnya Terhapus',
    isUrgent: true,
  })

  assert.ok(submitted.ticketCode.startsWith('SA-'), 'Kode tiket mengikuti format SA-YYYY-XXXX')
  assert.equal(submitted.reportRecord.isAnonymous, true)
  assert.equal(submitted.reportRecord.reporterName, null, 'Identitas pelapor anonim wajib NULL')
  assert.equal(submitted.reportRecord.isUrgent, true)

  // Masukkan ke store & uji bahwa Admin Unit tidak bisa update, sedangkan Kepala Sekolah bisa tindak lanjut
  let state = simPresReducer(initialState, {
    type: 'ADD_SAFE_SCHOOL_REPORT_PUBLIC',
    payload: submitted.reportRecord,
  })

  // Admin Unit mencoba UPDATE_SAFE_SCHOOL_REPORT -> harus diabaikan reducer!
  const stateAdminAttempt = simPresReducer(
    { ...state, currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd', name: 'Admin Nakal' } },
    {
      type: 'UPDATE_SAFE_SCHOOL_REPORT',
      payload: { id: submitted.id, status: 'Selesai', internalNote: 'Hack', publicNote: 'Hack' },
    }
  )
  assert.equal(
    stateAdminAttempt.safeSchoolReports.find((r) => r.id === submitted.id).status,
    'Masuk',
    'Admin Unit dilarang keras mengubah status laporan Sekolah Aman'
  )

  // Kepala Sekolah SD menindaklanjuti laporan
  state = simPresReducer(
    { ...state, currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', name: 'Drs. H. Ahmad Fauzi, M.Pd' } },
    {
      type: 'UPDATE_SAFE_SCHOOL_REPORT',
      payload: {
        id: submitted.id,
        status: 'Ditangani',
        internalNote: 'RAHASIA: Sudah memanggil siswa X dan wali kelas.',
        publicNote: 'Laporan sedang ditangani oleh tim Kepala Sekolah.',
      },
    }
  )
  const updated = state.safeSchoolReports.find((r) => r.id === submitted.id)
  assert.equal(updated.status, 'Ditangani')
  assert.equal(updated.internalNotes, 'RAHASIA: Sudah memanggil siswa X dan wali kelas.')

  // Cek Status Publik pada tiket seed SA-2026-8421 memastikan tidak ada kebocoran field sensitif
  const statusCheck = await checkPublicSafeSchoolStatus('SA-2026-8421')
  assert.equal(statusCheck.found, true)
  assert.equal(statusCheck.ticketCode, 'SA-2026-8421')
  assert.equal('internalNotes' in statusCheck, false, 'Cek status publik TIDAK boleh mengandung internalNotes')
  assert.equal('reporterName' in statusCheck, false, 'Cek status publik TIDAK boleh mengandung reporterName')
  assert.equal('chronology' in statusCheck, false, 'Cek status publik TIDAK boleh mengandung chronology')
  assert.ok(Array.isArray(statusCheck.timeline) && statusCheck.timeline.length >= 1)
})

await test('Sinkronisasi UUID Deterministik, Cascade Hapus, Deduplikasi Bulk & Hidrasi Remote', async () => {
  // 1. Seed ID dikonversi ke UUID deterministik & kembali identik via fromStableUuid
  const uCls = modSvc.toStableUuid('cls-sd-6a')
  assert.equal(modSvc.isUuid(uCls), true)
  assert.equal(modSvc.toStableUuid('cls-sd-6a'), uCls)
  assert.equal(modSvc.fromStableUuid(uCls), 'cls-sd-6a')

  const freshId = modSvc.newRecordId('cls')
  assert.equal(modSvc.isUuid(freshId), true)
  assert.equal(modSvc.toStableUuid(freshId), freshId.toLowerCase())
  assert.equal(modSvc.fromStableUuid(freshId), freshId.toLowerCase())

  // 2. Bulk Add Students menduplikasi NIS secara aman tanpa double entry
  let st = simPresReducer(initialState, {
    type: 'BULK_ADD_STUDENTS',
    payload: [
      { id: modSvc.newRecordId('std'), unitId: 'sd', classId: 'cls-sd-6a', nis: '2106001', fullName: 'Duplikat Seed', gender: 'Laki-laki', status: 'Aktif' },
      { id: modSvc.newRecordId('std'), unitId: 'sd', classId: 'cls-sd-6a', nis: '2699002', fullName: 'Siswa Baru A', gender: 'Perempuan', status: 'Aktif' },
      { id: modSvc.newRecordId('std'), unitId: 'sd', classId: 'cls-sd-6a', nis: '2699002', fullName: 'Duplikat Batch', gender: 'Perempuan', status: 'Aktif' },
    ],
  })
  assert.equal(st.students.filter((s) => s.nis === '2699002').length, 1)
  assert.equal(st.students.filter((s) => s.unitId === 'sd' && s.nis === '2106001').length, 1)

  // 3. DELETE_CLASS membersihkan jadwal terkait dan melepas classId siswa terkait
  st = simPresReducer(st, { type: 'DELETE_CLASS', payload: 'cls-sd-6a' })
  assert.equal(st.classes.some((c) => c.id === 'cls-sd-6a'), false)
  assert.equal(st.classSchedules.some((sch) => sch.classId === 'cls-sd-6a'), false, 'Jadwal kelas terhapus ikut dibersihkan')
  const siswa2699002 = st.students.find((s) => s.nis === '2699002')
  assert.equal(siswa2699002.classId, '', 'Siswa kelas terhapus dilepas dari kelas')

  // 4. DELETE_SUBJECT membersihkan jadwal terkait & DELETE_STUDENT membersihkan presensi siswa
  st = simPresReducer(st, { type: 'DELETE_SUBJECT', payload: 'sub-sd-thf' })
  assert.equal(st.classSchedules.some((sch) => sch.subjectId === 'sub-sd-thf'), false)
  st = simPresReducer(st, { type: 'DELETE_STUDENT', payload: 'std-sd-01' })
  assert.equal(st.studentAttendances.some((a) => a.studentId === 'std-sd-01'), false)

  // 5. UPDATE & DELETE Gate Duty Schedule + DELETE Gate Duty Log
  st = { ...st, currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd', name: 'Admin SD' } }
  const firstGds = st.gateDutySchedules[0]
  st = simPresReducer(st, { type: 'UPDATE_GATE_DUTY_SCHEDULE', payload: { id: firstGds.id, shiftName: 'Siang/Pulang' } })
  assert.equal(st.gateDutySchedules.find((g) => g.id === firstGds.id).shiftName, 'Siang/Pulang')
  st = simPresReducer(st, { type: 'DELETE_GATE_DUTY_SCHEDULE', payload: firstGds.id })
  assert.equal(st.gateDutySchedules.some((g) => g.id === firstGds.id), false)
  const firstLog = st.gateDutyLogs[0]
  st = simPresReducer(st, { type: 'DELETE_GATE_DUTY_LOG', payload: firstLog.id })
  assert.equal(st.gateDutyLogs.some((l) => l.id === firstLog.id), false)

  // 6. HYDRATE_SCHOOL_MODULES_REMOTE memperbarui state dari remote tanpa memutus key yang ok:false
  const hydrated = simPresReducer(initialState, {
    type: 'HYDRATE_SCHOOL_MODULES_REMOTE',
    payload: {
      classes: { ok: true, rows: [{ id: 'cls-remote-1', unitId: 'sd', name: '4A Remote', gradeLevel: '4' }] },
      subjects: { ok: false, rows: [] },
    },
  })
  assert.equal(hydrated.classes.length, 1)
  assert.equal(hydrated.classes[0].id, 'cls-remote-1')
  assert.equal(hydrated.subjects.length, initialState.subjects.length, 'Entitas ok:false tidak ditimpa')
})

console.log('\n' + '='.repeat(80))
console.log(`HASIL AKHIR: ${passed} LULUS, ${failed} GAGAL`)
console.log('='.repeat(80))
