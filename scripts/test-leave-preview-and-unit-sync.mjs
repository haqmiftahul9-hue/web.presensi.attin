// ============================================================================
// UJI PRATINJAU FORMULIR CUTI & SURAT IZIN + SINKRONISASI PERSETUJUAN ANTAR-ROLE & UNIT
// ----------------------------------------------------------------------------
// Jalankan: node scripts/test-leave-preview-and-unit-sync.mjs
// ============================================================================

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createTestServer, loadRender } from './_test-server.mjs'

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

let lulus = 0
let gagal = 0

async function uji(nama, fn) {
  try {
    await fn()
    lulus += 1
    console.log(`LULUS  ${nama}`)
  } catch (err) {
    gagal += 1
    console.error(`GAGAL  ${nama}\n       ${err.message}`)
  }
}

const server = await createTestServer()
const { renderToString, createElement, MemoryRouter } = await loadRender(server)

const pdfModule = await server.ssrLoadModule('/src/utils/generateFormCutiPDF.js')
const { buildFormCutiPreviewHtml, getFormCutiFileName } = pdfModule

const jenisModule = await server.ssrLoadModule('/src/data/jenisIzinCuti.js')
const { buildPengajuan, hitungSisaKuota, isLeaveFullyApproved } = jenisModule

const storeModule = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const {
  SimPresProvider,
  simPresReducer,
  initialState,
  ROLE_SUPERADMIN,
  ROLE_KEPALA_SEKOLAH,
  ROLE_ADMIN_UNIT,
  ROLE_GURU,
  selectScopedLeaves,
  selectLeavesEnriched,
  selectSelfLeaves,
  selectActionablePendingLeavesCount,
  canRoleActOnLeave,
  buildLeaveApprovalPayload,
  authenticateCredentials,
} = storeModule

const DocumentViewerModal = (await server.ssrLoadModule('/src/components/DocumentViewerModal.jsx')).default
const LeaveDetailModal = (await server.ssrLoadModule('/src/components/LeaveDetailModal.jsx')).default
const MobilePersetujuanIzinPage = (await server.ssrLoadModule('/src/pages/mobile/MobilePersetujuanIzinPage.jsx')).default
const MobileIzinCutiPage = (await server.ssrLoadModule('/src/pages/mobile/MobileIzinCutiPage.jsx')).default
const MobileRiwayatPage = (await server.ssrLoadModule('/src/pages/mobile/MobileRiwayatPage.jsx')).default
const PengajuanIzinCutiPage = (await server.ssrLoadModule('/src/pages/PengajuanIzinCutiPage.jsx')).default

const URL_SURAT = 'https://proyek.supabase.co/storage/v1/object/public/leave-attachments/sd/2026-12/surat_dokter_uji.pdf'

const guruSD = initialState.staff.find((s) => s.unitId === 'sd' && s.status === 'Aktif')
const guruSMP = initialState.staff.find((s) => s.unitId === 'smp' && s.status === 'Aktif')
const kepsekSDUser = initialState.adminUsers.find((u) => u.role === ROLE_KEPALA_SEKOLAH && u.unitId === 'sd') || {
  id: 901,
  name: 'Drs. H. Ahmad Fauzi, M.Pd',
  username: 'kepalasd',
  niy: '019001013',
  role: ROLE_KEPALA_SEKOLAH,
  unitId: 'sd',
  status: 'Aktif',
}
const kepsekSMPUser = initialState.adminUsers.find((u) => u.role === ROLE_KEPALA_SEKOLAH && u.unitId === 'smp') || {
  id: 902,
  name: 'Dra. Hj. Nurhasanah, M.Pd',
  username: 'kepalasmp',
  niy: '019002014',
  role: ROLE_KEPALA_SEKOLAH,
  unitId: 'smp',
  status: 'Aktif',
}
const superadminUser = initialState.adminUsers.find((u) => u.role === ROLE_SUPERADMIN)

