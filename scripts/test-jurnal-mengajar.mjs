import assert from 'node:assert/strict'
import { createTestServer } from './_test-server.mjs'

const server = await createTestServer()

const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const journalSvc = await server.ssrLoadModule('/src/services/journalService.js')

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
  selectTeacherJournalMode,
  selectAttendanceSummaryForJournal,
  selectScopedHomeroomJournals,
  selectPendingJournalsCount,
  selectUnfilledSchedulesForDate,
  selectMonthlyJournalCompliance,
} = store

await server.close()

console.log('UJI LINTAS-ROLE & ALUR KERJA MODUL JURNAL HARIAN MENGAJAR')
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

await test('RBAC Jurnal Mengajar (Guru Mobile vs Admin Unit Pantau vs Kepsek/Superadmin)', () => {
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/mobile/jurnal-mengajar'), true)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/akademik/jurnal-mengajar'), false)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/mobile/supervisi-jurnal'), false)

  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/akademik/jurnal-mengajar'), true)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/mobile/supervisi-jurnal'), true)
  assert.equal(hasPermission(initialState, ROLE_ADMIN_UNIT, 'akademikJurnal', 'view'), true)
  assert.equal(hasPermission(initialState, ROLE_ADMIN_UNIT, 'akademikJurnal', 'edit'), false)

  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/akademik/jurnal-mengajar'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/mobile/supervisi-jurnal'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/mobile/jurnal-mengajar'), true)
  assert.equal(hasPermission(initialState, ROLE_KEPALA_SEKOLAH, 'akademikJurnal', 'edit'), true)

  assert.equal(canAccessPath(initialState, ROLE_SUPERADMIN, '/akademik/jurnal-mengajar'), true)
  assert.equal(canAccessPath(initialState, ROLE_PETUGAS_PRESENSI, '/akademik/jurnal-mengajar'), false)
})

await test('Deteksi Otomatis 3 Mode Guru (subject_only, homeroom_only, both)', () => {
  const nasrulState = {
    ...initialState,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 113, niy: '021718013' },
  }
  const yesiHomeroomOnlyState = {
    ...initialState,
    classSchedules: initialState.classSchedules.filter((s) => s.teacherId !== 106),
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 106, niy: '021720006' },
  }
  const apriliaState = {
    ...initialState,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 110, niy: '021718010' },
  }

  const mNasrul = selectTeacherJournalMode(nasrulState)
  const mYesi = selectTeacherJournalMode(yesiHomeroomOnlyState)
  const mAprilia = selectTeacherJournalMode(apriliaState)

  assert.equal(mNasrul.mode, 'subject_only')
  assert.equal(mNasrul.isHomeroom, false)
  assert.equal(mNasrul.isSubjectTeacher, true)

  assert.equal(mYesi.mode, 'homeroom_only')
  assert.equal(mYesi.isHomeroom, true)
  assert.equal(mYesi.isSubjectTeacher, false)
  assert.ok(mYesi.homeroomClasses.some((c) => c.id === 'cls-sd-2a'))

  assert.equal(mAprilia.mode, 'both')
  assert.equal(mAprilia.isHomeroom, true)
  assert.equal(mAprilia.isSubjectTeacher, true)
})

