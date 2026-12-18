import assert from 'node:assert/strict'
import { createTestServer } from './_test-server.mjs'

const server = await createTestServer()

const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const journalSvc = await server.ssrLoadModule('/src/services/journalService.js')
const recapSvc = await server.ssrLoadModule('/src/services/studentAttendanceRecapService.js')

const {
  simPresReducer,
  initialState,
  ALL_UNITS,
  ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT,
  ROLE_GURU_PEGAWAI,
  ROLE_KEPALA_SEKOLAH,
  hasPermission,
  selectScopedClasses,
  selectScopedSubjects,
  selectScopedSchedules,
  selectScopedStudents,
  selectScopedStudentAttendances,
  selectScopedTeachingJournals,
  selectScopedHomeroomJournals,
  selectPeriodJournalCompliance,
  selectUnfilledSchedulesForRange,
} = store

const {
  JOURNAL_PERIOD_OPTIONS,
  resolveJournalPeriodRange,
  enrichJournalWithLiveAttendance,
  buildSchoolJournalExcelSheets,
  buildSchoolComplianceWordHtml,
} = journalSvc

await server.close()

console.log('UJI ISOLASI MULTI-UNIT, PENGELOLAAN UNIT & FILTER JURNAL MENDETAIL (5+1 PERIODE)')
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

await test('1. Isolasi Read Antar-Unit (TK, SD, SMP, SMA) vs Superadmin Filter Unit', () => {
  const unitIds = ['tk', 'sd', 'smp', 'sma']
  unitIds.forEach((uid) => {
    const kepsekState = {
      ...initialState,
      currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: uid, name: `Kepsek ${uid}` },
      selectedUnitId: ALL_UNITS, // Meski mencoba all, selector harus mengunci ke uid!
    }
    const adminState = {
      ...initialState,
      currentUser: { role: ROLE_ADMIN_UNIT, unitId: uid, name: `Admin ${uid}` },
      selectedUnitId: 'sd', // Tidak boleh melihat SD jika uid bukan sd
    }

    for (const st of [kepsekState, adminState]) {
      const classes = selectScopedClasses(st)
      const subjects = selectScopedSubjects(st)
      const schedules = selectScopedSchedules(st)
      const students = selectScopedStudents(st)
      const attendances = selectScopedStudentAttendances(st)
      const tJournals = selectScopedTeachingJournals(st)
      const hJournals = selectScopedHomeroomJournals(st)

      assert.ok(classes.length >= 1, `Unit ${uid} harus memiliki kelasnya sendiri`)
      assert.ok(classes.every((c) => c.unitId === uid), `Kelas unit ${uid} tidak boleh bocor unit lain`)
      assert.ok(subjects.every((s) => s.unitId === uid), `Mapel unit ${uid} tidak boleh bocor unit lain`)
      assert.ok(schedules.every((sc) => sc.unitId === uid), `Jadwal unit ${uid} tidak boleh bocor unit lain`)
      assert.ok(students.every((std) => std.unitId === uid), `Siswa unit ${uid} tidak boleh bocor unit lain`)
      assert.ok(attendances.every((a) => a.unitId === uid), `Presensi unit ${uid} tidak boleh bocor unit lain`)
      assert.ok(tJournals.every((j) => j.unitId === uid), `Jurnal Mapel unit ${uid} tidak boleh bocor unit lain`)
      assert.ok(hJournals.every((h) => h.unitId === uid), `Jurnal Wali unit ${uid} tidak boleh bocor unit lain`)
    }
  })

  // Superadmin dapat melihat semua unit maupun memfilter per unit
  const superAll = { ...initialState, currentUser: { role: ROLE_SUPERADMIN }, selectedUnitId: ALL_UNITS }
  const allClasses = selectScopedClasses(superAll)
  assert.ok(new Set(allClasses.map((c) => c.unitId)).size === 4, 'Superadmin Semua Unit melihat 4 unit (tk, sd, smp, sma)')

  const superSmp = simPresReducer(superAll, { type: 'SET_SELECTED_UNIT', payload: 'smp' })
  assert.ok(selectScopedClasses(superSmp).every((c) => c.unitId === 'smp'), 'Superadmin filter SMP hanya melihat SMP')
})