// ============================================================================
// 1. PRATINJAU FORMULIR CUTI (A4 HTML) & MODAL PREVIEW
// ============================================================================
await uji('buildFormCutiPreviewHtml menghasilkan pratinjau A4 lengkap dengan data & stempel digital', () => {
  const leaveCuti = {
    ...buildPengajuan({
      id: 7001,
      staffId: guruSD.id,
      jenis: 'Cuti Tahunan',
      mulai: '2026-12-10',
      selesai: '2026-12-12',
      alasan: 'Keperluan keluarga mendesak di luar kota',
      alamatCuti: 'Padang Panjang, Sumatera Barat',
      telpCuti: '081234567890',
    }),
    niy: guruSD.niy,
    unitId: 'sd',
    approvalKepsek: {
      status: 'Disetujui',
      approverName: kepsekSDUser.name,
      approverRole: 'Kepala Sekolah',
      catatan: 'Silakan koordinasi jadwal piket dengan wakil kurikulum',
    },
  }

  const html = buildFormCutiPreviewHtml({
    leave: leaveCuti,
    staff: guruSD,
    unit: { id: 'sd', nama: 'SDIT Attin Sumbar' },
    settings: initialState.settings,
    allStaff: initialState.staff,
    allLeaves: [leaveCuti],
  })

  assert.ok(html.includes('FORMULIR PERMOHONAN CUTI'), 'Judul formulir harus tampil')
  assert.ok(html.includes(guruSD.name), 'Nama pegawai harus tampil')
  assert.ok(html.includes('PENGAMBILAN CUTI TAHUNAN'), 'Seksi cuti tahunan harus tampil')
  assert.ok(html.includes('Padang Panjang, Sumatera Barat'), 'Alamat cuti harus tampil')
  assert.ok(html.includes('DISETUJUI DIGITAL'), 'Stempel persetujuan digital Kepsek harus tampil')
  assert.ok(html.includes('Silakan koordinasi jadwal piket'), 'Catatan Kepsek harus tampil di kolom catatan')

  const fname = getFormCutiFileName({ leave: leaveCuti, staff: guruSD })
  assert.ok(fname.startsWith('Form_Cuti_') && fname.endsWith('.pdf'))
})

await uji('DocumentViewerModal mode form-cuti merender pratinjau di layar beserta tombol Unduh PDF', () => {
  const leaveCuti = buildPengajuan({
    id: 7002,
    staffId: guruSD.id,
    jenis: 'Cuti Tahunan',
    mulai: '2026-12-14',
    selesai: '2026-12-15',
    alasan: 'Urusan keluarga',
  })
  const html = renderToString(createElement(DocumentViewerModal, {
    isOpen: true,
    onClose: () => {},
    leave: { ...leaveCuti, name: guruSD.name, niy: guruSD.niy, unitId: 'sd' },
    mode: 'form-cuti',
  }))

  assert.ok(html.includes('Pratinjau Formulir Permohonan Cuti Resmi'), 'Judul modal preview formulir cuti harus tampil')
  assert.ok(html.includes('Unduh Formulir Cuti (PDF)'), 'Tombol Unduh Formulir Cuti (PDF) harus tersedia setelah preview')
  assert.ok(html.includes('srcDoc='), 'Iframe pratinjau A4 harus dirender')
})

await uji('DocumentViewerModal mode lampiran merender pratinjau surat izin dan tombol Unduh Surat', () => {
  const html = renderToString(createElement(DocumentViewerModal, {
    isOpen: true,
    onClose: () => {},
    leave: {
      name: guruSD.name,
      jenis: 'Cuti Sakit',
      periode: '10 Des 2026',
      lampiranUrl: URL_SURAT,
      lampiranNama: 'surat_dokter_uji.pdf',
    },
    mode: 'lampiran',
  }))

  assert.ok(html.includes(URL_SURAT), 'URL surat izin harus dirender')
  assert.ok(html.includes('Unduh Surat'), 'Tombol Unduh Surat harus tampil')
})

