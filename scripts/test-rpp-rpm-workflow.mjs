import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createTestServer } from './_test-server.mjs'

const server = await createTestServer()

const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const rppSvc = await server.ssrLoadModule('/src/services/rppService.js')
const safeUrlMod = await server.ssrLoadModule('/src/utils/safeUrl.js')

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
  selectSelfRppSubmissions,
  selectScopedRppSubmissions,
  selectSelfRevisionRppCount,
  selectUnitPendingRppCount,
  selectSemesterRppCompliance,
} = store

const {
  validateRppFile,
  detectRppFileKind,
  formatRppFileSize,
  convertDocxXmlToSafeHtml,
  buildMockRppPreviewHtml,
  rppSubmissionToRow,
  rowToRppSubmission,
  MAX_RPP_FILE_SIZE,
} = rppSvc

const { safeAttachmentUrl } = safeUrlMod

await server.close()

console.log('UJI LINTAS-ROLE & ISOLASI UNIT MODUL RPP/RPM PER SEMESTER')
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

const guruAprilia = {
  role: ROLE_GURU_PEGAWAI,
  unitId: 'sd',
  staffId: 110,
  niy: '021718010',
  name: 'Aprilia Sri Wayhuni, S.Pd',
}
const guruNasrul = {
  role: ROLE_GURU_PEGAWAI,
  unitId: 'sd',
  staffId: 113,
  niy: '021718013',
  name: 'Nasrul, S.Pd.I.Gr',
}
const kepsekSD = {
  role: ROLE_KEPALA_SEKOLAH,
  unitId: 'sd',
  staffId: 101,
  niy: '021717001',
  name: 'Yulmaidar, S.Pd',
}
const kepsekSMP = {
  role: ROLE_KEPALA_SEKOLAH,
  unitId: 'smp',
  staffId: 901,
  niy: '049001901',
  name: 'Kepala SMPIT',
}
const adminSD = {
  role: ROLE_ADMIN_UNIT,
  unitId: 'sd',
  staffId: 104,
  niy: '021720004',
  name: 'Elisa Pitriani, S.Pd',
}
const superadmin = {
  role: ROLE_SUPERADMIN,
  unitId: null,
  name: 'Superadmin',
}

await test('1. RBAC rute & matriks hak akses modul RPP/RPM', () => {
  // Guru: hanya boleh upload/lihat halaman miliknya di mobile
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/mobile/rpp-rpm'), true)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/mobile/supervisi-rpp-rpm'), false)
  assert.equal(canAccessPath(initialState, ROLE_GURU_PEGAWAI, '/akademik/rpp-rpm'), false)

  // Kepala Sekolah: boleh upload sendiri + verifikasi/approve unitnya
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/mobile/rpp-rpm'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/mobile/supervisi-rpp-rpm'), true)
  assert.equal(canAccessPath(initialState, ROLE_KEPALA_SEKOLAH, '/akademik/rpp-rpm'), true)
  assert.equal(hasPermission(initialState, ROLE_KEPALA_SEKOLAH, 'akademikRpp', 'edit'), true)

  // Admin Unit: hanya pantau unitnya (view only, tidak edit/approve, tidak upload personal)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/akademik/rpp-rpm'), true)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/mobile/supervisi-rpp-rpm'), true)
  assert.equal(canAccessPath(initialState, ROLE_ADMIN_UNIT, '/mobile/rpp-rpm'), false)
  assert.equal(hasPermission(initialState, ROLE_ADMIN_UNIT, 'akademikRpp', 'view'), true)
  assert.equal(hasPermission(initialState, ROLE_ADMIN_UNIT, 'akademikRpp', 'edit'), false)

  // Superadmin: hanya pantau lintas unit (tidak bypass approve Kepala Sekolah)
  assert.equal(canAccessPath(initialState, ROLE_SUPERADMIN, '/akademik/rpp-rpm'), true)
  assert.equal(hasPermission(initialState, ROLE_SUPERADMIN, 'akademikRpp', 'view'), true)
  assert.equal(hasPermission(initialState, ROLE_SUPERADMIN, 'akademikRpp', 'edit'), false)

  // Petugas Presensi: tidak punya akses RPP/RPM
  assert.equal(canAccessPath(initialState, ROLE_PETUGAS_PRESENSI, '/akademik/rpp-rpm'), false)
  assert.equal(canAccessPath(initialState, ROLE_PETUGAS_PRESENSI, '/mobile/rpp-rpm'), false)
})