await test('2. Isolasi Mutasi Reducer: Unit Tidak Bisa Menambah/Ubah/Hapus Data Unit Lain', () => {
  const adminSd = {
    ...initialState,
    currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd', name: 'Admin SD' },
  }

  // Coba tambah kelas ke SMP sebagai Admin SD -> harus ditolak!
  const afterCrossAdd = simPresReducer(adminSd, {
    type: 'ADD_CLASS',
    payload: { id: 'cls-illegal-smp', unitId: 'smp', name: 'Kelas Ilegal', gradeLevel: '8' },
  })
  assert.equal(afterCrossAdd.classes.some((c) => c.id === 'cls-illegal-smp'), false, 'Admin SD ditolak membuat kelas di unit SMP')

  // Coba ubah kelas SMP (cls-smp-7a) sebagai Kepala Sekolah SD -> harus ditolak!
  const kepsekSd = { ...initialState, currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', name: 'Kepsek SD' } }
  const afterCrossUpdate = simPresReducer(kepsekSd, {
    type: 'UPDATE_CLASS',
    payload: { id: 'cls-smp-7a', name: 'Dibajak SD' },
  })
  assert.notEqual(afterCrossUpdate.classes.find((c) => c.id === 'cls-smp-7a').name, 'Dibajak SD', 'Kepsek SD ditolak mengubah kelas SMP')

  // Coba hapus siswa SMP (std-smp-01) sebagai Admin SD -> harus ditolak!
  const afterCrossDelete = simPresReducer(adminSd, {
    type: 'DELETE_STUDENT',
    payload: 'std-smp-01',
  })
  assert.equal(afterCrossDelete.students.some((s) => s.id === 'std-smp-01'), true, 'Admin SD ditolak menghapus siswa SMP')

  // Coba ganti selectedUnitId sebagai Admin Unit -> harus diabaikan!
  const afterSwitch = simPresReducer(adminSd, { type: 'SET_SELECTED_UNIT', payload: 'smp' })
  assert.equal(afterSwitch.selectedUnitId, initialState.selectedUnitId)
})

await test('3. Hak Kelola Penuh Kepala Sekolah & Admin Unit di Unitnya (Kelas, Mapel, Jadwal, Siswa, Presensi)', () => {
  assert.equal(hasPermission(initialState, ROLE_KEPALA_SEKOLAH, 'kesiswaanSiswa', 'add'), true)
  assert.equal(hasPermission(initialState, ROLE_KEPALA_SEKOLAH, 'kesiswaanSiswa', 'edit'), true)
  assert.equal(hasPermission(initialState, ROLE_KEPALA_SEKOLAH, 'kesiswaanSiswa', 'delete'), true)
  assert.equal(hasPermission(initialState, ROLE_KEPALA_SEKOLAH, 'kesiswaanKehadiran', 'edit'), true)
  assert.equal(hasPermission(initialState, ROLE_ADMIN_UNIT, 'kesiswaanKehadiran', 'edit'), true)

  let kepsekSmp = {
    ...initialState,
    currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'smp', name: 'Dra. Hj. Nurhasanah, M.Pd' },
  }
  kepsekSmp = simPresReducer(kepsekSmp, {
    type: 'ADD_STUDENT',
    payload: {
      id: 'std-smp-new-1',
      unitId: 'smp',
      classId: 'cls-smp-7a',
      nis: '2607999',
      fullName: 'Siswa Baru SMP',
      gender: 'Laki-laki',
      status: 'Aktif',
    },
  })
  assert.equal(kepsekSmp.students.some((s) => s.id === 'std-smp-new-1'), true)

  // Kepala Sekolah SMP menginput/mengoreksi kehadiran siswa SMP
  kepsekSmp = simPresReducer(kepsekSmp, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: [
      {
        id: 'satt-smp-corr-1',
        unitId: 'smp',
        studentId: 'std-smp-new-1',
        classId: 'cls-smp-7a',
        attendanceMode: 'homeroom_daily',
        attendanceDate: '2026-12-07',
        status: 'Sakit',
        notes: 'Koreksi oleh Kepala Sekolah',
      },
    ],
  })
  assert.equal(
    kepsekSmp.studentAttendances.find((a) => a.id === 'satt-smp-corr-1')?.status,
    'Sakit',
    'Kepala Sekolah dapat mengoreksi presensi siswa unitnya'
  )
})