await uji('LeaveDetailModal membuka Pratinjau Formulir sebelum unduh (bukan langsung download)', () => {
  const leaveCuti = buildPengajuan({
    id: 7003,
    staffId: guruSD.id,
    jenis: 'Cuti Tahunan',
    mulai: '2026-12-14',
    selesai: '2026-12-15',
    alasan: 'Keperluan keluarga',
  })
  const html = renderToString(createElement(LeaveDetailModal, {
    isOpen: true,
    onClose: () => {},
    leave: { ...leaveCuti, name: guruSD.name, niy: guruSD.niy, unitId: 'sd', unitName: 'SDIT Attin Sumbar' },
  }))

  assert.ok(html.includes('Pratinjau Formulir'), 'Tombol Pratinjau Formulir harus muncul di LeaveDetailModal')
})

await uji('Halaman Desktop & Mobile Persetujuan menampilkan tombol Pratinjau untuk Formulir Cuti & Surat Izin', () => {
  memory.set('simpres.auth.session', JSON.stringify({ v: 1, user: { username: 'superadmin' } }))

  const mobileHtml = renderToString(createElement(
    MemoryRouter,
    { initialEntries: ['/mobile/persetujuan-izin'] },
    createElement(SimPresProvider, null, createElement(MobilePersetujuanIzinPage)),
  ))
  assert.ok(mobileHtml.includes('Pratinjau') || mobileHtml.includes('Lihat Bukti'), 'Mobile persetujuan menyediakan pratinjau')

  const desktopHtml = renderToString(createElement(
    MemoryRouter,
    { initialEntries: ['/pengajuan-izin-dan-cuti'] },
    createElement(SimPresProvider, null, createElement(PengajuanIzinCutiPage)),
  ))
  assert.ok(desktopHtml.includes('Form Cuti (Preview)'), 'Tabel desktop menyediakan tombol Form Cuti (Preview)')
  assert.ok(desktopHtml.includes('Lihat Bukti'), 'Tabel desktop menyediakan tombol Lihat Bukti')
})

// ============================================================================
// 2. ISOLASI UNIT KETAT & SINKRONISASI PERSETUJUAN / PENOLAKAN ANTAR-ROLE
// ============================================================================
await uji('Isolasi unit ketat: pengajuan Guru SD hanya muncul di Unit SD dan Superadmin, tidak di SMP', () => {
  // Simulasikan pengajuan datang dari perangkat lain dengan staffId acak tapi unitId='sd' dan niy=guruSD.niy
  const remoteLeaveSD = {
    ...buildPengajuan({
      id: 8001,
      staffId: guruSMP.id, // sengaja dibuat bertabrakan dengan ID lokal SMP untuk uji proteksi NIY + unitId!
      jenis: 'Cuti Tahunan',
      mulai: '2026-12-10',
      selesai: '2026-12-11',
      alasan: 'Uji isolasi unit SD',
    }),
    niy: guruSD.niy,
    unitId: 'sd',
    unitName: 'SDIT Attin Sumbar',
    staffName: guruSD.name,
  }

  const baseState = {
    ...initialState,
    leaves: [remoteLeaveSD],
  }

  // 1. Kepala Sekolah SMP tidak boleh melihat maupun memproses pengajuan Guru SD
  const stateKepsekSMP = { ...baseState, currentUser: kepsekSMPUser, selectedUnitId: 'smp' }
  const leavesSMP = selectScopedLeaves(stateKepsekSMP)
  assert.equal(leavesSMP.some((l) => l.refId === remoteLeaveSD.refId), false, 'Pengajuan unit SD tidak boleh muncul di unit SMP')
  assert.equal(canRoleActOnLeave(stateKepsekSMP, remoteLeaveSD), false, 'Kepala Sekolah SMP tidak boleh memproses pengajuan unit SD')

  // 2. Kepala Sekolah SD melihat pengajuan Guru SD dengan identitas pegawai SD yang benar
  const stateKepsekSD = { ...baseState, currentUser: kepsekSDUser, selectedUnitId: 'sd' }
  const leavesSD = selectLeavesEnriched(stateKepsekSD)
  const itemSD = leavesSD.find((l) => l.refId === remoteLeaveSD.refId)
  assert.ok(itemSD, 'Kepala Sekolah SD harus melihat pengajuan Guru SD')
  assert.equal(itemSD.name, guruSD.name, 'Identitas pemohon harus cocok ke Guru SD via NIY')
  assert.equal(itemSD.unitId, 'sd')
  assert.equal(canRoleActOnLeave(stateKepsekSD, itemSD), true, 'Kepala Sekolah SD berhak menyetujui/menolak Tahap 1')
})

