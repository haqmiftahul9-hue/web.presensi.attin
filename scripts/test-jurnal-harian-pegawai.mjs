import assert from 'node:assert/strict'
import { createTestServer } from './_test-server.mjs'

const server = await createTestServer()

const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const journalSvc = await server.ssrLoadModule('/src/services/journalService.js')
const seedAcademic = await server.ssrLoadModule('/src/data/academicStudentSeed.js')

const {
  simPresReducer,
  initialState,
  ALL_UNITS,
  ROLE_SUPERADMIN,
  ROLE_ADMIN_UNIT,
  ROLE_GURU_PEGAWAI,
  ROLE_KEPALA_SEKOLAH,
  ROLE_PETUGAS_PRESENSI,
  canAccessPath,
  isNonTeachingStaff,
  selectStaffJournalKind,
  selectScopedStaffDailyJournals,
  selectPeriodStaffDailyCompliance,
} = store

const { STAFF_WORK_CATEGORIES, STAFF_WORK_STATUSES } = seedAcademic

await server.close()

console.log('UJI MODUL JURNAL HARIAN PEGAWAI (NON-GURU: TU, OPERATOR, STAF)')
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

await test('1. Deteksi Otomatis Pegawai Non-Guru vs Guru vs Kepala Sekolah', () => {
  // Pegawai TU & Operator & Staf Administrasi -> staff_daily
  const megaState = { ...initialState, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 102, niy: '021719002' } }
  const geaState = { ...initialState, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 103, niy: '021722003' } }
  const elisaState = { ...initialState, currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd', staffId: 104, niy: '021720004' } }
  const silvanaState = { ...initialState, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sma', staffId: 8, niy: '049023183' } }

  assert.equal(selectStaffJournalKind(megaState), 'staff_daily', 'Mega Puspa Rina (Pegawai TU) -> staff_daily')
  assert.equal(selectStaffJournalKind(geaState), 'staff_daily', 'Gea Ovitriyani (Pegawai TU) -> staff_daily')
  assert.equal(selectStaffJournalKind(elisaState), 'staff_daily', 'Elisa Pitriani (Operator/Pegawai) -> staff_daily')
  assert.equal(selectStaffJournalKind(silvanaState), 'staff_daily', 'Silvana Monica (Staf Administrasi) -> staff_daily')

  // Guru (termasuk Guru Biologi & Laboran) -> teaching
  const apriliaState = { ...initialState, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 110, niy: '021718010' } }
  const nasrulState = { ...initialState, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 113, niy: '021718013' } }
  const risaState = { ...initialState, currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sma', staffId: 6, niy: '029012056' } }

  assert.equal(selectStaffJournalKind(apriliaState), 'teaching', 'Aprilia (Guru Kelas 6) -> teaching')
  assert.equal(selectStaffJournalKind(nasrulState), 'teaching', 'Nasrul (Guru PAI) -> teaching')
  assert.equal(selectStaffJournalKind(risaState), 'teaching', 'Risa (Guru Biologi & Laboran) -> teaching')

  // Kepala Sekolah tanpa jadwal mengajar -> leader
  const yulmaidarState = { ...initialState, currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', staffId: 101, niy: '021717001' } }
  assert.equal(selectStaffJournalKind(yulmaidarState), 'leader', 'Yulmaidar (Kepala Sekolah tanpa jadwal) -> leader')

  // Pegawai TU yang punya jadwal mengajar resmi -> dianggap teaching (safety override)
  const tuWithSchedule = isNonTeachingStaff(
    { id: 102, role: 'Pegawai TU', statusPegawai: 'Pegawai Tetap Yayasan' },
    { schedules: [{ id: 'sch-x', teacherId: 102 }], homeroomClasses: [] },
  )
  assert.equal(tuWithSchedule, false, 'Jika memiliki jadwal mengajar, tetap dianggap guru')

  // Role non-guru tambahan
  for (const r of ['Pustakawan', 'Bendahara Sekolah', 'Tenaga Kependidikan', 'Satpam', 'Petugas Kebersihan', 'Staf IT']) {
    assert.equal(isNonTeachingStaff({ id: 999, role: r, statusPegawai: '' }), true, `${r} harus terdeteksi non-guru`)
  }
})