await test('4. Engine Periode Jurnal (Harian, Mingguan, Bulanan, Sem. Ganjil, Sem. Genap, Kustom)', () => {
  assert.deepEqual(
    JOURNAL_PERIOD_OPTIONS.map((p) => p.value),
    ['daily', 'weekly', 'monthly', 'semester_ganjil', 'semester_genap', 'custom']
  )

  const daily = resolveJournalPeriodRange({ periodType: 'daily', date: '2026-12-07' })
  assert.equal(daily.startDate, '2026-12-07')
  assert.equal(daily.endDate, '2026-12-07')

  const weekly = resolveJournalPeriodRange({ periodType: 'weekly', date: '2026-12-09' })
  assert.equal(weekly.startDate, '2026-12-07')
  assert.equal(weekly.endDate, '2026-12-12')

  const ganjil = resolveJournalPeriodRange({ periodType: 'semester_ganjil', academicYear: '2026/2027' })
  assert.equal(ganjil.startDate, '2026-07-01')
  assert.equal(ganjil.endDate, '2026-12-31')

  const genap = resolveJournalPeriodRange({ periodType: 'semester_genap', academicYear: '2026/2027' })
  assert.equal(genap.startDate, '2027-01-01')
  assert.equal(genap.endDate, '2027-06-30')

  const custom = resolveJournalPeriodRange({ periodType: 'custom', dateFrom: '2026-12-01', dateTo: '2026-12-15' })
  assert.equal(custom.startDate, '2026-12-01')
  assert.equal(custom.endDate, '2026-12-15')
})

await test('5. Kepatuhan Efektif, Sesi Terlewat Lintas Periode & Filter Per Guru vs Massal', () => {
  const kepsekSd = {
    ...initialState,
    currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', name: 'Yulmaidar, S.Pd' },
  }

  // Filter massal mingguan (2026-12-07 s/d 2026-12-12)
  const weeklyComplianceAll = selectPeriodJournalCompliance(kepsekSd, {
    startDate: '2026-12-07',
    endDate: '2026-12-12',
    teacherId: 'all',
    maxDate: '2026-12-07',
  })
  assert.ok(weeklyComplianceAll.length >= 2, 'Mode massal menampilkan banyak guru unit SD')
  assert.ok(weeklyComplianceAll.every((c) => c.unitId === 'sd'), 'Kepatuhan SD tidak tercampur unit lain')

  // Filter per guru spesifik (Nasrul id=113, jadwal Senin sch-sd-2 sudah terisi pada 2026-12-07)
  const nasrulOnly = selectPeriodJournalCompliance(kepsekSd, {
    startDate: '2026-12-07',
    endDate: '2026-12-12',
    teacherId: 113,
    maxDate: '2026-12-07',
  })
  assert.equal(nasrulOnly.length, 1)
  assert.equal(nasrulOnly[0].staffId, 113)
  assert.equal(nasrulOnly[0].teachingCount, 1)
  assert.equal(nasrulOnly[0].complianceRate, 100)

  // Cek sesi belum diisi pada tanggal 2026-12-14 (Aprilia id=110 punya jadwal Senin sch-sd-1 yang belum diisi pada 2026-12-14)
  const unfilled = selectUnfilledSchedulesForRange(kepsekSd, {
    startDate: '2026-12-14',
    endDate: '2026-12-14',
    teacherId: 110,
    maxDate: '2026-12-14',
  })
  assert.ok(unfilled.some((u) => u.id === 'sch-sd-1' && u.missingDate === '2026-12-14'))
})

await test('6. Supervisi Massal Kepala Sekolah (BULK_SAVE_JOURNAL_SUPERVISION_NOTE) & Isolasi Unit', () => {
  const kepsekSd = {
    ...initialState,
    currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', name: 'Yulmaidar, S.Pd' },
  }
  const sdTeachingIds = kepsekSd.teachingJournals.filter((j) => j.unitId === 'sd').slice(0, 2).map((j) => j.id)
  const sdHomeroomIds = kepsekSd.homeroomJournals.filter((h) => h.unitId === 'sd').slice(0, 1).map((h) => h.id)
  assert.equal(sdTeachingIds.length, 2)
  assert.equal(sdHomeroomIds.length, 1)

  // Kepsek SD mengirim catatan pembinaan massal yang berisi jurnal SD dan mencoba menyelipkan jurnal SMP
  const afterBulk = simPresReducer(kepsekSd, {
    type: 'BULK_SAVE_JOURNAL_SUPERVISION_NOTE',
    payload: {
      teachingIds: [...sdTeachingIds, 'tj-seed-smp-1'],
      homeroomIds: sdHomeroomIds,
      supervisionNote: 'Pembinaan Massal: Pertahankan kedisiplinan jurnal & tindak lanjut siswa.',
      actorName: 'Yulmaidar, S.Pd',
    },
  })

  sdTeachingIds.forEach((tid) => {
    assert.equal(
      afterBulk.teachingJournals.find((j) => j.id === tid).supervisionNote,
      'Pembinaan Massal: Pertahankan kedisiplinan jurnal & tindak lanjut siswa.'
    )
  })
  assert.equal(
    afterBulk.homeroomJournals.find((h) => h.id === sdHomeroomIds[0]).supervisionNote,
    'Pembinaan Massal: Pertahankan kedisiplinan jurnal & tindak lanjut siswa.'
  )
  // Jurnal SMP tidak boleh tersentuh oleh Kepsek SD!
  assert.equal(
    afterBulk.teachingJournals.find((j) => j.id === 'tj-seed-smp-1').supervisionNote,
    '',
    'Supervisi massal Kepsek SD tidak boleh mengubah jurnal unit SMP'
  )
})