await uji('Kepala Sekolah tidak bisa menyetujui pengajuannya sendiri', () => {
  const kepsekOwnLeave = {
    ...buildPengajuan({
      id: 8002,
      staffId: kepsekSDUser.id,
      jenis: 'Izin Dinas',
      mulai: '2026-12-12',
      selesai: '2026-12-12',
      alasan: 'Rapat koordinasi dinas pendidikan',
    }),
    niy: kepsekSDUser.niy,
    unitId: 'sd',
  }
  const stateKepsekSD = { ...initialState, currentUser: kepsekSDUser, selectedUnitId: 'sd', leaves: [kepsekOwnLeave] }
  assert.equal(canRoleActOnLeave(stateKepsekSD, kepsekOwnLeave), false, 'Kepsek tidak boleh menyetujui pengajuannya sendiri')

  const stateSuperadmin = { ...initialState, currentUser: superadminUser, selectedUnitId: 'all', leaves: [kepsekOwnLeave] }
  assert.equal(canRoleActOnLeave(stateSuperadmin, kepsekOwnLeave), true, 'Superadmin berhak menyetujui pengajuan Kepsek')
})

await uji('Siklus penuh Guru -> Kepsek Setuju -> Superadmin Setuju memperbarui status, kuota, dan antrean secara tepat', () => {
  const cutiGuru = {
    ...buildPengajuan({
      id: 8003,
      staffId: guruSD.id,
      jenis: 'Cuti Tahunan',
      mulai: '2026-12-14',
      selesai: '2026-12-16', // 3 hari kerja (Senin, Selasa, Rabu)
      alasan: 'Urusan keluarga',
    }),
    niy: guruSD.niy,
    unitId: 'sd',
  }

  let state = { ...initialState, leaves: [cutiGuru] }

  // Cek awal oleh Kepsek SD
  let stateKepsekSD = { ...state, currentUser: kepsekSDUser, selectedUnitId: 'sd' }
  assert.equal(selectActionablePendingLeavesCount(stateKepsekSD), 1, 'Antrean Kepsek SD awalnya 1')

  // Tahap 1: Kepsek SD menyetujui
  const payload1 = buildLeaveApprovalPayload(stateKepsekSD, cutiGuru, { action: 'approve', note: 'Disetujui Kepsek SD' })
  state = simPresReducer(state, payload1.updateAction)

  stateKepsekSD = { ...state, currentUser: kepsekSDUser, selectedUnitId: 'sd' }
  assert.equal(selectActionablePendingLeavesCount(stateKepsekSD), 0, 'Setelah disetujui Kepsek, antrean Kepsek SD berkurang jadi 0')
  assert.equal(hitungSisaKuota(guruSD.id, 'Cuti Tahunan', state.leaves), 7, 'Kuota belum berkurang sebelum Superadmin menyetujui')

  // Tahap 2: Superadmin menyetujui final
  const stateSuperadmin = { ...state, currentUser: superadminUser, selectedUnitId: 'sd' }
  const targetForSA = selectLeavesEnriched(stateSuperadmin).find((l) => l.id === cutiGuru.id)
  assert.equal(canRoleActOnLeave(stateSuperadmin, targetForSA), true, 'Superadmin siap memproses Tahap 2')
  const payload2 = buildLeaveApprovalPayload(stateSuperadmin, targetForSA, { action: 'approve', note: 'Disetujui Yayasan' })
  state = simPresReducer(state, payload2.updateAction)

  const finalLeave = state.leaves.find((l) => l.id === cutiGuru.id)
  assert.equal(finalLeave.status, 'Disetujui')
  assert.equal(isLeaveFullyApproved(finalLeave), true, 'Status wajib terhitung disetujui penuh')
  assert.equal(hitungSisaKuota(guruSD.id, 'Cuti Tahunan', state.leaves), 4, 'Kuota Cuti Tahunan berkurang 3 hari (7 -> 4)')

  // Cek di sisi Guru SD
  const guruUser = { id: 500, niy: guruSD.niy, username: guruSD.niy, role: ROLE_GURU, unitId: 'sd', staffId: guruSD.id }
  const stateGuru = { ...state, currentUser: guruUser }
  const guruLeaves = selectSelfLeaves(stateGuru)
  assert.equal(guruLeaves[0].status, 'Disetujui')
  assert.equal(guruLeaves[0].approvalSuperadmin?.catatan, 'Disetujui Yayasan')
})