await test('Quick Fill Jadwal, Guard Duplikat (scheduleId + date), dan Mode Guru Pengganti (Inval)', () => {
  let st = {
    ...initialState,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 110, niy: '021718010', name: 'Aprilia Sri Wayhuni, S.Pd' },
  }
  const beforeCount = st.teachingJournals.length

  const entry1 = {
    id: 'tj-test-1',
    unitId: 'sd',
    teacherId: 110,
    teacherNiy: '021718010',
    teacherName: 'Aprilia Sri Wayhuni, S.Pd',
    classId: 'cls-sd-6a',
    subjectId: 'sub-sd-mtk',
    scheduleId: 'sch-sd-1',
    journalDate: '2026-12-14',
    timeSlot: '07:30 - 09:00',
    isSubstitute: false,
    executionStatus: 'Terlaksana',
    topic: 'Luas Lingkaran',
    activitiesMethods: 'Praktik mengukur tutup toples.',
    learningOutcome: 'Tercapai',
    attendanceSummary: { hadir: 3, sakit: 0, izin: 0, alpa: 0, source: 'auto', isAttendanceComplete: true },
  }

  st = simPresReducer(st, { type: 'ADD_TEACHING_JOURNAL', payload: entry1 })
  assert.equal(st.teachingJournals.length, beforeCount + 1)
  assert.equal(st.teachingJournals[0].verificationStatus, undefined, 'Tidak ada status persetujuan/menunggu pada jurnal')

  // Duplikat scheduleId + journalDate harus ditolak
  st = simPresReducer(st, { type: 'ADD_TEACHING_JOURNAL', payload: { ...entry1, id: 'tj-test-dup' } })
  assert.equal(st.teachingJournals.length, beforeCount + 1, 'Duplikat scheduleId pada tanggal yang sama ditolak')

  // Inval (scheduleId = null) boleh ditambahkan pada tanggal sama
  st = simPresReducer(st, {
    type: 'ADD_TEACHING_JOURNAL',
    payload: {
      ...entry1,
      id: 'tj-test-inval',
      scheduleId: null,
      subjectId: 'sub-sd-pai',
      isSubstitute: true,
      replacedTeacherId: 113,
      replacedTeacherName: 'Nasrul, S.Pd.I.Gr',
      topic: 'Tugas Menggantikan PAI',
    },
  })
  assert.equal(st.teachingJournals.length, beforeCount + 2, 'Jurnal Inval diizinkan tanpa scheduleId')
})

await test('Tarik Otomatis Ringkasan Kehadiran Siswa ke Form Jurnal & Fallback Manual', () => {
  const autoSum = selectAttendanceSummaryForJournal(initialState, {
    mode: 'homeroom_daily',
    classId: 'cls-sd-6a',
    date: '2026-12-07',
  })
  assert.equal(autoSum.source, 'auto')
  assert.equal(autoSum.isAttendanceComplete, true)
  assert.equal(autoSum.hadir + autoSum.sakit + autoSum.izin + autoSum.alpa > 0, true)

  const missingSum = selectAttendanceSummaryForJournal(initialState, {
    mode: 'subject',
    classId: 'cls-sd-2a',
    scheduleId: 'sch-none',
    date: '2026-12-14',
  })
  assert.equal(missingSum.source, 'manual')
  assert.equal(missingSum.isAttendanceComplete, false)
  assert.equal(missingSum.totalActive, 2)
})

