import assert from 'node:assert/strict'
import { createTestServer } from './_test-server.mjs'

const server = await createTestServer()

const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const recapSvc = await server.ssrLoadModule('/src/services/studentAttendanceRecapService.js')

const {
  simPresReducer,
  initialState,
  ROLE_KEPALA_SEKOLAH,
  selectScopedClasses,
  selectScopedStudents,
  selectScopedStudentAttendances,
} = store
const {
  ATTENDANCE_RECAP_PERIODS,
  resolveAttendancePeriodRange,
  buildStudentAttendanceRecap,
  buildUnitAttendanceMonitoringSummary,
  exportStudentAttendanceRecapExcel,
  exportStudentAttendanceRecapPdf,
  exportStudentAttendanceRecapWord,
  buildStudentAttendanceRecapWordHtml,
  exportStudentAttendanceLogPdf,
  exportStudentAttendanceLogWord,
  buildStudentAttendanceLogWordHtml,
  buildStudentAttendanceRecapExcelSheets,
  buildStudentAttendanceLogExcelSheets,
} = recapSvc

await server.close()

console.log('UJI MODE TABEL & REKAP KEHADIRAN SISWA (HARIAN/MINGGUAN/BULANAN/SEMESTER)')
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

await test('Daftar 5 Periode Rekap & Kalkulasi Rentang Tanggal Akurat', () => {
  assert.deepEqual(
    ATTENDANCE_RECAP_PERIODS.map((p) => p.value),
    ['daily', 'weekly', 'monthly', 'semester_ganjil', 'semester_genap']
  )

  const daily = resolveAttendancePeriodRange({ periodType: 'daily', date: '2026-12-07' })
  assert.equal(daily.startDate, '2026-12-07')
  assert.equal(daily.endDate, '2026-12-07')

  const wednesdayWeekly = resolveAttendancePeriodRange({ periodType: 'weekly', date: '2026-12-09' })
  assert.equal(wednesdayWeekly.startDate, '2026-12-07')
  assert.equal(wednesdayWeekly.endDate, '2026-12-12')

  const sundayWeekly = resolveAttendancePeriodRange({ periodType: 'weekly', date: '2026-12-13' })
  assert.equal(sundayWeekly.startDate, '2026-12-07')
  assert.equal(sundayWeekly.endDate, '2026-12-12')

  const febMonthly = resolveAttendancePeriodRange({ periodType: 'monthly', month: '2026-02' })
  assert.equal(febMonthly.startDate, '2026-02-01')
  assert.equal(febMonthly.endDate, '2026-02-28')

  const ganjil = resolveAttendancePeriodRange({ periodType: 'semester_ganjil', academicYear: '2026/2027' })
  assert.equal(ganjil.startDate, '2026-07-01')
  assert.equal(ganjil.endDate, '2026-12-31')

  const genap = resolveAttendancePeriodRange({ periodType: 'semester_genap', academicYear: '2026/2027' })
  assert.equal(genap.startDate, '2027-01-01')
  assert.equal(genap.endDate, '2027-06-30')
})