await test('2. Privasi ketat antar-guru & isolasi per unit untuk Kepala Sekolah', () => {
  const stAprilia = { ...initialState, currentUser: guruAprilia }
  const apriliaDocs = selectScopedRppSubmissions(stAprilia)
  assert.ok(apriliaDocs.length >= 2, 'Aprilia melihat file miliknya (Mapel & Wali Kelas)')
  assert.ok(apriliaDocs.every((r) => r.teacherId === 110), 'Aprilia tidak boleh melihat file guru lain di unit SD')
  assert.equal(selectSelfRevisionRppCount(stAprilia), 1, 'Aprilia melihat badge 1 file perlu perbaikan')

  const stNasrul = { ...initialState, currentUser: guruNasrul }
  const nasrulDocs = selectScopedRppSubmissions(stNasrul)
  assert.ok(nasrulDocs.length >= 1)
  assert.ok(nasrulDocs.every((r) => r.teacherId === 113), 'Nasrul tidak boleh melihat file maupun catatan Aprilia')
  assert.equal(selectSelfRevisionRppCount(stNasrul), 0)

  const stKepsekSD = { ...initialState, currentUser: kepsekSD, selectedUnitId: 'all' }
  const sdDocs = selectScopedRppSubmissions(stKepsekSD)
  assert.ok(sdDocs.length >= 4, 'Kepsek SD melihat dokumen guru di unit SD')
  assert.ok(sdDocs.every((r) => r.unitId === 'sd'), 'Kepsek SD TIDAK boleh melihat dokumen unit SMP meski selectedUnitId=all')
  assert.equal(selectUnitPendingRppCount(stKepsekSD), 2, 'Kepsek SD menghitung 2 dokumen Menunggu Review di SD')

  const stKepsekSMP = { ...initialState, currentUser: kepsekSMP, selectedUnitId: 'sd' }
  const smpDocs = selectScopedRppSubmissions(stKepsekSMP)
  assert.ok(smpDocs.length >= 1)
  assert.ok(smpDocs.every((r) => r.unitId === 'smp'), 'Kepsek SMP terkunci di SMP meski mencoba selectedUnitId=sd')
})