await test('2. RBAC Route /mobile/jurnal-harian', () => {
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/mobile/jurnal-harian'), true)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/mobile/jurnal-harian'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/mobile/jurnal-harian'), true)
  assert.equal(canAccessPath(initialState, ROLE_SUPERADMIN, '/mobile/jurnal-harian'), true)
  assert.equal(canAccessPath(initialState, ROLE_PETUGAS_PRESENSI, '/mobile/jurnal-harian'), false)
})

await test('3. CRUD Jurnal Harian Pegawai (Multi-Entri/Hari, Isolasi Pemilik & Unit)', () => {
  assert.ok(STAFF_WORK_CATEGORIES.length >= 6)
  assert.deepEqual(STAFF_WORK_STATUSES, ['Selesai', 'Dalam Proses', 'Tertunda'])

  let megaState = {
    ...initialState,
    currentUser: { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 102, niy: '021719002', name: 'Mega Puspa Rina, S.Pd' },
  }
  const initialCount = megaState.staffDailyJournals.length

  // Tambah 2 kegiatan berbeda di tanggal yang sama (harus diizinkan!)
  megaState = simPresReducer(megaState, {
    type: 'ADD_STAFF_DAILY_JOURNAL',
    payload: {
      id: 'sdj-test-1',
      unitId: 'sd',
      journalDate: '2026-12-14',
      startTime: '07:10',
      endTime: '11:30',
      workCategory: 'Administrasi & Persuratan',
      activityTitle: 'Cetak surat mutasi & buku induk',
      activityDetails: 'Menyiapkan surat mutasi siswa pindah.',
      outputResult: '2 surat selesai dicetak.',
      workStatus: 'Selesai',
    },
  })
  megaState = simPresReducer(megaState, {
    type: 'ADD_STAFF_DAILY_JOURNAL',
    payload: {
      id: 'sdj-test-2',
      unitId: 'sd',
      journalDate: '2026-12-14',
      startTime: '13:00',
      endTime: '16:00',
      workCategory: 'Arsip & Dokumentasi',
      activityTitle: 'Scan arsip SK semester ganjil',
      workStatus: 'Dalam Proses',
    },
  })
  assert.equal(megaState.staffDailyJournals.length, initialCount + 2, 'Pegawai bisa mencatat >1 kegiatan di hari yang sama')

  // Mega hanya melihat jurnal miliknya sendiri
  const megaVisible = selectScopedStaffDailyJournals(megaState)
  assert.ok(megaVisible.length > 0 && megaVisible.every((j) => j.staffId === 102), 'Isolasi pemilik pada selectScopedStaffDailyJournals')

  // Mega mengedit jurnal miliknya
  megaState = simPresReducer(megaState, {
    type: 'UPDATE_STAFF_DAILY_JOURNAL',
    payload: { id: 'sdj-test-2', workStatus: 'Selesai', outputResult: 'Semua SK sudah terscan PDF.' },
  })
  assert.equal(megaState.staffDailyJournals.find((j) => j.id === 'sdj-test-2').workStatus, 'Selesai')

  // Mega TIDAK boleh mengedit atau menghapus jurnal milik Gea (sdj-sd-4)
  const afterIllegalEdit = simPresReducer(megaState, {
    type: 'UPDATE_STAFF_DAILY_JOURNAL',
    payload: { id: 'sdj-sd-4', activityTitle: 'Dibajak!' },
  })
  assert.notEqual(afterIllegalEdit.staffDailyJournals.find((j) => j.id === 'sdj-sd-4').activityTitle, 'Dibajak!')

  const afterIllegalDelete = simPresReducer(megaState, {
    type: 'DELETE_STAFF_DAILY_JOURNAL',
    payload: 'sdj-sd-4',
  })
  assert.equal(afterIllegalDelete.staffDailyJournals.some((j) => j.id === 'sdj-sd-4'), true)

  // Mega menghapus jurnal miliknya sendiri
  megaState = simPresReducer(megaState, { type: 'DELETE_STAFF_DAILY_JOURNAL', payload: 'sdj-test-1' })
  assert.equal(megaState.staffDailyJournals.some((j) => j.id === 'sdj-test-1'), false)

  // Isolasi unit Admin Unit SD tidak boleh melihat SMA (sdj-sma-1)
  const adminSdState = { ...megaState, currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd' } }
  const sdList = selectScopedStaffDailyJournals(adminSdState)
  assert.ok(sdList.every((j) => j.unitId === 'sd'), 'Admin SD tidak boleh melihat jurnal pegawai SMA')
  assert.equal(sdList.some((j) => j.id === 'sdj-sma-1'), false)
})

await test('4. Catatan Pembinaan Kepsek (Individual & Massal) & Isolasi Unit', () => {
  const adminSd = { ...initialState, currentUser: { role: ROLE_ADMIN_UNIT, unitId: 'sd', name: 'Admin SD' } }
  const afterAdminTry = simPresReducer(adminSd, {
    type: 'SAVE_JOURNAL_SUPERVISION_NOTE',
    payload: { journalType: 'staff_daily', id: 'sdj-sd-2', supervisionNote: 'Tidak sah', actorName: 'Admin' },
  })
  assert.notEqual(afterAdminTry.staffDailyJournals.find((j) => j.id === 'sdj-sd-2').supervisionNote, 'Tidak sah')

  let kepsekSd = { ...initialState, currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd', name: 'Yulmaidar, S.Pd' } }
  kepsekSd = simPresReducer(kepsekSd, {
    type: 'SAVE_JOURNAL_SUPERVISION_NOTE',
    payload: { journalType: 'staff_daily', id: 'sdj-sd-2', supervisionNote: 'Pelayanan sangat ramah dan cepat.', actorName: 'Yulmaidar, S.Pd' },
  })
  assert.equal(kepsekSd.staffDailyJournals.find((j) => j.id === 'sdj-sd-2').supervisionNote, 'Pelayanan sangat ramah dan cepat.')

  // Bulk note dari Kepsek SD tidak boleh menyentuh SMA (sdj-sma-1)
  kepsekSd = simPresReducer(kepsekSd, {
    type: 'BULK_SAVE_JOURNAL_SUPERVISION_NOTE',
    payload: {
      staffDailyIds: ['sdj-sd-3', 'sdj-sma-1'],
      supervisionNote: 'Pertahankan kerapian arsip dan pelaporan harian.',
      actorName: 'Yulmaidar, S.Pd',
    },
  })
  assert.equal(kepsekSd.staffDailyJournals.find((j) => j.id === 'sdj-sd-3').supervisionNote, 'Pertahankan kerapian arsip dan pelaporan harian.')
  assert.equal(kepsekSd.staffDailyJournals.find((j) => j.id === 'sdj-sma-1').supervisionNote, '')
})

await test('5. Kepatuhan Jurnal Harian Pegawai (Non-Guru) Lintas Periode', () => {
  const kepsekSd = { ...initialState, currentUser: { role: ROLE_KEPALA_SEKOLAH, unitId: 'sd' } }
  const compliance = selectPeriodStaffDailyCompliance(kepsekSd, {
    startDate: '2026-12-07',
    endDate: '2026-12-09',
    maxDate: '2026-12-09',
  })
  // Unit SD memiliki 3 pegawai non-guru aktif: Mega (102), Gea (103), Elisa (104)
  assert.equal(compliance.length, 3)
  assert.ok(compliance.every((r) => [102, 103, 104].includes(r.staffId)))
  const mega = compliance.find((r) => r.staffId === 102)
  assert.equal(mega.expectedDays, 3)
  assert.equal(mega.filledDays, 2, 'Mega mengisi pada 07 & 08 Des 2026')
  assert.equal(mega.totalEntries, 3, 'Mega memiliki 3 entri kegiatan (2 di tgl 07, 1 di tgl 08)')
})

await test('6. Ekspor PDF/Word/Excel Jurnal Harian Pegawai (Format Kerja, Bukan Mengajar)', () => {
  assert.equal(typeof journalSvc.exportPersonalStaffJournalPdf, 'function')
  assert.equal(typeof journalSvc.exportPersonalStaffJournalWord, 'function')
  assert.equal(typeof journalSvc.buildPersonalStaffJournalWordHtml, 'function')
  assert.equal(typeof journalSvc.staffDailyJournalToRow, 'function')
  assert.equal(typeof journalSvc.rowToStaffDailyJournal, 'function')

  const sdStaffEntries = initialState.staffDailyJournals.filter((j) => j.staffId === 102)
  const personalWord = journalSvc.buildPersonalStaffJournalWordHtml({
    staffName: 'Mega Puspa Rina, S.Pd',
    staffNiy: '021719002',
    staffPosition: 'Pegawai TU',
    unitId: 'sd',
    unitName: 'SDIT Attin Sumbar',
    periodLabel: 'Desember 2026',
    staffDailyJournals: sdStaffEntries,
  })
  assert.ok(personalWord.includes('BUKU JURNAL HARIAN KERJA PEGAWAI'))
  assert.ok(personalWord.includes('mso-page-orientation: landscape'))
  assert.ok(personalWord.includes('Administrasi &amp; Persuratan'))
  assert.equal(personalWord.includes('Mata Pelajaran'), false, 'Tidak boleh memuat kolom Mata Pelajaran')
  assert.equal(personalWord.includes('Wali Kelas'), false, 'Tidak boleh memuat istilah Wali Kelas')
  assert.equal(personalWord.includes('H/S/I/A'), false, 'Tidak boleh memuat kehadiran siswa H/S/I/A')

  // Row mapping round-trip
  const row = journalSvc.staffDailyJournalToRow(sdStaffEntries[0])
  assert.equal(row.start_time.length, 5, 'start_time harus format HH:MM')
  assert.equal(row.end_time.length, 5, 'end_time harus format HH:MM')
  const back = journalSvc.rowToStaffDailyJournal(row)
  assert.equal(back.activityTitle, sdStaffEntries[0].activityTitle)
  assert.equal(back.workCategory, sdStaffEntries[0].workCategory)

  // Excel school export memuat sheet Jurnal Harian Pegawai
  const sheets = journalSvc.buildSchoolJournalExcelSheets({
    teachingJournals: initialState.teachingJournals.filter((j) => j.unitId === 'sd'),
    homeroomJournals: initialState.homeroomJournals.filter((h) => h.unitId === 'sd'),
    staffDailyJournals: initialState.staffDailyJournals.filter((s) => s.unitId === 'sd'),
    complianceRows: [],
  })
  assert.ok(sheets.some((s) => s.name === 'Jurnal Harian Pegawai'), 'Excel harus memuat sheet Jurnal Harian Pegawai')
  const staffSheet = sheets.find((s) => s.name === 'Jurnal Harian Pegawai')
  assert.ok(staffSheet.columns.includes('Kategori Tugas'))
  assert.ok(staffSheet.columns.includes('Hasil / Output'))
  assert.equal(staffSheet.columns.includes('Mata Pelajaran'), false)

  // School Word export memuat section D. Rincian Jurnal Harian Pegawai
  const schoolWord = journalSvc.buildSchoolComplianceWordHtml({
    unitLabel: 'SDIT Attin Sumbar',
    unitId: 'sd',
    periodLabel: 'Desember 2026',
    staffDailyJournals: initialState.staffDailyJournals.filter((s) => s.unitId === 'sd'),
  })
  assert.ok(schoolWord.includes('Rincian Jurnal Harian Pegawai'))
  assert.ok(schoolWord.includes('Sinkronisasi data Dapodik'))
})

console.log('='.repeat(80))
console.log(`Ringkasan Uji Jurnal Harian Pegawai: ${passed} LULUS, ${failed} GAGAL`)