await uji('Superadmin menyetujui dulu pada Tahap 1 TIDAK memotong kuota dan tetap menunggu persetujuan Kepala Sekolah', () => {
  const cutiTahap1 = {
    ...buildPengajuan({
      id: 8004,
      staffId: guruSD.id,
      jenis: 'Cuti Tahunan',
      mulai: '2026-12-17',
      selesai: '2026-12-18', // 2 hari kerja
      alasan: 'Keperluan mendesak',
    }),
    niy: guruSD.niy,
    unitId: 'sd',
  }

  let state = { ...initialState, leaves: [cutiTahap1], currentUser: superadminUser, selectedUnitId: 'all' }
  const payloadSA = buildLeaveApprovalPayload(state, cutiTahap1, { action: 'approve', note: 'Disetujui Yayasan terlebih dahulu' })
  state = simPresReducer(state, payloadSA.updateAction)

  const afterSA = state.leaves.find((l) => l.id === cutiTahap1.id)
  assert.equal(afterSA.status, 'Menunggu Kepsek')
  assert.equal(afterSA.approvalSuperadmin?.status, 'Disetujui')
  assert.equal(afterSA.approvalKepsek?.status, 'Menunggu')
  assert.equal(isLeaveFullyApproved(afterSA), false)
  assert.equal(hitungSisaKuota(guruSD.id, 'Cuti Tahunan', state.leaves), 7, 'Kuota belum terpotong sebelum Kepsek menyetujui')

  const stateKepsekSD = { ...state, currentUser: kepsekSDUser, selectedUnitId: 'sd' }
  const stateSuperadminAfter = { ...state, currentUser: superadminUser, selectedUnitId: 'all' }
  assert.equal(canRoleActOnLeave(stateKepsekSD, afterSA), true, 'Kepala Sekolah tetap wajib memiliki tombol Setujui/Tolak')
  assert.equal(canRoleActOnLeave(stateSuperadminAfter, afterSA), false, 'Superadmin sudah menyetujui sehingga tidak bertindak ulang')

  const payloadKS = buildLeaveApprovalPayload(stateKepsekSD, afterSA, { action: 'approve', note: 'Disetujui Kepsek SD' })
  const stateFinal = simPresReducer(stateKepsekSD, payloadKS.updateAction)
  const finalLeave = stateFinal.leaves.find((l) => l.id === cutiTahap1.id)
  assert.equal(finalLeave.status, 'Disetujui')
  assert.equal(finalLeave.approvalKepsek?.status, 'Disetujui')
  assert.equal(finalLeave.approvalSuperadmin?.status, 'Disetujui')
  assert.equal(isLeaveFullyApproved(finalLeave), true)
  assert.equal(hitungSisaKuota(guruSD.id, 'Cuti Tahunan', stateFinal.leaves), 5, 'Kuota terpotong setelah kedua pihak menyetujui')
})