await test('3. Siklus penuh: Upload -> Catatan Perbaikan -> Tampil di Guru -> Revisi -> Approve -> Terkunci', () => {
  // Step A: Guru Nasrul upload RPM Semester Genap
  let st = { ...initialState, currentUser: guruNasrul }
  st = simPresReducer(st, {
    type: 'ADD_RPP_SUBMISSION',
    payload: {
      id: 'rpp-test-nasrul-genap',
      unitId: 'smp', // mencoba kirim unit lain — reducer harus mengunci ke unit SD
      teacherId: 113,
      teacherNiy: '021718013',
      teacherName: 'Nasrul, S.Pd.I.Gr',
      teacherRoleType: 'Guru Mapel',
      docType: 'RPM',
      academicYear: '2026/2027',
      semester: 'Genap',
      classId: 'cls-sd-6a',
      className: '6A Al-Fatih',
      subjectId: 'sub-sd-pai',
      subjectName: 'Pendidikan Agama Islam & Budi Pekerti',
      title: 'RPM PAI 6A Semester Genap',
      description: 'Materi ibadah puasa dan zakat fitrah',
      fileName: 'RPM_PAI_6A_Genap_v1.pdf',
      fileMime: 'application/pdf',
      fileSize: 204800,
    },
  })
  // Karena unitId dikirim 'smp' padahal Nasrul guru SD, resolveUnitForCreate wajib menolak
  assert.equal(st.rppSubmissions.some((r) => r.id === 'rpp-test-nasrul-genap'), false, 'Guru dilarang upload ke unit lain')

  // Upload dengan unit yang benar ('sd')
  st = simPresReducer(st, {
    type: 'ADD_RPP_SUBMISSION',
    payload: {
      id: 'rpp-test-nasrul-genap',
      unitId: 'sd',
      teacherId: 113,
      teacherNiy: '021718013',
      teacherName: 'Nasrul, S.Pd.I.Gr',
      teacherRoleType: 'Guru Mapel',
      docType: 'RPM',
      academicYear: '2026/2027',
      semester: 'Genap',
      classId: 'cls-sd-6a',
      className: '6A Al-Fatih',
      subjectId: 'sub-sd-pai',
      subjectName: 'Pendidikan Agama Islam & Budi Pekerti',
      title: 'RPM PAI 6A Semester Genap',
      description: 'Materi ibadah puasa dan zakat fitrah',
      fileName: 'RPM_PAI_6A_Genap_v1.pdf',
      fileMime: 'application/pdf',
      fileSize: 204800,
    },
  })
  const created = st.rppSubmissions.find((r) => r.id === 'rpp-test-nasrul-genap')
  assert.ok(created)
  assert.equal(created.status, 'Menunggu Review')
  assert.equal(created.revisionCount, 0)

  // Step B: Guru, Admin Unit, Superadmin, dan Kepsek SMP DILARANG menyetujui/merevisi dokumen SD
  for (const unauthorizedUser of [guruNasrul, guruAprilia, adminSD, superadmin, kepsekSMP]) {
    const attempt = simPresReducer(
      { ...st, currentUser: unauthorizedUser },
      {
        type: 'REVIEW_RPP_SUBMISSION',
        payload: { id: 'rpp-test-nasrul-genap', decision: 'approve', note: 'Coba bypass' },
      }
    )
    assert.equal(
      attempt.rppSubmissions.find((r) => r.id === 'rpp-test-nasrul-genap').status,
      'Menunggu Review',
      `Role ${unauthorizedUser.role} (${unauthorizedUser.unitId}) wajib DITOLAK saat mencoba approve dokumen SD`
    )
  }

  // Step C: Kepsek SD minta perbaikan TANPA catatan -> harus ditolak
  st = { ...st, currentUser: kepsekSD }
  const emptyNoteAttempt = simPresReducer(st, {
    type: 'REVIEW_RPP_SUBMISSION',
    payload: { id: 'rpp-test-nasrul-genap', decision: 'revision', note: '   ' },
  })
  assert.equal(
    emptyNoteAttempt.rppSubmissions.find((r) => r.id === 'rpp-test-nasrul-genap').status,
    'Menunggu Review',
    'Minta perbaikan tanpa catatan wajib ditolak'
  )

  // Step D: Kepsek SD mengirim catatan perbaikan valid
  const revNote = 'Mohon lengkapi rubrik penilaian praktik zakat dan lembar refleksi siswa.'
  st = simPresReducer(st, {
    type: 'REVIEW_RPP_SUBMISSION',
    payload: { id: 'rpp-test-nasrul-genap', decision: 'revision', note: revNote },
  })
  const afterRev = st.rppSubmissions.find((r) => r.id === 'rpp-test-nasrul-genap')
  assert.equal(afterRev.status, 'Perlu Perbaikan')
  assert.equal(afterRev.principalNote, revNote)
  assert.equal(afterRev.reviewedByName, kepsekSD.name)

  // Step E: Guru Nasrul melihat catatan di halaman pribadinya, sedangkan Aprilia TIDAK
  const nasrulView = selectSelfRppSubmissions({ ...st, currentUser: guruNasrul })
  assert.equal(nasrulView.find((r) => r.id === 'rpp-test-nasrul-genap')?.principalNote, revNote)
  assert.equal(selectSelfRevisionRppCount({ ...st, currentUser: guruNasrul }), 1)
  const apriliaView = selectSelfRppSubmissions({ ...st, currentUser: guruAprilia })
  assert.equal(apriliaView.some((r) => r.id === 'rpp-test-nasrul-genap'), false)

  // Step F: Guru Aprilia dilarang mengubah/menghapus dokumen milik Nasrul
  const hijackAttempt = simPresReducer(
    { ...st, currentUser: guruAprilia },
    { type: 'DELETE_RPP_SUBMISSION', payload: 'rpp-test-nasrul-genap' }
  )
  assert.equal(hijackAttempt.rppSubmissions.some((r) => r.id === 'rpp-test-nasrul-genap'), true)

  // Step G: Guru Nasrul mengunggah file revisi -> status kembali Menunggu Review, revisionCount = 1
  st = { ...st, currentUser: guruNasrul }
  st = simPresReducer(st, {
    type: 'UPDATE_RPP_SUBMISSION',
    payload: {
      id: 'rpp-test-nasrul-genap',
      fileName: 'RPM_PAI_6A_Genap_v2_REVISI.pdf',
      filePath: 'sd/2026-2027/genap/021718013_v2.pdf',
      fileSize: 235000,
      revisionNote: 'Rubrik penilaian praktik dan refleksi siswa sudah ditambahkan.',
    },
  })
  const afterResubmit = st.rppSubmissions.find((r) => r.id === 'rpp-test-nasrul-genap')
  assert.equal(afterResubmit.status, 'Menunggu Review')
  assert.equal(afterResubmit.revisionCount, 1)
  assert.equal(afterResubmit.reviewHistory.length, 3)

  // Step H: Kepsek SD menyetujui (Approve) -> status Disetujui & terkunci
  st = { ...st, currentUser: kepsekSD }
  st = simPresReducer(st, {
    type: 'REVIEW_RPP_SUBMISSION',
    payload: { id: 'rpp-test-nasrul-genap', decision: 'approve', note: 'Sudah lengkap dan layak dilanjutkan.' },
  })
  const approvedDoc = st.rppSubmissions.find((r) => r.id === 'rpp-test-nasrul-genap')
  assert.equal(approvedDoc.status, 'Disetujui')
  assert.equal(approvedDoc.reviewHistory.length, 4)

  // Step I: Dokumen yang sudah Disetujui terkunci dari ubah & hapus
  const mutateLocked = simPresReducer(
    { ...st, currentUser: guruNasrul },
    { type: 'UPDATE_RPP_SUBMISSION', payload: { id: 'rpp-test-nasrul-genap', title: 'Coba Ubah' } }
  )
  assert.equal(mutateLocked.rppSubmissions.find((r) => r.id === 'rpp-test-nasrul-genap').title, 'RPM PAI 6A Semester Genap')
  const deleteLocked = simPresReducer(
    { ...st, currentUser: guruNasrul },
    { type: 'DELETE_RPP_SUBMISSION', payload: 'rpp-test-nasrul-genap' }
  )
  assert.equal(deleteLocked.rppSubmissions.some((r) => r.id === 'rpp-test-nasrul-genap'), true)
})