await test('7. Rekonsiliasi Live Kehadiran Siswa pada Jurnal & Ekspor Mendetail', () => {
  const studentMap = new Map(initialState.students.map((s) => [s.id, s]))
  const hj = initialState.homeroomJournals.find(
    (h) => h.unitId === 'sd' && h.classId === 'cls-sd-6a' && h.journalDate === '2026-12-07'
  )
  assert.ok(hj, 'Jurnal wali kelas 6A tanggal 2026-12-07 tersedia')
  const live = enrichJournalWithLiveAttendance(hj, {
    kind: 'homeroom',
    studentAttendances: initialState.studentAttendances,
    studentMap,
  })
  assert.equal(live.summary.hadir, 2)
  assert.equal(live.summary.sakit, 1)
  assert.equal(live.absentStudents.length, 1)
  assert.equal(live.absentStudents[0].name, 'Zaidan Hakim Pratama')
  assert.equal(live.absentStudents[0].status, 'Sakit')

  const sheets = buildSchoolJournalExcelSheets({
    teachingJournals: initialState.teachingJournals.filter((j) => j.unitId === 'sd'),
    homeroomJournals: initialState.homeroomJournals.filter((h) => h.unitId === 'sd'),
    complianceRows: [{ unitId: 'sd', niy: '021718010', name: 'Aprilia Sri Wayhuni, S.Pd', weeklySchedules: 2, expectedTeachingSessions: 2, teachingCount: 1, substituteCount: 0, homeroomCount: 1, missingTeachingSessions: 1, totalJournals: 2, complianceRate: 50, supervisedCount: 1 }],
    unfilledSchedules: [{ unitId: 'sd', missingDate: '2026-12-14', dayName: 'Senin', startTime: '07:30', endTime: '09:00', teacherName: 'Aprilia Sri Wayhuni, S.Pd', classId: 'cls-sd-6a', subjectId: 'sub-sd-mtk' }],
    studentAttendances: initialState.studentAttendances,
    studentMap,
    detailMode: 'detailed',
  })
  assert.equal(sheets.length, 4, 'Excel mendetail mencakup Rekap Kepatuhan, Jurnal Mapel, Jurnal Wali Kelas, & Jadwal Belum Diisi')
  assert.ok(sheets[1].columns.includes('Kegiatan & Metode'))
  assert.ok(sheets[1].columns.includes('Siswa Tidak Hadir'))

  const wordHtml = buildSchoolComplianceWordHtml({
    unitLabel: 'SDIT Attin Sumbar',
    unitId: 'sd',
    periodLabel: 'Semester Ganjil TA 2026/2027',
    detailMode: 'detailed',
    complianceRows: [{ unitId: 'sd', niy: '021718010', name: 'Aprilia Sri Wayhuni, S.Pd', weeklySchedules: 2, expectedTeachingSessions: 2, teachingCount: 1, homeroomCount: 1, missingTeachingSessions: 1, totalJournals: 2, complianceRate: 50 }],
    teachingJournals: initialState.teachingJournals.filter((j) => j.unitId === 'sd'),
    homeroomJournals: initialState.homeroomJournals.filter((h) => h.unitId === 'sd'),
    studentAttendances: initialState.studentAttendances,
    studentMap,
  })
  assert.ok(wordHtml.includes('Semester Ganjil TA 2026/2027'))
  assert.ok(wordHtml.includes('Mode Mendetail'))
  assert.ok(wordHtml.includes('Zaidan Hakim Pratama'))
})