await uji('Login Kepala Sekolah lewat NIY atau username tetap mempertahankan role Kepala Sekolah dan bisa mengajukan cuti pribadi ke Superadmin', () => {
  const kepsekAccount = (initialState.userAccounts || []).find((a) => a.niy === kepsekSDUser.niy)
  assert.equal(kepsekAccount?.role, ROLE_KEPALA_SEKOLAH, 'Akun Kepsek di userAccounts harus memakai ROLE_KEPALA_SEKOLAH')

  const authByNiy = authenticateCredentials(initialState, kepsekSDUser.niy, kepsekSDUser.password || 'KepalaSekolah@2026')
  assert.equal(authByNiy.ok, true, 'Login Kepsek via NIY berhasil')
  assert.equal(authByNiy.user?.role, ROLE_KEPALA_SEKOLAH)

  const authByUsername = authenticateCredentials(initialState, kepsekSDUser.username, kepsekSDUser.password || 'KepalaSekolah@2026')
  assert.equal(authByUsername.ok, true, 'Login Kepsek via username berhasil')
  assert.equal(authByUsername.user?.role, ROLE_KEPALA_SEKOLAH)

  const kepsekStaff = initialState.staff.find((s) => s.niy === kepsekSDUser.niy)
  assert.ok(kepsekStaff, 'Data staff Kepala Sekolah SD ditemukan')

  const cutiKepsek = {
    ...buildPengajuan({
      id: 8006,
      staffId: kepsekStaff.id,
      jenis: 'Cuti Tahunan',
      mulai: '2026-12-23',
      selesai: '2026-12-24',
      alasan: 'Urusan keluarga Kepala Sekolah',
    }),
    niy: kepsekStaff.niy,
    unitId: kepsekStaff.unitId,
    role: ROLE_KEPALA_SEKOLAH,
    status: 'Menunggu Superadmin',
    tahapApproval: 2,
    approvalKepsek: {
      status: 'Disetujui',
      oleh: kepsekStaff.name,
      tanggal: '2026-12-08',
      catatan: 'Pengajuan pribadi Kepala Sekolah (langsung ke Superadmin)',
    },
  }

  const stateKepsek = { ...initialState, leaves: [cutiKepsek], currentUser: authByNiy.user, selectedUnitId: 'sd' }
  const stateSuperadmin = { ...initialState, leaves: [cutiKepsek], currentUser: superadminUser, selectedUnitId: 'all' }

  assert.equal(canRoleActOnLeave(stateKepsek, cutiKepsek), false, 'Kepala Sekolah tidak boleh menyetujui cutinya sendiri')
  assert.equal(canRoleActOnLeave(stateSuperadmin, cutiKepsek), true, 'Superadmin harus dapat menyetujui/menolak cuti Kepala Sekolah')
  assert.equal(selectSelfLeaves(stateKepsek).some((l) => l.id === cutiKepsek.id), true, 'Cuti pribadi Kepala Sekolah muncul di riwayat akun sendiri')

  const payloadSA = buildLeaveApprovalPayload(stateSuperadmin, cutiKepsek, { action: 'approve', note: 'Disetujui Yayasan untuk Kepsek' })
  const stateAfterSA = simPresReducer(stateSuperadmin, payloadSA.updateAction)
  const approvedKepsekLeave = stateAfterSA.leaves.find((l) => l.id === cutiKepsek.id)
  assert.equal(approvedKepsekLeave.status, 'Disetujui')
  assert.equal(selectSelfLeaves({ ...stateAfterSA, currentUser: authByNiy.user })[0].status, 'Disetujui')
})