await test('4. Rekap kepatuhan guru per semester hanya menghitung guru unit aktif', () => {
  const complianceSD = selectSemesterRppCompliance(
    { ...initialState, currentUser: kepsekSD },
    { academicYear: '2026/2027', semester: 'Ganjil' }
  )
  assert.ok(complianceSD.length >= 5)
  assert.ok(complianceSD.every((r) => r.unitId === 'sd'))
  const apriliaRow = complianceSD.find((r) => r.staffId === 110)
  assert.ok(apriliaRow)
  assert.ok(apriliaRow.roleTypes.includes('Wali Kelas'))
  assert.ok(apriliaRow.roleTypes.includes('Guru Mapel'))
  assert.equal(apriliaRow.approvedCount, 1)
  assert.equal(apriliaRow.revisionCount, 1)
  assert.equal(apriliaRow.overallStatus, 'Perlu Perbaikan')
})

await test('5. Validasi file, allowlist data URL Word, sanitasi pratinjau DOCX/HTML & mapping DB', () => {
  assert.equal(validateRppFile({ name: 'rpm.pdf', type: 'application/pdf', size: 1024 }), null)
  assert.equal(
    validateRppFile({
      name: 'rpp.docx',
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      size: 2048,
    }),
    null
  )
  assert.ok(validateRppFile({ name: 'malware.exe', type: 'application/x-msdownload', size: 100 }))
  assert.ok(validateRppFile({ name: 'terlalu_besar.pdf', type: 'application/pdf', size: MAX_RPP_FILE_SIZE + 1 }))
  assert.ok(validateRppFile({ name: 'kosong.pdf', type: 'application/pdf', size: 0 }))

  assert.equal(detectRppFileKind({ fileName: 'modul.pdf' }), 'pdf')
  assert.equal(detectRppFileKind({ fileName: 'modul.docx' }), 'docx')
  assert.equal(detectRppFileKind({ fileName: 'modul.doc' }), 'doc')
  assert.equal(detectRppFileKind({ fileName: 'scan.png' }), 'image')
  assert.equal(formatRppFileSize(2048), '2 KB')

  assert.ok(
    safeAttachmentUrl('data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,UEsDB')
  )
  assert.equal(safeAttachmentUrl('data:text/html,<script>alert(1)</script>'), null)

  // Sanitasi XSS pada parser DOCX XML & mock preview HTML
  const safeDocxHtml = convertDocxXmlToSafeHtml(
    '<w:body><w:p><w:r><w:t>&lt;script&gt;alert("xss")&lt;/script&gt;Materi Inti</w:t></w:r></w:p></w:body>',
    '<b>Judul</b>'
  )
  assert.equal(safeDocxHtml.includes('<script>'), false)
  assert.equal(safeDocxHtml.includes('<b>Judul</b>'), false)
  assert.ok(safeDocxHtml.includes('Materi Inti'))

  const mockHtml = buildMockRppPreviewHtml({
    title: '<img src=x onerror=alert(1)>RPM Aman',
    principalNote: '<script>steal()</script>Tambahkan asesmen',
    status: 'Perlu Perbaikan',
  })
  assert.equal(mockHtml.includes('<script>steal()</script>'), false)
  assert.equal(mockHtml.includes('<img src=x'), false)
  assert.ok(mockHtml.includes('Tambahkan asesmen'))

  // Round-trip mapping Supabase
  const sample = initialState.rppSubmissions[0]
  const row = rppSubmissionToRow(sample)
  const back = rowToRppSubmission(row)
  assert.equal(back.id, sample.id)
  assert.equal(back.unitId, sample.unitId)
  assert.equal(back.semester, sample.semester)
  assert.equal(back.status, sample.status)
})

await test('6. Migrasi 017 menegakkan RLS, trigger otoritas unit & private storage bucket', () => {
  const sql = readFileSync('supabase/migrations/017_rpp_rpm_submissions.sql', 'utf8')
  for (const marker of [
    'CREATE TABLE IF NOT EXISTS public.rpp_submissions',
    'public.enforce_rpp_review_rules()',
    'ENABLE ROW LEVEL SECURITY',
    'REVOKE ALL ON TABLE public.rpp_submissions FROM anon',
    'TO authenticated',
    "('rpp-documents', 'rpp-documents', false)",
    '(storage.foldername(name))[1] = public.get_current_user_unit()',
  ]) {
    assert.ok(sql.includes(marker), `Migrasi 017 wajib memuat ${marker}`)
  }
})

console.log('\n' + '='.repeat(80))
console.log(`HASIL AKHIR: ${passed} LULUS, ${failed} GAGAL`)
console.log('='.repeat(80))