await test('Agregasi Rekap Harian, Mingguan, Bulanan & Semester Ganjil/Genap per Siswa', () => {
  // Simulasikan beberapa hari di kelas cls-sd-6a (3 siswa aktif: std-sd-01, std-sd-02, std-sd-03)
  let st = simPresReducer(initialState, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: [
      {
        id: 'satt-w-1',
        unitId: 'sd',
        studentId: 'std-sd-01',
        classId: 'cls-sd-6a',
        attendanceMode: 'homeroom_daily',
        attendanceDate: '2026-12-08',
        status: 'Hadir',
      },
      {
        id: 'satt-w-2',
        unitId: 'sd',
        studentId: 'std-sd-02',
        classId: 'cls-sd-6a',
        attendanceMode: 'homeroom_daily',
        attendanceDate: '2026-12-08',
        status: 'Izin',
      },
      {
        id: 'satt-w-3',
        unitId: 'sd',
        studentId: 'std-sd-03',
        classId: 'cls-sd-6a',
        attendanceMode: 'homeroom_daily',
        attendanceDate: '2026-12-08',
        status: 'Alpa',
      },
      // Tanggal di Semester Genap (Februari 2027) tidak boleh masuk Semester Ganjil 2026/2027
      {
        id: 'satt-genap-1',
        unitId: 'sd',
        studentId: 'std-sd-01',
        classId: 'cls-sd-6a',
        attendanceMode: 'homeroom_daily',
        attendanceDate: '2027-02-10',
        status: 'Sakit',
      },
    ],
  })

  const ganjilRange = resolveAttendancePeriodRange({ periodType: 'semester_ganjil', academicYear: '2026/2027' })
  const recapGanjil = buildStudentAttendanceRecap({
    students: st.students,
    attendances: st.studentAttendances,
    classId: 'cls-sd-6a',
    mode: 'homeroom_daily',
    periodType: 'semester_ganjil',
    startDate: ganjilRange.startDate,
    endDate: ganjilRange.endDate,
  })

  assert.equal(recapGanjil.rows.length, 3)
  assert.equal(recapGanjil.totals.distinctDates, 2) // 2026-12-07 & 2026-12-08
  const row1 = recapGanjil.rows.find((r) => r.studentId === 'std-sd-01')
  assert.equal(row1.hadir, 2)
  assert.equal(row1.sakit, 0)
  assert.equal(row1.attendancePct, 100)

  const genapRange = resolveAttendancePeriodRange({ periodType: 'semester_genap', academicYear: '2026/2027' })
  const recapGenap = buildStudentAttendanceRecap({
    students: st.students,
    attendances: st.studentAttendances,
    classId: 'cls-sd-6a',
    mode: 'homeroom_daily',
    periodType: 'semester_genap',
    startDate: genapRange.startDate,
    endDate: genapRange.endDate,
  })
  const row1Genap = recapGenap.rows.find((r) => r.studentId === 'std-sd-01')
  assert.equal(row1Genap.sakit, 1)
  assert.equal(row1Genap.hadir, 0)
})

await test('Agregasi Mode Guru Mapel Menggabungkan Sesi Mapel Sama pada Rentang Mingguan/Semester', () => {
  const st = simPresReducer(initialState, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: [
      {
        id: 'satt-subj-1',
        unitId: 'sd',
        studentId: 'std-sd-01',
        classId: 'cls-sd-6a',
        attendanceMode: 'subject',
        scheduleId: 'sch-sd-1',
        subjectId: 'sub-sd-mtk',
        attendanceDate: '2026-12-07',
        status: 'Hadir',
      },
      {
        id: 'satt-subj-2',
        unitId: 'sd',
        studentId: 'std-sd-01',
        classId: 'cls-sd-6a',
        attendanceMode: 'subject',
        scheduleId: 'sch-sd-4',
        subjectId: 'sub-sd-mtk',
        attendanceDate: '2026-12-09',
        status: 'Alpa',
      },
    ],
  })

  const weeklyRange = resolveAttendancePeriodRange({ periodType: 'weekly', date: '2026-12-07' })
  const recapWeekly = buildStudentAttendanceRecap({
    students: st.students,
    attendances: st.studentAttendances,
    classId: 'cls-sd-6a',
    mode: 'subject',
    subjectId: 'sub-sd-mtk',
    scheduleId: 'sch-sd-1',
    periodType: 'weekly',
    startDate: weeklyRange.startDate,
    endDate: weeklyRange.endDate,
  })

  const row1 = recapWeekly.rows.find((r) => r.studentId === 'std-sd-01')
  assert.equal(row1.hadir, 1)
  assert.equal(row1.alpa, 1)
  assert.equal(row1.attendancePct, 50)
})