await uji('Riwayat pengajuan di akun user terurut terbaru, terisolasi per akun, dan tampil di MobileIzinCutiPage & MobileRiwayatPage', () => {
  const guruUser = { id: 500, niy: guruSD.niy, username: guruSD.niy, role: ROLE_GURU, unitId: 'sd', staffId: guruSD.id }
  const olderLeave = {
    ...buildPengajuan({ id: 9001, staffId: guruSD.id, jenis: 'Izin Sakit', mulai: '2026-12-02', selesai: '2026-12-02', alasan: 'Demam' }),
    niy: guruSD.niy,
    unitId: 'sd',
    createdAt: '2026-12-01T08:00:00Z',
  }
  const newerLeave = {
    ...buildPengajuan({ id: 9002, staffId: guruSD.id, jenis: 'Cuti Tahunan', mulai: '2026-12-28', selesai: '2026-12-29', alasan: 'Cuti akhir tahun' }),
    niy: guruSD.niy,
    unitId: 'sd',
    createdAt: '2026-12-08T09:00:00Z',
  }
  const otherLeave = {
    ...buildPengajuan({ id: 9003, staffId: guruSMP.id, jenis: 'Izin Khusus', mulai: '2026-12-10', selesai: '2026-12-10', alasan: 'Acara keluarga' }),
    niy: guruSMP.niy,
    unitId: 'smp',
    createdAt: '2026-12-09T10:00:00Z',
  }

  const stateGuru = { ...initialState, leaves: [olderLeave, otherLeave, newerLeave], currentUser: guruUser }
  const selfLeaves = selectSelfLeaves(stateGuru)
  assert.equal(selfLeaves.length, 2, 'Hanya pengajuan milik user yang bersangkutan yang muncul')
  assert.equal(selfLeaves[0].id, 9002, 'Pengajuan terbaru muncul paling atas')
  assert.equal(selfLeaves[1].id, 9001)

  storageApi.setItem('simpres.auth.session', JSON.stringify({ v: 1, user: { username: guruSD.niy } }))
  try {
    const htmlIzin = renderToString(
      createElement(
        MemoryRouter,
        { initialEntries: ['/mobile/izin-cuti'] },
        createElement(SimPresProvider, null, createElement(MobileIzinCutiPage)),
      ),
    )
    assert.ok(htmlIzin.includes('Riwayat Pengajuan Saya'), 'MobileIzinCutiPage merender bagian Riwayat Pengajuan Saya')

    const htmlRiwayat = renderToString(
      createElement(
        MemoryRouter,
        { initialEntries: ['/mobile/riwayat'] },
        createElement(SimPresProvider, null, createElement(MobileRiwayatPage)),
      ),
    )
    assert.ok(
      htmlRiwayat.includes('Riwayat Pengajuan Cuti &amp; Izin Saya') || htmlRiwayat.includes('Riwayat Pengajuan Cuti & Izin Saya'),
      'MobileRiwayatPage merender riwayat pengajuan cuti/izin saya',
    )
  } finally {
    storageApi.removeItem('simpres.auth.session')
  }
})

await uji('Penolakan oleh Kepala Sekolah dengan alasan tersimpan dan terbaca di akun Guru', () => {
  const izinDitolak = {
    ...buildPengajuan({
      id: 8005,
      staffId: guruSD.id,
      jenis: 'Cuti Tahunan',
      mulai: '2026-12-21',
      selesai: '2026-12-22',
      alasan: 'Liburan keluarga',
    }),
    niy: guruSD.niy,
    unitId: 'sd',
  }
  let state = { ...initialState, leaves: [izinDitolak], currentUser: kepsekSDUser, selectedUnitId: 'sd' }
  const payload = buildLeaveApprovalPayload(state, izinDitolak, {
    action: 'reject',
    note: 'Jadwal bertepatan dengan ujian akhir semester unit SD',
  })
  state = simPresReducer(state, payload.updateAction)

  const updated = state.leaves.find((l) => l.id === izinDitolak.id)
  assert.equal(updated.status, 'Ditolak')
  assert.equal(updated.rejectedStage, 'kepsek')
  assert.equal(updated.approvalKepsek?.catatan, 'Jadwal bertepatan dengan ujian akhir semester unit SD')
  assert.equal(hitungSisaKuota(guruSD.id, 'Cuti Tahunan', state.leaves), 7, 'Pengajuan ditolak tidak memotong kuota')

  // Pastikan MobilePersetujuanIzinPage menggunakan dialog konfirmasi alasan saat Tolak
  const mobileApprovalSrc = readFileSync('src/pages/mobile/MobilePersetujuanIzinPage.jsx', 'utf8')
  assert.ok(mobileApprovalSrc.includes('Alasan Penolakan (Wajib Diisi)'), 'Mobile persetujuan mewajibkan alasan saat menolak')
})

await server.close()

console.log('='.repeat(80))
console.log(`Total: ${lulus + gagal}  |  Lulus: ${lulus}  |  Gagal: ${gagal}`)

if (gagal > 0) {
  console.error('\nPENGUJIAN GAGAL')
  process.exit(1)
}
console.log('\nSELURUH UJI PRATINJAU & SINKRONISASI PERSETUJUAN ANTAR-UNIT LULUS')