await test('8. Input / Koreksi Presensi Unit: Harian, Mapel Jadwal, Mapel Non-Jadwal & Koreksi Ulang', () => {
  const adminSd = {
    ...initialState,
    currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd', name: 'Admin Unit SD' },
  }
  const sdClass = adminSd.classes.find((c) => c.unitId === 'sd')
  assert.ok(sdClass, 'Kelas unit SD tersedia')
  const sdStudents = adminSd.students.filter((s) => s.classId === sdClass.id && s.status === 'Aktif')
  assert.ok(sdStudents.length >= 2, 'Siswa aktif SD tersedia untuk input massal')

  const testDate = '2026-12-08'
  const dailyRecords = sdStudents.map((std, i) => ({
    id: `test-satt-daily-${std.id}`,
    unitId: 'sd',
    studentId: std.id,
    classId: sdClass.id,
    attendanceMode: 'homeroom_daily',
    scheduleId: null,
    subjectId: null,
    attendanceDate: testDate,
    status: i === 0 ? 'Izin' : 'Hadir',
    notes: i === 0 ? 'Izin keluarga' : '',
    recordedByName: 'Admin Unit SD',
  }))

  let nextState = simPresReducer(adminSd, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: dailyRecords,
  })

  // Koreksi status siswa pertama dari Izin -> Alpa pada tanggal yang sama (tidak boleh menduplikasi baris)
  const correctedDaily = [
    {
      ...dailyRecords[0],
      status: 'Alpa',
      notes: 'Koreksi tanpa keterangan',
    },
  ]
  nextState = simPresReducer(nextState, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: correctedDaily,
  })
  const matchingDaily = nextState.studentAttendances.filter(
    (a) => a.studentId === sdStudents[0].id && a.attendanceDate === testDate && a.attendanceMode === 'homeroom_daily',
  )
  assert.equal(matchingDaily.length, 1, 'Koreksi presensi harian tidak boleh menggandakan record')
  assert.equal(matchingDaily[0].status, 'Alpa')
  assert.equal(matchingDaily[0].notes, 'Koreksi tanpa keterangan')

  // Simpan 2 mata pelajaran berbeda tanpa scheduleId pada tanggal yang sama (fallback non-jadwal)
  const sdSubjects = nextState.subjects.filter((s) => s.unitId === 'sd')
  assert.ok(sdSubjects.length >= 2, 'Minimal 2 mapel tersedia di unit SD')
  nextState = simPresReducer(nextState, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: [
      {
        id: 'test-satt-sub-a',
        unitId: 'sd',
        studentId: sdStudents[0].id,
        classId: sdClass.id,
        attendanceMode: 'subject',
        scheduleId: null,
        subjectId: sdSubjects[0].id,
        attendanceDate: testDate,
        status: 'Sakit',
        notes: 'Mapel 1',
      },
      {
        id: 'test-satt-sub-b',
        unitId: 'sd',
        studentId: sdStudents[0].id,
        classId: sdClass.id,
        attendanceMode: 'subject',
        scheduleId: null,
        subjectId: sdSubjects[1].id,
        attendanceDate: testDate,
        status: 'Hadir',
        notes: 'Mapel 2',
      },
    ],
  })
  const matchingSubjectNoSched = nextState.studentAttendances.filter(
    (a) => a.studentId === sdStudents[0].id && a.attendanceDate === testDate && a.attendanceMode === 'subject' && !a.scheduleId,
  )
  assert.equal(matchingSubjectNoSched.length, 2, 'Dua mapel berbeda tanpa jadwal tidak boleh saling menimpa')

  // Pastikan recap mencerminkan koreksi
  const recap = recapSvc.buildStudentAttendanceRecap({
    students: nextState.students,
    attendances: nextState.studentAttendances,
    classId: sdClass.id,
    mode: 'homeroom_daily',
    periodType: 'daily',
    startDate: testDate,
    endDate: testDate,
  })
  const correctedRow = recap.rows.find((r) => r.studentId === sdStudents[0].id)
  assert.ok(correctedRow)
  assert.equal(correctedRow.alpa, 1)
  assert.equal(correctedRow.izin, 0)
})

console.log('='.repeat(80))
console.log(`Ringkasan Uji Multi-Unit, Jurnal & Presensi Siswa: ${passed} LULUS, ${failed} GAGAL`)