await test('Fungsi Ekspor Excel, Word & PDF Rekap Kehadiran Siswa (Portrait) Tersedia & Valid', () => {
  assert.equal(typeof exportStudentAttendanceRecapExcel, 'function')
  assert.equal(typeof exportStudentAttendanceRecapPdf, 'function')
  assert.equal(typeof exportStudentAttendanceRecapWord, 'function')
  assert.equal(typeof exportStudentAttendanceLogPdf, 'function')
  assert.equal(typeof exportStudentAttendanceLogWord, 'function')

  const recap = buildStudentAttendanceRecap({
    students: initialState.students,
    attendances: initialState.studentAttendances,
    classId: 'cls-sd-6a',
    mode: 'homeroom_daily',
    periodType: 'monthly',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
  })

  const recapWord = buildStudentAttendanceRecapWordHtml({
    recap,
    meta: { className: '6A Al-Fatih', periodLabel: 'Bulanan (Desember 2026)', teacherName: 'Bustanul Abidin, S.Pd', unitId: 'sd' },
  })
  assert.ok(recapWord.includes('mso-page-orientation: portrait'), 'Word Rekap Kehadiran Siswa berorientasi Portrait')
  assert.ok(recapWord.includes('21.0cm 29.7cm'), 'Word Rekap Kehadiran Siswa ukuran A4 Portrait')
  assert.ok(recapWord.includes('YAYASAN ISLAM ATTIN INDONESIA'), 'Word Rekap Kehadiran Siswa memuat Kop Surat Yayasan')
  assert.ok(recapWord.includes('border-top:2.25pt solid #000000'), 'Word Rekap Kehadiran Siswa memuat garis ganda kop surat')
  assert.ok(recapWord.includes('<colgroup>'), 'Word Rekap Kehadiran Siswa memakai colgroup proporsional')
  assert.equal(recapWord.includes('#323d8f'), false, 'Word Rekap Kehadiran Siswa bebas blok warna biru')

  const logWord = buildStudentAttendanceLogWordHtml({
    rows: initialState.studentAttendances,
    unitLabel: 'SDIT Attin Sumbar',
    unitId: 'sd',
  })
  assert.ok(logWord.includes('mso-page-orientation: portrait'), 'Word Log Kehadiran Siswa berorientasi Portrait')
  assert.ok(logWord.includes('21.0cm 29.7cm'), 'Word Log Kehadiran Siswa ukuran A4 Portrait')
  assert.ok(logWord.includes('SDIT ATTIN SUMBAR'), 'Word Log Kehadiran Siswa memuat Kop Surat Unit')
  assert.equal(logWord.includes('#323d8f'), false, 'Word Log Kehadiran Siswa bebas blok warna biru')

  const recapSheets = buildStudentAttendanceRecapExcelSheets({ recap })
  assert.ok(recapSheets.length >= 1 && recapSheets[0].columns.includes('Nama Siswa'), 'Pratinjau Excel rekap siswa valid')
  const logSheets = buildStudentAttendanceLogExcelSheets({ rows: initialState.studentAttendances })
  assert.equal(logSheets.length, 1, 'Pratinjau Excel log kehadiran siswa valid')
})

await test('Monitoring Kepala Sekolah: Pantau Presensi Seluruh Kelas di Unitnya (Terisolasi Per Unit)', () => {
  const kepsekSdState = {
    ...initialState,
    currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', name: 'Drs. H. Ahmad Fauzi, M.Pd' },
  }
  const sdClasses = selectScopedClasses(kepsekSdState).filter((c) => c.isActive !== false)
  const sdStudents = selectScopedStudents(kepsekSdState)
  const sdAttendances = selectScopedStudentAttendances(kepsekSdState)

  assert.ok(sdClasses.length >= 2, 'Unit SD memiliki minimal 2 kelas untuk dipantau Kepsek')
  assert.ok(sdClasses.every((c) => c.unitId === 'sd'), 'Daftar kelas pantauan Kepsek SD terisolasi ke SD')

  const monitor = buildUnitAttendanceMonitoringSummary({
    classes: sdClasses,
    students: sdStudents,
    attendances: sdAttendances,
    startDate: '2026-12-07',
    endDate: '2026-12-07',
    mode: 'homeroom_daily',
  })

  assert.equal(monitor.totals.totalClasses, sdClasses.length)
  assert.ok(monitor.totals.reportedClasses >= 1, 'Minimal 1 kelas SD sudah tercatat absensi')
  assert.equal(monitor.totals.reportedClasses + monitor.totals.unreportedClasses, sdClasses.length)
  assert.equal(monitor.totals.Hadir, 2)
  assert.equal(monitor.totals.Sakit, 1)
  assert.equal(monitor.totals.unitAttendancePct, 67)

  const cls6a = monitor.classSummaries.find((c) => c.classId === 'cls-sd-6a')
  assert.ok(cls6a)
  assert.equal(cls6a.isReported, true)
  assert.equal(cls6a.attentionStudents.length, 1)
  assert.equal(cls6a.attentionStudents[0].fullName, 'Zaidan Hakim Pratama')
  assert.equal(cls6a.attentionStudents[0].status, 'Sakit')

  const unreported = monitor.classSummaries.find((c) => !c.isReported)
  assert.ok(unreported, 'Kelas yang belum diinput tetap muncul agar Kepsek tahu kelas mana yang belum absen')
})

console.log('='.repeat(80))
console.log(`Ringkasan Uji Kehadiran Siswa: ${passed} LULUS, ${failed} GAGAL`)