await test('Guru Bebas Edit & Hapus Jurnal Miliknya Tanpa Kunci Persetujuan + Catatan Pembinaan Kepsek', () => {
  const targetJ = initialState.teachingJournals.find((j) => j.teacherId === 110)
  assert.ok(targetJ, 'Jurnal awal Aprilia harus tersedia')
  const jId = targetJ.id
  const guruSt = {
    ...initialState,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 110, niy: '021718010', name: 'Aprilia Sri Wayhuni, S.Pd' },
  }

  // Guru dapat mengubah jurnalnya kapan saja
  const afterEdit = simPresReducer(guruSt, {
    type: 'UPDATE_TEACHING_JOURNAL',
    payload: { id: jId, topic: 'Operasi Bilangan Bulat (Diperbarui)' },
  })
  assert.equal(
    afterEdit.teachingJournals.find((j) => j.id === jId).topic,
    'Operasi Bilangan Bulat (Diperbarui)',
    'Guru dapat memperbarui jurnalnya tanpa dikunci persetujuan'
  )

  // Admin Unit tidak dapat menulis catatan pembinaan
  const adminSt = { ...afterEdit, currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd', name: 'Admin Unit SD' } }
  const afterAdminNote = simPresReducer(adminSt, {
    type: 'SAVE_JOURNAL_SUPERVISION_NOTE',
    payload: { journalType: 'teaching', id: jId, supervisionNote: 'Catatan tidak sah', actorName: 'Admin' },
  })
  assert.notEqual(afterAdminNote.teachingJournals.find((j) => j.id === jId).supervisionNote, 'Catatan tidak sah')

  // Kepala Sekolah dapat menyimpan catatan pembinaan opsional
  const kepsekSt = { ...afterEdit, currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', name: 'Yulmaidar, S.Pd' } }
  const afterKepsekNote = simPresReducer(kepsekSt, {
    type: 'SAVE_JOURNAL_SUPERVISION_NOTE',
    payload: { journalType: 'teaching', id: jId, supervisionNote: 'Pertahankan metode diskusi kelompok.', actorName: 'Yulmaidar, S.Pd' },
  })
  assert.equal(
    afterKepsekNote.teachingJournals.find((j) => j.id === jId).supervisionNote,
    'Pertahankan metode diskusi kelompok.'
  )

  // Guru tetap dapat menghapus jurnal miliknya sendiri
  const afterDelete = simPresReducer({ ...afterKepsekNote, currentUser: guruSt.currentUser }, {
    type: 'DELETE_TEACHING_JOURNAL',
    payload: jId,
  })
  assert.equal(afterDelete.teachingJournals.some((j) => j.id === jId), false)
})

await test('Jurnal Wali Kelas: Duplikat Tanggal Kelas Dicegah, Catatan Siswa & Kepatuhan Bulanan Akurat', () => {
  let st = {
    ...initialState,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 106, niy: '021720006', name: 'Yesi Dania, S.Pd' },
  }
  const beforeH = st.homeroomJournals.length
  const hPayload = {
    id: 'hj-yesi-test-1',
    unitId: 'sd',
    homeroomTeacherId: 106,
    homeroomTeacherNiy: '021720006',
    homeroomTeacherName: 'Yesi Dania, S.Pd',
    classId: 'cls-sd-2a',
    journalDate: '2026-12-14',
    habituationItems: ['Apel / Doa Pagi', 'Kebersihan & Kerapian Kelas'],
    additionalHabituation: 'Senam pagi bersama.',
    classCondition: 'Anak-anak kelas 2A semangat dan tertib.',
    attendanceSummary: { hadir: 2, sakit: 0, izin: 0, alpa: 0, source: 'manual', isAttendanceComplete: false },
    studentNotes: [
      {
        id: 'sn-1',
        studentId: 'std-sd-07',
        studentName: 'Azzam Alfarizi',
        studentNis: '2502001',
        category: 'Apresiasi / Prestasi',
        description: 'Memimpin doa pagi dengan lantang.',
        followUp: 'Diberi bintang apresiasi.',
      },
    ],
  }
  st = simPresReducer(st, { type: 'ADD_HOMEROOM_JOURNAL', payload: hPayload })
  assert.equal(st.homeroomJournals.length, beforeH + 1)

  // Duplikat classId + journalDate ditolak
  st = simPresReducer(st, { type: 'ADD_HOMEROOM_JOURNAL', payload: { ...hPayload, id: 'hj-dewi-dup' } })
  assert.equal(st.homeroomJournals.length, beforeH + 1)

  // Cek isolasi selector guru: Yesi hanya melihat jurnal miliknya sendiri
  const yesiOnly = selectScopedHomeroomJournals(st)
  const expectedYesiInitial = initialState.homeroomJournals.filter((h) => h.homeroomTeacherId === 106).length
  assert.equal(yesiOnly.length, expectedYesiInitial + 1)
  assert.ok(yesiOnly.some((h) => h.id === 'hj-yesi-test-1'))

  // Tidak ada badge pending paraf
  const kepsekSt = { ...st, currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd' } }
  assert.equal(selectPendingJournalsCount(kepsekSt), 0)
  const compliance = selectMonthlyJournalCompliance(kepsekSt, '2026-12')
  const rowYesi = compliance.find((r) => r.staffId === 106)
  assert.ok(rowYesi && rowYesi.isHomeroom && rowYesi.homeroomCount === expectedYesiInitial + 1)
  assert.equal(rowYesi.approvedCount, undefined)

  // Cek jadwal belum diisi
  const unfilled = selectUnfilledSchedulesForDate(kepsekSt, '2026-12-07')
  assert.ok(Array.isArray(unfilled))
})

await test('Eksport Services Jurnal Mengajar (PDF & Word Landscape) Tersedia & Valid', () => {
  assert.equal(typeof journalSvc.compressJournalPhoto, 'function')
  assert.equal(typeof journalSvc.uploadJournalPhoto, 'function')
  assert.equal(typeof journalSvc.exportPersonalJournalPdf, 'function')
  assert.equal(typeof journalSvc.exportPersonalJournalWord, 'function')
  assert.equal(typeof journalSvc.exportSchoolJournalExcel, 'function')
  assert.equal(typeof journalSvc.exportSchoolCompliancePdf, 'function')
  assert.equal(typeof journalSvc.exportSchoolComplianceWord, 'function')

  const personalWord = journalSvc.buildPersonalJournalWordHtml({
    teacherName: 'Bustanul Abidin, S.Pd',
    teacherNiy: '049097021',
    unitId: 'sd',
    unitName: 'SDIT Attin Sumbar',
    yearMonth: '2026-12',
    teachingJournals: initialState.teachingJournals,
    homeroomJournals: initialState.homeroomJournals,
  })
  assert.ok(personalWord.includes('mso-page-orientation: landscape'), 'Word Jurnal Pribadi berorientasi Landscape')
  assert.ok(personalWord.includes('29.7cm 21.0cm'), 'Word Jurnal Pribadi ukuran A4 Landscape')
  assert.ok(personalWord.includes('YAYASAN ISLAM ATTIN INDONESIA'), 'Word Jurnal Pribadi memuat Kop Surat Yayasan')
  assert.ok(personalWord.includes('border-top:2.25pt solid #000000'), 'Word Jurnal Pribadi memuat garis ganda kop surat')
  assert.ok(personalWord.includes('<colgroup>'), 'Word Jurnal Pribadi memakai colgroup proporsional')
  assert.equal(personalWord.includes('#323d8f'), false, 'Word Jurnal Pribadi bebas blok warna biru')

  const schoolWord = journalSvc.buildSchoolComplianceWordHtml({
    unitLabel: 'SDIT Attin Sumbar',
    unitId: 'sd',
    yearMonth: '2026-12',
    complianceRows: [{ niy: '049097021', name: 'Bustanul Abidin, S.Pd', weeklySchedules: 2, teachingCount: 1, homeroomCount: 1, totalJournals: 2 }],
    teachingJournals: initialState.teachingJournals,
    homeroomJournals: initialState.homeroomJournals,
  })
  assert.ok(schoolWord.includes('mso-page-orientation: landscape'), 'Word Jurnal Sekolah berorientasi Landscape')
  assert.ok(schoolWord.includes('29.7cm 21.0cm'), 'Word Jurnal Sekolah ukuran A4 Landscape')
  assert.ok(schoolWord.includes('SDIT ATTIN SUMBAR'), 'Word Jurnal Sekolah memuat Kop Surat Unit')
  assert.equal(schoolWord.includes('#323d8f'), false, 'Word Jurnal Sekolah bebas blok warna biru')

  const excelSheets = journalSvc.buildSchoolJournalExcelSheets({
    teachingJournals: initialState.teachingJournals,
    homeroomJournals: initialState.homeroomJournals,
    complianceRows: [{ niy: '049097021', name: 'Bustanul Abidin, S.Pd', weeklySchedules: 2, teachingCount: 1, homeroomCount: 1, totalJournals: 2 }],
  })
  assert.equal(excelSheets.length, 3, 'Pratinjau Excel jurnal sekolah berisi 3 sheet')
})

console.log('='.repeat(80))
console.log(`Ringkasan Uji Jurnal Mengajar: ${passed} LULUS, ${failed} GAGAL`)
