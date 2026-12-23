import { createContext, useContext, useReducer, useMemo, useEffect, useRef } from 'react'
import {
  UNITS, STAFF, LEAVES, ADMIN_USERS, INITIAL_LOGS, INITIAL_ATTENDANCE_HISTORY,
  INITIAL_SETTINGS, WEEKLY_TREND, TREND_30, HOLIDAYS, buildFullStaff, buildAttendance, initialsOf,
} from '../data/seed.js'
import {
  buildEmployeeCard, buildEmployeeCards, cardQrValue, cardBarcodeValue,
  todayISO, addYears, DEFAULT_VALIDITY_YEARS, statusKepegawaianGroup,
} from '../data/employeeCard.js'
import { ambilPerubahanProfil, ringkasPerubahanProfil } from '../data/profilGuru.js'
import {
  calculateAttendanceStatus, calculateCheckoutStatus, jamKerjaRules, jamKeMenit, menitKeJam,
  labelJamKerja, tanggalISO, STATUS_TERLAMBAT, STATUS_TEPAT_WAKTU, STATUS_BELUM_PRESENSI,
} from '../data/jamKerja.js'
import { extractZonedParts, getTrustedNowOrFallback } from '../services/antiFakeTimeService.js'
import {
  isLeavePending, isLeaveApproved, isLeaveRejected,
} from '../data/jenisIzinCuti.js'
import {
  ambilLeaveDariSupabase, simpanLeaveKeSupabase, simpanBanyakLeaveKeSupabase, cancelLeaveInSupabase, refIdLeave,
  barisKeLeave, subscribeLeavesRealtime,
} from '../services/leaveService.js'
import {
  syncStaffToSupabase,
  deleteStaffFromSupabase,
  fetchStaffFromSupabase,
  syncHolidayToSupabase,
  deleteHolidayFromSupabase,
  fetchHolidaysFromSupabase,
  syncActivityLogToSupabase,
  syncPermissionMatrixToSupabase,
  flushPendingCoreSyncQueue,
  hasPendingStaffSync,
  subscribeStaffAndUsersRealtime,
} from '../services/coreMasterSyncService.js'
import { getPeriodeInfo } from '../utils/periodFormatter.js'
import { stripCredentialSecrets } from '../utils/passwordHash.js'
import {
  isStrictSupabaseAuthEnabled,
  signInWithSupabase,
  restoreSupabaseSession,
  refreshCurrentSupabaseUserProfile,
  updateSupabasePassword,
  signOutSupabase,
  subscribeSupabaseAuthState,
} from '../services/authService.js'
import {
  INITIAL_CLASSES,
  INITIAL_SUBJECTS,
  INITIAL_CLASS_SCHEDULES,
  INITIAL_STUDENTS,
  INITIAL_STUDENT_ATTENDANCES,
  INITIAL_GATE_DUTY_SCHEDULES,
  INITIAL_GATE_DUTY_ATTENDANCES,
  INITIAL_GATE_DUTY_LOGS,
  DEFAULT_GATE_DUTY_SETTINGS,
  GATE_DUTY_LABEL,
  GATE_DUTY_DEFAULT_START_TIME,
  GATE_DUTY_CUTOFF_TIME,
  INITIAL_SAFE_SCHOOL_REPORTS,
  INITIAL_SAFE_SCHOOL_SETTINGS,
  SAFE_SCHOOL_STATUSES,
  INITIAL_TEACHING_JOURNALS,
  INITIAL_HOMEROOM_JOURNALS,
  INITIAL_STAFF_DAILY_JOURNALS,
  INITIAL_RPP_SUBMISSIONS,
} from '../data/academicStudentSeed.js'
import { resolveClassAttendanceRows, countsFromRows } from '../services/attendanceSyncService.js'
import { validateGateDutySameDaySubmission } from '../services/gateDutyRecapService.js'
import {
  syncTeachingJournalToSupabase,
  deleteTeachingJournalFromSupabase,
  syncHomeroomJournalToSupabase,
  deleteHomeroomJournalFromSupabase,
  syncStaffDailyJournalToSupabase,
  deleteStaffDailyJournalFromSupabase,
  fetchJournalsFromSupabase,
} from '../services/journalService.js'
import {
  syncRppSubmissionToSupabase,
  deleteRppSubmissionFromSupabase,
  fetchRppSubmissionsFromSupabase,
  rowToRppSubmission,
  subscribeRppSubmissionsRealtime,
} from '../services/rppService.js'
import {
  PERSISTED_SAFE_SCHOOL_REPORTS_KEY,
  PERSISTED_SAFE_SCHOOL_SETTINGS_KEY,
  getAuthorizedSafeSchoolReports,
  saveSafeSchoolSettingsRemote,
  updateSafeSchoolReportStatusRemote,
} from '../services/safeSchoolService.js'
import {
  syncClassToSupabase,
  deleteClassFromSupabase,
  syncSubjectToSupabase,
  deleteSubjectFromSupabase,
  syncScheduleToSupabase,
  deleteScheduleFromSupabase,
  syncStudentToSupabase,
  syncStudentsBulkToSupabase,
  deleteStudentFromSupabase,
  syncStudentAttendancesToSupabase,
  syncGateDutyScheduleToSupabase,
  syncGateDutySchedulesBulkToSupabase,
  deleteGateDutyScheduleFromSupabase,
  syncGateDutyAttendanceToSupabase,
  deleteGateDutyAttendanceFromSupabase,
  syncGateDutySettingsToSupabase,
  syncGateDutyLogToSupabase,
  deleteGateDutyLogFromSupabase,
  computeGateDutyAttendanceKey,
  fetchSchoolModulesFromSupabase,
  flushPendingModuleSync,
  readPendingModuleSyncQueue,
  computeStudentAttendanceKey,
} from '../services/schoolModulesService.js'

import {
  syncUnitToSupabase,
  syncUnitsBulkToSupabase,
  deleteUnitFromSupabase,
  fetchUnitsFromSupabase,
  rowToUnit,
  syncGlobalSettingsToSupabase,
  fetchGlobalSettingsFromSupabase,
  flushPendingUnitAndSettingsSync,
  subscribeUnitsAndSettingsRealtime,
} from '../services/unitSettingsSyncService.js'
import { resetGeolocationSecurityCache } from '../services/antiFakeGpsService.js'

// Konversi jam <-> menit sekarang milik modul jam kerja. Alias di bawah hanya
// menjaga nama lama yang masih dipakai halaman lain.
export { jamKeMenit, menitKeJam }
export const jamToMenit = jamKeMenit

// ARSITEKTUR SATU SUMBER DATA:
// - Entitas kanonis hanya disimpan sekali (staff/units/leaves/adminUsers/logs/settings).
// - Presensi (attendance) BUKAN salinan tersimpan, melainkan TURUNAN dari state.staff
//   yang dibangun ulang setiap perubahan, sehingga tidak pernah bisa stale/sinkron.

export const PERMISSION_ACTIONS = ['view', 'add', 'edit', 'delete']

// Menu khusus aplikasi mobile. Dipisahkan dari menu portal supaya hak akses
// role Guru/Pegawai berdiri sendiri: lima halaman miliknya, tanpa satu pun menu
// administrasi.
export const MOBILE_MENU_OPTIONS = [
  { key: 'berandaMobile', label: 'Beranda Mobile' },
  { key: 'presensiMobile', label: 'Presensi Mobile' },
  { key: 'riwayatMobile', label: 'Riwayat Mobile' },
  { key: 'slipMobile', label: 'Slip Mobile' },
  { key: 'izinCutiMobile', label: 'Izin & Cuti Mobile' },
  { key: 'kartuIdMobile', label: 'Kartu ID Mobile' },
  { key: 'qrPresensiMobile', label: 'QR Presensi Mobile' },
  { key: 'profilMobile', label: 'Profil Mobile' },
  { key: 'akademikMobile', label: 'Akademik & Jadwal Mengajar Mobile' },
  { key: 'jurnalMengajarMobile', label: 'Jurnal Mengajar Mobile' },
  { key: 'jurnalHarianMobile', label: 'Jurnal Harian Pegawai Mobile' },
  { key: 'rppRpmMobile', label: 'Upload RPP/RPM Mobile' },
  { key: 'kehadiranSiswaMobile', label: 'Kehadiran Siswa Mobile' },
  { key: 'piketGerbangMobile', label: 'Piket Gerbang Mobile' },
]

export const PERMISSION_MATRIX = {
  Superadmin: {
    aksesDeny: ['view'],
    dashboard: ['view', 'add', 'edit', 'delete'],
    manajemenUnit: ['view', 'add', 'edit', 'delete'],
    manajemenAdminUser: ['view', 'add', 'edit', 'delete'],
    dataGuruPegawai: ['view', 'add', 'edit', 'delete'],
    cetakKartuId: ['view', 'add'],
    presensi: ['view', 'add', 'edit', 'delete'],
    rekapLaporan: ['view', 'add', 'edit', 'delete'],
    rankingKehadiran: ['view', 'add', 'edit', 'delete'],
    pengajuanIzinCuti: ['view', 'add', 'edit', 'delete'],
    logAktivitas: ['view', 'add', 'edit', 'delete'],
    pengaturanGlobal: ['view', 'add', 'edit', 'delete'],
    presensiManual: ['view', 'add'],
    attendanceApprovals: ['view', 'add', 'edit', 'delete'],
    editPresensi: ['view', 'edit', 'delete'],
    berandaMobile: ['view'],
    presensiMobile: ['view', 'add'],
    riwayatMobile: ['view'],
    slipMobile: ['view'],
    izinCutiMobile: ['view', 'add'],
    kartuIdMobile: ['view', 'add'],
    qrPresensiMobile: ['view'],
    profilMobile: ['view', 'edit'],
    akademikKelas: ['view', 'add', 'edit', 'delete'],
    akademikMapel: ['view', 'add', 'edit', 'delete'],
    akademikJadwal: ['view', 'add', 'edit', 'delete'],
    akademikJurnal: ['view', 'add', 'edit', 'delete'],
    akademikRpp: ['view'],
    kesiswaanSiswa: ['view', 'add', 'edit', 'delete'],
    kesiswaanKehadiran: ['view', 'add', 'edit'],
    sekolahAman: ['view', 'add', 'edit', 'delete'],
    piketGerbang: ['view', 'add', 'edit', 'delete'],
    akademikMobile: ['view'],
    jurnalMengajarMobile: ['view', 'add', 'edit', 'delete'],
    jurnalHarianMobile: ['view', 'add', 'edit', 'delete'],
    rppRpmMobile: ['view', 'add', 'edit', 'delete'],
    kehadiranSiswaMobile: ['view', 'add', 'edit'],
    piketGerbangMobile: ['view', 'add'],
  },
  'Admin Unit': {
    aksesDeny: ['view'],
    dashboard: ['view'],
    manajemenUnit: [],
    manajemenAdminUser: [],
    // Admin Unit mengelola data guru/pegawai khusus unitnya sendiri
    // (tambah, edit, import, reset sandi/wajah, aktif/nonaktifkan).
    // Hapus permanen & ubah role struktural tetap khusus Superadmin.
    dataGuruPegawai: ['view', 'add', 'edit'],
    cetakKartuId: [],
    presensi: [],
    presensiManual: ['view', 'add'],
    attendanceApprovals: [],
    editPresensi: [],
    // Khusus Rekap Presensi unitnya sendiri (Rekap Izin/Cuti disembunyikan).
    rekapLaporan: ['view'],
    rankingKehadiran: [],
    pengajuanIzinCuti: [],
    logAktivitas: [],
    pengaturanGlobal: [],
    // 8 menu mobile layanan mandiri pegawai (pribadi).
    berandaMobile: ['view'],
    presensiMobile: ['view', 'add'],
    riwayatMobile: ['view'],
    slipMobile: ['view'],
    izinCutiMobile: ['view', 'add'],
    kartuIdMobile: ['view', 'add'],
    qrPresensiMobile: ['view'],
    profilMobile: ['view', 'edit'],
    akademikKelas: [],
    akademikMapel: [],
    akademikJadwal: [],
    akademikJurnal: [],
    akademikRpp: [],
    kesiswaanSiswa: [],
    kesiswaanKehadiran: [],
    sekolahAman: [],
    piketGerbang: [],
    akademikMobile: [],
    jurnalMengajarMobile: [],
    jurnalHarianMobile: [],
    rppRpmMobile: [],
    kehadiranSiswaMobile: [],
    piketGerbangMobile: [],
  },
  Guru: {
    aksesDeny: ['view'],
    // Hanya halaman-halaman mobile. Menu portal sengaja kosong: meski secara
    // teknis masih 'view', role mobile tidak pernah bisa mencapainya karena
    // canAccessPath() menolak path di luar /mobile/*.
    berandaMobile: ['view'],
    presensiMobile: ['view'],
    riwayatMobile: ['view'],
    slipMobile: ['view'],
    izinCutiMobile: ['view', 'add'],
    // Kartu ID & QR Presensi: 'add' dipakai untuk mengunduh PDF kartu miliknya
    // sendiri. Datanya tetap milik sendiri — selector selectSelfStaff().
    kartuIdMobile: ['view', 'add'],
    qrPresensiMobile: ['view'],
    profilMobile: ['view'],
    dashboard: ['view'],
    manajemenUnit: [],
    manajemenAdminUser: [],
    dataGuruPegawai: [],
    cetakKartuId: [],
    presensi: ['view'],
    rekapLaporan: ['view'],
    rankingKehadiran: [],
  pengajuanIzinCuti: ['view', 'add'],
  logAktivitas: [],
  pengaturanGlobal: [],
    akademikKelas: [],
    akademikMapel: [],
    akademikJadwal: [],
    akademikJurnal: [],
    akademikRpp: [],
    kesiswaanSiswa: [],
    kesiswaanKehadiran: [],
    sekolahAman: [],
    piketGerbang: [],
    akademikMobile: ['view'],
    jurnalMengajarMobile: ['view', 'add', 'edit', 'delete'],
    jurnalHarianMobile: ['view', 'add', 'edit', 'delete'],
    rppRpmMobile: ['view', 'add', 'edit', 'delete'],
    kehadiranSiswaMobile: ['view', 'add', 'edit'],
    piketGerbangMobile: ['view', 'add'],
  },
  'Kepala Sekolah': {
    aksesDeny: ['view'],
    berandaMobile: ['view'],
    presensiMobile: ['view'],
    riwayatMobile: ['view'],
    slipMobile: ['view'],
    izinCutiMobile: ['view', 'add'],
    kartuIdMobile: ['view', 'add'],
    qrPresensiMobile: ['view'],
    profilMobile: ['view'],
    dashboard: ['view'],
    manajemenUnit: [],
    manajemenAdminUser: [],
    dataGuruPegawai: [],
    cetakKartuId: [],
    presensi: ['view'],
    attendanceApprovals: ['view', 'edit'],
    rekapLaporan: [],
    rankingKehadiran: [],
    pengajuanIzinCuti: ['view', 'edit'],
    logAktivitas: [],
    pengaturanGlobal: [],
    akademikKelas: ['view', 'add', 'edit', 'delete'],
    akademikMapel: ['view', 'add', 'edit', 'delete'],
    akademikJadwal: ['view', 'add', 'edit', 'delete'],
    akademikJurnal: ['view', 'add', 'edit'],
    akademikRpp: ['view', 'edit'],
    kesiswaanSiswa: ['view', 'add', 'edit', 'delete'],
    kesiswaanKehadiran: ['view', 'add', 'edit'],
    sekolahAman: ['view', 'add', 'edit', 'delete'],
    piketGerbang: ['view', 'add', 'edit'],
    akademikMobile: ['view'],
    jurnalMengajarMobile: ['view', 'add', 'edit'],
    jurnalHarianMobile: ['view', 'add', 'edit'],
    rppRpmMobile: ['view', 'add', 'edit'],
    kehadiranSiswaMobile: ['view', 'add', 'edit'],
    piketGerbangMobile: ['view', 'add'],
  },
  'Petugas Presensi': {
    aksesDeny: ['view'],
    dashboard: ['view'],
    manajemenUnit: [],
    manajemenAdminUser: [],
    dataGuruPegawai: ['view'],
    cetakKartuId: [],
    presensi: ['view', 'add', 'edit'],
    rekapLaporan: ['view'],
    rankingKehadiran: ['view'],
    pengajuanIzinCuti: ['view'],
    logAktivitas: ['view'],
    pengaturanGlobal: [],
    akademikKelas: [],
    akademikMapel: [],
    akademikJadwal: [],
    kesiswaanSiswa: [],
    kesiswaanKehadiran: [],
    sekolahAman: [],
    piketGerbang: ['view', 'add'],
    piketGerbangMobile: ['view', 'add'],
  },
}

// Hanya Superadmin yang boleh berpindah unit. Role lain terkunci ke unit akunnya.
//
// Tiga role utama sistem, dipakai sebagai kode kanonik di seluruh aplikasi:
//
//   SUPERADMIN    -> seluruh unit + administrasi (desktop)
//   ADMIN_UNIT    -> satu unit (desktop)
//   GURU_PEGAWAI  -> data pribadi & presensi (mobile)
//
// Nilai stringnya tetap sama dengan data yang sudah ada ("Superadmin",
// "Admin Unit", "Guru") supaya permissionMatrix dan data lama tidak berubah
// arti; penamaan kode dipakai saat menulis relasi akun.
export const ROLE_SUPERADMIN = 'Superadmin'
export const ROLE_ADMIN_UNIT = 'Admin Unit'
export const ROLE_GURU_PEGAWAI = 'Guru'
export const ROLE_PETUGAS_PRESENSI = 'Petugas Presensi'
export const ROLE_KEPALA_SEKOLAH = 'Kepala Sekolah'

// Alias lama; LOGIN memakai kode kanon di atas.
export const ROLE_GURU = ROLE_GURU_PEGAWAI

export const ROLE_CODES = {
  SUPERADMIN: ROLE_SUPERADMIN,
  ADMIN_UNIT: ROLE_ADMIN_UNIT,
  GURU_PEGAWAI: ROLE_GURU_PEGAWAI,
  PETUGAS_PRESENSI: ROLE_PETUGAS_PRESENSI,
  KEPALA_SEKOLAH: ROLE_KEPALA_SEKOLAH,
}

// Variance penulisan role yang bisa muncul dari data impor atau form lama.
// Semua dipetakan ke kode kanonik, sehingga "Guru/Pegawai", "Staff", atau
// "Pegawai" tidak pernah membuat akun yang gagal dikenali.
const ROLE_ALIASES = {
  superadmin: ROLE_SUPERADMIN,
  'super admin': ROLE_SUPERADMIN,
  administrator: ROLE_SUPERADMIN,
  admin: ROLE_ADMIN_UNIT,
  'admin unit': ROLE_ADMIN_UNIT,
  adminunit: ROLE_ADMIN_UNIT,
  'admin_unit': ROLE_ADMIN_UNIT,
  'unit admin': ROLE_ADMIN_UNIT,
  'admin sekolah': ROLE_ADMIN_UNIT,
  'admin sd': ROLE_ADMIN_UNIT,
  'admin smp': ROLE_ADMIN_UNIT,
  'admin sma': ROLE_ADMIN_UNIT,
  'admin tk': ROLE_ADMIN_UNIT,
  'administrator unit': ROLE_ADMIN_UNIT,
  'staf admin': ROLE_ADMIN_UNIT,
  'staff admin': ROLE_ADMIN_UNIT,
  guru: ROLE_GURU_PEGAWAI,
  guru_pegawai: ROLE_GURU_PEGAWAI,
  'guru/pegawai': ROLE_GURU_PEGAWAI,
  'guru pegawai': ROLE_GURU_PEGAWAI,
  gurupegawai: ROLE_GURU_PEGAWAI,
  staff: ROLE_GURU_PEGAWAI,
  pegawai: ROLE_GURU_PEGAWAI,
  employee: ROLE_GURU_PEGAWAI,
  teacher: ROLE_GURU_PEGAWAI,
  petugas: ROLE_PETUGAS_PRESENSI,
  petugas_presensi: ROLE_PETUGAS_PRESENSI,
  'petugas presensi': ROLE_PETUGAS_PRESENSI,
  'kepala sekolah': ROLE_KEPALA_SEKOLAH,
  'kepala_sekolah': ROLE_KEPALA_SEKOLAH,
  kepala_sekolah: ROLE_KEPALA_SEKOLAH,
  kepalasekolah: ROLE_KEPALA_SEKOLAH,
  kepsek: ROLE_KEPALA_SEKOLAH,
  'kepala unit': ROLE_KEPALA_SEKOLAH,
  'kepala_unit': ROLE_KEPALA_SEKOLAH,
  kepalaunit: ROLE_KEPALA_SEKOLAH,
}

/**
 * Kode role kanonik dari berbagai kemungkinan penulisan. Nilai tak dikenal
 * dikembalikan apa adanya supaya pemanggil bisa menolak dengan alasan yang
 * jelas, bukan diam-diam menganggap role tertentu.
 */
export function normalisasiRole(value) {
  const mentah = String(value ?? '').trim()
  if (!mentah) return ''
  const lower = mentah.toLowerCase().replace(/\s+/g, ' ')
  if (ROLE_ALIASES[lower]) return ROLE_ALIASES[lower]
  if (lower.includes('superadmin') || lower.includes('super admin')) return ROLE_SUPERADMIN
  // Wakil Kepala Sekolah / Wakasek / Waka tetap dipetakan ke Guru/Pegawai agar
  // tidak membuka modul rahasia Sekolah Aman, lalu diberi otoritas Piket Gerbang.
  if (/\b(wakil\s+kepala|wakasek|waka)\b/i.test(lower)) return ROLE_GURU_PEGAWAI
  if (lower.includes('kepala') || lower.includes('kepsek')) return ROLE_KEPALA_SEKOLAH
  if (
    lower === 'admin' ||
    lower.includes('admin unit') ||
    lower.includes('unit admin') ||
    lower.includes('admin sekolah') ||
    lower.startsWith('admin ') ||
    lower.endsWith(' admin') ||
    lower.includes('administrator')
  ) {
    return ROLE_ADMIN_UNIT
  }
  if (lower.includes('petugas')) return ROLE_PETUGAS_PRESENSI
  if (
    lower.startsWith('guru') ||
    lower.includes('guru') ||
    lower.includes('pengajar') ||
    lower.includes('wali kelas') ||
    lower.includes('laboran') ||
    lower.includes('staf') ||
    lower.includes('tu') ||
    lower.includes('pegawai')
  ) {
    return ROLE_GURU_PEGAWAI
  }
  return mentah
}

/** Role struktural yang hanya dapat ditetapkan/dihapus/direset oleh Superadmin. */
export function isStructuralAdminRole(role) {
  return [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH].includes(normalisasiRole(role))
}

/** Apakah pengguna aktif boleh mengelola (edit/nonaktif/reset sandi/wajah) baris pegawai ini. */
export function canAdminUnitManageStaff(state, targetStaff) {
  if (!targetStaff) return false
  const role = selectCurrentUserRole(state)
  if (role === ROLE_SUPERADMIN) return true
  if (role !== ROLE_ADMIN_UNIT) return false
  const activeUnitId = selectActiveUnitId(state)
  if (!activeUnitId || activeUnitId === ALL_UNITS) return false
  if (targetStaff.unitId !== activeUnitId) return false
  return !isStructuralAdminRole(targetStaff.role)
}

/** Kode role ada di daftar role aplikasi? Dipakai authenticateCredentials. */
export function roleDikenal(role) {
  return Object.values(ROLE_CODES).includes(normalisasiRole(role))
}

// ===== AKUN PEGAWAI (USER ACCOUNTS) =====
//
// Satu baris akun untuk setiap pegawai, dibuat otomatis dari data pegawai.
// Inilah relasi yang diminta modul autentikasi:
//
//   Pegawai (staff.id)  ->  Akun (userAccounts.pegawai_id)
//   Akun.username       ->  NIY pegawai
//   Akun.role           ->  GURU_PEGAWAI
//   Akun.unitId         ->  unit pegawai
//
// Akun inilah satu-satunya sumber kredensial pegawai: login, ganti kata sandi,
// dan status akun semuanya membaca/menulis tabel ini.

/** Bangun satu akun user dari baris pegawai. */
export function buildUserAccount(staff, { credentials = null, role, password, mustChangePassword } = {}) {
  const roleKanon = normalisasiRole(role || staff.role || ROLE_GURU_PEGAWAI)
  const finalPassword = password || credentials?.password || staff.niy
  const finalMustChange = mustChangePassword !== undefined
    ? Boolean(mustChangePassword)
    : (credentials ? Boolean(credentials.mustChangePassword) : false)
  return {
    id: `USR-${staff.id}`,
    username: staff.niy,
    niy: staff.niy,
    email: staff.email || '',
    password: finalPassword,
    role: roleKanon,
    unitId: staff.unitId ?? null,
    pegawaiId: staff.id,
    // Status akun mengikuti keaktifan pegawai: pegawai Nonaktif tidak login.
    status: staff.status === 'Aktif' ? 'Aktif' : 'Nonaktif',
    isStaffAccount: true,
    // Akun pegawai TIDAK dipaksa mengganti kata sandi saat login pertama: guru
    // dan pegawai harus bisa langsung masuk ke aplikasi mobile setelah
    // kata sandi awal dipakai. Aturan wajib-ganti tetap berlaku untuk akun portal
    // (Superadmin/Admin Unit/Petugas) yang dibuat lewat Manajemen Admin.
    mustChangePassword: finalMustChange,
  }
}

export function buildUserAccounts(staffList, credentialsByStaffId = {}) {
  return (staffList || [])
    .filter((s) => s.niy)
    .map((s) => buildUserAccount(s, { credentials: credentialsByStaffId[s.id] || null }))
}

/** Tambah/perbarui akun milik seorang pegawai (dipakai reducer). */
function upsertUserAccount(accounts, staff, { action, role, password, mustChangePassword } = {}) {
  if (!staff?.niy) return accounts
  const list = accounts || []
  const tanpaIni = list.filter((a) => a.pegawaiId !== staff.id && a.niy !== staff.niy)
  const lama = list.find((a) => a.pegawaiId === staff.id || a.niy === staff.niy)
  if (action === 'delete') return tanpaIni
  const finalPassword = password !== undefined ? password : (lama?.password || staff.niy)
  const finalMustChange = mustChangePassword !== undefined
    ? Boolean(mustChangePassword)
    : (lama ? Boolean(lama.mustChangePassword) : false)
  const akun = buildUserAccount(staff, {
    credentials: { password: finalPassword, mustChangePassword: finalMustChange },
    password: finalPassword,
    mustChangePassword: finalMustChange,
    role: role || staff.role || lama?.role || ROLE_GURU_PEGAWAI,
  })
  return [...tanpaIni, akun]
}

/** Akun user milik seorang pegawai, atau null. */
export function selectUserAccountByStaffId(state, staffId) {
  if (staffId == null) return null
  return (state.userAccounts || []).find((a) => a.pegawaiId === staffId) || null
}

/** Daftar akun pegawai yang belum pernah punya akun user (diagnostik). */
export function selectPegawaiTanpaAkun(state) {
  return (state.staff || []).filter(
    (s) => s.niy && !selectUserAccountByStaffId(state, s.id),
  )
}

// ===== MODE APLIKASI =====
//
// SimPres punya dua aplikasi dengan bentuk berbeda, dipisah berdasarkan role:
//
// - 'desktop' : sidebar + halaman tabel lengkap. Superadmin (seluruh unit +
//   administrasi), Admin Unit (unit sendiri), Petugas Presensi.
// - 'mobile'  : header lengket + bottom navigation, kolom 390px. Guru/Pegawai.
//
// Mode ini satu sumber kebenaran: guard rute, Layout, dan sidebar membacanya dari
// sini, sehingga tidak ada lagi peran yang bisa membuka dua bentuk aplikasi.
export const MODE_DESKTOP = 'desktop'
export const MODE_MOBILE = 'mobile'

export const ROLE_APP_MODE = {
  [ROLE_SUPERADMIN]: MODE_DESKTOP,
  [ROLE_ADMIN_UNIT]: MODE_MOBILE,
  [ROLE_PETUGAS_PRESENSI]: MODE_DESKTOP,
  [ROLE_GURU]: MODE_MOBILE,
  [ROLE_KEPALA_SEKOLAH]: MODE_MOBILE,
}

// Halaman tujuan setelah login untuk tiap role (lihat ROLE_HOME_CANDIDATES
// untuk daftar cadangan ketika menu utama tidak berwenang). Superadmin,
// Admin Unit, dan Petugas semuanya masuk ke dashboard desktop; Guru/Pegawai
// masuk ke aplikasi mobile.
export const ROLE_HOME_PATH = {
  [ROLE_SUPERADMIN]: '/superadmin',
  [ROLE_ADMIN_UNIT]: '/mobile/home',
  [ROLE_PETUGAS_PRESENSI]: '/dashboard',
  [ROLE_GURU_PEGAWAI]: '/mobile/home',
  [ROLE_KEPALA_SEKOLAH]: '/mobile/home',
}

// Peta path -> menu key. Dipakai bersama oleh guard rute dan penentuan
// halaman tujuan setelah login, supaya keduanya memakai satu daftar yang sama.
export const ROUTE_MENU_KEYS = {
  // Modul mobile Guru/Pegawai (prefix /mobile), memakai menu key sendiri.
  '/mobile/home': 'berandaMobile',
  '/mobile/presensi': 'presensiMobile',
  '/mobile/riwayat': 'riwayatMobile',
  '/mobile/slip': 'slipMobile',
  '/mobile/izin-cuti': 'izinCutiMobile',
  '/mobile/persetujuan-izin': 'pengajuanIzinCuti',
  '/mobile/kartu-id': 'kartuIdMobile',
  '/mobile/qr': 'qrPresensiMobile',
  '/mobile/profil': 'profilMobile',
  // Modul mobile tambahan untuk Pimpinan & Admin
  '/mobile/admin-monitoring': 'presensi',
  '/mobile/admin-scan': 'presensi',
  '/mobile/admin-presensi-manual': 'presensiManual',
  '/mobile/admin-rekap': 'rekapLaporan',
  '/mobile/admin-staff': 'dataGuruPegawai',
  '/mobile/persetujuan-presensi-manual': 'attendanceApprovals',
  // Modul Akademik, Kesiswaan, Piket Gerbang & Sekolah Aman (Mobile)
  '/mobile/akademik': 'akademikMobile',
  '/mobile/jurnal-mengajar': 'jurnalMengajarMobile',
  '/mobile/jurnal-harian': 'jurnalHarianMobile',
  '/mobile/supervisi-jurnal': 'akademikJurnal',
  '/mobile/rpp-rpm': 'rppRpmMobile',
  '/mobile/supervisi-rpp-rpm': 'akademikRpp',
  '/mobile/kehadiran-siswa': 'kehadiranSiswaMobile',
  '/mobile/piket-gerbang': 'piketGerbangMobile',
  '/mobile/sekolah-aman': 'sekolahAman',
  // Halaman terminal "akses tidak tersedia". Setiap role punya izin 'view',
  // supaya tujuan redirect selalu punya tempat mendarat yang tidak ditolak.
  '/403': 'aksesDeny',
  // Dashboard desktop, dipisah per mode peran.
  '/superadmin': 'dashboard',
  '/dashboard': 'dashboard',
  // Dashboard Overview: sidebar sendiri + konten mengisi viewport. Memakai izin
  // menu 'dashboard' yang sama agar role portal yang boleh lihat dashboard bisa
  // membukanya tanpa menambah permission baru.
  '/dashboard-overview': 'dashboard',
  // Modul portal desktop.
  '/unit-sd-islam-rj': 'manajemenUnit',
  '/manajemen-admin-user': 'manajemenAdminUser',
  '/data-guru-dan-pegawai': 'dataGuruPegawai',
  '/cetak-kartu-id': 'cetakKartuId',
  '/presensi': 'presensi',
  '/presensi-scan': 'presensi',
  '/presensi-manual': 'presensiManual',
  '/attendance-approvals': 'attendanceApprovals',
  '/edit-presensi': 'editPresensi',
  '/rekap-dan-laporan': 'rekapLaporan',
  '/ranking-kehadiran': 'rankingKehadiran',
  '/pengajuan-izin-dan-cuti': 'pengajuanIzinCuti',
  '/log-aktivitas': 'logAktivitas',
  '/pengaturan-global': 'pengaturanGlobal',
  // Modul Baru: Akademik, Kesiswaan, Sekolah Aman, & Piket Gerbang (Desktop)
  '/akademik/kelas': 'akademikKelas',
  '/akademik/mata-pelajaran': 'akademikMapel',
  '/akademik/jadwal-pelajaran': 'akademikJadwal',
  '/akademik/jurnal-mengajar': 'akademikJurnal',
  '/akademik/rpp-rpm': 'akademikRpp',
  '/kesiswaan/data-siswa': 'kesiswaanSiswa',
  '/kesiswaan/kehadiran-siswa': 'kesiswaanKehadiran',
  '/kesiswaan/sekolah-aman': 'sekolahAman',
  '/piket-gerbang': 'piketGerbang',
}

// Pembatasan role per path (pertahanan kedua). PERMISSION_MENU_KEYS sudah
// menyembunyikan menu, daftar ini menutup jalur kedua: membuka URL langsung.
// Role yang tidak terdaftar di sini bebas, tetapi tetap harus lolos permission
// menu lewat ROUTE_MENU_KEYS.
const ROLE_BEARING_ROLES = [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_PETUGAS_PRESENSI]

export const ROUTE_ROLES = {
  '/superadmin': [ROLE_SUPERADMIN],
  '/unit-sd-islam-rj': [ROLE_SUPERADMIN],
  '/manajemen-admin-user': [ROLE_SUPERADMIN],
  '/pengaturan-global': [ROLE_SUPERADMIN],
  '/attendance-approvals': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH],
  '/cetak-kartu-id': [ROLE_SUPERADMIN],
  '/presensi-manual': [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT],
  '/edit-presensi': [ROLE_SUPERADMIN],
  '/presensi-scan': [ROLE_SUPERADMIN, ROLE_PETUGAS_PRESENSI],
  '/rekap-dan-laporan': [ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_PETUGAS_PRESENSI],
  // Akademik, Kesiswaan, Piket Gerbang & Sekolah Aman
  '/akademik/kelas': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH],
  '/akademik/mata-pelajaran': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH],
  '/akademik/jadwal-pelajaran': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH],
  '/akademik/jurnal-mengajar': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH],
  '/akademik/rpp-rpm': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH],
  '/kesiswaan/data-siswa': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH],
  '/kesiswaan/kehadiran-siswa': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH],
  '/kesiswaan/sekolah-aman': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH],
  '/piket-gerbang': [ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI],
  // Seluruh prefix /mobile dapat diakses oleh semua role terdaftar
  '/mobile': [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_ADMIN_UNIT, ROLE_SUPERADMIN, ROLE_PETUGAS_PRESENSI],
  '/mobile/persetujuan-izin': [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
  '/mobile/persetujuan-presensi-manual': [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
  '/mobile/admin-monitoring': [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN, ROLE_PETUGAS_PRESENSI],
  '/mobile/admin-scan': [ROLE_SUPERADMIN, ROLE_PETUGAS_PRESENSI],
  '/mobile/admin-presensi-manual': [ROLE_ADMIN_UNIT, ROLE_SUPERADMIN],
  '/mobile/admin-rekap': [ROLE_ADMIN_UNIT, ROLE_SUPERADMIN],
  '/mobile/admin-staff': [ROLE_ADMIN_UNIT, ROLE_SUPERADMIN],
  '/mobile/akademik': [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
  '/mobile/jurnal-mengajar': [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
  '/mobile/jurnal-harian': [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
  '/mobile/supervisi-jurnal': [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
  '/mobile/rpp-rpm': [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
  '/mobile/supervisi-rpp-rpm': [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
  '/mobile/kehadiran-siswa': [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
  '/mobile/piket-gerbang': [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI, ROLE_SUPERADMIN],
  '/mobile/sekolah-aman': [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN],
}

function normalizeRoutePath(path) {
  const raw = String(path || '').trim()
  if (!raw) return ''
  return raw.length > 1 ? raw.replace(/\/+$/, '') : raw
}

/** Role yang boleh membuka sebuah path, atau null bila path tidak membatasi role. */
export function roleBolehPath(path, role) {
  const p = normalizeRoutePath(path)
  const normRole = normalisasiRole(role)
  if (p === '/kesiswaan/sekolah-aman' || p === '/mobile/sekolah-aman') {
    return [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN].includes(normRole)
  }
  if (p === '/mobile/jurnal-mengajar' || p === '/mobile/rpp-rpm') {
    return [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN].includes(normRole)
  }
  if (p === '/mobile/jurnal-harian') {
    return [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN].includes(normRole)
  }
  if (p === '/mobile/supervisi-jurnal' || p === '/mobile/supervisi-rpp-rpm' || p === '/akademik/rpp-rpm') {
    return [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN].includes(normRole)
  }
  if (p === '/mobile/akademik' || p === '/mobile/kehadiran-siswa') {
    return [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN].includes(normRole)
  }
  if (p === '/mobile/piket-gerbang') {
    return [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI, ROLE_SUPERADMIN].includes(normRole)
  }
  if (p === '/mobile/persetujuan-izin') {
    return [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN].includes(normRole)
  }
  if (p === '/mobile/persetujuan-presensi-manual' || p === '/attendance-approvals') {
    return [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN].includes(normRole)
  }
  if (p === '/mobile/admin-monitoring') {
    return [ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN, ROLE_PETUGAS_PRESENSI].includes(normRole)
  }
  if (p === '/mobile/admin-scan') {
    return [ROLE_SUPERADMIN, ROLE_PETUGAS_PRESENSI].includes(normRole)
  }
  if (p === '/mobile/admin-presensi-manual' || p === '/mobile/admin-rekap' || p === '/mobile/admin-staff') {
    return [ROLE_ADMIN_UNIT, ROLE_SUPERADMIN].includes(normRole)
  }
  if (p.startsWith('/mobile')) {
    return [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_ADMIN_UNIT, ROLE_SUPERADMIN, ROLE_PETUGAS_PRESENSI].includes(normRole)
  }
  const daftar = ROUTE_ROLES[p]
  return daftar ? daftar.includes(normRole) : true
}

/** Mode aplikasi untuk role tertentu. */
export function appModeOfRole(role) {
  const normRole = normalisasiRole(role)
  return ROLE_APP_MODE[normRole] || MODE_DESKTOP
}

// Kandidat beranda per role, diurut dari yang paling relevan. Alur login
// mengambil path pertama yang benar-benar boleh dibuka role tersebut
// (lihat PERMISSION_MATRIX), jadi role tanpa akses dashboard tidak pernah
// terjebak redirect berulang.
export const ROLE_HOME_CANDIDATES = {
  // Superadmin tetap memakai dashboard desktop; '/superadmin' dipertahankan
  // sebagai halaman khusus Superadmin (bookmark lama) dan kandidat cadangan.
  [ROLE_SUPERADMIN]: ['/superadmin', '/dashboard', '/manajemen-admin-user', '/unit-sd-islam-rj', '/data-guru-dan-pegawai', '/cetak-kartu-id', '/presensi', '/presensi-manual', '/attendance-approvals', '/edit-presensi', '/rekap-dan-laporan', '/pengaturan-global', '/log-aktivitas'],
  [ROLE_ADMIN_UNIT]: ['/mobile/home', '/mobile/admin-rekap', '/mobile/admin-presensi-manual', '/mobile/admin-staff', '/dashboard', '/rekap-dan-laporan', '/presensi-manual', '/data-guru-dan-pegawai'],
  // Guru/Pegawai hanya membuka aplikasi mobile; kandidat portal yang tersisa
  // dipakai hanya bila someday modul mobile ditutup untuk sebagian akun.
  [ROLE_GURU]: ['/mobile/home', '/mobile/presensi', '/mobile/riwayat', '/mobile/profil', '/mobile/slip', '/mobile/izin-cuti', '/mobile/kartu-id', '/mobile/qr'],
  [ROLE_KEPALA_SEKOLAH]: ['/mobile/home', '/mobile/persetujuan-izin', '/mobile/persetujuan-presensi-manual', '/mobile/presensi', '/mobile/riwayat', '/mobile/profil', '/mobile/slip', '/mobile/izin-cuti', '/mobile/kartu-id', '/mobile/qr'],
  [ROLE_PETUGAS_PRESENSI]: ['/dashboard', '/mobile/home', '/presensi', '/data-guru-dan-pegawai', '/rekap-dan-laporan', '/ranking-kehadiran', '/pengajuan-izin-dan-cuti', '/log-aktivitas'],
}

// Dibprocalkan agar ROLE_HOME_CANDIDATES tidak perlu diubah dua kali.
export const MODE_APP_ROLES = {
  [MODE_DESKTOP]: ROLE_BEARING_ROLES,
  [MODE_MOBILE]: [ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_ADMIN_UNIT, ROLE_SUPERADMIN, ROLE_PETUGAS_PRESENSI],
}

// Kata sandi awal seluruh akun seed yang tidak punya kata sandi sendiri
// (mis. akun yang dibuat lewat portal). Pada aplikasi nyata nilai ini berasal
// dari server; di sini satu konstanta agar alur login tetap bisa dicoba tanpa
// backend, dan tetap bisa ditimpa per akun lewat field `password` (hasil
// reset/kirim kredensial). Akun Guru/Pegawai memakai NIY sebagai kata sandi
// bawaan, bukan konstanta ini.
export const INITIAL_ACCOUNT_PASSWORD = 'SimPresSecure2026!'

const AUTH_SESSION_KEY = 'simpres.auth.session'

export const AUTH_ERRORS = {
  EMPTY_IDENTIFIER: 'NIY, username, atau email dinas wajib diisi.',
  EMPTY_PASSWORD: 'Kata sandi wajib diisi.',
  NOT_FOUND: 'Akun tidak ditemukan. Periksa kembali username, NIY, atau email dinas Anda.',
  WRONG_PASSWORD: 'Kata sandi salah. Silakan ulangi atau hubungi administrator unit.',
  INACTIVE: 'Akun Anda sedang nonaktif. Hubungi administrator unit untuk mengaktifkannya kembali.',
  NO_PERMISSION: 'Akun Anda belum memiliki hak akses pada modul Attin Smartschool System.',
  // Penyebab tambahan yang perlu dibedakan agarPegawai tidak bingung.
  ACCOUNT_NOT_LINKED:
    'Data pegawai Anda ditemukan, tetapi akun login belum dibuat. Hubungi administrator unit untuk membuatkannya.',
  ROLE_UNAVAILABLE:
    'Peran akun ini belum dikenali sistem. Hubungi administrator Attin Smartschool System untuk memeriksa konfigurasi peran.',
  UNIT_NOT_FOUND:
    'Unit kerja akun ini tidak ditemukan. Hubungi administrator unit agar penugasan dapat diperbaiki.',
  PASSWORD_TOO_SHORT: 'Kata sandi baru belum memenuhi minimal panjang yang diwajibkan.',
  PASSWORD_MISMATCH: 'Konfirmasi kata sandi tidak sama dengan kata sandi baru.',
  PASSWORD_SAME: 'Kata sandi baru harus berbeda dari kata sandi lama.',
}

// Label singkat untuk tiap penyebab, dipakai halaman login agar pesan teknis
// tetap terbaca jelas tanpa menebak.
export const AUTH_ERROR_CODES = {
  IDENTIFIER_KOSONG: 'identifier kosong',
  PASSWORD_KOSONG: 'password kosong',
  AKUN_TIDAK_DITEMUKAN: 'akun tidak ditemukan',
  PEGAWAI_BELUM_TERHUBUNG: 'pegawai belum punya akun',
  ROLE_TIDAK_TERSEDIA: 'role tidak tersedia',
  AKUN_NONAKTIF: 'akun/pegawai nonaktif',
  UNIT_TIDAK_DITEMUKAN: 'unit tidak ditemukan',
  PASSWORD_SALAH: 'password salah',
}

// Pesan khusus saat role mencoba mengganti kata sandi lewat jalur yang tidak
// diberikan haknya (mis. Superadmin, atau aksi yang dikirim langsung ke store).
export const PASSWORD_CHANGE_FORBIDDEN =
  'Peran Anda tidak diizinkan mengganti kata sandi dari menu pengguna. Hubungi pengelola sistem Attin Smartschool System.'

// Nilai khusus "melihat seluruh unit" (hanya Superadmin).
export const ALL_UNITS = 'all'

export const PERSISTED_UNITS_KEY = 'simpres.units'
export const PERSISTED_SETTINGS_KEY = 'simpres.settings'
export const PERSISTED_STAFF_KEY = 'simpres.staff'
export const PERSISTED_LEAVES_KEY = 'simpres.leaves'
export const PERSISTED_ATTENDANCE_HISTORY_KEY = 'simpres.attendanceHistory'
export const PERSISTED_ADMIN_USERS_KEY = 'simpres.adminUsers'
export const PERSISTED_USER_ACCOUNTS_KEY = 'simpres.userAccounts'
export const PERSISTED_CLASSES_KEY = 'simpres.classes'
export const PERSISTED_SUBJECTS_KEY = 'simpres.subjects'
export const PERSISTED_SCHEDULES_KEY = 'simpres.classSchedules'
export const PERSISTED_STUDENTS_KEY = 'simpres.students'
export const PERSISTED_STUDENT_ATTENDANCES_KEY = 'simpres.studentAttendances'
export const PERSISTED_GATE_SCHEDULES_KEY = 'simpres.gateDutySchedules'
export const PERSISTED_GATE_ATTENDANCES_KEY = 'simpres.gateDutyAttendances'
export const PERSISTED_GATE_LOGS_KEY = 'simpres.gateDutyLogs'
export const PERSISTED_GATE_SETTINGS_KEY = 'simpres.gateDutySettings'
export const PERSISTED_TEACHING_JOURNALS_KEY = 'simpres.teachingJournals'
export const PERSISTED_HOMEROOM_JOURNALS_KEY = 'simpres.homeroomJournals'
export const PERSISTED_STAFF_DAILY_JOURNALS_KEY = 'simpres.staffDailyJournals'
export const PERSISTED_RPP_SUBMISSIONS_KEY = 'simpres.rppSubmissions'
export const PERSISTED_HOLIDAYS_KEY = 'simpres.holidays'
export const PERSISTED_LOGS_KEY = 'simpres.logs'
export const PERSISTED_PERMISSIONS_KEY = 'simpres.permissionMatrix'
export const PERSISTED_EMPLOYEE_CARDS_KEY = 'simpres.employeeCards'

export function readPersistedItem(key, fallback) {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

export function writePersistedItem(key, value) {
  if (typeof window === 'undefined') return
  try {
    // OWASP A02: kata sandi tidak pernah ditulis sebagai teks biasa ke localStorage.
    const safeValue =
      key === PERSISTED_USER_ACCOUNTS_KEY || key === PERSISTED_ADMIN_USERS_KEY
        ? stripCredentialSecrets(value)
        : value
    window.localStorage.setItem(key, JSON.stringify(safeValue))
  } catch {
    /* storage full / disabled */
  }
}

export function getInitialUnits() {
  const persisted = readPersistedItem(PERSISTED_UNITS_KEY, null)
  if (!persisted || !Array.isArray(persisted) || persisted.length === 0) return UNITS
  return UNITS.map((seedUnit) => {
    const found = persisted.find((u) => u.id === seedUnit.id)
    return found ? { ...seedUnit, ...found } : seedUnit
  }).concat(persisted.filter((p) => !UNITS.some((u) => u.id === p.id)))
}

export function normalizeBrandSettings(settings) {
  if (!settings || typeof settings !== 'object') return INITIAL_SETTINGS
  const rawName = String(settings.namaAplikasi || '').trim()
  const isLegacyBrand = !rawName || /^simpeg(\s+attin)?$/i.test(rawName)
  const rawPrefix = String(settings.rekap?.prefixDokumen || '').trim()
  const isLegacyPrefix = /^simpeg$/i.test(rawPrefix)
  return {
    ...settings,
    namaAplikasi: isLegacyBrand ? INITIAL_SETTINGS.namaAplikasi : rawName,
    ...(settings.rekap
      ? {
          rekap: {
            ...settings.rekap,
            prefixDokumen: isLegacyPrefix ? INITIAL_SETTINGS.rekap.prefixDokumen : settings.rekap.prefixDokumen,
          },
        }
      : {}),
  }
}

export function getInitialSettings() {
  const persisted = readPersistedItem(PERSISTED_SETTINGS_KEY, null)
  if (!persisted || typeof persisted !== 'object') return INITIAL_SETTINGS
  return normalizeBrandSettings({
    ...INITIAL_SETTINGS,
    ...persisted,
    logoPerUnit: {
      ...(INITIAL_SETTINGS.logoPerUnit || {}),
      ...(persisted.logoPerUnit || {}),
    },
    presensi: {
      ...(INITIAL_SETTINGS.presensi || {}),
      ...(persisted.presensi || {}),
      radiusGeofencePerUnit: {
        ...(INITIAL_SETTINGS.presensi?.radiusGeofencePerUnit || {}),
        ...(persisted.presensi?.radiusGeofencePerUnit || {}),
      },
    },
  })
}

export function getInitialStaff(zonaWaktu = 'WIB') {
  const baseStaff = buildFullStaff()
  const savedStaff = readPersistedItem(PERSISTED_STAFF_KEY, null)
  const todayStr = tanggalISO(getTrustedNowOrFallback(), zonaWaktu)

  if (!savedStaff || !Array.isArray(savedStaff) || savedStaff.length === 0) return baseStaff
  return baseStaff.map((s) => {
    const saved = savedStaff.find((p) => p.id === s.id || (p.niy && p.niy === s.niy))
    if (!saved) return s
    const isToday = saved.attendanceDate === todayStr
    const hasPlaceholderName = !saved.name ||
      /^kepala\s+sekolah/i.test(saved.name) ||
      /^admin\s+(sd|tk|smp|sma|unit)/i.test(saved.name)
    return {
      ...s,
      ...saved,
      name: hasPlaceholderName ? s.name : saved.name,
      gelar: hasPlaceholderName ? s.gelar : (saved.gelar || s.gelar),
      jenisKelamin: hasPlaceholderName ? s.jenisKelamin : (saved.jenisKelamin || s.jenisKelamin),
      masuk: isToday ? (saved.masuk || null) : null,
      pulang: isToday ? (saved.pulang || null) : null,
      method: isToday ? (saved.method || null) : null,
      pulangMethod: isToday ? (saved.pulangMethod || null) : null,
      lateMinutes: isToday ? (saved.lateMinutes || 0) : 0,
      latePulangMinutes: isToday ? (saved.latePulangMinutes || 0) : 0,
    }
  })
}

/** Inisialisasi daftar admin user: prioritas data yang tersimpan, fallback ke seed. */
function getInitialAdminUsers() {
  const saved = readPersistedItem(PERSISTED_ADMIN_USERS_KEY, null)
  if (Array.isArray(saved) && saved.length > 0) {
    return saved.map((u) => {
      const match = ADMIN_USERS.find((seed) => seed.id === u.id || seed.niy === u.niy || seed.username === u.username)
      const hasPlaceholder = !u.name ||
        /^kepala\s+sekolah/i.test(u.name) ||
        /^admin\s+(sd|tk|smp|sma|unit)/i.test(u.name)
      if (match && hasPlaceholder) {
        return { ...u, name: match.name, gelar: match.gelar }
      }
      return u
    })
  }
  return ADMIN_USERS
}

/** Inisialisasi user accounts: gabungkan akun hasil build dari staff dengan data tersimpan. */
function getInitialUserAccounts(staffList) {
  const saved = readPersistedItem(PERSISTED_USER_ACCOUNTS_KEY, null)
  const built = buildUserAccounts(staffList || [])
  const staffById = new Map((staffList || []).map((s) => [s.id, s]))
  const byKey = new Map()
  ;(built || []).forEach((a) => byKey.set(a.pegawaiId ?? a.niy, a))
  ;(saved || []).forEach((a) => {
    const key = a.pegawaiId ?? a.niy
    const staffMatch = staffById.get(a.pegawaiId)
    const staffRole = staffMatch?.role ? normalisasiRole(staffMatch.role) : null
    if (staffRole && staffRole !== ROLE_GURU_PEGAWAI && normalisasiRole(a.role) === ROLE_GURU_PEGAWAI) {
      byKey.set(key, { ...a, role: staffRole, unitId: staffMatch.unitId ?? a.unitId })
    } else {
      byKey.set(key, a)
    }
  })
  return [...byKey.values()]
}

export function normalizeLeaveApprovals(leave) {
  if (!leave) return leave
  const isApproved = isLeaveApproved(leave.status)
  const isRejected = isLeaveRejected(leave.status)
  const isPendingSuperadmin = leave.status === 'Menunggu Superadmin'

  let kepsek = leave.approvalKepsek ? { ...leave.approvalKepsek } : null
  let superadmin = leave.approvalSuperadmin ? { ...leave.approvalSuperadmin } : null

  if (!kepsek) {
    if (isApproved || isPendingSuperadmin) {
      kepsek = {
        status: 'Disetujui',
        approverName: leave.kepsekApprover || 'Kepala Sekolah',
        approverRole: 'Kepala Sekolah',
        tanggal: leave.kepsekApprovedAt || leave.createdAt || null,
        catatan: leave.kepsekCatatan || 'Disetujui oleh Kepala Sekolah',
      }
    } else if (isRejected) {
      kepsek = {
        status: leave.rejectedStage === 'superadmin' ? 'Disetujui' : 'Ditolak',
        approverName: 'Kepala Sekolah',
        approverRole: 'Kepala Sekolah',
        tanggal: leave.createdAt || null,
        catatan: leave.catatanPenolakan || null,
      }
    } else {
      kepsek = {
        status: 'Menunggu',
        approverName: null,
        approverRole: 'Kepala Sekolah',
        tanggal: null,
        catatan: null,
      }
    }
  }

  if (!superadmin) {
    if (isApproved) {
      superadmin = {
        status: 'Disetujui',
        approverName: leave.superadminApprover || 'Superadmin',
        approverRole: 'Superadmin',
        tanggal: leave.approvedAt || leave.createdAt || null,
        catatan: leave.superadminCatatan || 'Disetujui oleh Superadmin',
      }
    } else if (isRejected) {
      superadmin = {
        status: leave.rejectedStage === 'kepsek' ? 'Menunggu' : 'Ditolak',
        approverName: 'Superadmin',
        approverRole: 'Superadmin',
        tanggal: leave.createdAt || null,
        catatan: leave.catatanPenolakan || null,
      }
    } else {
      superadmin = {
        status: 'Menunggu',
        approverName: null,
        approverRole: 'Superadmin',
        tanggal: null,
        catatan: null,
      }
    }
  }

  return {
    ...leave,
    approvalKepsek: kepsek,
    approvalSuperadmin: superadmin,
  }
}

function getInitialLeaves() {
  const saved = readPersistedItem(PERSISTED_LEAVES_KEY, null)
  if (!saved || !Array.isArray(saved) || saved.length === 0) {
    return LEAVES.map(normalizeLeaveApprovals)
  }
  // Gabungkan seed leaves baru yang belum ada di saved agar pembaruan data sistem tidak tertutup oleh cache lama
  const savedIds = new Set(saved.map((s) => s.id))
  const newSeeds = LEAVES.filter((l) => !savedIds.has(l.id))
  const combined = [...saved, ...newSeeds]
  return combined.map(normalizeLeaveApprovals)
}

const DEMO_SEED_VERSION = '2026-12-sd-v2'
const DEMO_SEED_VERSION_KEY = 'simpres.seedVersion'

function ensureDemoSeedVersion() {
  if (typeof window === 'undefined') return
  try {
    const current = window.localStorage.getItem(DEMO_SEED_VERSION_KEY)
    if (current === DEMO_SEED_VERSION) return
    const keysToReset = [
      PERSISTED_UNITS_KEY,
      PERSISTED_SETTINGS_KEY,
      PERSISTED_STAFF_KEY,
      PERSISTED_LEAVES_KEY,
      PERSISTED_ATTENDANCE_HISTORY_KEY,
      PERSISTED_ADMIN_USERS_KEY,
      PERSISTED_USER_ACCOUNTS_KEY,
      PERSISTED_CLASSES_KEY,
      PERSISTED_SUBJECTS_KEY,
      PERSISTED_SCHEDULES_KEY,
      PERSISTED_STUDENTS_KEY,
      PERSISTED_STUDENT_ATTENDANCES_KEY,
      PERSISTED_GATE_SCHEDULES_KEY,
      PERSISTED_GATE_ATTENDANCES_KEY,
      PERSISTED_GATE_LOGS_KEY,
      PERSISTED_GATE_SETTINGS_KEY,
      PERSISTED_SAFE_SCHOOL_REPORTS_KEY,
      PERSISTED_SAFE_SCHOOL_SETTINGS_KEY,
      PERSISTED_TEACHING_JOURNALS_KEY,
      PERSISTED_HOMEROOM_JOURNALS_KEY,
      PERSISTED_STAFF_DAILY_JOURNALS_KEY,
      PERSISTED_RPP_SUBMISSIONS_KEY,
    ]
    keysToReset.forEach((k) => {
      try { window.localStorage.removeItem(k) } catch { /* ignore */ }
    })
    window.localStorage.setItem(DEMO_SEED_VERSION_KEY, DEMO_SEED_VERSION)
  } catch {
    /* localStorage diblokir */
  }
}

ensureDemoSeedVersion()

const initialSettings = getInitialSettings()
const initialStaff = getInitialStaff(initialSettings?.zonaWaktu || 'WIB')
const initialAdminUsers = getInitialAdminUsers()
const initialUserAccounts = getInitialUserAccounts(initialStaff)
const initialLeaves = getInitialLeaves()
const initialUnits = getInitialUnits()
const initialClasses = readPersistedItem(PERSISTED_CLASSES_KEY, INITIAL_CLASSES)
const initialSubjects = readPersistedItem(PERSISTED_SUBJECTS_KEY, INITIAL_SUBJECTS)
const initialClassSchedules = readPersistedItem(PERSISTED_SCHEDULES_KEY, INITIAL_CLASS_SCHEDULES)
const initialStudents = readPersistedItem(PERSISTED_STUDENTS_KEY, INITIAL_STUDENTS)
const initialStudentAttendances = readPersistedItem(PERSISTED_STUDENT_ATTENDANCES_KEY, INITIAL_STUDENT_ATTENDANCES)
const initialGateDutySchedules = readPersistedItem(PERSISTED_GATE_SCHEDULES_KEY, INITIAL_GATE_DUTY_SCHEDULES)
const initialGateDutyAttendances = readPersistedItem(PERSISTED_GATE_ATTENDANCES_KEY, INITIAL_GATE_DUTY_ATTENDANCES)
const initialGateDutyLogs = readPersistedItem(PERSISTED_GATE_LOGS_KEY, INITIAL_GATE_DUTY_LOGS)
const initialGateDutySettings = readPersistedItem(PERSISTED_GATE_SETTINGS_KEY, {})
const initialSafeSchoolReports = readPersistedItem(PERSISTED_SAFE_SCHOOL_REPORTS_KEY, INITIAL_SAFE_SCHOOL_REPORTS)
const initialSafeSchoolSettings = readPersistedItem(PERSISTED_SAFE_SCHOOL_SETTINGS_KEY, INITIAL_SAFE_SCHOOL_SETTINGS)
const initialTeachingJournals = readPersistedItem(PERSISTED_TEACHING_JOURNALS_KEY, INITIAL_TEACHING_JOURNALS)
const initialHomeroomJournals = readPersistedItem(PERSISTED_HOMEROOM_JOURNALS_KEY, INITIAL_HOMEROOM_JOURNALS)
const initialStaffDailyJournals = readPersistedItem(PERSISTED_STAFF_DAILY_JOURNALS_KEY, INITIAL_STAFF_DAILY_JOURNALS)
const initialRppSubmissions = readPersistedItem(PERSISTED_RPP_SUBMISSIONS_KEY, INITIAL_RPP_SUBMISSIONS)

function buildInitialAttendanceHistory(staff, trend30) {
  const history = []
  const activeStaff = staff.filter(s => s.status === 'Aktif')

  // Riwayat 30 hari terakhir (kemarin dan hari-hari sebelumnya, tidak termasuk hari ini).
  // Jam masuk, lateMinutes, dan status setiap baris dihitung calculateAttendanceStatus()
  // terhadap hari yang sedang digenerate, jadi hari Sabtu (batas 07:30) dan hari kerja lain
  // (batas 07:10) otomatis memakai aturan jam kerjanya masing-masing.
  trend30.forEach((day, dayIndex) => {
    const date = new Date()
    date.setDate(date.getDate() - (30 - dayIndex))
    const rules = jamKerjaRules(date)
    if (!rules.hariKerja) return
    const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

    const hadirTarget = day.hadir
    const terlambatTarget = day.terlambat

    // Shuffle staff for this day
    const shuffled = [...activeStaff].sort(() => Math.random() - 0.5)
    let hadirCount = 0
    let terlambatCount = 0

    shuffled.forEach((staffMember, idx) => {
      if (hadirCount >= hadirTarget) return

      hadirCount++

      // Terlambat hanya mungkin kalau jam masuk hari itu punya batas.
      const isLate = rules.batasMasukMenit != null && terlambatCount < terlambatTarget && Math.random() < 0.3
      if (isLate) terlambatCount++

      const selisih = isLate
        ? 3 + Math.floor(Math.random() * 25)
        : -Math.floor(Math.random() * 18)
      const arrivalMinutes = rules.batasMasukMenit + selisih
      const masukTime = menitKeJam(Math.max(0, arrivalMinutes))

      const hasil = calculateAttendanceStatus(date, masukTime)
      const method = Math.random() < 0.4 ? 'QR Code' : 'Face Recognition'

      history.push({
        id: Date.now() + dayIndex * 10000 + idx,
        date: dateStr,
        staffId: staffMember.id,
        name: staffMember.name,
        niy: staffMember.niy,
        role: staffMember.role,
        unitId: staffMember.unitId,
        hari: hasil.hari,
        jamKerja: hasil.jamKerja,
        jamMasuk: hasil.jamMasuk,
        jamPulang: hasil.jamPulang,
        masuk: masukTime,
        pulang: hasil.jamPulang,
        method,
        lateMinutes: hasil.lateMinutes,
        status: hasil.status,
      })
    })
  })

  return history
}

const savedAttendanceHistory = readPersistedItem(PERSISTED_ATTENDANCE_HISTORY_KEY, null)
const initialAttendanceHistory =
  Array.isArray(savedAttendanceHistory) && savedAttendanceHistory.length > 0
    ? savedAttendanceHistory
    : INITIAL_ATTENDANCE_HISTORY

// Unit awal untuk sebuah akun: Superadmin mulai dari "Semua Unit",
// role lain langsung terkunci ke unit yang melekat pada akunnya.
export function initialUnitScope(user) {
  if (!user) return ALL_UNITS
  if (user.role === ROLE_SUPERADMIN) return ALL_UNITS
  return user.unitId || ALL_UNITS
}

const savedEmployeeCards = readPersistedItem(PERSISTED_EMPLOYEE_CARDS_KEY, null)
const savedLogs = readPersistedItem(PERSISTED_LOGS_KEY, null)
const savedHolidays = readPersistedItem(PERSISTED_HOLIDAYS_KEY, null)
const ADMIN_UNIT_ALLOWED_MENUS = new Set([
  'aksesDeny',
  'dashboard',
  'dataGuruPegawai',
  'presensiManual',
  'rekapLaporan',
  'berandaMobile',
  'presensiMobile',
  'riwayatMobile',
  'slipMobile',
  'izinCutiMobile',
  'kartuIdMobile',
  'qrPresensiMobile',
  'profilMobile',
])

/**
 * Menegakkan batas menu kanonik per peran pada matriks hak akses yang dimuat
 * dari localStorage atau Supabase (global_settings.permission_matrix).
 * Mencegah matriks lama menghidupkan kembali menu yang sudah dicabut dari
 * Admin Unit atau menghilangkan akses Persetujuan Presensi dari Kepala Sekolah.
 */
export function enforceRoleMenuBoundaries(matrix) {
  const base = {}
  for (const [roleKey, rolePerms] of Object.entries(PERMISSION_MATRIX)) {
    const incoming = matrix && typeof matrix === 'object' ? matrix[roleKey] : null
    base[roleKey] = {
      ...rolePerms,
      ...(incoming && typeof incoming === 'object' ? incoming : {}),
    }
  }

  // Kunci ketat Admin Unit: Dashboard + tepat 3 menu tambahan + 8 menu mobile mandiri.
  const adminLocked = {}
  for (const key of Object.keys({ ...PERMISSION_MATRIX['Admin Unit'], ...(base['Admin Unit'] || {}) })) {
    if (!ADMIN_UNIT_ALLOWED_MENUS.has(key)) {
      adminLocked[key] = []
    } else if (key === 'dataGuruPegawai') {
      // Hapus permanen tetap khusus Superadmin.
      adminLocked[key] = ['view', 'add', 'edit']
    } else {
      adminLocked[key] = [...(PERMISSION_MATRIX['Admin Unit'][key] || [])]
    }
  }
  base['Admin Unit'] = adminLocked

  // Pastikan Kepala Sekolah selalu memiliki akses Persetujuan Presensi Manual.
  const kepsekApprovals = base['Kepala Sekolah']?.attendanceApprovals
  if (!Array.isArray(kepsekApprovals) || !kepsekApprovals.includes('view') || !kepsekApprovals.includes('edit')) {
    base['Kepala Sekolah'] = {
      ...(base['Kepala Sekolah'] || {}),
      attendanceApprovals: ['view', 'edit'],
    }
  }

  return base
}

const savedPermissions = readPersistedItem(PERSISTED_PERMISSIONS_KEY, null)
const initialPermissionMatrix = enforceRoleMenuBoundaries(savedPermissions)
if (savedPermissions && JSON.stringify(savedPermissions) !== JSON.stringify(initialPermissionMatrix)) {
  writePersistedItem(PERSISTED_PERMISSIONS_KEY, initialPermissionMatrix)
}

export const initialState = {
  staff: initialStaff,
  units: initialUnits,
  leaves: initialLeaves,
  adminUsers: initialAdminUsers,
  attendanceApprovals: [],
  // Tabel employee_card. Satu baris per pegawai; isinya hanya metadata
  // penerbitan kartu (QR, barcode, masa berlaku, riwayat cetak). Identitas,
  // jabatan, unit, dan foto TIDAK disalin di sini — kartu membacanya langsung
  // dari `staff`, jadi perubahan data pegawai langsung tercermin di halaman
  // Cetak Kartu ID.
  employeeCards: Array.isArray(savedEmployeeCards) && savedEmployeeCards.length > 0
    ? savedEmployeeCards
    : buildEmployeeCards(initialStaff),
  // Akun user untuk seluruh pegawai. Dibuat otomatis dari data pegawai, dengan
  // username = NIY, role GURU_PEGAWAI, unit mengikuti pegawai, dan kata sandi
  // awal bersama. Tambah pegawai baru akan menambah baris di sini.
  //
  // Kredensial hasil penggantian disimpan di tabel yang sama (lihat
  // buildUserAccount), jadi hanya ada satu sumber kebenaran untuk kredensial
  // pegawai — tidak ada lagi tabel terpisah per pegawai.
  userAccounts: initialUserAccounts,
  logs: Array.isArray(savedLogs) && savedLogs.length > 0 ? savedLogs : INITIAL_LOGS,
  settings: initialSettings,
  weeklyTrend: WEEKLY_TREND,
  trend30: TREND_30,
  holidays: Array.isArray(savedHolidays) ? savedHolidays : HOLIDAYS,
  permissionMatrix: initialPermissionMatrix,
  // Kata kunci pencarian global dari kotak pencarian di Header. Di-consumes
  // oleh halaman dengan data yang bisa dicari (Data Guru/Pegawai, Monitoring,
  // Admin User, Cetak Kartu ID, Rekap, Log Aktivitas, dll).
  searchTerm: '',
  // Sesi login. currentUser null = belum masuk; authenticateCredentials()
  // yang mengisinya, sehingga aplikasi tidak pernah diam-diamauto-login.
  currentUser: null,
  isAuthenticated: false,
  authStatus: 'idle',
  authError: null,
  // Kode penyebab kegagalan login (AKUN_TIDAK_DITEMUKAN, PASSWORD_SALAH, ...).
  authErrorCode: null,
  attendanceHistory: initialAttendanceHistory,
  // Permintaan buka form ganti kata sandi (dipakai tombol di sidebar dan oleh
  // akun ber-mustChangePassword). False = pengguna bebas memakai sistem.
  passwordChangeRequested: false,
  // Unit yang sedang dilihat. Hanya Superadmin yang boleh mengubahnya
  // (termasuk ke "Semua Unit"); role lain selalu mengikuti unit akunnya.
  selectedUnitId: ALL_UNITS,
  // Modul Akademik, Kesiswaan, Piket Gerbang, & Sekolah Aman
  classes: initialClasses,
  subjects: initialSubjects,
  classSchedules: initialClassSchedules,
  students: initialStudents,
  studentAttendances: initialStudentAttendances,
  gateDutySchedules: initialGateDutySchedules,
  gateDutyAttendances: initialGateDutyAttendances,
  gateDutyLogs: initialGateDutyLogs,
  gateDutySettings: initialGateDutySettings,
  safeSchoolReports: initialSafeSchoolReports,
  safeSchoolSettings: initialSafeSchoolSettings,
  teachingJournals: initialTeachingJournals,
  homeroomJournals: initialHomeroomJournals,
  staffDailyJournals: initialStaffDailyJournals,
  rppSubmissions: initialRppSubmissions,
}

/**
 * Gabung satu baris riwayat presensi untuk (pegawai, tanggal) yang sama.
 *
 * Aturan: satu pegawai hanya punya SATU baris riwayat per tanggal. Presensi
 * kedua pada hari yang sama — misalnya pegawai sudah absen dengan wajah lalu
 * discan lagi di kiosk, atau tombol ditekan dua kali — memperbarui baris yang
 * sudah ada, bukan menambah baris kembar. Tanpa ini, Riwayat mobile menampilkan
 * dua kartu untuk hari yang sama.
 *
 * Nilai baru yang kosong (null/undefined) tidak menimpa nilai lama: foto
 * wajah yang sudah tersimpan tidak hilang hanya karena presensi berikutnya
 * tidak membawa foto.
 */
function gabungAttendanceRow(lama, baru) {
  const hasil = { ...lama, ...baru }
  for (const [kunci, nilai] of Object.entries(baru)) {
    if (nilai === null || nilai === undefined) {
      hasil[kunci] = lama?.[kunci] ?? null
    }
  }
  return hasil
}

/** Satu baris riwayat per pegawai per tanggal; baris terbaru di depan. */
function upsertAttendanceRow(list, entry) {
  const rows = Array.isArray(list) ? list : []
  if (!entry) return rows
  const index = rows.findIndex((h) => h.staffId === entry.staffId && h.date === entry.date)
  if (index === -1) return [entry, ...rows]
  const gabung = gabungAttendanceRow(rows[index], entry)
  return [gabung, ...rows.filter((_, i) => i !== index)]
}

// ============================================================================
// SINKRONISASI PENGAJUAN IZIN/CUTI KE SUPABASE
//
// Berkas surat izin diunggah ke Supabase Storage, sedangkan baris pengajuannya
// hanya ada di localStorage. Tanpa jembatan ini, Kepala Sekolah / Admin Unit /
// Superadmin yang memakai perangkat lain tidak pernah melihat berkas yang
// diunggah Guru.
//
// Pola kerjanya: pengajuan yang berubah di perangkat ini diantrekan (antrean
// di bawah), lalu provider mengirimkannya ke tabel public.leaves. Sebaliknya,
// saat aplikasi dimuat, baris dari server dibaca dan digabung ke state lokal
// sehingga approval di perangkat lain ikut terlihat.
// ============================================================================

/** Antrean pengajuan yang menunggu dikirim ke Supabase. */
let antreanLeaveSync = []

/**
 * Masukkan pengajuan ke antrean kirim.
 * @param {Object} leave
 */
export function antrekanLeaveSyncTambah(leave) {
  if (!leave) return
  antreanLeaveSync = [...antreanLeaveSync, leave]
}

/**
 * Ambil dan kosongkan antrean kirim.
 * @returns {Array<Object>}
 */
export function antreanLeaveSyncAmbil() {
  const antrean = antreanLeaveSync
  antreanLeaveSync = []
  return antrean
}

/**
 * Simpan daftar pengajuan ke localStorage.
 *
 * Lampiran yang diunggah tanpa Supabase tersimpan sebagai Data URL (base64)
 * dan bisa memakan kuota localStorage. Kalau penyimpanan gagal karena kuota,
 * data pengajuan tetap disimpan tanpa base64 itu supaya status pengajuan
 * tidak ikut hilang. URL berkas di Supabase Storage (http/https) tidak pernah
 * dibuang, karena di sanalah bukti surat izin disimpan.
 *
 * @param {Array<Object>} leaves
 */
function persistLeaves(leaves) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PERSISTED_LEAVES_KEY, JSON.stringify(leaves))
    return
  } catch {
    /* kuota penuh atau storage diblokir -> coba versi ringan */
  }
  try {
    const ringan = (leaves || []).map((l) => {
      const url = l?.lampiranUrl || l?.lampiran_url || ''
      if (typeof url === 'string' && url.startsWith('data:')) {
        return { ...l, lampiranUrl: '', lampiran_url: '' }
      }
      return l
    })
    window.localStorage.setItem(PERSISTED_LEAVES_KEY, JSON.stringify(ringan))
  } catch {
    /* abaikan: storage penuh / diblokir */
  }
}

/**
 * Gabungkan pengajuan dari server dengan data lokal.
 *
 * Pengajuan dicocokkan lewat refId (id versi aplikasi). Baris yang belum
 * pernah ada di perangkat ini mendapat id lokal baru; baris yang sudah ada
 * hanya ditimpa kalau versi di server lebih baru, sehingga approval yang
 * baru dilakukan di perangkat lain tidak tertimpa oleh data lama.
 *
 * @param {Array<Object>} lokal
 * @param {Array<Object>} remote
 * @returns {Array<Object>}
 */
export function gabungLeaveRemote(lokal = [], remote = []) {
  if (!Array.isArray(remote) || remote.length === 0) return lokal

  const hasil = [...lokal]
  const posisiRef = new Map()
  const posisiKunci = new Map()
  hasil.forEach((l, idx) => {
    const ref = l.refId || l.ref_id
    if (ref) posisiRef.set(ref, idx)
    const kunci = kunciCocokLeave(l)
    if (kunci) posisiKunci.set(kunci, idx)
  })

  let idTerbesar = hasil.reduce((maks, l) => Math.max(maks, Number(l.id) || 0), 0)

  remote.forEach((baris) => {
    const ref = baris.refId || baris.ref_id || ''
    const kunci = kunciCocokLeave(baris)
    let posisi = ref ? posisiRef.get(ref) : undefined
    if (posisi === undefined && kunci) posisi = posisiKunci.get(kunci)

    // Baris tanpa ref_id adalah data lama (mis. baris contoh dari schema.sql).
    // Baris seperti itu hanya melengkapi data lokal yang belum ada lampirannya,
    // tanpa menimpa status/approval lokal yang sudah lebih lengkap.
    const barisLama = !ref

    if (posisi === undefined) {
      idTerbesar += 1
      const baru = { ...baris, id: idTerbesar }
      if (!ref) baru.refId = refIdLeave(baris)
      hasil.push(baru)
      if (baru.refId) posisiRef.set(baru.refId, hasil.length - 1)
      if (kunci) posisiKunci.set(kunci, hasil.length - 1)
      return
    }

    const lokalIni = hasil[posisi]

    if (barisLama) {
      // Lengkapi saja: lampiran yang belum ada lokal ditambahkan.
      const tambahan = {}
      if (!lokalIni.lampiranUrl && !lokalIni.lampiran_url && baris.lampiranUrl) {
        tambahan.lampiranUrl = baris.lampiranUrl
        tambahan.lampiran_url = baris.lampiranUrl
      }
      if (!lokalIni.lampiranNama && !lokalIni.lampiran_nama && baris.lampiranNama) {
        tambahan.lampiranNama = baris.lampiranNama
        tambahan.lampiran_nama = baris.lampiranNama
      }
      if (Object.keys(tambahan).length > 0) {
        hasil[posisi] = { ...lokalIni, ...tambahan }
      }
      return
    }

    const waktuRemote = Date.parse(baris.updatedAt || '') || 0
    const waktuLokal = Date.parse(lokalIni.updatedAt || lokalIni.createdAt || '') || 0
    if (waktuRemote > waktuLokal) {
      hasil[posisi] = normalizeLeaveApprovals({
        ...lokalIni,
        ...baris,
        id: lokalIni.id,
        // Data lokal yang tidak ada di server tetap dipertahankan.
        staffId: baris.staffId ?? lokalIni.staffId,
        unitId: baris.unitId || lokalIni.unitId || null,
      })
    }
  })

  return hasil
}

/**
 * Kunci pencocokan cadangan untuk pengajuan yang belum punya refId: pegawai +
 * tanggal mulai + jenis. Dipakai untuk menyamakan baris lama di server (mis.
 * baris contoh dari schema.sql) dengan data lokal yang sama.
 *
 * @param {Object} leave
 * @returns {string}
 */
function kunciCocokLeave(leave = {}) {
  const staff = leave.staffId ?? leave.staff_id
  const mulai = leave.mulai || leave.tanggal_mulai || ''
  const jenis = leave.jenis || ''
  if (staff == null || !mulai || !jenis) return ''
  return `${staff}|${mulai}|${jenis}`
}

function isUnitScopedRoleActive(state) {
  if (!state?.currentUser) return false
  return selectCurrentUserRole(state) !== ROLE_SUPERADMIN
}

function resolveUnitForCreate(state, requestedUnitId) {
  if (!isUnitScopedRoleActive(state)) return requestedUnitId || 'sd'
  const myUnit = state.currentUser?.unitId || null
  if (!myUnit) return null
  if (requestedUnitId && requestedUnitId !== myUnit) return null
  return myUnit
}

function canAccessRecordUnit(state, recordUnitId) {
  if (!isUnitScopedRoleActive(state)) return true
  const myUnit = state.currentUser?.unitId || null
  if (!myUnit) return false
  return !recordUnitId || recordUnitId === myUnit
}

function isOwnerTeacherOrAdmin(state, ownerId, ownerNiy) {
  const role = selectCurrentUserRole(state)
  if (!state?.currentUser || role !== ROLE_GURU) return true
  const selfId = selectSelfStaffId(state)
  const myNiy = normalizeIdentifier(state.currentUser?.niy || state.currentUser?.username)
  if (selfId != null && ownerId != null && String(ownerId) === String(selfId)) return true
  if (myNiy && ownerNiy && normalizeIdentifier(ownerNiy) === myNiy) return true
  return false
}

// Reducer diekspor agar aturan reduksi bisa diuji tanpa merender provider.
export function simPresReducer(state, action) {
  const next = reducerDasar(state, action)
  // Riwayat presensi selalu ditulis ke storage begitu berubah. Dulu hanya
  // sebagian aksi yang menulisnya, sehingga presensi hari ini hilang dari
  // Riwayat/Slip setelah aplikasi dimuat ulang.
  if (next !== state && next.attendanceHistory !== state.attendanceHistory) {
    writePersistedItem(PERSISTED_ATTENDANCE_HISTORY_KEY, next.attendanceHistory)
  }
  return next
}

function reducerDasar(state, action) {
  switch (action.type) {
    case 'UPDATE_LEAVE_STATUS': {
      let updatedTarget = null
      const nextLeaves = state.leaves.map((l) => {
        const matchById = action.id != null && l.id === action.id
        const matchByRef = action.refId && l.refId === action.refId
        if (!matchById && !matchByRef) return l
        const updates = { ...action }
        delete updates.type
        delete updates.id
        const extra = action.payload || action.extra || {}
        const merged = {
          ...l,
          ...updates,
          ...extra,
          status: action.status ?? extra.status ?? l.status,
          ...(action.approvalKepsek ? { approvalKepsek: { ...(l.approvalKepsek || {}), ...action.approvalKepsek } } : {}),
          ...(action.approvalSuperadmin ? { approvalSuperadmin: { ...(l.approvalSuperadmin || {}), ...action.approvalSuperadmin } } : {}),
          updatedAt: new Date().toISOString(),
        }
        updatedTarget = normalizeLeaveApprovals(merged)
        return updatedTarget
      })
      persistLeaves(nextLeaves)
      antrekanLeaveSyncTambah(updatedTarget)
      return {
        ...state,
        leaves: nextLeaves,
      }
    }
    case 'ADD_LEAVE': {
      const payload = {
        ...action.payload,
        updatedAt: action.payload?.updatedAt || new Date().toISOString(),
      }
      const nextLeaves = [...state.leaves, payload]
      persistLeaves(nextLeaves)
      antrekanLeaveSyncTambah(payload)
      return { ...state, leaves: nextLeaves }
    }
    case 'UPDATE_LEAVE': {
      const incoming = action.payload || {}
      const targetId = incoming.id
      const existing = (state.leaves || []).find((l) => l.id === targetId || (incoming.refId && l.refId === incoming.refId))
      if (!existing || !isLeavePending(existing.status)) return state
      const updated = { ...existing, ...incoming, status: existing.status, updatedAt: new Date().toISOString() }
      const nextLeaves = (state.leaves || []).map((l) => (l === existing ? updated : l))
      persistLeaves(nextLeaves)
      const staffObj = (state.staff || []).find((s) => s.id === updated.staffId)
      void simpanLeaveKeSupabase(updated, { staff: staffObj, unitId: updated.unitId || staffObj?.unitId })
      return { ...state, leaves: nextLeaves }
    }
    case 'DELETE_LEAVE': {
      const targetId = action.payload?.id ?? action.payload
      const existing = (state.leaves || []).find((l) => l.id === targetId || l.refId === targetId)
      if (!existing) return state
      const role = selectCurrentUserRole(state)
      if (!isLeavePending(existing.status) && role !== ROLE_SUPERADMIN) return state
      const nextLeaves = (state.leaves || []).filter((l) => l !== existing)
      persistLeaves(nextLeaves)
      void cancelLeaveInSupabase(existing)
      return { ...state, leaves: nextLeaves }
    }
    case 'HYDRATE_LEAVES_REMOTE': {
      // Hasil pembacaan dari Supabase. Baris yang belum ada di perangkat ini
      // ditambahkan; baris yang sudah ada hanya diganti kalau versi di server
      // lebih baru (mis. sudah disetujui Superadmin di perangkat lain).
      const gabungan = gabungLeaveRemote(state.leaves, action.payload || [])
      if (gabungan === state.leaves) return state
      persistLeaves(gabungan)
      return { ...state, leaves: gabungan }
    }
    case 'SYNC_LEAVE_REF_IDS': {
      // Pengajuan lama (seed / dibuat sebelum ada sinkronisasi) belum punya
      // refId. ID itu perlu dibuat supaya pengajuan yang sama tidak terduplikasi
      // di server saat beberapa perangkat mengirimkannya.
      const peta = action.payload || {}
      let berubah = false
      const nextLeaves = state.leaves.map((l) => {
        const ref = peta[l.id]
        if (!ref || l.refId) return l
        berubah = true
        return { ...l, refId: ref }
      })
      if (!berubah) return state
      persistLeaves(nextLeaves)
      return { ...state, leaves: nextLeaves }
    }
    case 'UPDATE_STAFF': {
      /*
       * Edit dari portal Superadmin/Admin Unit.
       *
       * Penting: helper sinkronisasi (kartu ID, akun user, akun portal) butuh
       * record pegawai yang LENGKAP, bukan potongan yang dikirim. Kalau hanya
       * patch yang diteruskan, `syncEmployeeCardsFromStaff` akan menghitung
       * ulang QR dari NIY yang tidak ada di patch dan menulis
       * `SIMPRESPEG-<id>` ke kartu — kartu fisik lalu tidak cocok lagi dengan
       * QR di aplikasi. Karena itu record digabung lebih dulu di sini, lalu
       * record gabungan itulah yang dipakai bersama oleh semua tabel turunan.
       *
       * Ketika role berubah, akun login (userAccounts) ikut diupdate sehingga
       * hak akses desktop vs mobile berubah secepatnya, dan perubahan
       * dicatat ke log aktivitas.
       */
      const { id, ...perubahan } = action.payload || {}
      const sebelum = state.staff.find((s) => s.id === id)
      if (!sebelum) return state

      // Pagar keamanan Admin Unit di lapis reducer:
      // hanya boleh mengubah pegawai non-struktural di unitnya sendiri,
      // tidak boleh memindahkan unit, dan tidak boleh menetapkan role struktural.
      const actorRole = selectCurrentUserRole(state)
      if (state.currentUser && actorRole === ROLE_ADMIN_UNIT) {
        const activeUnitId = selectActiveUnitId(state)
        if (!activeUnitId || activeUnitId === ALL_UNITS) return state
        if (sebelum.unitId !== activeUnitId) return state
        if (perubahan.unitId != null && perubahan.unitId !== sebelum.unitId) return state
        const nextRoleCheck =
          perubahan.role != null && String(perubahan.role).trim() !== ''
            ? normalisasiRole(perubahan.role)
            : normalisasiRole(sebelum.role)
        if (isStructuralAdminRole(sebelum.role)) {
          // Akun struktural (Kepsek/Admin/Superadmin) tidak dapat dimodifikasi oleh Admin Unit.
          return state
        }
        if (isStructuralAdminRole(nextRoleCheck)) return state
      }

      const staffBaru = { ...sebelum, ...perubahan }
      if (!staffBaru) return state

      const roleSebelum = normalisasiRole(sebelum.role)
      const requestedRole =
        perubahan.role != null && String(perubahan.role).trim() !== ''
          ? normalisasiRole(perubahan.role)
          : roleSebelum
      const isPromotingFromStaff =
        roleSebelum === ROLE_GURU &&
        [ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI, ROLE_SUPERADMIN].includes(requestedRole)
      if (isPromotingFromStaff) {
        // Simpan nama jabatan asli (mis. "Operator/Pegawai", "Guru Kelas 1") agar
        // tetap tampil sebagai jabatan dan pulih saat hak admin dicabut kembali.
        staffBaru.jabatanAsli = sebelum.jabatanAsli || sebelum.role
      } else if (
        perubahan.role != null &&
        String(perubahan.role).trim().toLowerCase() === 'guru' &&
        sebelum.jabatanAsli
      ) {
        // Saat dikembalikan ke role Guru/Pegawai dari dropdown tabel, pulihkan nama jabatan asli.
        staffBaru.role = sebelum.jabatanAsli
      } else if (
        perubahan.role != null &&
        requestedRole === ROLE_GURU &&
        !isStructuralAdminRole(perubahan.role)
      ) {
        staffBaru.jabatanAsli = perubahan.role
      }

      const nextStaff = (state.staff || []).map((s) => (s.id === id ? staffBaru : s))
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaff)

      const roleBaru = normalisasiRole(staffBaru.role)
      const roleBerubah = roleBaru !== roleSebelum

      const isTargetAdminRole = [ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI, ROLE_SUPERADMIN].includes(roleBaru)

      // Akun mobile pegawai selalu dipertahankan dan disinkronkan dengan role terbaru
      // agar bila pegawai diberi hak tambahan Kepala Sekolah atau Admin Unit, ia tetap
      // dapat login ke aplikasi mobile dengan akun pegawainya dan mendapatkan menu khusus tersebut.
      const nextUserAccounts = upsertUserAccount(state.userAccounts, staffBaru, {
        action: 'update',
        role: roleBaru,
        password: perubahan.password,
        mustChangePassword: perubahan.mustChangePassword,
      })

      let adminUsersUpdated = state.adminUsers || []

      const existingAdminIdx = adminUsersUpdated.findIndex((u) => u.staffId === id || (u.niy && u.niy === staffBaru.niy))
      if (existingAdminIdx >= 0) {
        if (isTargetAdminRole) {
          adminUsersUpdated = adminUsersUpdated.map((u, idx) =>
            idx === existingAdminIdx ? { ...u, role: roleBaru, unitId: staffBaru.unitId, name: staffBaru.name } : u
          )
        } else {
          adminUsersUpdated = adminUsersUpdated.filter((u, idx) => idx !== existingAdminIdx)
        }
      } else if (isTargetAdminRole) {
        adminUsersUpdated = [
          ...adminUsersUpdated,
          {
            id: `ADM-${staffBaru.id}`,
            username: staffBaru.niy,
            name: staffBaru.name,
            niy: staffBaru.niy,
            email: staffBaru.email || '',
            role: roleBaru,
            unitId: staffBaru.unitId,
            staffId: staffBaru.id,
            status: staffBaru.status || 'Aktif',
          },
        ]
      }
      writePersistedItem(PERSISTED_ADMIN_USERS_KEY, adminUsersUpdated)

      // Reaktivitas sesi: bila user yang sedang login adalah pegawai ini, update currentUser.role seketika
      let nextCurrentUser = state.currentUser
      if (
        state.currentUser &&
        (state.currentUser.staffId === id ||
          state.currentUser.pegawaiId === id ||
          state.currentUser.niy === staffBaru.niy ||
          state.currentUser.username === staffBaru.niy)
      ) {
        nextCurrentUser = {
          ...state.currentUser,
          role: roleBaru,
          unitId: staffBaru.unitId,
          name: staffBaru.name,
        }
        const stored = readStoredSession()
        const keepRemember = Boolean(stored?.remember) && !isPortalRole(roleBaru)
        writeStoredSession({ user: nextCurrentUser, remember: keepRemember, at: stored?.at || Date.now() }, keepRemember)
      }

      void syncStaffToSupabase(staffBaru)

      let nextState = {
        ...state,
        staff: nextStaff,
        adminUsers: adminUsersUpdated,
        employeeCards: syncEmployeeCardsFromStaff(state.employeeCards, staffBaru, 'update'),
        // Status/unit/NIY akun ikut mengikuti data pegawai yang baru.
        userAccounts: nextUserAccounts,
        currentUser: nextCurrentUser,
      }

      if (roleBerubah) {
        writePersistedItem(PERSISTED_USER_ACCOUNTS_KEY, nextUserAccounts)
        nextState = {
          ...nextState,
          logs: [
            {
              id: Date.now(),
              time: new Date().toLocaleString('id-ID', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }),
              actor: state.currentUser?.name || 'Sistem',
              role: state.currentUser?.role || ROLE_GURU,
              action: 'Ubah Role',
              target: `Pegawai • ${staffBaru.name}`,
              desc: `Ubah role ${staffBaru.name} dari ${roleSebelum} menjadi ${roleBaru}`,
              unitId: staffBaru.unitId,
            },
            ...state.logs,
          ],
        }
      }

      return nextState
    }
    case 'UPDATE_STAFF_PROFILE': {
      /*
       * Guru memperbarui data pribasinya sendiri.
       *
       * Pagar di lapis reducer, bukan di form:
       *   - Id pegawai diambil dari SESI, bukan dari payload. Aksi yang mencoba
       *     mengedit pegawai lain diabaikan.
       *   - `ambilPerubahanProfil` membuang semua field di luar daftar yang
       *     boleh diedit, sehingga NIY/jabatan/unit/status tidak bisa
       *     berubah walau dikirimDiam-diam di payload.
       *   - Perubahan ditulis ke `state.staff` — data master yang sama dibaca
       *     Superadmin, jadi tidak ada salinan profil terpisah.
       */
      const staffId = selectSelfStaffId(state)
      if (staffId == null) return state
      const target = state.staff.find((s) => s.id === staffId)
      if (!target) return state

      const { patch, perubahan, ditolak } = ambilPerubahanProfil(target, action.payload || {})
      // Tidak ada yang berubah (atau semua field ditolak): jangan tulis apa pun.
      if (Object.keys(patch).length === 0) return state

      const staffBaru = { ...target, ...patch }
      const namaAktor = selectCurrentUser(state)?.name || target.name

      // Log menyimpan data sebelum & sesudah secara terstruktur, bukan hanya
      // kalimat ringkasan — supaya halaman Log Aktivitas bisa menampilkan nilai
      // sebenarnya dan bukan hasil tebakan regex.
      const log = {
        ...createActivityLog(
          state,
          'Ubah Profil',
          `Pegawai • ${target.name}`,
          `${namaAktor} memperbarui data pribadi: ${ringkasPerubahanProfil(perubahan)}`,
        ),
        perubahan,
        // Field terkunci yang mencoba dikirim ikut tercatat sebagai jejak.
        fieldDitolak: ditolak.map((d) => d.field),
      }

      const nextStaff = state.staff.map((s) => (s.id === staffId ? staffBaru : s))
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaff)
      const nextLogs = [log, ...state.logs].slice(0, 500)
      writePersistedItem(PERSISTED_LOGS_KEY, nextLogs)
      void syncStaffToSupabase(staffBaru)
      void syncActivityLogToSupabase(log)

      return {
        ...state,
        staff: nextStaff,
        // Nama & foto ikut memengaruhi kartu ID dan avatar, jadi keduanya
        // disinkronkan dari data master yang baru.
        employeeCards: syncEmployeeCardsFromStaff(state.employeeCards, staffBaru, 'update'),
        userAccounts: upsertUserAccount(state.userAccounts, staffBaru, { action: 'update' }),
        logs: nextLogs,
      }
    }
    case 'ADD_STAFF': {
      // Pagar keamanan Admin Unit: hanya boleh menambah pegawai non-struktural
      // di unitnya sendiri (unitId selalu dipaksa ke unit aktif).
      const addActorRole = selectCurrentUserRole(state)
      let payloadToAdd = action.payload
      if (state.currentUser && addActorRole === ROLE_ADMIN_UNIT) {
        const activeUnitId = selectActiveUnitId(state)
        if (!activeUnitId || activeUnitId === ALL_UNITS) return state
        if (isStructuralAdminRole(payloadToAdd?.role)) return state
        payloadToAdd = { ...payloadToAdd, unitId: activeUnitId }
      }
      // Id yang bentrok (mis. impor massal) selalu digenerate ulang dari data
      // yang ada, supaya tidak pernah menimpa pegawai lain.
      const staffToAdd = state.staff.some((s) => s.id === payloadToAdd.id)
        ? { ...payloadToAdd, id: nextIdFrom(state.staff) }
        : payloadToAdd
      const nextStaff = [...state.staff, staffToAdd]
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaff)
      void syncStaffToSupabase(staffToAdd)

      return {
        ...state,
        staff: nextStaff,
        adminUsers: state.adminUsers,
        employeeCards: syncEmployeeCardsFromStaff(state.employeeCards, staffToAdd, 'add'),
        userAccounts: upsertUserAccount(state.userAccounts, staffToAdd, { action: 'add' }),
      };
    }
    case 'DELETE_STAFF':
      // Hapus permanen pegawai eksklusif milik Superadmin (Admin Unit hanya Nonaktifkan).
      if (state.currentUser && selectCurrentUserRole(state) !== ROLE_SUPERADMIN) return state
      const staffId = action.payload;
      const staffToDelete = state.staff.find((s) => s.id === staffId);
      const niyToDelete = staffToDelete?.niy;
      const nextStaff = state.staff.filter((s) => s.id !== staffId)
      const nextAdminUsersAfterStaffDel = (state.adminUsers || []).filter(
        (u) => u.staffId !== staffId && !(niyToDelete && u.niy === niyToDelete),
      )
      const nextUserAccountsAfterStaffDel = (state.userAccounts || []).filter(
        (a) => a.pegawaiId !== staffId && !(niyToDelete && a.niy === niyToDelete),
      )
      const nextCardsAfterStaffDel = (state.employeeCards || []).filter((c) => c.employee_id !== staffId)
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaff)
      writePersistedItem(PERSISTED_ADMIN_USERS_KEY, nextAdminUsersAfterStaffDel)
      writePersistedItem(PERSISTED_USER_ACCOUNTS_KEY, nextUserAccountsAfterStaffDel)
      writePersistedItem(PERSISTED_EMPLOYEE_CARDS_KEY, nextCardsAfterStaffDel)
      if (niyToDelete) void deleteStaffFromSupabase(niyToDelete)

      return {
        ...state,
        staff: nextStaff,
        adminUsers: nextAdminUsersAfterStaffDel,
        employeeCards: nextCardsAfterStaffDel,
        userAccounts: nextUserAccountsAfterStaffDel,
      };
    case 'UPDATE_UNIT': {
      let updatedUnit = null
      const nextUnits = state.units.map((u) => {
        if (u.id !== action.payload.id) return u
        updatedUnit = { ...u, ...action.payload }
        return updatedUnit
      })
      writePersistedItem(PERSISTED_UNITS_KEY, nextUnits)
      const nextSettings = {
        ...state.settings,
        presensi: {
          ...(state.settings?.presensi || {}),
          radiusGeofencePerUnit: {
            ...(state.settings?.presensi?.radiusGeofencePerUnit || {}),
            ...(action.payload.radius != null ? { [action.payload.id]: Number(action.payload.radius) } : {}),
          },
        },
      }
      writePersistedItem(PERSISTED_SETTINGS_KEY, nextSettings)
      if (updatedUnit) {
        void syncUnitToSupabase(updatedUnit)
        void syncGlobalSettingsToSupabase(nextSettings)
      }
      return {
        ...state,
        units: nextUnits,
        settings: nextSettings,
      }
    }
    case 'ADD_UNIT': {
      const nextUnits = [...state.units, action.payload]
      writePersistedItem(PERSISTED_UNITS_KEY, nextUnits)
      void syncUnitToSupabase(action.payload)
      return {
        ...state,
        units: nextUnits,
      }
    }
    case 'DELETE_UNIT': {
      const nextUnits = state.units.filter((u) => u.id !== action.payload)
      const nextStaff = state.staff.filter((s) => s.unitId !== action.payload)
      const removedStaffIds = new Set(state.staff.filter((s) => s.unitId === action.payload).map((s) => s.id))
      const nextAdminUsers = (state.adminUsers || []).filter((u) => u.unitId !== action.payload)
      const nextUserAccounts = (state.userAccounts || []).filter((a) => a.unitId !== action.payload && !removedStaffIds.has(a.pegawaiId))
      const nextCards = (state.employeeCards || []).filter((c) => !removedStaffIds.has(c.employee_id))
      writePersistedItem(PERSISTED_UNITS_KEY, nextUnits)
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaff)
      writePersistedItem(PERSISTED_ADMIN_USERS_KEY, nextAdminUsers)
      writePersistedItem(PERSISTED_USER_ACCOUNTS_KEY, nextUserAccounts)
      writePersistedItem(PERSISTED_EMPLOYEE_CARDS_KEY, nextCards)
      void deleteUnitFromSupabase(action.payload)
      return {
        ...state,
        units: nextUnits,
        staff: nextStaff,
        adminUsers: nextAdminUsers,
        userAccounts: nextUserAccounts,
        employeeCards: nextCards,
      }
    }
    case 'RESET_FACE': {
      const role = selectCurrentUserRole(state)
      if (state.currentUser && ![ROLE_SUPERADMIN, ROLE_ADMIN_UNIT].includes(role)) return state
      const targetId = action.payload?.staffId ?? action.payload?.id ?? action.payload
      const targetStaff = state.staff.find((s) => s.id === targetId || (action.payload?.niy && s.niy === action.payload.niy))
      if (!targetStaff) return state
      if (state.currentUser && role === ROLE_ADMIN_UNIT && !canAdminUnitManageStaff(state, targetStaff)) return state
      const updatedStaff = {
        ...targetStaff,
        faceDescriptor: null,
        faceDescriptors: [],
        faceRegisteredAt: null,
        facePhoto: null,
      }
      const nextStaff = state.staff.map((s) => (s.id === targetStaff.id ? updatedStaff : s))
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaff)
      return {
        ...state,
        staff: nextStaff,
      }
    }
    case 'REGISTER_FACE': {
      const staffId = action.payload.staffId ?? action.payload.id
      const targetStaff = state.staff.find((s) => s.id === staffId || (action.payload.niy && s.niy === action.payload.niy))
      if (!targetStaff) return state
      const updatedStaff = {
        ...targetStaff,
        faceDescriptor: action.payload.descriptor,
        ...(Array.isArray(action.payload.descriptors) && action.payload.descriptors.length
          ? { faceDescriptors: action.payload.descriptors }
          : {}),
        faceRegisteredAt: action.payload.registeredAt || new Date().toISOString(),
        ...(action.payload.photo ? { facePhoto: action.payload.photo } : {}),
      }
      const nextStaff = state.staff.map((s) => (s.id === targetStaff.id ? updatedStaff : s))
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaff)
      return {
        ...state,
        staff: nextStaff,
        employeeCards: syncEmployeeCardsFromStaff(state.employeeCards, updatedStaff, 'update'),
      }
    }
    case 'UPDATE_ATTENDANCE':
      // Tulis-langsung ke sumber data (staff); attendance adalah turunan.
      const staffForUpdate = state.staff.find(s => s.id === action.payload.id)
      const hasilUpdate = calculateAttendanceStatus(new Date(), action.payload.masuk ?? staffForUpdate?.masuk ?? null, {
        unitId: staffForUpdate?.unitId,
        settings: state.settings,
      })
      const historyEntryUpdate = staffForUpdate ? {
        id: Date.now(),
        date: hasilUpdate.tanggal,
        staffId: action.payload.id,
        name: staffForUpdate.name,
        niy: staffForUpdate.niy,
        role: staffForUpdate.role,
        unitId: staffForUpdate.unitId,
        hari: hasilUpdate.hari,
        jamKerja: hasilUpdate.jamKerja,
        jamMasuk: hasilUpdate.jamMasuk,
        jamPulang: hasilUpdate.jamPulang,
        masuk: action.payload.masuk ?? staffForUpdate.masuk,
        method: action.payload.method ?? staffForUpdate.method,
        lateMinutes: hasilUpdate.lateMinutes,
        status: hasilUpdate.status,
      } : null
      const nextStaffUpdateAtt = state.staff.map((s) =>
        s.id === action.payload.id
          ? {
              ...s,
              ...(action.payload.masuk !== undefined ? { masuk: action.payload.masuk } : {}),
              ...(action.payload.method !== undefined ? { method: action.payload.method } : {}),
              ...(action.payload.masuk !== undefined ? { lateMinutes: hasilUpdate.lateMinutes } : {}),
            }
          : s,
      )
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaffUpdateAtt)
      return {
        ...state,
        staff: nextStaffUpdateAtt,
        logs: [
          {
            id: Date.now(),
            time: new Date().toLocaleString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
            actor: 'Sistem Presensi',
            role: 'Sistem',
            unit: state.units.find(u => u.id === staffForUpdate?.unitId)?.nama || 'Unit',
            action: 'Presensi',
            target: `Pegawai • ${staffForUpdate?.name || 'N/A'}`,
            desc: `Presensi ${action.payload.method || 'manual'} ${action.payload.masuk ? `pukul ${action.payload.masuk} WIB` : ''}${hasilUpdate.lateMinutes ? ` (terlambat ${hasilUpdate.lateMinutes} menit)` : ''}`,
          },
          ...state.logs,
        ].slice(0, 500),
        attendanceHistory: upsertAttendanceRow(state.attendanceHistory, historyEntryUpdate),
      }
    case 'ADD_ATTENDANCE':
      // Presensi baru = pegawai baru pada sumber data staff.
      const hasilAdd = calculateAttendanceStatus(new Date(), action.payload.masuk ?? null, {
        unitId: action.payload.unitId,
        settings: state.settings,
      })
      const historyEntryAdd = {
        id: Date.now(),
        date: hasilAdd.tanggal,
        staffId: action.payload.staffId ?? action.payload.id,
        name: action.payload.name,
        niy: action.payload.niy,
        role: action.payload.role,
        unitId: action.payload.unitId,
        hari: hasilAdd.hari,
        jamKerja: hasilAdd.jamKerja,
        jamMasuk: hasilAdd.jamMasuk,
        jamPulang: hasilAdd.jamPulang,
        masuk: action.payload.masuk ?? null,
        method: action.payload.method ?? null,
        lateMinutes: hasilAdd.lateMinutes,
        status: hasilAdd.status,
      }
      return {
        ...state,
        staff: [
          ...state.staff,
          {
            id: action.payload.staffId ?? action.payload.id,
            niy: action.payload.niy,
            name: action.payload.name,
            role: action.payload.role,
            unitId: action.payload.unitId,
            status: 'Aktif',
            masuk: action.payload.masuk ?? null,
            method: action.payload.method ?? null,
            lateMinutes: hasilAdd.lateMinutes,
            ...(action.payload.alpha ? { alpha: true } : {}),
            ...(action.payload.outsideRadius ? { outsideRadius: true } : {}),
          },
        ],
logs: [
            {
              id: Date.now(),
              time: new Date().toLocaleString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
              actor: action.payload.name,
              role: 'Sistem',
              unit: state.units.find(u => u.id === action.payload.unitId)?.nama || '-',
              action: 'Presensi',
              target: `Pegawai • ${action.payload.name}`,
              desc: `Presensi ${action.payload.method || 'manual'} ${action.payload.masuk ? `pukul ${action.payload.masuk} WIB` : ''}${hasilAdd.lateMinutes ? ` (terlambat ${hasilAdd.lateMinutes} menit)` : ''}`,
            },
            ...state.logs,
          ],
        attendanceHistory: [historyEntryAdd, ...state.attendanceHistory],
      }
    case 'CHECK_IN': {
      // Cukup tulis ke staff; attendance ter-derive otomatis (satu sumber data).
      const staffForLog = state.staff.find(s => s.id === action.payload.id)
      const zonaWaktuCheckIn = state.settings?.zonaWaktu || 'WIB'
      const tanggalCheckIn = action.payload.tanggal || tanggalISO(getTrustedNowOrFallback(), zonaWaktuCheckIn)
      const hasilCheckIn = calculateAttendanceStatus(tanggalCheckIn, action.payload.masuk ?? null, {
        unitId: staffForLog?.unitId,
        settings: state.settings,
      })
      const historyEntryCheckIn = staffForLog ? {
        id: Date.now(),
        date: hasilCheckIn.tanggal,
        staffId: action.payload.id,
        name: staffForLog.name,
        niy: staffForLog.niy,
        role: staffForLog.role,
        unitId: staffForLog.unitId,
        hari: hasilCheckIn.hari,
        jamKerja: hasilCheckIn.jamKerja,
        jamMasuk: hasilCheckIn.jamMasuk,
        jamPulang: hasilCheckIn.jamPulang,
        masuk: action.payload.masuk,
        method: action.payload.method,
        lateMinutes: hasilCheckIn.lateMinutes,
        status: hasilCheckIn.status,
        faceSnapshotUrl: action.payload.faceSnapshotUrl || null,
        faceSnapshotMasukUrl: action.payload.faceSnapshotUrl || null,
        faceConfidenceMasuk: action.payload.faceConfidence || null,
        photoBucket: action.payload.photoBucket || null,
      } : null
      const nextStaffCheckIn = state.staff.map((s) =>
        s.id === action.payload.id
          ? {
              ...s,
              masuk: action.payload.masuk,
              method: action.payload.method,
              lateMinutes: hasilCheckIn.lateMinutes,
              status: 'Aktif',
              attendanceDate: hasilCheckIn.tanggal,
              faceSnapshotUrl: action.payload.faceSnapshotUrl || s.faceSnapshotUrl || null,
              faceSnapshotMasukUrl: action.payload.faceSnapshotUrl || s.faceSnapshotMasukUrl || null,
              faceConfidenceMasuk: action.payload.faceConfidence || s.faceConfidenceMasuk || null,
              photoBucket: action.payload.photoBucket || s.photoBucket || null,
            }
          : s,
      )
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaffCheckIn)
      // Riwayat persensi ikut ditulis ke storage (oleh pembungkus reducer):
      // kalau tidak, baris hari ini hilang dari Riwayat/Slip setelah aplikasi
      // dimuat ulang.
      const nextHistory = upsertAttendanceRow(state.attendanceHistory, historyEntryCheckIn)
      return {
        ...state,
        staff: nextStaffCheckIn,
        logs: [
          {
            id: Date.now(),
            time: generateLogTime(zonaWaktuCheckIn),
            actor: staffForLog?.name || 'Pegawai',
            role: staffForLog?.role || 'Guru',
            unit: state.units.find(u => u.id === staffForLog?.unitId)?.nama || 'Unit',
            action: 'Presensi',
            target: `Pegawai • ${staffForLog?.name || 'N/A'}`,
            desc: `Presensi ${action.payload.method || 'Face Recognition'} pukul ${action.payload.masuk} ${zonaWaktuCheckIn}${hasilCheckIn.lateMinutes ? ` (terlambat ${hasilCheckIn.lateMinutes} menit)` : ''} di ${state.units.find(u => u.id === staffForLog?.unitId)?.nama || 'Unit'}`,
          },
          ...state.logs,
        ],
        attendanceHistory: nextHistory,
      }
    }
    case 'CHECK_OUT': {
      // Absen pulang hanya sah kalau presensi masuk hari ini sudah tercatat.
      // Guard ini di reducer, bukan hanya di tombol, supaya aksi yang dikirim
      // langsung ke store juga tidak bisa membuat pulang tanpa masuk.
      const staffOut = state.staff.find(s => s.id === action.payload.id)
      if (!staffOut || !staffOut.masuk) return state
      const zonaWaktuCheckOut = state.settings?.zonaWaktu || 'WIB'
      const tanggalPulang = action.payload.tanggal || tanggalISO(getTrustedNowOrFallback(), zonaWaktuCheckOut)
      // Jumat tidak punya batas minimal jam pulang: calculateCheckoutStatus()
      // yang memutuskan, bukan Comparing jam secara manual di sini.
      const hasilPulang = calculateCheckoutStatus(tanggalPulang, action.payload.pulang ?? null)
      const nextStaffCheckOut = state.staff.map((s) =>
        s.id === action.payload.id
          ? {
              ...s,
              pulang: action.payload.pulang,
              pulangMethod: action.payload.method || s.pulangMethod || null,
              latePulangMinutes: hasilPulang.terlambatPulang || 0,
              faceSnapshotPulangUrl: action.payload.faceSnapshotPulangUrl || s.faceSnapshotPulangUrl || null,
              faceConfidencePulang: action.payload.faceConfidence || s.faceConfidencePulang || null,
            }
          : s,
      )
      writePersistedItem(PERSISTED_STAFF_KEY, nextStaffCheckOut)
      // Riwayat harian sudah punya baris untuk hari ini (dibuat saat presensi
      // masuk), jadi pulang cukup memperbarui baris itu, bukan baris baru.
      const nextHistory = state.attendanceHistory.map((h) =>
        h.staffId === staffOut.id && h.date === tanggalPulang
          ? {
              ...h,
              pulang: action.payload.pulang,
              faceSnapshotPulangUrl: action.payload.faceSnapshotPulangUrl || h.faceSnapshotPulangUrl || null,
              faceConfidencePulang: action.payload.faceConfidence || h.faceConfidencePulang || null,
            }
          : h,
      )
      return {
        ...state,
        staff: nextStaffCheckOut,
        logs: [
          {
            id: Date.now(),
            time: generateLogTime(zonaWaktuCheckOut),
            actor: staffOut.name,
            role: staffOut.role,
            unit: state.units.find(u => u.id === staffOut.unitId)?.nama || 'Unit',
            action: 'Presensi',
            target: `Pegawai • ${staffOut.name}`,
            desc: `Presensi pulang pukul ${action.payload.pulang} ${zonaWaktuCheckOut} — ${hasilPulang.label}`,
          },
          ...state.logs,
        ],
        attendanceHistory: nextHistory,
      }
    }
    case 'ADD_LOG': {
      const logEntry = action.payload
      if (!logEntry) return state
      const nextLogs = [logEntry, ...(state.logs || [])].slice(0, 500)
      writePersistedItem(PERSISTED_LOGS_KEY, nextLogs)
      void syncActivityLogToSupabase(logEntry)
      return { ...state, logs: nextLogs }
    }
    case 'ADD_ADMIN_USER': {
      // Role dinormalkan di lapis reducer: "Staff", "Pegawai", atau
      // "Guru/Pegawai" semuanya berarti GURU_PEGAWAI, sehingga akun yang baru
      // dibuat dari Manajemen Admin langsung punya relasi pegawai + akun
      // mobile yang benar.
      const payload = { ...action.payload, role: normalisasiRole(action.payload.role) }
      const nextStaff = syncStaffFromAdminUser(state.staff, payload, 'add')
      const targetStaff = payload.niy ? nextStaff.find((s) => s.niy === payload.niy) : null
      const isMobileRole = payload.role === ROLE_GURU_PEGAWAI || payload.role === ROLE_KEPALA_SEKOLAH
      const nextAdminUsers = [...state.adminUsers, payload]
      const nextUserAccounts = (targetStaff && isMobileRole)
        ? upsertUserAccount(state.userAccounts, targetStaff, {
            action: 'add',
            role: payload.role,
            password: payload.password,
            mustChangePassword: payload.mustChangePassword,
          })
        : state.userAccounts
      writePersistedItem(PERSISTED_ADMIN_USERS_KEY, nextAdminUsers)
      writePersistedItem(PERSISTED_USER_ACCOUNTS_KEY, nextUserAccounts)
      return {
        ...state,
        adminUsers: nextAdminUsers,
        staff: nextStaff,
        // Akun login mobile dibuat/diperbarui untuk Guru & Kepala Sekolah
        // (berpatokan NIY), baik staff-nya baru maupun sudah ada di master data.
        userAccounts: nextUserAccounts,
      }
    }
    case 'UPDATE_ADMIN_USER': {
      const payload = { ...action.payload, ...(action.payload.role ? { role: normalisasiRole(action.payload.role) } : {}) }
      const staffSetelah = syncStaffFromAdminUser(state.staff, payload, 'update')
      const targetUser = state.adminUsers.find((u) => u.id === payload.id)
      const targetNiy = payload.niy || targetUser?.niy
      const matchingStaff = staffSetelah.find((s) => (targetNiy && s.niy === targetNiy) || (payload.staffId && s.id === payload.staffId))
      const shouldSyncUserAccount = (state.userAccounts || []).some((a) => (targetNiy && a.niy === targetNiy) || (payload.staffId && a.pegawaiId === payload.staffId)) || (matchingStaff && (normalisasiRole(payload.role || targetUser?.role) === ROLE_GURU_PEGAWAI || normalisasiRole(payload.role || targetUser?.role) === ROLE_KEPALA_SEKOLAH))

      const nextAdminUsers = state.adminUsers.map((u) =>
        u.id === payload.id ? { ...u, ...payload } : u,
      )
      const nextUserAccounts = shouldSyncUserAccount
        ? upsertUserAccount(
            state.userAccounts,
            matchingStaff || { ...targetUser, ...payload, niy: targetNiy, id: payload.staffId ?? targetUser?.staffId ?? 0 },
            {
              action: 'update',
              role: payload.role || targetUser?.role,
              password: payload.password,
              mustChangePassword: payload.mustChangePassword,
            },
          )
        : state.userAccounts
      writePersistedItem(PERSISTED_ADMIN_USERS_KEY, nextAdminUsers)
      writePersistedItem(PERSISTED_USER_ACCOUNTS_KEY, nextUserAccounts)
      let nextCurrentUser = state.currentUser
      let nextSelectedUnitId = state.selectedUnitId
      if (
        !isStrictSupabaseAuthEnabled() &&
        state.currentUser &&
        !state.currentUser.supabaseAuthenticated &&
        (state.currentUser.id === payload.id ||
          (targetNiy && normalizeIdentifier(state.currentUser.niy) === normalizeIdentifier(targetNiy)) ||
          (payload.staffId != null && state.currentUser.staffId === payload.staffId))
      ) {
        const updatedAdmin = nextAdminUsers.find((u) => u.id === payload.id)
        const nextRole = updatedAdmin?.role ? normalisasiRole(updatedAdmin.role) : normalisasiRole(state.currentUser.role)
        const allowRoleUpdate = nextRole !== ROLE_SUPERADMIN || normalisasiRole(state.currentUser.role) === ROLE_SUPERADMIN
        if (allowRoleUpdate && updatedAdmin) {
          nextCurrentUser = {
            ...state.currentUser,
            role: nextRole,
            unitId: updatedAdmin.unitId ?? state.currentUser.unitId,
            name: updatedAdmin.name || state.currentUser.name,
          }
          nextSelectedUnitId = initialUnitScope(nextCurrentUser)
          const stored = readStoredSession()
          if (stored?.user) {
            const keepRemember = Boolean(stored.remember) && isMobileSessionRole(nextRole)
            writeStoredSession({ user: nextCurrentUser, remember: keepRemember, at: stored.at || Date.now() }, keepRemember)
          }
        }
      }
      return {
        ...state,
        adminUsers: nextAdminUsers,
        staff: staffSetelah,
        // Akun mobile ikut diperbarui bila baris mengelola pegawai/guru atau kepala sekolah
        userAccounts: nextUserAccounts,
        currentUser: nextCurrentUser,
        selectedUnitId: nextSelectedUnitId,
      }
    }
    case 'RESET_STAFF_PASSWORD': {
      const resetActorRole = selectCurrentUserRole(state)
      if (state.currentUser && ![ROLE_SUPERADMIN, ROLE_ADMIN_UNIT].includes(resetActorRole)) return state
      const { staffId, niy, password, mustChangePassword } = action.payload || {}
      const targetStaff = state.staff.find((s) => (staffId && s.id === staffId) || (niy && s.niy === niy))
      if (state.currentUser && resetActorRole === ROLE_ADMIN_UNIT && !canAdminUnitManageStaff(state, targetStaff)) return state
      const targetNiy = niy || targetStaff?.niy
      const targetId = staffId || targetStaff?.id
      const newPassword = password !== undefined ? password : targetStaff?.niy
      const newMustChange = mustChangePassword !== undefined ? Boolean(mustChangePassword) : true

      if (!targetNiy && !targetId) return state
      const minLen = selectMinPasswordLength(state)
      if (password !== undefined && String(newPassword).length < minLen) return state

      const nextUserAccounts = (state.userAccounts || []).map((a) =>
        (targetId && a.pegawaiId === targetId) || (targetNiy && a.niy === targetNiy)
          ? { ...a, password: newPassword, mustChangePassword: newMustChange }
          : a
      )
      const existsInAccounts = nextUserAccounts.some((a) =>
        (targetId && a.pegawaiId === targetId) || (targetNiy && a.niy === targetNiy)
      )
      const finalUserAccounts = (!existsInAccounts && targetStaff)
        ? upsertUserAccount(nextUserAccounts, targetStaff, {
            action: 'add',
            password: newPassword,
            mustChangePassword: newMustChange,
          })
        : nextUserAccounts

      writePersistedItem(PERSISTED_USER_ACCOUNTS_KEY, finalUserAccounts)

      return {
        ...state,
        userAccounts: finalUserAccounts,
      }
    }
    case 'DELETE_ADMIN_USER': {
      const removedAdmin = (state.adminUsers || []).find((u) => u.id === action.payload)
      const nextAdminUsers = (state.adminUsers || []).filter((u) => u.id !== action.payload)
      const nextStaff = syncStaffFromAdminUser(
        state.staff,
        removedAdmin ? { id: removedAdmin.id, niy: removedAdmin.niy, role: removedAdmin.role } : { id: action.payload },
        'delete',
      )
      const nextUserAccounts = (state.userAccounts || []).filter(
        (a) => a.id !== `USR-${action.payload}` && !(removedAdmin?.niy && a.niy === removedAdmin.niy),
      )
      writePersistedItem(PERSISTED_ADMIN_USERS_KEY, nextAdminUsers)
      writePersistedItem(PERSISTED_USER_ACCOUNTS_KEY, nextUserAccounts)
      return {
        ...state,
        adminUsers: nextAdminUsers,
        staff: nextStaff,
        userAccounts: nextUserAccounts,
      }
    }
    case 'UPDATE_SETTINGS': {
      const nextSettings = {
        ...state.settings,
        ...action.payload,
        logoPerUnit: {
          ...(state.settings?.logoPerUnit || {}),
          ...(action.payload?.logoPerUnit || {}),
        },
        presensi: {
          ...(state.settings?.presensi || {}),
          ...(action.payload?.presensi || {}),
          radiusGeofencePerUnit: {
            ...(state.settings?.presensi?.radiusGeofencePerUnit || {}),
            ...(action.payload?.presensi?.radiusGeofencePerUnit || {}),
          },
        },
      }
      writePersistedItem(PERSISTED_SETTINGS_KEY, nextSettings)
      const perUnit = nextSettings.presensi?.radiusGeofencePerUnit || {}
      const nextUnits = (state.units || []).map((u) => {
        const rad = perUnit[u.id] ?? u.radius ?? nextSettings.presensi?.radiusGeofenceDefault ?? 50
        return { ...u, radius: Number(rad) }
      })
      writePersistedItem(PERSISTED_UNITS_KEY, nextUnits)
      void syncGlobalSettingsToSupabase(nextSettings)
      void syncUnitsBulkToSupabase(nextUnits)
      return {
        ...state,
        settings: nextSettings,
        units: nextUnits,
      }
    }
    case 'HYDRATE_UNITS_REMOTE': {
      const remoteRows = Array.isArray(action.payload) ? action.payload : []
      if (!remoteRows.length) return state
      const remoteById = new Map(remoteRows.map((r) => [r.id, r]))
      const mergedUnits = (state.units || []).map((existing) => {
        const row = remoteById.get(existing.id)
        return row ? rowToUnit(row, existing) : existing
      })
      remoteRows.forEach((row) => {
        if (row?.id && !mergedUnits.some((u) => u.id === row.id)) {
          mergedUnits.push(rowToUnit(row, null))
        }
      })
      const nextRadiusPerUnit = { ...(state.settings?.presensi?.radiusGeofencePerUnit || {}) }
      mergedUnits.forEach((u) => {
        if (u?.id && Number.isFinite(Number(u.radius)) && Number(u.radius) > 0) {
          nextRadiusPerUnit[u.id] = Number(u.radius)
        }
      })
      const nextSettings = {
        ...state.settings,
        presensi: {
          ...(state.settings?.presensi || {}),
          radiusGeofencePerUnit: nextRadiusPerUnit,
        },
      }
      writePersistedItem(PERSISTED_UNITS_KEY, mergedUnits)
      writePersistedItem(PERSISTED_SETTINGS_KEY, nextSettings)
      return {
        ...state,
        units: mergedUnits,
        settings: nextSettings,
      }
    }
    case 'HYDRATE_SETTINGS_REMOTE': {
      const patch = action.payload
      if (!patch || typeof patch !== 'object') return state
      const { permissionMatrix: remoteMatrix, ...settingsPatch } = patch
      const baseSign = state.settings?.penandatangan || {}
      const patchSign = patch.penandatangan && typeof patch.penandatangan === 'object' ? patch.penandatangan : null
      const hasPatchSignKeys = patchSign && Object.keys(patchSign).length > 0
      const mergedPenandatangan = hasPatchSignKeys
        ? {
            ...baseSign,
            ...patchSign,
            kepalaYayasan: patchSign.kepalaYayasan
              ? { ...(baseSign.kepalaYayasan || {}), ...patchSign.kepalaYayasan }
              : baseSign.kepalaYayasan,
            kepalaSekolah: patchSign.kepalaSekolah
              ? { ...(baseSign.kepalaSekolah || {}), ...patchSign.kepalaSekolah }
              : baseSign.kepalaSekolah,
            petugasPresensi: patchSign.petugasPresensi
              ? { ...(baseSign.petugasPresensi || {}), ...patchSign.petugasPresensi }
              : baseSign.petugasPresensi,
            adminTU: patchSign.adminTU
              ? {
                  ...(baseSign.adminTU || {}),
                  ...patchSign.adminTU,
                  kepalaTU: patchSign.adminTU.kepalaTU
                    ? { ...(baseSign.adminTU?.kepalaTU || {}), ...patchSign.adminTU.kepalaTU }
                    : baseSign.adminTU?.kepalaTU,
                  operatorSistem: patchSign.adminTU.operatorSistem
                    ? { ...(baseSign.adminTU?.operatorSistem || {}), ...patchSign.adminTU.operatorSistem }
                    : baseSign.adminTU?.operatorSistem,
                }
              : baseSign.adminTU,
          }
        : baseSign
      const nextSettings = normalizeBrandSettings({
        ...state.settings,
        ...settingsPatch,
        penandatangan: mergedPenandatangan,
        logoPerUnit: {
          ...(state.settings?.logoPerUnit || {}),
          ...(settingsPatch.logoPerUnit || {}),
        },
        presensi: {
          ...(state.settings?.presensi || {}),
          ...(settingsPatch.presensi || {}),
          radiusGeofencePerUnit: {
            ...(state.settings?.presensi?.radiusGeofencePerUnit || {}),
            ...(settingsPatch.presensi?.radiusGeofencePerUnit || {}),
          },
        },
      })
      writePersistedItem(PERSISTED_SETTINGS_KEY, nextSettings)
      const sanitizedRemoteMatrix = remoteMatrix && typeof remoteMatrix === 'object'
        ? enforceRoleMenuBoundaries(remoteMatrix)
        : null
      if (sanitizedRemoteMatrix) {
        writePersistedItem(PERSISTED_PERMISSIONS_KEY, sanitizedRemoteMatrix)
      }
      return {
        ...state,
        settings: nextSettings,
        ...(sanitizedRemoteMatrix ? { permissionMatrix: sanitizedRemoteMatrix } : {}),
      }
    }
    case 'HYDRATE_STAFF_REMOTE': {
      const remoteRows = Array.isArray(action.payload) ? action.payload : []
      if (!remoteRows.length) return state
      const byNiy = new Map(remoteRows.map((r) => [String(r.niy || '').trim(), r]))
      const mergedStaff = (state.staff || []).map((existing) => {
        const remote = byNiy.get(String(existing.niy || '').trim())
        if (!remote) return existing
        const existingRole = normalisasiRole(existing.role)
        const remoteRole = normalisasiRole(remote.role)
        const hasActiveLocalRoleGrant =
          existingRole !== ROLE_GURU &&
          existingRole !== ROLE_SUPERADMIN &&
          remoteRole === ROLE_GURU &&
          (state.adminUsers || []).some(
            (u) =>
              u.status === 'Aktif' &&
              (u.staffId === existing.id ||
                (existing.niy && normalizeIdentifier(u.niy) === normalizeIdentifier(existing.niy))) &&
              normalisasiRole(u.role) === existingRole,
          )
        const keepLocalRole = !isStrictSupabaseAuthEnabled() && (hasPendingStaffSync(existing.niy) || hasActiveLocalRoleGrant)
        return {
          ...existing,
          ...remote,
          ...(keepLocalRole ? { role: existing.role } : {}),
          jabatanAsli: remote.jabatanAsli || existing.jabatanAsli || '',
          foto: remote.foto || (String(existing.foto || '').startsWith('data:') ? existing.foto : ''),
        }
      })
      writePersistedItem(PERSISTED_STAFF_KEY, mergedStaff)
      const synced = syncCurrentUserFromLocalStaff(state, mergedStaff)
      return {
        ...state,
        staff: mergedStaff,
        ...(synced ? { currentUser: synced.currentUser, selectedUnitId: synced.selectedUnitId } : {}),
      }
    }
    case 'ADD_HOLIDAY': {
      const h = action.payload || {}
      const dateStr = String(h.date || '').slice(0, 10)
      if (!dateStr || !String(h.name || '').trim()) return state
      const entry = {
        id: h.id || `hol-${dateStr}`,
        date: dateStr,
        name: String(h.name).trim(),
        description: String(h.description || '').trim(),
        isNational: h.isNational !== false,
      }
      const next = [...(state.holidays || []).filter((x) => x.date !== dateStr), entry].sort((a, b) => a.date.localeCompare(b.date))
      writePersistedItem(PERSISTED_HOLIDAYS_KEY, next)
      void syncHolidayToSupabase(entry)
      return { ...state, holidays: next }
    }
    case 'UPDATE_HOLIDAY': {
      const h = action.payload || {}
      const oldDate = String(h.originalDate || h.date || '').slice(0, 10)
      const dateStr = String(h.date || '').slice(0, 10)
      if (!dateStr || !String(h.name || '').trim()) return state
      const entry = {
        id: h.id || `hol-${dateStr}`,
        date: dateStr,
        name: String(h.name).trim(),
        description: String(h.description || '').trim(),
        isNational: h.isNational !== false,
      }
      const next = [...(state.holidays || []).filter((x) => x.date !== oldDate && x.date !== dateStr), entry].sort((a, b) => a.date.localeCompare(b.date))
      writePersistedItem(PERSISTED_HOLIDAYS_KEY, next)
      if (oldDate && oldDate !== dateStr) void deleteHolidayFromSupabase(oldDate)
      void syncHolidayToSupabase(entry)
      return { ...state, holidays: next }
    }
    case 'DELETE_HOLIDAY': {
      const dateStr = String(action.payload?.date || action.payload || '').slice(0, 10)
      if (!dateStr) return state
      const next = (state.holidays || []).filter((x) => x.date !== dateStr)
      writePersistedItem(PERSISTED_HOLIDAYS_KEY, next)
      void deleteHolidayFromSupabase(dateStr)
      return { ...state, holidays: next }
    }
    case 'HYDRATE_HOLIDAYS_REMOTE': {
      const remote = Array.isArray(action.payload) ? action.payload : null
      if (!remote || remote.length === 0) return state
      writePersistedItem(PERSISTED_HOLIDAYS_KEY, remote)
      return { ...state, holidays: remote }
    }
    case 'SYNC_STORAGE_UNITS':
      return { ...state, units: action.payload }
    case 'SYNC_STORAGE_STAFF': {
      const nextStaff = Array.isArray(action.payload) ? action.payload : state.staff
      const synced = syncCurrentUserFromLocalStaff(state, nextStaff)
      return {
        ...state,
        staff: nextStaff,
        ...(synced ? { currentUser: synced.currentUser, selectedUnitId: synced.selectedUnitId } : {}),
      }
    }
    case 'SYNC_STORAGE_LEAVES':
      return { ...state, leaves: action.payload }
    case 'SYNC_STORAGE_SETTINGS':
      return { ...state, settings: normalizeBrandSettings(action.payload) }
    case 'SYNC_STORAGE_USER_ACCOUNTS': {
      const nextAccounts = Array.isArray(action.payload) ? action.payload : state.userAccounts
      if (nextAccounts.length === 0) return state
      const nextState = { ...state, userAccounts: nextAccounts }
      // Role/unit/status yang berubah lewat tab lain harus segera diterapkan
      // pada sesi yang sudah buka di tab ini, tanpa memaksa relogin.
      const current = selectCurrentUser(nextState)
      if (current) {
        const fresh = findAccountByIdentifier(nextState, accountLoginKey(current))
        if (
          fresh &&
          (fresh.role !== current.role ||
            fresh.unitId !== current.unitId ||
            fresh.status !== current.status)
        ) {
          return {
            ...nextState,
            currentUser: fresh,
            selectedUnitId: initialUnitScope(fresh),
          }
        }
      }
      return nextState
    }
    // Kata kunci pencarian global dari Header — diperbarui saat pengguna
    // mengetik di kotak pencarian paling atas.
    case 'SET_SEARCH_TERM':
      return {
        ...state,
        searchTerm: String(action.payload ?? ''),
      }
    // Riwayat cetak kartu: printed_count naik satu kali per proses cetak,
    // last_printed_at diisi waktu yang benar-benar dicetak.
    case 'MARK_CARDS_PRINTED': {
      const ids = new Set(action.payload.employeeIds || [])
      if (ids.size === 0) return state
      const at = action.payload.at || new Date().toISOString()
      const nextCards = state.employeeCards.map((c) =>
        ids.has(c.employee_id)
          ? { ...c, printed_count: (c.printed_count || 0) + 1, last_printed_at: at }
          : c,
      )
      writePersistedItem(PERSISTED_EMPLOYEE_CARDS_KEY, nextCards)
      return { ...state, employeeCards: nextCards }
    }
    // Masa berlaku kartu untuk sekumpulan pegawai terpilih.
    case 'SET_CARD_VALIDITY': {
      const ids = new Set(action.payload.employeeIds || [])
      if (ids.size === 0) return state
      const issued = action.payload.issuedDate || todayISO()
      const expired = action.payload.expiredDate || addYears(issued, action.payload.validityYears || DEFAULT_VALIDITY_YEARS)
      const nextCards = state.employeeCards.map((c) =>
        ids.has(c.employee_id) ? { ...c, issued_date: issued, expired_date: expired } : c,
      )
      writePersistedItem(PERSISTED_EMPLOYEE_CARDS_KEY, nextCards)
      return { ...state, employeeCards: nextCards }
    }
    case 'UPDATE_PERMISSIONS': {
      const nextMatrix = enforceRoleMenuBoundaries(action.payload || PERMISSION_MATRIX)
      writePersistedItem(PERSISTED_PERMISSIONS_KEY, nextMatrix)
      void syncPermissionMatrixToSupabase(nextMatrix)
      return { ...state, permissionMatrix: nextMatrix }
    }
    case 'SET_CURRENT_USER': {
      // Ganti akun = unit ikut akun baru, bukan sisa pilihan sebelumnya.
      return {
        ...state,
        currentUser: action.payload,
        selectedUnitId: initialUnitScope(action.payload),
        passwordChangeRequested: false,
      }
    }
    case 'LOGIN_START':
      return { ...state, authStatus: 'loading', authError: null, authErrorCode: null }
    case 'LOGIN_SUCCESS':
      return {
        ...state,
        currentUser: action.payload.user,
        isAuthenticated: true,
        selectedUnitId: initialUnitScope(action.payload.user),
        authStatus: 'idle',
        authError: null,
        authErrorCode: null,
        passwordChangeRequested: false,
      }
    case 'REFRESH_CURRENT_USER': {
      const nextUser = action.payload
      if (!nextUser) return state
      const prev = state.currentUser
      if (
        prev &&
        prev.role === nextUser.role &&
        prev.unitId === nextUser.unitId &&
        prev.status === nextUser.status &&
        prev.staffId === nextUser.staffId &&
        prev.name === nextUser.name
      ) {
        return state
      }
      return {
        ...state,
        currentUser: nextUser,
        selectedUnitId: initialUnitScope(nextUser),
      }
    }
    case 'LOGIN_FAILURE':
      // Kode penyebab disimpan terpisah dari pesan supaya halaman login bisa
      // menampilkan keduanya tanpa parsesi teks.
      return {
        ...state,
        isAuthenticated: false,
        currentUser: null,
        authStatus: 'error',
        authError: action.payload,
        authErrorCode: action.code || null,
      }
    case 'SYNC_ATTENDANCE': {
      const remote = action.payload || []
      if (!Array.isArray(remote) || remote.length === 0) return state
      const map = new Map(
        (state.attendanceHistory || []).map((h) => [
          `${h.staffId ?? h.staff_id}-${h.tanggal ?? h.date}`,
          h,
        ]),
      )
      remote.forEach((r) => {
        const rawStaffId = r.staffId ?? r.staff_id
        const tgl = r.tanggal ?? r.date
        if (rawStaffId == null || !tgl) return
        const numericId = Number(rawStaffId)
        const normStaffId = Number.isFinite(numericId) && String(numericId) === String(rawStaffId)
          ? numericId
          : rawStaffId
        const key = `${normStaffId}-${tgl}`
        const masuk = r.masuk ?? r.jamMasuk ?? r.jam_masuk ?? null
        const pulang = r.pulang ?? r.jamPulang ?? r.jam_pulang ?? null
        const normalized = {
          ...r,
          staffId: normStaffId,
          unitId: r.unitId ?? r.unit_id ?? null,
          tanggal: tgl,
          date: tgl,
          masuk,
          pulang,
          jamMasuk: r.jamMasuk ?? r.jam_masuk ?? masuk,
          jamPulang: r.jamPulang ?? r.jam_pulang ?? pulang,
          lateMinutes: r.lateMinutes ?? r.late_minutes ?? 0,
        }
        const existing = map.get(key)
        map.set(key, existing ? { ...existing, ...normalized } : normalized)
      })
      return { ...state, attendanceHistory: Array.from(map.values()) }
    }
    case 'ADD_ATTENDANCE_HISTORY': {
      // Menambahkan riwayat presensi baru (mis. hasil persetujuan presensi manual
      // atau edit presensi) sehingga Rekap/Ranking/Monitoring langsung terupdate.
      const entry = {
        ...action.payload,
        id: action.payload.id || Date.now(),
        date: action.payload.date || action.payload.tanggal,
        tanggal: action.payload.tanggal || action.payload.date,
        staffId: action.payload.staffId,
        unitId: action.payload.unitId,
        createdAt: action.payload.createdAt || new Date().toISOString(),
      }
      // Satu baris per pegawai per tanggal: pencatatan ulang untuk hari yang
      // sama memperbarui baris yang ada, bukan menambah baris kembar.
      const next = upsertAttendanceRow(state.attendanceHistory, entry)
      writePersistedItem(PERSISTED_ATTENDANCE_HISTORY_KEY, next)
      return { ...state, attendanceHistory: next }
    }
    case 'UPDATE_ATTENDANCE_HISTORY': {
      const next = (state.attendanceHistory || []).map((h) =>
        h.staffId === action.payload.staffId && h.date === action.payload.date
          ? { ...h, ...action.payload.changes }
          : h
      )
      writePersistedItem(PERSISTED_ATTENDANCE_HISTORY_KEY, next)
      return { ...state, attendanceHistory: next }
    }
    case 'REMOVE_ATTENDANCE_HISTORY': {
      const next = (state.attendanceHistory || []).filter(
        (h) => !(h.staffId === action.payload.staffId && h.date === action.payload.date)
      )
      writePersistedItem(PERSISTED_ATTENDANCE_HISTORY_KEY, next)
      return { ...state, attendanceHistory: next }
    }
    case 'SYNC_ATTENDANCE_APPROVALS': {
      const remote = action.payload || []
      if (!Array.isArray(remote)) return state
      const map = new Map((state.attendanceApprovals || []).map((a) => [a.id, a]))
      remote.forEach((r) => map.set(r.id, { ...r }))
      return { ...state, attendanceApprovals: Array.from(map.values()) }
    }
    case 'UPDATE_ATTENDANCE_APPROVAL_STATUS': {
      const next = (state.attendanceApprovals || []).map((a) =>
        a.id === action.payload.id ? { ...a, ...action.payload.changes } : a
      )
      return { ...state, attendanceApprovals: next }
    }
    case 'APPLY_APPROVED_MANUAL_ATTENDANCE': {
      // Aksi atomik saat Kepala Sekolah unit (atau Superadmin override) menyetujui
      // pengajuan presensi manual: perbarui status approval, catat ke attendanceHistory,
      // dan sinkronkan baris staff hari ini bila tanggalnya sama dengan hari ini.
      const { approval, historyEntry, todayIso, changes } = action.payload || {}
      if (!approval || !canActOnManualAttendanceApproval(state, approval)) return state

      const nextApprovals = (state.attendanceApprovals || []).some((a) => a.id === approval.id)
        ? (state.attendanceApprovals || []).map((a) =>
            a.id === approval.id ? { ...a, ...(changes || { status: 'approved' }) } : a
          )
        : [{ ...approval, ...(changes || { status: 'approved' }) }, ...(state.attendanceApprovals || [])]

      const nextHistory = historyEntry
        ? upsertAttendanceRow(state.attendanceHistory, {
            ...historyEntry,
            id: historyEntry.id || `approval-${approval.id}`,
            date: historyEntry.date || historyEntry.tanggal || approval.tanggal,
            tanggal: historyEntry.tanggal || historyEntry.date || approval.tanggal,
            createdAt: historyEntry.createdAt || new Date().toISOString(),
          })
        : state.attendanceHistory
      if (historyEntry) writePersistedItem(PERSISTED_ATTENDANCE_HISTORY_KEY, nextHistory)

      let nextStaff = state.staff
      const entryDate = historyEntry?.tanggal || historyEntry?.date || approval.tanggal
      if (todayIso && entryDate === todayIso && historyEntry) {
        const rawSid = historyEntry.staffId ?? approval.staff_id ?? approval.staffId
        nextStaff = (state.staff || []).map((s) => {
          if (String(s.id) !== String(rawSid)) return s
          return {
            ...s,
            masuk: historyEntry.masuk ?? s.masuk ?? null,
            pulang: historyEntry.pulang ?? s.pulang ?? null,
            method: 'Manual',
            lateMinutes: historyEntry.lateMinutes ?? 0,
            alpha: false,
          }
        })
        writePersistedItem(PERSISTED_STAFF_KEY, nextStaff)
      }

      return {
        ...state,
        attendanceApprovals: nextApprovals,
        attendanceHistory: nextHistory,
        staff: nextStaff,
      }
    }
    case 'LOGOUT':
      // Reset sesi/auth saja: data domain tetap utuh di memori (aman karena
      // identitas sudah dibersihkan). Konsisten dipakai performLogout & guard.
      return {
        ...state,
        currentUser: null,
        isAuthenticated: false,
        selectedUnitId: ALL_UNITS,
        authStatus: 'idle',
        authError: null,
        authErrorCode: null,
        passwordChangeRequested: false,
      }
    case 'REQUEST_PASSWORD_CHANGE':
      // Lapis reducer: role yang tidak berwenang tidak bisa memaksa form
      // ganti kata sandi dibuka, apa pun yang dikirim komponen.
      if (!selectCanChangeOwnPassword(state)) return state
      return { ...state, passwordChangeRequested: true }
    case 'CANCEL_PASSWORD_CHANGE':
      // Menutup modal yang dibuka atas permintaan sendiri (tombol "Ubah
      // password"). Akun yang WAJIB mengganti sandi tidak bisa keluar dari
      // sini lewat jalur mana pun — itu sebabnya reducer ini menolak.
      if (!selectCanChangeOwnPassword(state)) return state
      if (Boolean(state.currentUser?.mustChangePassword)) return state
      return { ...state, passwordChangeRequested: false }
    case 'CHANGE_PASSWORD': {
      // Lapis reducer kedua: percobaan mengganti kata sandi oleh role yang
      // dilarang (Superadmin) diabaikan, bukan sekadar ditolak formnya.
      if (!selectCanChangeOwnPassword(state)) return state
      const { account, password } = action.payload
      if (!account || !password) return state
      let nextAdminUsers = state.adminUsers
      let nextUserAccounts = state.userAccounts
      // Akun portal (baris di adminUsers) menyimpan kata sandi barunya sendiri;
      // akun pegawai menyimpan ke userAccounts (relasi pegawai_id).
      if (account.isStaffAccount) {
        const pegawaiId = account.pegawaiId ?? account.staffId
        nextUserAccounts = (state.userAccounts || []).map((a) =>
          a.pegawaiId === pegawaiId || a.niy === account.niy
            ? { ...a, password, mustChangePassword: false }
            : a,
        )
      } else {
        nextAdminUsers = state.adminUsers.map((u) =>
          u.id === account.id ? { ...u, password, mustChangePassword: false } : u,
        )
      }
      writePersistedItem(PERSISTED_ADMIN_USERS_KEY, nextAdminUsers)
      writePersistedItem(PERSISTED_USER_ACCOUNTS_KEY, nextUserAccounts)
      return {
        ...state,
        adminUsers: nextAdminUsers,
        userAccounts: nextUserAccounts,
        currentUser: account.isStaffAccount
          ? account.pegawaiId === state.currentUser?.pegawaiId
            ? { ...state.currentUser, password, mustChangePassword: false }
            : state.currentUser
          : account.id === state.currentUser?.id
            ? { ...state.currentUser, password, mustChangePassword: false }
            : state.currentUser,
        passwordChangeRequested: false,
      }
    }

    case 'RESET_PASSWORD': {
      // Hanya Superadmin yang boleh mereset kata sandi pengguna lain. Diabaikan
      // (bukan ditolak) bila dipanggil oleh role lain, sama seperti pola lapis
      // reducer di atas.
      if (selectCurrentUserRole(state) !== ROLE_SUPERADMIN) return state
      const { account, password } = action.payload
      if (!account || !password) return state
      if (password.length < selectMinPasswordLength(state)) return state
      let nextAdminUsers = state.adminUsers
      let nextUserAccounts = state.userAccounts
      if (account.isStaffAccount) {
        const pegawaiId = account.pegawaiId ?? account.staffId
        nextUserAccounts = (state.userAccounts || []).map((a) =>
          a.pegawaiId === pegawaiId || a.niy === account.niy
            ? { ...a, password, mustChangePassword: true }
            : a,
        )
      } else {
        nextAdminUsers = state.adminUsers.map((u) =>
          u.id === account.id ? { ...u, password, mustChangePassword: true } : u,
        )
      }
      writePersistedItem(PERSISTED_ADMIN_USERS_KEY, nextAdminUsers)
      writePersistedItem(PERSISTED_USER_ACCOUNTS_KEY, nextUserAccounts)
      let nextCurrentUser = state.currentUser
      if (account.isStaffAccount) {
        const pegawaiId = account.pegawaiId ?? account.staffId
        if (pegawaiId === state.currentUser?.pegawaiId) {
          nextCurrentUser = { ...state.currentUser, password, mustChangePassword: true }
        }
      } else if (account.id === state.currentUser?.id) {
        nextCurrentUser = { ...state.currentUser, password, mustChangePassword: true }
      }
      return {
        ...state,
        adminUsers: nextAdminUsers,
        userAccounts: nextUserAccounts,
        currentUser: nextCurrentUser,
      }
    }
    case 'SET_SELECTED_UNIT': {
      // Guard lapis reducer: role non-Superadmin tidak pernah bisa mengunci
      // dirinya ke unit lain, apa pun yang dikirim komponen.
      if (selectCurrentUserRole(state) !== ROLE_SUPERADMIN) return state
      const next = action.payload === ALL_UNITS ? ALL_UNITS : action.payload
      if (next !== ALL_UNITS && !state.units.some((u) => u.id === next)) return state
      return { ...state, selectedUnitId: next }
    }
    // ===== AKADEMIK: KELAS =====
    case 'ADD_CLASS': {
      const targetUnit = resolveUnitForCreate(state, action.payload?.unitId)
      if (!targetUnit) return state
      const item = { ...action.payload, unitId: targetUnit }
      const next = [...(state.classes || []), item]
      writePersistedItem(PERSISTED_CLASSES_KEY, next)
      syncClassToSupabase(item)
      return { ...state, classes: next }
    }
    case 'UPDATE_CLASS': {
      const existing = (state.classes || []).find((c) => c.id === action.payload?.id)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      if (isUnitScopedRoleActive(state) && action.payload?.unitId && action.payload.unitId !== existing.unitId) return state
      const next = (state.classes || []).map((c) =>
        c.id === action.payload.id ? { ...c, ...action.payload, unitId: isUnitScopedRoleActive(state) ? existing.unitId : (action.payload.unitId || existing.unitId) } : c
      )
      writePersistedItem(PERSISTED_CLASSES_KEY, next)
      const updated = next.find((c) => c.id === action.payload.id)
      if (updated) syncClassToSupabase(updated)
      return { ...state, classes: next }
    }
    case 'DELETE_CLASS': {
      const existing = (state.classes || []).find((c) => c.id === action.payload)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      const nextClasses = (state.classes || []).filter((c) => c.id !== action.payload)
      const nextSchedules = (state.classSchedules || []).filter((sch) => sch.classId !== action.payload)
      const nextStudents = (state.students || []).map((s) =>
        s.classId === action.payload ? { ...s, classId: '' } : s
      )
      writePersistedItem(PERSISTED_CLASSES_KEY, nextClasses)
      writePersistedItem(PERSISTED_SCHEDULES_KEY, nextSchedules)
      writePersistedItem(PERSISTED_STUDENTS_KEY, nextStudents)
      deleteClassFromSupabase(action.payload)
      return { ...state, classes: nextClasses, classSchedules: nextSchedules, students: nextStudents }
    }
    // ===== AKADEMIK: MATA PELAJARAN =====
    case 'ADD_SUBJECT': {
      const targetUnit = resolveUnitForCreate(state, action.payload?.unitId)
      if (!targetUnit) return state
      const item = { ...action.payload, unitId: targetUnit }
      const next = [...(state.subjects || []), item]
      writePersistedItem(PERSISTED_SUBJECTS_KEY, next)
      syncSubjectToSupabase(item)
      return { ...state, subjects: next }
    }
    case 'UPDATE_SUBJECT': {
      const existing = (state.subjects || []).find((s) => s.id === action.payload?.id)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      if (isUnitScopedRoleActive(state) && action.payload?.unitId && action.payload.unitId !== existing.unitId) return state
      const next = (state.subjects || []).map((s) =>
        s.id === action.payload.id ? { ...s, ...action.payload, unitId: isUnitScopedRoleActive(state) ? existing.unitId : (action.payload.unitId || existing.unitId) } : s
      )
      writePersistedItem(PERSISTED_SUBJECTS_KEY, next)
      const updated = next.find((s) => s.id === action.payload.id)
      if (updated) syncSubjectToSupabase(updated)
      return { ...state, subjects: next }
    }
    case 'DELETE_SUBJECT': {
      const existing = (state.subjects || []).find((s) => s.id === action.payload)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      const nextSubjects = (state.subjects || []).filter((s) => s.id !== action.payload)
      const nextSchedules = (state.classSchedules || []).filter((sch) => sch.subjectId !== action.payload)
      writePersistedItem(PERSISTED_SUBJECTS_KEY, nextSubjects)
      writePersistedItem(PERSISTED_SCHEDULES_KEY, nextSchedules)
      deleteSubjectFromSupabase(action.payload)
      return { ...state, subjects: nextSubjects, classSchedules: nextSchedules }
    }
    // ===== AKADEMIK: JADWAL PELAJARAN =====
    case 'ADD_CLASS_SCHEDULE': {
      const targetUnit = resolveUnitForCreate(state, action.payload?.unitId)
      if (!targetUnit) return state
      const cls = (state.classes || []).find((c) => c.id === action.payload?.classId)
      const sub = (state.subjects || []).find((s) => s.id === action.payload?.subjectId)
      if ((cls && cls.unitId !== targetUnit) || (sub && sub.unitId !== targetUnit)) return state
      const item = { ...action.payload, unitId: targetUnit }
      const next = [...(state.classSchedules || []), item]
      writePersistedItem(PERSISTED_SCHEDULES_KEY, next)
      syncScheduleToSupabase(item)
      return { ...state, classSchedules: next }
    }
    case 'UPDATE_CLASS_SCHEDULE': {
      const existing = (state.classSchedules || []).find((sch) => sch.id === action.payload?.id)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      const targetUnit = isUnitScopedRoleActive(state) ? existing.unitId : (action.payload?.unitId || existing.unitId)
      if (isUnitScopedRoleActive(state) && action.payload?.unitId && action.payload.unitId !== existing.unitId) return state
      const clsId = action.payload?.classId ?? existing.classId
      const subId = action.payload?.subjectId ?? existing.subjectId
      const cls = (state.classes || []).find((c) => c.id === clsId)
      const sub = (state.subjects || []).find((s) => s.id === subId)
      if ((cls && cls.unitId !== targetUnit) || (sub && sub.unitId !== targetUnit)) return state
      const next = (state.classSchedules || []).map((sch) =>
        sch.id === action.payload.id ? { ...sch, ...action.payload, unitId: targetUnit } : sch
      )
      writePersistedItem(PERSISTED_SCHEDULES_KEY, next)
      const updated = next.find((sch) => sch.id === action.payload.id)
      if (updated) syncScheduleToSupabase(updated)
      return { ...state, classSchedules: next }
    }
    case 'DELETE_CLASS_SCHEDULE': {
      const existing = (state.classSchedules || []).find((sch) => sch.id === action.payload)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      const next = (state.classSchedules || []).filter((sch) => sch.id !== action.payload)
      writePersistedItem(PERSISTED_SCHEDULES_KEY, next)
      deleteScheduleFromSupabase(action.payload)
      return { ...state, classSchedules: next }
    }
    // ===== KESISWAAN: DATA SISWA =====
    case 'ADD_STUDENT': {
      const targetUnit = resolveUnitForCreate(state, action.payload?.unitId)
      if (!targetUnit) return state
      const cls = action.payload?.classId ? (state.classes || []).find((c) => c.id === action.payload.classId) : null
      if (cls && cls.unitId !== targetUnit) return state
      const item = { ...action.payload, unitId: targetUnit }
      const next = [...(state.students || []), item]
      writePersistedItem(PERSISTED_STUDENTS_KEY, next)
      syncStudentToSupabase(item)
      return { ...state, students: next }
    }
    case 'BULK_ADD_STUDENTS': {
      const incoming = Array.isArray(action.payload) ? action.payload : []
      if (incoming.length === 0) return state
      const scopedList = incoming
        .map((s) => {
          const targetUnit = resolveUnitForCreate(state, s?.unitId)
          if (!targetUnit) return null
          return { ...s, unitId: targetUnit }
        })
        .filter(Boolean)
      if (scopedList.length === 0) return state
      const existingNis = new Set((state.students || []).map((s) => `${s.unitId}|${s.nis}`))
      const uniqueIncoming = scopedList.filter((s) => {
        const key = `${s.unitId}|${s.nis}`
        if (existingNis.has(key)) return false
        existingNis.add(key)
        return true
      })
      if (uniqueIncoming.length === 0) return state
      const next = [...(state.students || []), ...uniqueIncoming]
      writePersistedItem(PERSISTED_STUDENTS_KEY, next)
      syncStudentsBulkToSupabase(uniqueIncoming)
      return { ...state, students: next }
    }
    case 'UPDATE_STUDENT': {
      const existing = (state.students || []).find((s) => s.id === action.payload?.id)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      if (isUnitScopedRoleActive(state) && action.payload?.unitId && action.payload.unitId !== existing.unitId) return state
      const targetUnit = isUnitScopedRoleActive(state) ? existing.unitId : (action.payload?.unitId || existing.unitId)
      const nextClassId = action.payload?.classId !== undefined ? action.payload.classId : existing.classId
      const cls = nextClassId ? (state.classes || []).find((c) => c.id === nextClassId) : null
      if (cls && cls.unitId !== targetUnit) return state
      const next = (state.students || []).map((s) =>
        s.id === action.payload.id ? { ...s, ...action.payload, unitId: targetUnit } : s
      )
      writePersistedItem(PERSISTED_STUDENTS_KEY, next)
      const updated = next.find((s) => s.id === action.payload.id)
      if (updated) syncStudentToSupabase(updated)
      return { ...state, students: next }
    }
    case 'DELETE_STUDENT': {
      const existing = (state.students || []).find((s) => s.id === action.payload)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      const nextStudents = (state.students || []).filter((s) => s.id !== action.payload)
      const nextAtts = (state.studentAttendances || []).filter((a) => a.studentId !== action.payload)
      writePersistedItem(PERSISTED_STUDENTS_KEY, nextStudents)
      writePersistedItem(PERSISTED_STUDENT_ATTENDANCES_KEY, nextAtts)
      deleteStudentFromSupabase(action.payload)
      return { ...state, students: nextStudents, studentAttendances: nextAtts }
    }
    // ===== KESISWAAN: KEHADIRAN SISWA =====
    case 'UPSERT_STUDENT_ATTENDANCES': {
      const rawRecords = Array.isArray(action.payload) ? action.payload : []
      const nowIso = new Date().toISOString()
      const records = rawRecords
        .map((rec) => {
          const targetUnit = resolveUnitForCreate(state, rec?.unitId)
          if (!targetUnit) return null
          return {
            ...rec,
            unitId: targetUnit,
            createdAt: rec.createdAt || nowIso,
            updatedAt: nowIso,
          }
        })
        .filter(Boolean)
      if (records.length === 0) return state
      const current = [...(state.studentAttendances || [])]
      records.forEach((rec) => {
        const keyFn = (x) => {
          if (x.studentId !== rec.studentId || x.attendanceDate !== rec.attendanceDate) return false
          if (rec.attendanceMode === 'homeroom_daily') return x.attendanceMode === 'homeroom_daily'
          if (x.attendanceMode !== 'subject') return false
          if (rec.scheduleId) return x.scheduleId === rec.scheduleId
          return !x.scheduleId && (x.subjectId || null) === (rec.subjectId || null)
        }
        const idx = current.findIndex(keyFn)
        if (idx >= 0) {
          current[idx] = { ...current[idx], ...rec, updatedAt: nowIso }
        } else {
          current.unshift({ ...rec, createdAt: rec.createdAt || nowIso, updatedAt: nowIso })
        }
      })
      writePersistedItem(PERSISTED_STUDENT_ATTENDANCES_KEY, current)
      // Sinkron dua arah: jurnal pada kelas & tanggal yang sama ikut mengikuti hasil presensi terbaru.
      const touchedKeys = new Set(records.map((r) => `${r.classId}|${r.attendanceDate}`))
      const sameCounts = (a, b) =>
        ['hadir', 'sakit', 'izin', 'alpa'].every((k) => Number(a?.[k] || 0) === Number(b?.[k] || 0))
      let journalsChanged = false
      const nextTeachingJ = (state.teachingJournals || []).map((j) => {
        if (!touchedKeys.has(`${j.classId}|${j.journalDate}`)) return j
        const res = resolveClassAttendanceRows(current, {
          mode: 'subject', classId: j.classId, scheduleId: j.scheduleId, subjectId: j.subjectId, date: j.journalDate,
        })
        if (res.kind === 'none') return j
        const counts = countsFromRows(res.rows)
        if (sameCounts(j.attendanceSummary, counts) && j.attendanceSummary?.isAttendanceComplete) return j
        const updated = {
          ...j,
          attendanceSummary: { ...(j.attendanceSummary || {}), ...counts, source: 'auto', isAttendanceComplete: true },
          updatedAt: nowIso,
        }
        journalsChanged = true
        syncTeachingJournalToSupabase(updated)
        return updated
      })
      let homeroomChanged = false
      const nextHomeroomJ = (state.homeroomJournals || []).map((h) => {
        if (!touchedKeys.has(`${h.classId}|${h.journalDate}`)) return h
        const res = resolveClassAttendanceRows(current, { mode: 'homeroom_daily', classId: h.classId, date: h.journalDate })
        if (res.kind === 'none') return h
        const counts = countsFromRows(res.rows)
        if (sameCounts(h.attendanceSummary, counts) && h.attendanceSummary?.isAttendanceComplete) return h
        const updated = {
          ...h,
          attendanceSummary: { ...(h.attendanceSummary || {}), ...counts, source: 'auto', isAttendanceComplete: true },
          updatedAt: nowIso,
        }
        homeroomChanged = true
        syncHomeroomJournalToSupabase(updated)
        return updated
      })
      if (journalsChanged) writePersistedItem(PERSISTED_TEACHING_JOURNALS_KEY, nextTeachingJ)
      if (homeroomChanged) writePersistedItem(PERSISTED_HOMEROOM_JOURNALS_KEY, nextHomeroomJ)
      const studentIdSet = new Set(records.map((r) => r.studentId).filter(Boolean))
      const classIdSet = new Set(records.map((r) => r.classId).filter(Boolean))
      const referencedStudents = (state.students || []).filter((s) => studentIdSet.has(s.id))
      const referencedClasses = (state.classes || []).filter((c) => classIdSet.has(c.id))
      syncStudentAttendancesToSupabase(records, {
        classes: referencedClasses,
        students: referencedStudents,
      })
      return {
        ...state,
        studentAttendances: current,
        ...(journalsChanged ? { teachingJournals: nextTeachingJ } : {}),
        ...(homeroomChanged ? { homeroomJournals: nextHomeroomJ } : {}),
      }
    }
    // ===== PIKET GERBANG =====
    case 'ADD_GATE_DUTY_SCHEDULE': {
      if (!selectCanManageGateDuty(state)) return state
      const item = action.payload
      if (!item) return state
      const normalizedItem = {
        ...item,
        shiftName: GATE_DUTY_LABEL,
        startTime: GATE_DUTY_DEFAULT_START_TIME,
        endTime: GATE_DUTY_CUTOFF_TIME,
      }
      const duplicate = (state.gateDutySchedules || []).some(
        (g) =>
          g.unitId === normalizedItem.unitId &&
          String(g.staffId) === String(normalizedItem.staffId) &&
          Number(g.dayOfWeek) === Number(normalizedItem.dayOfWeek)
      )
      if (duplicate) return state
      const next = [...(state.gateDutySchedules || []), normalizedItem]
      writePersistedItem(PERSISTED_GATE_SCHEDULES_KEY, next)
      syncGateDutyScheduleToSupabase(normalizedItem)
      return { ...state, gateDutySchedules: next }
    }
    case 'BULK_ADD_GATE_DUTY_SCHEDULES': {
      if (!selectCanManageGateDuty(state)) return state
      const incoming = Array.isArray(action.payload) ? action.payload : []
      if (incoming.length === 0) return state
      const current = [...(state.gateDutySchedules || [])]
      const added = []
      incoming.forEach((rawItem) => {
        if (!rawItem) return
        const item = {
          ...rawItem,
          shiftName: GATE_DUTY_LABEL,
          startTime: GATE_DUTY_DEFAULT_START_TIME,
          endTime: GATE_DUTY_CUTOFF_TIME,
        }
        const exists = current.some(
          (g) =>
            g.unitId === item.unitId &&
            String(g.staffId) === String(item.staffId) &&
            Number(g.dayOfWeek) === Number(item.dayOfWeek)
        )
        if (!exists) {
          current.push(item)
          added.push(item)
        }
      })
      if (added.length === 0) return state
      writePersistedItem(PERSISTED_GATE_SCHEDULES_KEY, current)
      syncGateDutySchedulesBulkToSupabase(added)
      return { ...state, gateDutySchedules: current }
    }
    case 'UPDATE_GATE_DUTY_SCHEDULE': {
      if (!selectCanManageGateDuty(state)) return state
      const next = (state.gateDutySchedules || []).map((g) => {
        if (g.id !== action.payload.id) return g
        return {
          ...g,
          ...action.payload,
          shiftName: GATE_DUTY_LABEL,
          startTime: GATE_DUTY_DEFAULT_START_TIME,
          endTime: GATE_DUTY_CUTOFF_TIME,
        }
      })
      writePersistedItem(PERSISTED_GATE_SCHEDULES_KEY, next)
      const updated = next.find((g) => g.id === action.payload.id)
      if (updated) syncGateDutyScheduleToSupabase(updated)
      return { ...state, gateDutySchedules: next }
    }
    case 'DELETE_GATE_DUTY_SCHEDULE': {
      if (!selectCanManageGateDuty(state)) return state
      const next = (state.gateDutySchedules || []).filter((g) => g.id !== action.payload)
      writePersistedItem(PERSISTED_GATE_SCHEDULES_KEY, next)
      deleteGateDutyScheduleFromSupabase(action.payload)
      return { ...state, gateDutySchedules: next }
    }
    case 'RECORD_GATE_DUTY_ATTENDANCE': {
      const record = action.payload
      if (!record || !record.staffId || !record.dutyDate) return state
      // Kunci anti-kecurangan: kehadiran piket hanya sah untuk HARI INI menurut jam server.
      const sameDay = validateGateDutySameDaySubmission({
        dutyDate: record.dutyDate,
        checkInTime: record.checkInTime,
        dayOfWeek: record.dayOfWeek,
        nowMs: getTrustedNowOrFallback(),
        zonaWaktu: state.settings?.zonaWaktu || 'WIB',
      })
      if (!sameDay.ok) return state
      const key = computeGateDutyAttendanceKey(record)
      const current = [...(state.gateDutyAttendances || [])]
      const idx = current.findIndex((a) => computeGateDutyAttendanceKey(a) === key || String(a.id) === String(record.id))
      const normalized = {
        ...record,
        shiftName: GATE_DUTY_LABEL,
        attendanceStatus: 'Hadir',
        scheduledStart: GATE_DUTY_DEFAULT_START_TIME,
        scheduledEnd: GATE_DUTY_CUTOFF_TIME,
      }
      if (idx >= 0) {
        current[idx] = { ...current[idx], ...normalized }
      } else {
        current.unshift(normalized)
      }
      writePersistedItem(PERSISTED_GATE_ATTENDANCES_KEY, current)
      syncGateDutyAttendanceToSupabase(normalized)
      return { ...state, gateDutyAttendances: current }
    }
    case 'DELETE_GATE_DUTY_ATTENDANCE': {
      if (!selectCanManageGateDuty(state)) return state
      const next = (state.gateDutyAttendances || []).filter((a) => a.id !== action.payload)
      writePersistedItem(PERSISTED_GATE_ATTENDANCES_KEY, next)
      deleteGateDutyAttendanceFromSupabase(action.payload)
      return { ...state, gateDutyAttendances: next }
    }
    case 'UPDATE_GATE_DUTY_SETTINGS': {
      if (!selectCanManageGateDuty(state)) return state
      const payload = action.payload || {}
      const unitId = payload.unitId || state.currentUser?.unitId || 'sd'
      const prevMap = state.gateDutySettings && typeof state.gateDutySettings === 'object' ? state.gateDutySettings : {}
      const mergedUnitSettings = {
        ...DEFAULT_GATE_DUTY_SETTINGS,
        ...(prevMap[unitId] || {}),
        ...payload,
        unitId,
        defaultStartTime: GATE_DUTY_DEFAULT_START_TIME,
        gateCutoffTime: GATE_DUTY_CUTOFF_TIME,
      }
      const nextMap = { ...prevMap, [unitId]: mergedUnitSettings }
      writePersistedItem(PERSISTED_GATE_SETTINGS_KEY, nextMap)
      syncGateDutySettingsToSupabase(mergedUnitSettings)
      return { ...state, gateDutySettings: nextMap }
    }
    case 'ADD_GATE_DUTY_LOG': {
      // Guru/Pegawai hanya boleh mencatat pada hari berjalan (jam server).
      const todayIso = extractZonedParts(getTrustedNowOrFallback(), state.settings?.zonaWaktu || 'WIB').tanggalISO
      const entry = selectCanManageGateDuty(state)
        ? action.payload
        : { ...action.payload, logDate: todayIso }
      const next = [entry, ...(state.gateDutyLogs || [])]
      writePersistedItem(PERSISTED_GATE_LOGS_KEY, next)
      syncGateDutyLogToSupabase(entry)
      return { ...state, gateDutyLogs: next }
    }
    case 'DELETE_GATE_DUTY_LOG': {
      if (!selectCanManageGateDuty(state)) return state
      const next = (state.gateDutyLogs || []).filter((l) => l.id !== action.payload)
      writePersistedItem(PERSISTED_GATE_LOGS_KEY, next)
      deleteGateDutyLogFromSupabase(action.payload)
      return { ...state, gateDutyLogs: next }
    }
    // ===== SEKOLAH AMAN =====
    case 'ADD_SAFE_SCHOOL_REPORT_PUBLIC': {
      const report = action.payload
      if (!report || !report.ticketCode) return state
      const exists = (state.safeSchoolReports || []).some((r) => r.ticketCode === report.ticketCode)
      if (exists) return state
      const next = [report, ...(state.safeSchoolReports || [])]
      writePersistedItem(PERSISTED_SAFE_SCHOOL_REPORTS_KEY, next)
      return { ...state, safeSchoolReports: next }
    }
    case 'UPDATE_SAFE_SCHOOL_REPORT': {
      const role = selectCurrentUserRole(state)
      if (![ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH].includes(role)) return state
      const { id, status, internalNote, publicNote, actorName, actorRole } = action.payload || {}
      if (!id || !SAFE_SCHOOL_STATUSES.includes(status)) return state
      const nowIso = new Date().toISOString()
      const next = (state.safeSchoolReports || []).map((r) => {
        if (r.id !== id) return r
        // Kepala Sekolah hanya boleh mengubah laporan unitnya (atau laporan tanpa unit spesifik)
        if (role === ROLE_KEPALA_SEKOLAH && r.unitId && r.unitId !== state.currentUser?.unitId) {
          return r
        }
        const entry = {
          id: `ssrl-${Date.now()}`,
          status,
          publicNote: publicNote || `Status laporan diperbarui menjadi ${status}.`,
          internalNote: internalNote || '',
          actorName: actorName || state.currentUser?.name || role,
          actorRole: actorRole || role,
          createdAt: nowIso,
        }
        return {
          ...r,
          status,
          internalNotes: internalNote !== undefined ? internalNote : r.internalNotes,
          publicNotes: publicNote !== undefined ? publicNote : r.publicNotes,
          handledByName: actorName || state.currentUser?.name || role,
          handledAt: nowIso,
          updatedAt: nowIso,
          timeline: [...(r.timeline || []), entry],
        }
      })
      writePersistedItem(PERSISTED_SAFE_SCHOOL_REPORTS_KEY, next)
      updateSafeSchoolReportStatusRemote({
        reportId: id,
        status,
        internalNote,
        publicNote,
        actorName: actorName || state.currentUser?.name || role,
        actorRole: actorRole || role,
      })
      return { ...state, safeSchoolReports: next }
    }
    case 'UPDATE_SAFE_SCHOOL_SETTINGS': {
      const role = selectCurrentUserRole(state)
      if (![ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH].includes(role)) return state
      const nextSettings = {
        ...(state.safeSchoolSettings || INITIAL_SAFE_SCHOOL_SETTINGS),
        ...(action.payload || {}),
      }
      writePersistedItem(PERSISTED_SAFE_SCHOOL_SETTINGS_KEY, nextSettings)
      saveSafeSchoolSettingsRemote(nextSettings, role)
      return { ...state, safeSchoolSettings: nextSettings }
    }
    case 'SYNC_STORAGE_SAFE_SCHOOL_REPORTS':
      return { ...state, safeSchoolReports: Array.isArray(action.payload) ? action.payload : state.safeSchoolReports }
    case 'SYNC_STORAGE_SAFE_SCHOOL_SETTINGS':
      return { ...state, safeSchoolSettings: action.payload || state.safeSchoolSettings }
    // ===== JURNAL MENGAJAR (GURU MAPEL & WALI KELAS) =====
    case 'ADD_TEACHING_JOURNAL': {
      const item = action.payload
      if (!item) return state
      const targetUnit = resolveUnitForCreate(state, item.unitId)
      if (!targetUnit) return state
      if (item.scheduleId) {
        const dup = (state.teachingJournals || []).some(
          (j) => j.scheduleId === item.scheduleId && j.journalDate === item.journalDate
        )
        if (dup) return state
      }
      const nowIso = new Date().toISOString()
      const clean = {
        ...item,
        unitId: targetUnit,
        supervisionNote: item.supervisionNote || '',
        createdAt: item.createdAt || nowIso,
        updatedAt: nowIso,
      }
      const next = [clean, ...(state.teachingJournals || [])]
      writePersistedItem(PERSISTED_TEACHING_JOURNALS_KEY, next)
      syncTeachingJournalToSupabase(clean)
      return { ...state, teachingJournals: next }
    }
    case 'UPDATE_TEACHING_JOURNAL': {
      const incoming = action.payload
      if (!incoming?.id) return state
      const existing = (state.teachingJournals || []).find((j) => j.id === incoming.id)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      if (!isOwnerTeacherOrAdmin(state, existing.teacherId, existing.teacherNiy)) return state
      const nowIso = new Date().toISOString()
      const updated = {
        ...existing,
        ...incoming,
        unitId: isUnitScopedRoleActive(state) ? existing.unitId : (incoming.unitId || existing.unitId),
        updatedAt: nowIso,
      }
      const next = (state.teachingJournals || []).map((j) => (j.id === updated.id ? updated : j))
      writePersistedItem(PERSISTED_TEACHING_JOURNALS_KEY, next)
      syncTeachingJournalToSupabase(updated)
      return { ...state, teachingJournals: next }
    }
    case 'DELETE_TEACHING_JOURNAL': {
      const existing = (state.teachingJournals || []).find((j) => j.id === action.payload)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      if (!isOwnerTeacherOrAdmin(state, existing.teacherId, existing.teacherNiy)) return state
      const next = (state.teachingJournals || []).filter((j) => j.id !== action.payload)
      writePersistedItem(PERSISTED_TEACHING_JOURNALS_KEY, next)
      deleteTeachingJournalFromSupabase(action.payload)
      return { ...state, teachingJournals: next }
    }
    case 'ADD_HOMEROOM_JOURNAL': {
      const item = action.payload
      if (!item) return state
      const targetUnit = resolveUnitForCreate(state, item.unitId)
      if (!targetUnit) return state
      const dup = (state.homeroomJournals || []).some(
        (h) => h.classId === item.classId && h.journalDate === item.journalDate
      )
      if (dup) return state
      const nowIso = new Date().toISOString()
      const clean = {
        ...item,
        unitId: targetUnit,
        supervisionNote: item.supervisionNote || '',
        createdAt: item.createdAt || nowIso,
        updatedAt: nowIso,
      }
      const next = [clean, ...(state.homeroomJournals || [])]
      writePersistedItem(PERSISTED_HOMEROOM_JOURNALS_KEY, next)
      syncHomeroomJournalToSupabase(clean)
      return { ...state, homeroomJournals: next }
    }
    case 'UPDATE_HOMEROOM_JOURNAL': {
      const incoming = action.payload
      if (!incoming?.id) return state
      const existing = (state.homeroomJournals || []).find((h) => h.id === incoming.id)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      if (!isOwnerTeacherOrAdmin(state, existing.homeroomTeacherId, existing.homeroomTeacherNiy)) return state
      const nowIso = new Date().toISOString()
      const updated = {
        ...existing,
        ...incoming,
        unitId: isUnitScopedRoleActive(state) ? existing.unitId : (incoming.unitId || existing.unitId),
        updatedAt: nowIso,
      }
      const next = (state.homeroomJournals || []).map((h) => (h.id === updated.id ? updated : h))
      writePersistedItem(PERSISTED_HOMEROOM_JOURNALS_KEY, next)
      syncHomeroomJournalToSupabase(updated)
      return { ...state, homeroomJournals: next }
    }
    case 'DELETE_HOMEROOM_JOURNAL': {
      const existing = (state.homeroomJournals || []).find((h) => h.id === action.payload)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      if (!isOwnerTeacherOrAdmin(state, existing.homeroomTeacherId, existing.homeroomTeacherNiy)) return state
      const next = (state.homeroomJournals || []).filter((h) => h.id !== action.payload)
      writePersistedItem(PERSISTED_HOMEROOM_JOURNALS_KEY, next)
      deleteHomeroomJournalFromSupabase(action.payload)
      return { ...state, homeroomJournals: next }
    }
    // ===== JURNAL HARIAN KERJA PEGAWAI (NON-GURU: TU, OPERATOR, STAF) =====
    case 'ADD_STAFF_DAILY_JOURNAL': {
      const item = action.payload
      if (!item || !String(item.activityTitle || '').trim()) return state
      const targetUnit = resolveUnitForCreate(state, item.unitId)
      if (!targetUnit) return state
      const selfStaff = selectSelfStaff(state)
      const role = selectCurrentUserRole(state)
      const isSelfOnly = role === ROLE_GURU
      const staffId = isSelfOnly && selfStaff ? selfStaff.id : (item.staffId ?? selfStaff?.id)
      if (!staffId) return state
      const nowIso = new Date().toISOString()
      const clean = {
        ...item,
        unitId: targetUnit,
        staffId,
        staffNiy: item.staffNiy || selfStaff?.niy || '',
        staffName: item.staffName || selfStaff?.name || state.currentUser?.name || '',
        staffPosition: item.staffPosition || selfStaff?.role || 'Pegawai',
        workCategory: item.workCategory || 'Lainnya',
        workStatus: ['Selesai', 'Dalam Proses', 'Tertunda'].includes(item.workStatus) ? item.workStatus : 'Selesai',
        startTime: String(item.startTime || '07:10').slice(0, 5),
        endTime: String(item.endTime || '16:00').slice(0, 5),
        supervisionNote: item.supervisionNote || '',
        noteAuthor: item.noteAuthor || '',
        photoUrls: Array.isArray(item.photoUrls) ? item.photoUrls.slice(0, 2) : [],
        createdAt: item.createdAt || nowIso,
        updatedAt: nowIso,
      }
      const next = [clean, ...(state.staffDailyJournals || [])]
      writePersistedItem(PERSISTED_STAFF_DAILY_JOURNALS_KEY, next)
      syncStaffDailyJournalToSupabase(clean)
      return { ...state, staffDailyJournals: next }
    }
    case 'UPDATE_STAFF_DAILY_JOURNAL': {
      const incoming = action.payload
      if (!incoming?.id) return state
      const existing = (state.staffDailyJournals || []).find((j) => j.id === incoming.id)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      if (!isOwnerTeacherOrAdmin(state, existing.staffId, existing.staffNiy)) return state
      const nowIso = new Date().toISOString()
      const updated = {
        ...existing,
        ...incoming,
        staffId: existing.staffId,
        unitId: isUnitScopedRoleActive(state) ? existing.unitId : (incoming.unitId || existing.unitId),
        workStatus: incoming.workStatus
          ? (['Selesai', 'Dalam Proses', 'Tertunda'].includes(incoming.workStatus) ? incoming.workStatus : existing.workStatus)
          : existing.workStatus,
        startTime: incoming.startTime ? String(incoming.startTime).slice(0, 5) : existing.startTime,
        endTime: incoming.endTime ? String(incoming.endTime).slice(0, 5) : existing.endTime,
        photoUrls: Array.isArray(incoming.photoUrls) ? incoming.photoUrls.slice(0, 2) : (existing.photoUrls || []),
        updatedAt: nowIso,
      }
      const next = (state.staffDailyJournals || []).map((j) => (j.id === updated.id ? updated : j))
      writePersistedItem(PERSISTED_STAFF_DAILY_JOURNALS_KEY, next)
      syncStaffDailyJournalToSupabase(updated)
      return { ...state, staffDailyJournals: next }
    }
    case 'DELETE_STAFF_DAILY_JOURNAL': {
      const existing = (state.staffDailyJournals || []).find((j) => j.id === action.payload)
      if (!existing || !canAccessRecordUnit(state, existing.unitId)) return state
      if (!isOwnerTeacherOrAdmin(state, existing.staffId, existing.staffNiy)) return state
      const next = (state.staffDailyJournals || []).filter((j) => j.id !== action.payload)
      writePersistedItem(PERSISTED_STAFF_DAILY_JOURNALS_KEY, next)
      deleteStaffDailyJournalFromSupabase(action.payload)
      return { ...state, staffDailyJournals: next }
    }
    case 'SAVE_JOURNAL_SUPERVISION_NOTE': {
      // Catatan pembinaan opsional oleh Kepala Sekolah / Superadmin (bukan persetujuan/paraf)
      const role = selectCurrentUserRole(state)
      if (![ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH].includes(role)) return state
      const { journalType = 'teaching', id, supervisionNote = '', actorName } = action.payload || {}
      if (!id) return state
      const nowIso = new Date().toISOString()
      const noteAuthor = actorName || state.currentUser?.name || role
      const userUnitId = state.currentUser?.unitId || null

      if (journalType === 'staff_daily') {
        const next = (state.staffDailyJournals || []).map((s) => {
          if (s.id !== id) return s
          if (role === ROLE_KEPALA_SEKOLAH && userUnitId && s.unitId !== userUnitId) return s
          const updated = { ...s, supervisionNote, noteAuthor, updatedAt: nowIso }
          syncStaffDailyJournalToSupabase(updated)
          return updated
        })
        writePersistedItem(PERSISTED_STAFF_DAILY_JOURNALS_KEY, next)
        return { ...state, staffDailyJournals: next }
      }

      if (journalType === 'homeroom') {
        const next = (state.homeroomJournals || []).map((h) => {
          if (h.id !== id) return h
          if (role === ROLE_KEPALA_SEKOLAH && userUnitId && h.unitId !== userUnitId) return h
          const updated = { ...h, supervisionNote, noteAuthor, updatedAt: nowIso }
          syncHomeroomJournalToSupabase(updated)
          return updated
        })
        writePersistedItem(PERSISTED_HOMEROOM_JOURNALS_KEY, next)
        return { ...state, homeroomJournals: next }
      }

      const next = (state.teachingJournals || []).map((j) => {
        if (j.id !== id) return j
        if (role === ROLE_KEPALA_SEKOLAH && userUnitId && j.unitId !== userUnitId) return j
        const updated = { ...j, supervisionNote, noteAuthor, updatedAt: nowIso }
        syncTeachingJournalToSupabase(updated)
        return updated
      })
      writePersistedItem(PERSISTED_TEACHING_JOURNALS_KEY, next)
      return { ...state, teachingJournals: next }
    }
    case 'BULK_SAVE_JOURNAL_SUPERVISION_NOTE': {
      const role = selectCurrentUserRole(state)
      if (![ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH].includes(role)) return state
      const { teachingIds = [], homeroomIds = [], staffDailyIds = [], supervisionNote = '', actorName } = action.payload || {}
      const tSet = new Set(Array.isArray(teachingIds) ? teachingIds : [])
      const hSet = new Set(Array.isArray(homeroomIds) ? homeroomIds : [])
      const sSet = new Set(Array.isArray(staffDailyIds) ? staffDailyIds : [])
      if (tSet.size === 0 && hSet.size === 0 && sSet.size === 0) return state
      const nowIso = new Date().toISOString()
      const noteAuthor = actorName || state.currentUser?.name || role
      const userUnitId = state.currentUser?.unitId || null

      let nextT = state.teachingJournals || []
      if (tSet.size > 0) {
        nextT = nextT.map((j) => {
          if (!tSet.has(j.id)) return j
          if (role === ROLE_KEPALA_SEKOLAH && userUnitId && j.unitId !== userUnitId) return j
          const updated = { ...j, supervisionNote, noteAuthor, updatedAt: nowIso }
          syncTeachingJournalToSupabase(updated)
          return updated
        })
        writePersistedItem(PERSISTED_TEACHING_JOURNALS_KEY, nextT)
      }

      let nextH = state.homeroomJournals || []
      if (hSet.size > 0) {
        nextH = nextH.map((h) => {
          if (!hSet.has(h.id)) return h
          if (role === ROLE_KEPALA_SEKOLAH && userUnitId && h.unitId !== userUnitId) return h
          const updated = { ...h, supervisionNote, noteAuthor, updatedAt: nowIso }
          syncHomeroomJournalToSupabase(updated)
          return updated
        })
        writePersistedItem(PERSISTED_HOMEROOM_JOURNALS_KEY, nextH)
      }

      let nextS = state.staffDailyJournals || []
      if (sSet.size > 0) {
        nextS = nextS.map((s) => {
          if (!sSet.has(s.id)) return s
          if (role === ROLE_KEPALA_SEKOLAH && userUnitId && s.unitId !== userUnitId) return s
          const updated = { ...s, supervisionNote, noteAuthor, updatedAt: nowIso }
          syncStaffDailyJournalToSupabase(updated)
          return updated
        })
        writePersistedItem(PERSISTED_STAFF_DAILY_JOURNALS_KEY, nextS)
      }

      return { ...state, teachingJournals: nextT, homeroomJournals: nextH, staffDailyJournals: nextS }
    }
    // ===== UPLOAD, PRATINJAU, CATATAN PERBAIKAN & APPROVAL RPP/RPM =====
    case 'ADD_RPP_SUBMISSION': {
      const item = action.payload
      if (!item || !item.fileName || !item.title) return state
      const role = selectCurrentUserRole(state)
      if (role && ![ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_SUPERADMIN].includes(role)) return state
      const targetUnit = resolveUnitForCreate(state, item.unitId)
      if (!targetUnit) return state
      const selfStaff = selectSelfStaff(state)
      const teacherId = role === ROLE_GURU
        ? (selfStaff?.id ?? item.teacherId)
        : (item.teacherId ?? selfStaff?.id)
      const teacherNiy = role === ROLE_GURU
        ? (selfStaff?.niy || item.teacherNiy || '')
        : (item.teacherNiy || selfStaff?.niy || '')
      const teacherName = role === ROLE_GURU
        ? (selfStaff?.name || item.teacherName || '')
        : (item.teacherName || selfStaff?.name || '')
      const nowIso = new Date().toISOString()
      const clean = {
        ...item,
        unitId: targetUnit,
        teacherId,
        teacherNiy,
        teacherName,
        status: 'Menunggu Review',
        revisionCount: 0,
        principalNote: '',
        reviewedByUserId: null,
        reviewedByName: '',
        reviewedAt: null,
        reviewHistory: Array.isArray(item.reviewHistory) && item.reviewHistory.length > 0
          ? item.reviewHistory
          : [{
              id: `rh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              action: 'upload',
              status: 'Menunggu Review',
              note: item.description ? `Unggahan perdana: ${String(item.description).slice(0, 140)}` : 'Dokumen RPP/RPM diunggah untuk ditinjau Kepala Sekolah.',
              actorName: teacherName || 'Guru',
              actorRole: role || 'Guru',
              fileName: item.fileName,
              at: nowIso,
            }],
        createdAt: item.createdAt || nowIso,
        updatedAt: nowIso,
      }
      const next = [clean, ...(state.rppSubmissions || [])]
      writePersistedItem(PERSISTED_RPP_SUBMISSIONS_KEY, next)
      syncRppSubmissionToSupabase(clean)
      return { ...state, rppSubmissions: next }
    }
    case 'UPDATE_RPP_SUBMISSION': {
      const incoming = action.payload
      if (!incoming?.id) return state
      const existing = (state.rppSubmissions || []).find((r) => r.id === incoming.id)
      if (!existing) return state
      if (existing.status === 'Disetujui') return state
      if (!canAccessRecordUnit(state, existing.unitId)) return state
      const role = selectCurrentUserRole(state)
      const selfStaff = selectSelfStaff(state)
      const isOwner = Boolean(
        (selfStaff?.id != null && String(selfStaff.id) === String(existing.teacherId)) ||
        (selfStaff?.niy && existing.teacherNiy && normalizeIdentifier(selfStaff.niy) === normalizeIdentifier(existing.teacherNiy))
      )
      if (role === ROLE_GURU && !isOwner) return state
      if (role === ROLE_KEPALA_SEKOLAH && !isOwner) return state
      if (![ROLE_GURU, ROLE_KEPALA_SEKOLAH].includes(role) && role !== ROLE_SUPERADMIN) return state

      const nowIso = new Date().toISOString()
      const fileChanged = Boolean(
        incoming.fileName && (
          incoming.fileName !== existing.fileName ||
          (incoming.filePath && incoming.filePath !== existing.filePath) ||
          (incoming.fileUrl && incoming.fileUrl !== existing.fileUrl)
        )
      )
      const isResubmitRevision = existing.status === 'Perlu Perbaikan' && fileChanged
      const nextRevisionCount = isResubmitRevision
        ? Number(existing.revisionCount || 0) + 1
        : Number(existing.revisionCount || 0)
      const nextStatus = isResubmitRevision ? 'Menunggu Review' : existing.status
      const actorName = selfStaff?.name || state.currentUser?.name || existing.teacherName || 'Guru'
      const nextHistory = Array.isArray(existing.reviewHistory) ? [...existing.reviewHistory] : []
      if (fileChanged || isResubmitRevision) {
        nextHistory.push({
          id: `rh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          action: isResubmitRevision ? 'resubmit' : 'update',
          status: nextStatus,
          note: incoming.revisionNote || (isResubmitRevision ? `Unggah ulang revisi ke-${nextRevisionCount} setelah perbaikan catatan Kepala Sekolah.` : 'Memperbarui berkas RPP/RPM.'),
          actorName,
          actorRole: role || 'Guru',
          fileName: incoming.fileName || existing.fileName,
          at: nowIso,
        })
      }

      const updated = {
        ...existing,
        ...incoming,
        unitId: existing.unitId,
        teacherId: existing.teacherId,
        teacherNiy: existing.teacherNiy,
        teacherName: existing.teacherName,
        status: nextStatus,
        revisionCount: nextRevisionCount,
        principalNote: existing.principalNote,
        reviewedByUserId: existing.reviewedByUserId,
        reviewedByName: existing.reviewedByName,
        reviewedAt: existing.reviewedAt,
        reviewHistory: nextHistory,
        updatedAt: nowIso,
      }
      delete updated.revisionNote
      const next = (state.rppSubmissions || []).map((r) => (r.id === updated.id ? updated : r))
      writePersistedItem(PERSISTED_RPP_SUBMISSIONS_KEY, next)
      syncRppSubmissionToSupabase(updated)
      return { ...state, rppSubmissions: next }
    }
    case 'DELETE_RPP_SUBMISSION': {
      const targetId = action.payload
      const existing = (state.rppSubmissions || []).find((r) => r.id === targetId)
      if (!existing || existing.status === 'Disetujui') return state
      if (!canAccessRecordUnit(state, existing.unitId)) return state
      const role = selectCurrentUserRole(state)
      const selfStaff = selectSelfStaff(state)
      const isOwner = Boolean(
        (selfStaff?.id != null && String(selfStaff.id) === String(existing.teacherId)) ||
        (selfStaff?.niy && existing.teacherNiy && normalizeIdentifier(selfStaff.niy) === normalizeIdentifier(existing.teacherNiy))
      )
      if (!isOwner && role !== ROLE_SUPERADMIN) return state
      const next = (state.rppSubmissions || []).filter((r) => r.id !== targetId)
      writePersistedItem(PERSISTED_RPP_SUBMISSIONS_KEY, next)
      deleteRppSubmissionFromSupabase(targetId)
      return { ...state, rppSubmissions: next }
    }
    case 'REVIEW_RPP_SUBMISSION': {
      // HANYA Kepala Sekolah pada UNIT YANG SAMA yang berwenang menyetujui atau memberi catatan perbaikan
      const role = selectCurrentUserRole(state)
      if (role !== ROLE_KEPALA_SEKOLAH) return state
      const { id, decision, note = '', actorName } = action.payload || {}
      if (!id || !['approve', 'revision'].includes(decision)) return state
      const existing = (state.rppSubmissions || []).find((r) => r.id === id)
      if (!existing || existing.status === 'Disetujui') return state
      const userUnitId = state.currentUser?.unitId || selectSelfStaff(state)?.unitId || null
      if (!userUnitId || existing.unitId !== userUnitId) return state
      const cleanNote = String(note || '').trim()
      if (decision === 'revision' && !cleanNote) return state

      const nowIso = new Date().toISOString()
      const reviewerName = actorName || state.currentUser?.name || selectSelfStaff(state)?.name || 'Kepala Sekolah'
      const nextStatus = decision === 'approve' ? 'Disetujui' : 'Perlu Perbaikan'
      const nextHistory = [
        ...(Array.isArray(existing.reviewHistory) ? existing.reviewHistory : []),
        {
          id: `rh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          action: decision,
          status: nextStatus,
          note: cleanNote || (decision === 'approve' ? 'Dokumen RPP/RPM dinyatakan layak dan disetujui Kepala Sekolah.' : ''),
          actorName: reviewerName,
          actorRole: ROLE_KEPALA_SEKOLAH,
          fileName: existing.fileName,
          at: nowIso,
        },
      ]
      const updated = {
        ...existing,
        status: nextStatus,
        principalNote: cleanNote || (decision === 'approve' ? (existing.principalNote || '') : ''),
        reviewedByUserId: state.currentUser?.authUid || null,
        reviewedByName: reviewerName,
        reviewedAt: nowIso,
        reviewHistory: nextHistory,
        updatedAt: nowIso,
      }
      const next = (state.rppSubmissions || []).map((r) => (r.id === updated.id ? updated : r))
      writePersistedItem(PERSISTED_RPP_SUBMISSIONS_KEY, next)
      syncRppSubmissionToSupabase(updated)
      return { ...state, rppSubmissions: next }
    }
    case 'UPSERT_RPP_SUBMISSION_REALTIME': {
      const incoming = action.payload
      if (!incoming?.id) return state
      const existingList = state.rppSubmissions || []
      const idx = existingList.findIndex((r) => String(r.id) === String(incoming.id))
      const next = idx >= 0
        ? existingList.map((r, i) => (i === idx ? { ...r, ...incoming } : r))
        : [incoming, ...existingList]
      writePersistedItem(PERSISTED_RPP_SUBMISSIONS_KEY, next)
      return { ...state, rppSubmissions: next }
    }
    case 'DELETE_RPP_SUBMISSION_REALTIME': {
      const targetId = action.payload
      if (!targetId) return state
      const next = (state.rppSubmissions || []).filter((r) => String(r.id) !== String(targetId))
      writePersistedItem(PERSISTED_RPP_SUBMISSIONS_KEY, next)
      return { ...state, rppSubmissions: next }
    }
    case 'HYDRATE_SCHOOL_MODULES_REMOTE': {
      const remote = action.payload || {}
      const pending = readPendingModuleSyncQueue()
      const mergeEntity = (entity, currentList, storageKey) => {
        const res = remote[entity]
        if (!res?.ok || !Array.isArray(res.rows)) return currentList
        const pendingDeletes = new Set(
          pending.filter((q) => q.entity === entity && q.op === 'delete').map((q) => String(q.id))
        )
        const pendingUpserts = pending
          .filter((q) => q.entity === entity && q.op === 'upsert' && q.payload)
          .map((q) => q.payload)

        const base = res.rows.filter((r) => !pendingDeletes.has(String(r.id)))
        const merged = [...base]
        pendingUpserts.forEach((p) => {
          const idx = merged.findIndex((x) =>
            entity === 'studentAttendances'
              ? computeStudentAttendanceKey(x) === computeStudentAttendanceKey(p)
              : String(x.id) === String(p.id)
          )
          if (idx >= 0) merged[idx] = { ...merged[idx], ...p }
          else merged.unshift(p)
        })
        writePersistedItem(storageKey, merged)
        return merged
      }

      const mergeGateSettings = () => {
        const res = remote.gateDutySettings
        if (!res?.ok || !Array.isArray(res.rows)) return state.gateDutySettings || {}
        const nextMap = { ...(state.gateDutySettings || {}) }
        res.rows.forEach((row) => {
          if (row?.unitId) nextMap[row.unitId] = { ...DEFAULT_GATE_DUTY_SETTINGS, ...row }
        })
        writePersistedItem(PERSISTED_GATE_SETTINGS_KEY, nextMap)
        return nextMap
      }

      return {
        ...state,
        classes: mergeEntity('classes', state.classes, PERSISTED_CLASSES_KEY),
        subjects: mergeEntity('subjects', state.subjects, PERSISTED_SUBJECTS_KEY),
        classSchedules: mergeEntity('classSchedules', state.classSchedules, PERSISTED_SCHEDULES_KEY),
        students: mergeEntity('students', state.students, PERSISTED_STUDENTS_KEY),
        studentAttendances: mergeEntity('studentAttendances', state.studentAttendances, PERSISTED_STUDENT_ATTENDANCES_KEY),
        gateDutySchedules: mergeEntity('gateDutySchedules', state.gateDutySchedules, PERSISTED_GATE_SCHEDULES_KEY),
        gateDutyAttendances: mergeEntity('gateDutyAttendances', state.gateDutyAttendances || [], PERSISTED_GATE_ATTENDANCES_KEY),
        gateDutyLogs: mergeEntity('gateDutyLogs', state.gateDutyLogs, PERSISTED_GATE_LOGS_KEY),
        gateDutySettings: mergeGateSettings(),
        teachingJournals: mergeEntity('teachingJournals', state.teachingJournals, PERSISTED_TEACHING_JOURNALS_KEY),
        homeroomJournals: mergeEntity('homeroomJournals', state.homeroomJournals, PERSISTED_HOMEROOM_JOURNALS_KEY),
        staffDailyJournals: mergeEntity('staffDailyJournals', state.staffDailyJournals || [], PERSISTED_STAFF_DAILY_JOURNALS_KEY),
        rppSubmissions: mergeEntity('rppSubmissions', state.rppSubmissions || [], PERSISTED_RPP_SUBMISSIONS_KEY),
      }
    }
    case 'SYNC_STORAGE_MODULE_LIST': {
      const { field, items } = action.payload || {}
      if (!field || !items) return state
      return { ...state, [field]: items }
    }
    default:
      return state
  }
}

// ===== AUTENTIKASI =====
// Sesi hanya menyimpan identitas (tanpa kata sandi) dan selalu diturunkan ulang
// dari data aplikasi saat start. Jadi role atau status akun yang berubah di
// aplikasi langsung berlaku, dan akun yang sudah dihapus tidak bisa "dihidupkan"
// lagi lewat sisa sesi di browser.

// Persistensi mengikuti mode aplikasi: user mobile (Guru/Pegawai, Kepala
// Sekolah) tetap login sampai logout eksplisit; role portal (Superadmin,
// Admin Unit, Petugas) hanya bertahan selama sesi browser (non-persisten).
function isMobileSessionRole(role) {
  return appModeOfRole(normalisasiRole(role)) === MODE_MOBILE
}

function readStoredSession() {
  if (typeof window === 'undefined') return null
  const stores = []
  try { stores.push({ store: window.sessionStorage, persistent: false }) } catch { /* storage diblokir */ }
  try { stores.push({ store: window.localStorage, persistent: true }) } catch { /* storage diblokir */ }
  for (const { store, persistent } of stores) {
    try {
      const raw = store.getItem(AUTH_SESSION_KEY)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const mobile = isMobileSessionRole(parsed?.user?.role)
      // Akun portal tidak boleh dipulihkan dari localStorage: sesi harus
      // dimulai ulang dari halaman login setelah perangkat/browser ditutup.
      if (persistent && !mobile) {
        try { store.removeItem(AUTH_SESSION_KEY) } catch { /* ignore */ }
        continue
      }
      return parsed
    } catch { /* data rusak / tidak terbaca */ }
  }
  return null
}

function clearStoredSession() {
  if (typeof window === 'undefined') return
  try { window.localStorage.removeItem(AUTH_SESSION_KEY) } catch { /* storage diblokir */ }
  try { window.sessionStorage.removeItem(AUTH_SESSION_KEY) } catch { /* storage diblokir */ }
}

// "Ingat saya" -> localStorage (bertahan setelah browser ditutup),
// selain itu sessionStorage (hanya untuk tab ini saja). User mobile selalu
// persisten (abaikan toggle) sampai logout eksplisit.
function writeStoredSession(session, remember) {
  if (typeof window === 'undefined') return
  clearStoredSession()
  try {
    const safeSession = session?.user
      ? { ...session, user: stripCredentialSecrets(sanitizeSessionUser(session.user)) }
      : session
    const store = remember ? window.localStorage : window.sessionStorage
    store.setItem(AUTH_SESSION_KEY, JSON.stringify(safeSession))
  } catch { /* storage penuh / diblokir: sesi tetap jalan di memori */ }
}

function normalizeIdentifier(value) {
  return String(value || '').trim().toLowerCase()
}

function identifierMatches(account, key) {
  if (!account) return false
  return [account.username, account.niy, account.email]
    .some((nilai) => normalizeIdentifier(nilai) === key && normalizeIdentifier(nilai) !== '')
}

// Pencarian akun berdasarkan NIY, username, atau email dinas.
//
// Urutan penting: akun pegawai (userAccounts) dicek lebih dulu, karena tabel
// itu yang otoritatif untuk role Guru/Pegawai. Sebagian pegawai pernah punya
// baris di adminUsers dari versi data lama; bila baris lama itu yang dipakai,
// kata sandinya bisa berbeda dan login gagal walau data pegawai-nya benar.
export function findAccountByIdentifier(state, identifier) {
  const key = normalizeIdentifier(identifier)
  if (!key) return null

  const userAccount = (state.userAccounts || []).find((a) => identifierMatches(a, key))
  if (userAccount) {
    const staffMatch = userAccount.pegawaiId
      ? state.staff?.find((s) => s.id === userAccount.pegawaiId)
      : (userAccount.niy ? state.staff?.find((s) => normalizeIdentifier(s.niy) === normalizeIdentifier(userAccount.niy)) : null)
    const adminMatch = (state.adminUsers || []).find(
      (u) =>
        u.status === 'Aktif' &&
        !u.password &&
        ((userAccount.pegawaiId != null && u.staffId === userAccount.pegawaiId) ||
          (userAccount.niy && normalizeIdentifier(u.niy) === normalizeIdentifier(userAccount.niy))),
    )
    const staffRole = staffMatch?.role ? normalisasiRole(staffMatch.role) : null
    const adminRole = adminMatch?.role ? normalisasiRole(adminMatch.role) : null
    const effectiveRole =
      adminRole && adminRole !== ROLE_SUPERADMIN && (!staffRole || staffRole === ROLE_GURU_PEGAWAI)
        ? adminRole
        : (staffRole || normalisasiRole(userAccount.role || ROLE_GURU_PEGAWAI))
    const effectiveUnitId = adminMatch?.unitId || staffMatch?.unitId || userAccount.unitId
    return {
      ...userAccount,
      role: effectiveRole,
      unitId: effectiveUnitId,
      staffId: userAccount.pegawaiId || staffMatch?.id || null,
      pegawaiId: userAccount.pegawaiId || staffMatch?.id || null,
      isStaffAccount: true,
    }
  }

  const adminUser = state.adminUsers.find((u) => identifierMatches(u, key))
  if (adminUser) {
    const roleNorm = normalisasiRole(adminUser.role)
    const isStaffMobileRole = roleNorm === ROLE_GURU_PEGAWAI || roleNorm === ROLE_KEPALA_SEKOLAH
    const isMobileAppRole = appModeOfRole(roleNorm) === MODE_MOBILE
    // Coba tautkan ke data pegawai (staff) berdasarkan NIY agar fitur
    // presensi/profil mobile tetap berfungsi untuk Admin/Kepala Sekolah/Petugas
    // yang juga merupakan pegawai (tidak blank di /mobile).
    const staffMatch = (isStaffMobileRole || isMobileAppRole) && adminUser.niy
      ? state.staff.find((s) => normalizeIdentifier(s.niy) === normalizeIdentifier(adminUser.niy))
      : null
    return {
      ...adminUser,
      role: roleNorm,
      staffId: staffMatch ? staffMatch.id : (adminUser.staffId ?? adminUser.pegawaiId ?? null),
      pegawaiId: staffMatch ? staffMatch.id : (adminUser.pegawaiId ?? adminUser.staffId ?? null),
      // isStaffAccount menentukan sumber penyimpanan password (userAccounts vs adminUsers).
      // Hanya role mobile-staff murni (Guru/Kepala Sekolah) yang disimpan di userAccounts.
      isStaffAccount: isStaffMobileRole,
    }
  }

  // Pegawai ada di data master, langsung kembalikan akun pegawai aktif agar selalu bisa login
  const staff = state.staff.find((s) => identifierMatches(s, key))
  if (staff) return buildStaffAccount(state, staff)

  return null
}

// Kunci yang dipakai untuk menulis ulang sesi browser. Urutannya mengikuti
// prioritas form login: username, lalu NIY, lalu email dinas.
export function accountLoginKey(account) {
  if (!account) return ''
  return normalizeIdentifier(account.username || account.niy || account.email)
}

// Akun Guru/Pegawai dibuat otomatis oleh buildUserAccount(): username = NIY,
// role GURU_PEGAWAI, unit mengikuti pegawai, kata sandi awal sama untuk semua
// (NIY sebagai default) dan langsung bisa masuk ke mobile.
function buildStaffAccount(state, staff) {
  const userAccount = selectUserAccountByStaffId(state, staff.id)
  return {
    id: userAccount?.id || `USR-${staff.id}`,
    staffId: staff.id,
    pegawaiId: staff.id,
    name: staff.name,
    niy: staff.niy,
    username: userAccount?.username || staff.niy,
    email: staff.email || '',
    role: normalisasiRole(userAccount?.role || staff.role || ROLE_GURU_PEGAWAI),
    unitId: staff.unitId,
    status: staff.status,
    isStaffAccount: true,
    password: userAccount?.password || staff.niy,
    mustChangePassword: userAccount ? Boolean(userAccount.mustChangePassword) : false,
  }
}

function syncCurrentUserFromLocalStaff(state, nextStaff) {
  if (isStrictSupabaseAuthEnabled()) return null
  const current = state?.currentUser
  if (!current || current.supabaseAuthenticated || !Array.isArray(nextStaff)) return null
  const staffId = current.staffId ?? current.pegawaiId ?? null
  const curNiy = normalizeIdentifier(current.niy)
  const match = nextStaff.find((s) =>
    (staffId != null && s.id === staffId) ||
    (curNiy && normalizeIdentifier(s.niy) === curNiy),
  )
  if (!match) return null
  const curRole = normalisasiRole(current.role)
  const matchRole = normalisasiRole(match.role)
  if (!matchRole || curRole === ROLE_SUPERADMIN || matchRole === ROLE_SUPERADMIN) return null
  // Jangan turunkan akun portal/adminUsers (mis. adminsd1 yang di tabel staff berjabatan Operator/Pegawai).
  const isStaffGrantedUnitRole = curRole === ROLE_GURU && [ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI].includes(matchRole)
  const shouldSyncRole = current.isStaffAccount ? matchRole !== curRole : isStaffGrantedUnitRole
  const nextRole = shouldSyncRole ? matchRole : curRole
  const nextUnitId = match.unitId || current.unitId
  if (nextRole === curRole && nextUnitId === current.unitId) return null
  const nextCurrentUser = {
    ...current,
    role: nextRole,
    unitId: nextUnitId,
  }
  const stored = readStoredSession()
  if (stored?.user) {
    const keepRemember = Boolean(stored.remember) && isMobileSessionRole(nextRole)
    writeStoredSession({ user: nextCurrentUser, remember: keepRemember, at: stored.at || Date.now() }, keepRemember)
  }
  return {
    currentUser: nextCurrentUser,
    selectedUnitId: initialUnitScope(nextCurrentUser),
  }
}

export function roleCanViewMenu(state, role, menuKey) {
  const normRole = normalisasiRole(role)
  const permissions = state.permissionMatrix?.[normRole] ?? state.permissionMatrix?.[role]
  if (!permissions) return false
  const perms = permissions[menuKey]
  return Array.isArray(perms) ? perms.includes('view') : false
}

/**
 * Satu gerbang kebenaran untuk "apakah role ini boleh membuka path ini".
 * Tiga lapis dicek berurutan:
 *  1. pembatasan role per path (ROUTE_ROLES) — menutup jalur URL langsung;
 *  2. mode aplikasi (role mobile tidak boleh menyentuh path desktop);
 *  3. permission menu (ROUTE_MENU_KEYS + PERMISSION_MATRIX).
 *
 * Guard rute, Layout, dan sidebar memakai fungsi yang sama, sehingga tidak
 * mungkin ada tempat yang menilai hak akses dengan aturan berbeda.
 */
export function canAccessPath(state, role, path) {
  const p = normalizeRoutePath(path)
  if (!roleBolehPath(p, role)) return false
  // Halaman terminal /403 bukan bagian dari aplikasi mobile maupun desktop,
  // jadi dikecualikan dari aturan mode — itulah yang membuatnya bisa menjadi
  // tempat mendarat untuk role dari kedua mode.
  const terminal = p === ACCESS_DENIED_PATH
  if (!terminal && normalisasiRole(role) === ROLE_GURU && !p.startsWith('/mobile')) return false
  const menuKey = ROUTE_MENU_KEYS[p]
  if (!menuKey) return false
  return roleCanViewMenu(state, role, menuKey)
}

/** Mode aplikasi milik pengguna yang sedang masuk. */
export function selectAppMode(state) {
  return appModeOfRole(selectCurrentUserRole(state))
}

/** Halaman beranda sesuai mode: mobile untuk Guru/Kepala Sekolah/Admin Unit di mobile, desktop untuk Superadmin/Petugas. */
export function selectAppHomePath(state) {
  const role = selectCurrentUserRole(state)
  const normRole = normalisasiRole(role)
  return ROLE_HOME_PATH[normRole] || ROLE_HOME_PATH[ROLE_ADMIN_UNIT]
}

// Halaman terminal saat tak ada halaman yang boleh dibuka role ini (mis.
// permission-nya dikosongkan dari Pengaturan). Selalu boleh dibuka, sehingga
// guard tidak pernah mengarahkan ke path yang juga ditolak (risiko loop).
export const ACCESS_DENIED_PATH = '/403'

// Halaman tujuan setelah login: kembali ke URL yang tadi dicoba kalau role
// memang berwenang, kalau tidak ke beranda role tersebut.
export function resolvePostLoginPath(state, user, requestedPath) {
  const role = user?.role
  const normRole = normalisasiRole(role)
  const allowed = (path) => canAccessPath(state, role, path)

  // Superadmin selalu langsung masuk ke portal desktop penuh (/superadmin),
  // tidak pernah diarahkan ke modul mobile (/mobile/*) meskipun dibuka di perangkat mobile.
  if (normRole === ROLE_SUPERADMIN) {
    if (requestedPath && !requestedPath.startsWith('/mobile') && allowed(requestedPath)) {
      return requestedPath
    }
    return ROLE_HOME_PATH[ROLE_SUPERADMIN] || '/superadmin'
  }

  // Deteksi perangkat mobile secara komprehensif (lebar layar, pointer sentuh, user-agent HP, atau rute mobile)
  const isMobileClient = typeof window !== 'undefined' && (
    (Number.isFinite(window.innerWidth) && window.innerWidth <= 768) ||
    String(window.location?.pathname || '').startsWith('/mobile') ||
    (typeof navigator !== 'undefined' && /android|iphone|ipod|windows phone|blackberry|\bmobi\b/i.test(navigator.userAgent || '')) ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches && Number.isFinite(window.innerWidth) && window.innerWidth < 1024)
  )

  // Jika diakses dari perangkat mobile atau URL modul mobile:
  // Role dengan mode aplikasi mobile (Guru, Kepala Sekolah, Admin Unit) HARUS masuk ke tampilan mobile (/mobile/home).
  // Jangan biarkan terlempar ke rute portal desktop (seperti /dashboard) saat login di HP/mobile.
  if (isMobileClient && appModeOfRole(normRole) === MODE_MOBILE) {
    if (requestedPath && String(requestedPath).startsWith('/mobile') && allowed(requestedPath)) {
      return requestedPath
    }
    if (allowed('/mobile/home')) {
      return '/mobile/home'
    }
  }

  if (requestedPath && allowed(requestedPath)) return requestedPath

  const candidates = ROLE_HOME_CANDIDATES[normRole] || []
  const lolos = candidates.find(allowed)
  // Beranda role tetap dipakai kalau kebetulan boleh dibuka; kalau tidak, jatuh
  // ke halaman akses-terbuka — bukan ke path yang akan ditolak lagi.
  if (lolos) return lolos
  return allowed(ROLE_HOME_PATH[normRole]) ? ROLE_HOME_PATH[normRole] : ACCESS_DENIED_PATH
}

/**
 * Verifikasi kredensial. Setiap kegagalan membawa `code` dan pesan yang spesifik
 * supaya halaman login bisa memberi tahu penyebab sebenarnya, bukan satu pesan
 * generik "username atau kata sandi salah":
 *
 *   AKUN_TIDAK_DITEMUKAN  -> NIY/username/email tidak ada di data
 *   PEGAWAI_BELUM_TERHUBUNG -> pegawai ada, tapi baris akunnya belum dibuat
 *   ROLE_TIDAK_TERSEDIA   -> role tidak dikenal/tidak punya matrix permission
 *   AKUN_NONAKTIF         -> pegawai atau akunnya berstatus Nonaktif
 *   UNIT_TIDAK_DITEMUKAN  -> role terikat unit, tapi unit-nya hilang
 *   PASSWORD_SALAH        -> kredensial ada, kata sandinya tidak cocok
 */
export function authenticateCredentials(state, identifier, password) {
  if (!normalizeIdentifier(identifier)) return { ok: false, error: AUTH_ERRORS.EMPTY_IDENTIFIER, code: 'IDENTIFIER_KOSONG' }
  if (!password) return { ok: false, error: AUTH_ERRORS.EMPTY_PASSWORD, code: 'PASSWORD_KOSONG' }

  const account = findAccountByIdentifier(state, identifier)
  if (!account) return { ok: false, error: AUTH_ERRORS.NOT_FOUND, code: 'AKUN_TIDAK_DITEMUKAN' }
  if (account.accountMissing) return { ok: false, error: AUTH_ERRORS.ACCOUNT_NOT_LINKED, code: 'PEGAWAI_BELUM_TERHUBUNG' }

  const role = normalisasiRole(account.role)
  if (!roleDikenal(role) || !state.permissionMatrix?.[role]) {
    return { ok: false, error: AUTH_ERRORS.ROLE_UNAVAILABLE, code: 'ROLE_TIDAK_TERSEDIA' }
  }

  const status = statusAkunUntuk(state, account)
  if (status !== 'Aktif') return { ok: false, error: AUTH_ERRORS.INACTIVE, code: 'AKUN_NONAKTIF' }

  // Role terikat unit wajib punya unit yang benar-benar ada: tanpa ini akun
  // akan masuk ke aplikasi lalu berhenti di halaman yang salah.
  if (role !== ROLE_SUPERADMIN && (!account.unitId || !(state.units || []).some((u) => u.id === account.unitId))) {
    return { ok: false, error: AUTH_ERRORS.UNIT_NOT_FOUND, code: 'UNIT_TIDAK_DITEMUKAN' }
  }

  const expectedPassword = account.password || account.niy || INITIAL_ACCOUNT_PASSWORD
  if (password !== expectedPassword) {
    // Jika guru/pegawai yang juga terdaftar di adminUsers (mis. Admin Unit / Kepala Sekolah)
    // login memakai NIY/email dengan sandi portal adminUsers, gunakan peran & identitas portalnya.
    const adminPortalMatch = (state.adminUsers || []).find(
      (u) =>
        u.status !== 'Nonaktif' &&
        (identifierMatches(u, normalizeIdentifier(identifier)) ||
          (account.niy && normalizeIdentifier(u.niy) === normalizeIdentifier(account.niy))),
    )
    if (account.isStaffAccount && adminPortalMatch?.password && password === adminPortalMatch.password && password !== account.niy) {
      const portalRole = normalisasiRole(adminPortalMatch.role)
      if (!roleDikenal(portalRole) || !state.permissionMatrix?.[portalRole]) {
        return { ok: false, error: AUTH_ERRORS.ROLE_UNAVAILABLE, code: 'ROLE_TIDAK_TERSEDIA' }
      }
      const portalUnitId = adminPortalMatch.unitId || account.unitId
      if (portalRole !== ROLE_SUPERADMIN && (!portalUnitId || !(state.units || []).some((u) => u.id === portalUnitId))) {
        return { ok: false, error: AUTH_ERRORS.UNIT_NOT_FOUND, code: 'UNIT_TIDAK_DITEMUKAN' }
      }
      const portalIsStaffMobileRole = portalRole === ROLE_GURU_PEGAWAI || portalRole === ROLE_KEPALA_SEKOLAH
      return {
        ok: true,
        user: {
          ...adminPortalMatch,
          role: portalRole,
          unitId: portalUnitId,
          staffId: account.staffId ?? adminPortalMatch.staffId ?? null,
          pegawaiId: account.pegawaiId ?? adminPortalMatch.pegawaiId ?? adminPortalMatch.staffId ?? null,
          status,
          isStaffAccount: portalIsStaffMobileRole,
        },
      }
    }
    return { ok: false, error: AUTH_ERRORS.WRONG_PASSWORD, code: 'PASSWORD_SALAH' }
  }

  return { ok: true, user: { ...account, role, status } }
}

/**
 * Status efektif akun: mengikuti status pegawai bila datanya masih ada, supaya
 * menonaktifkan pegawai langsung menonaktifkan akses loginnyya.
 */
function statusAkunUntuk(state, account) {
  if (account.isStaffAccount && account.pegawaiId != null) {
    const staff = state.staff.find((s) => s.id === account.pegawaiId)
    if (staff) return staff.status === 'Aktif' ? 'Aktif' : 'Nonaktif'
  }
  return account.status || 'Aktif'
}

// Panjang minimum mengikuti kebijakan keamanan di Pengaturan Global, dengan
// batas bawah 8 karakter supaya form tidak bisa diturunkan lebih longgar.
export function selectMinPasswordLength(state) {
  const configured = Number(state.settings?.keamanan?.minimalPassword)
  return Number.isFinite(configured) && configured > 0 ? Math.max(8, configured) : 8
}

// Validasi form ganti kata sandi. Sama seperti login, hasilnya Result type
// ({ ok, error }) supaya komponen cukup merender satu pesan galat.
export function validatePasswordChange(state, { currentPassword, newPassword, confirmPassword }) {
  const account = state.currentUser
  if (!account) return { ok: false, error: AUTH_ERRORS.NOT_FOUND }
  if (!selectCanChangeOwnPassword(state)) return { ok: false, error: PASSWORD_CHANGE_FORBIDDEN }
  if (!currentPassword) return { ok: false, error: 'Kata sandi lama wajib diisi.' }
  if (!newPassword) return { ok: false, error: 'Kata sandi baru wajib diisi.' }
  if (!confirmPassword) return { ok: false, error: 'Konfirmasi kata sandi wajib diisi.' }
  if (newPassword !== confirmPassword) return { ok: false, error: AUTH_ERRORS.PASSWORD_MISMATCH }
  if (newPassword.length < selectMinPasswordLength(state)) {
    return { ok: false, error: `Kata sandi baru minimal ${selectMinPasswordLength(state)} karakter.` }
  }
  if (newPassword === currentPassword) return { ok: false, error: AUTH_ERRORS.PASSWORD_SAME }
  if (!account.supabaseAuthenticated && currentPassword !== (account.password || account.niy || INITIAL_ACCOUNT_PASSWORD)) {
    return { ok: false, error: AUTH_ERRORS.WRONG_PASSWORD }
  }
  return { ok: true }
}

function describeDevice() {
  if (typeof navigator === 'undefined') return 'Perangkat Tidak Diketahui'
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) || /Chrome\//.test(ua) ? 'Chrome'
      : /Safari\//.test(ua) ? 'Safari'
        : /Firefox\//.test(ua) ? 'Firefox'
          : 'Browser'
  const platform = /Windows/.test(ua) ? 'Windows'
    : /Android/.test(ua) ? 'Android'
      : /iPhone|iPad|iPod/.test(ua) ? 'iOS'
        : /Mac/.test(ua) ? 'macOS'
          : /Linux/.test(ua) ? 'Linux'
            : 'Sistem'
  return `${browser} • ${platform}`
}

// Penundaan singkat supaya state "memproses" di tombol terlihat, meniru
// proses verifikasi di server sebelum sesi diterbitkan.
const LOGIN_LATENCY_MS = 600

// Sesi hanya menyimpan identitas: kata sandi dan status wajib-ganti-password
// tidak pernah ditulis ke storage browser. Status wajib-ganti selalu dibaca
// ulang dari data aplikasi, jadi logout lalu login ulang tidak bisa
// memaksa pengguna melewati penggantian kata sandi.
export function sanitizeSessionUser(user) {
  if (!user) return null
  const { password, mustChangePassword, ...identity } = user
  return identity
}

export async function performLogin({ state, dispatch, identifier, password, remember, requestedPath }) {
  dispatch({ type: 'LOGIN_START' })
  await new Promise((resolve) => setTimeout(resolve, LOGIN_LATENCY_MS))

  const remote = await signInWithSupabase({ identifier, password })
  let result
  if (remote.ok) {
    result = { ok: true, user: remote.user }
  } else if (remote.locked || (isStrictSupabaseAuthEnabled() && !remote.ok)) {
    result = {
      ok: false,
      error: remote.error || 'Autentikasi server wajib melalui Supabase Auth.',
      code: remote.code || 'AUTH_SERVER_REQUIRED',
      locked: Boolean(remote.locked),
      remainingSeconds: Number(remote.remainingSeconds || 0),
    }
  } else if (!remote.notProvisioned && remote.code && remote.code !== 'AKUN_TIDAK_DITEMUKAN') {
    result = {
      ok: false,
      error: remote.error || AUTH_ERRORS.WRONG_PASSWORD,
      code: remote.code,
    }
  } else {
    result = authenticateCredentials(state, identifier, password)
  }

  if (!result.ok) {
    dispatch({ type: 'LOGIN_FAILURE', payload: result.error, code: result.code })
    return {
      ok: false,
      error: result.error,
      code: result.code,
      locked: Boolean(result.locked),
      remainingSeconds: Number(result.remainingSeconds || 0),
    }
  }

  const user = result.user
  const role = normalisasiRole(user.role)
  if (!roleDikenal(role) || !state.permissionMatrix?.[role]) {
    dispatch({ type: 'LOGIN_FAILURE', payload: AUTH_ERRORS.ROLE_UNAVAILABLE, code: 'ROLE_TIDAK_TERSEDIA' })
    return { ok: false, error: AUTH_ERRORS.ROLE_UNAVAILABLE, code: 'ROLE_TIDAK_TERSEDIA' }
  }

  const mobileSession = isMobileSessionRole(role)
  const effectiveRemember = mobileSession ? true : false

  const loggedInState = { ...state, currentUser: user, isAuthenticated: true, selectedUnitId: initialUnitScope(user) }
  const path = resolvePostLoginPath(loggedInState, user, requestedPath)

  dispatch({ type: 'LOGIN_SUCCESS', payload: { user, remember: effectiveRemember } })
  writeStoredSession({ user: sanitizeSessionUser(user), remember: effectiveRemember, at: Date.now() }, effectiveRemember)
  addActivityLog(
    dispatch,
    loggedInState,
    'Login',
    'Sesi • Web',
    `Login ${accountLoginKey(user)} (${describeDevice()})`,
    user.name,
    user.role,
    user.unitId,
  )

  return { ok: true, path, user }
}

export function performLogout(dispatch) {
  resetGeolocationSecurityCache()
  void signOutSupabase()
  clearStoredSession()
  dispatch({ type: 'LOGOUT' })
}

function initWithStoredSession(state) {
  // Dalam mode Supabase Auth ketat, sesi lokal tanpa JWT Supabase tidak dipercaya.
  if (isStrictSupabaseAuthEnabled()) {
    return { ...state, currentUser: null, isAuthenticated: false }
  }
  const stored = readStoredSession()
  if (!stored?.user) return state

  const account = findAccountByIdentifier(state, accountLoginKey(stored.user))
  if (!account || account.status !== 'Aktif' || !state.permissionMatrix?.[account.role]) {
    clearStoredSession()
    return { ...state, currentUser: null, isAuthenticated: false }
  }

  return {
    ...state,
    currentUser: account,
    isAuthenticated: true,
    selectedUnitId: initialUnitScope(account),
  }
}

export function selectIsAuthenticated(state) {
  return Boolean(state.isAuthenticated && state.currentUser)
}

export function selectAuthStatus(state) {
  return state.authStatus || 'idle'
}

export function selectAuthError(state) {
  return state.authError || null
}

/** Kode penyebab kegagalan login terakhir (lihat AUTH_ERROR_CODES). */
export function selectAuthErrorCode(state) {
  return state.authErrorCode || null
}

export function selectIsAuthenticating(state) {
  return selectAuthStatus(state) === 'loading'
}

const SimPresContext = createContext(null)

// Baris presensi yang jadi sumber state.attendance. Guru/Pegawai hanya getting
// barisnya sendiri; role lain tetap dari seluruh data pegawai supaya filter
// unit di halaman tetap bekerja seperti sebelumnya.
function attendanceSource(state) {
  if (!selectIsSelfScope(state)) return state.staff
  const staffId = selectSelfStaffId(state)
  return state.staff.filter((s) => s.id === staffId)
}

export function SimPresProvider({ children }) {
  const [state, dispatch] = useReducer(simPresReducer, initialState, initWithStoredSession)

  // Pulihkan sesi JWT Supabase Auth yang valid dari server (profil & role otoritatif).
  useEffect(() => {
    let active = true
    restoreSupabaseSession().then((restored) => {
      if (!active || !restored?.user) return
      const mobile = isMobileSessionRole(restored.user.role)
      dispatch({ type: 'LOGIN_SUCCESS', payload: { user: restored.user, remember: mobile } })
    })
    const unsubscribe = subscribeSupabaseAuthState((event, user) => {
      if (!active) return
      if (event === 'SIGNED_OUT') {
        clearStoredSession()
        dispatch({ type: 'LOGOUT' })
      } else if (event === 'SIGNED_IN' && user) {
        dispatch({ type: 'LOGIN_SUCCESS', payload: { user, remember: isMobileSessionRole(user.role) } })
      }
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  // Sinkronisasi otomatis antar-tab saat admin mengubah koordinat/unit/pengaturan
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const handleStorageChange = (e) => {
      if (!e.newValue) return
      try {
        if (e.key === PERSISTED_UNITS_KEY) {
          const parsed = JSON.parse(e.newValue)
          if (Array.isArray(parsed)) dispatch({ type: 'SYNC_STORAGE_UNITS', payload: parsed })
        } else if (e.key === PERSISTED_STAFF_KEY) {
          const parsed = JSON.parse(e.newValue)
          if (Array.isArray(parsed)) dispatch({ type: 'SYNC_STORAGE_STAFF', payload: parsed })
        } else if (e.key === PERSISTED_LEAVES_KEY) {
          const parsed = JSON.parse(e.newValue)
          if (Array.isArray(parsed)) dispatch({ type: 'SYNC_STORAGE_LEAVES', payload: parsed })
        } else if (e.key === PERSISTED_SETTINGS_KEY) {
          const parsed = JSON.parse(e.newValue)
          if (parsed && typeof parsed === 'object') dispatch({ type: 'SYNC_STORAGE_SETTINGS', payload: parsed })
        } else if (e.key === PERSISTED_USER_ACCOUNTS_KEY) {
          const parsed = JSON.parse(e.newValue)
          if (Array.isArray(parsed)) dispatch({ type: 'SYNC_STORAGE_USER_ACCOUNTS', payload: parsed })
        } else if (e.key === PERSISTED_SAFE_SCHOOL_REPORTS_KEY) {
          const parsed = JSON.parse(e.newValue)
          if (Array.isArray(parsed)) dispatch({ type: 'SYNC_STORAGE_SAFE_SCHOOL_REPORTS', payload: parsed })
        } else if (e.key === PERSISTED_SAFE_SCHOOL_SETTINGS_KEY) {
          const parsed = JSON.parse(e.newValue)
          if (parsed && typeof parsed === 'object') dispatch({ type: 'SYNC_STORAGE_SAFE_SCHOOL_SETTINGS', payload: parsed })
        } else if (e.key === PERSISTED_GATE_SETTINGS_KEY) {
          const parsed = JSON.parse(e.newValue)
          if (parsed && typeof parsed === 'object') {
            dispatch({ type: 'SYNC_STORAGE_MODULE_LIST', payload: { field: 'gateDutySettings', items: parsed } })
          }
        } else {
          const moduleKeyToField = {
            [PERSISTED_CLASSES_KEY]: 'classes',
            [PERSISTED_SUBJECTS_KEY]: 'subjects',
            [PERSISTED_SCHEDULES_KEY]: 'classSchedules',
            [PERSISTED_STUDENTS_KEY]: 'students',
            [PERSISTED_STUDENT_ATTENDANCES_KEY]: 'studentAttendances',
            [PERSISTED_GATE_SCHEDULES_KEY]: 'gateDutySchedules',
            [PERSISTED_GATE_ATTENDANCES_KEY]: 'gateDutyAttendances',
            [PERSISTED_GATE_LOGS_KEY]: 'gateDutyLogs',
            [PERSISTED_TEACHING_JOURNALS_KEY]: 'teachingJournals',
            [PERSISTED_HOMEROOM_JOURNALS_KEY]: 'homeroomJournals',
            [PERSISTED_STAFF_DAILY_JOURNALS_KEY]: 'staffDailyJournals',
            [PERSISTED_RPP_SUBMISSIONS_KEY]: 'rppSubmissions',
          }
          const field = moduleKeyToField[e.key]
          if (field) {
            const parsed = JSON.parse(e.newValue)
            if (Array.isArray(parsed)) dispatch({ type: 'SYNC_STORAGE_MODULE_LIST', payload: { field, items: parsed } })
          }
        }
      } catch {
        /* Abaikan data rusak */
      }
    }
    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [])

  // ===== Pengajuan izin/cuti <-> Supabase =====
  //
  // Dua arah:
  //  1. Tarik: saat sesi aktif, baris pengajuan dari server digabung ke state
  //     lokal supaya approval di perangkat lain (mis. disetujui Superadmin)
  //     ikut terlihat lengkap dengan berkas lampirannya.
  //  2. Kirim: pengajuan yang dibuat/diubah di perangkat ini diantrekan lalu
  //     dikirim ke tabel public.leaves, sehingga Kepala Sekolah / Admin Unit /
  //     Superadmin di perangkat lain bisa membuka berkas surat yang diunggah.
  const staffRef = useRef(state.staff)
  staffRef.current = state.staff
  const unitsRef = useRef(state.units)
  unitsRef.current = state.units
  const roleRef = useRef(selectCurrentUserRole(state))
  roleRef.current = selectCurrentUserRole(state)
  const sesiRef = useRef(null)

  // ===== Sinkronisasi Unit (Koordinat GPS & Radius Geofence) + Pengaturan Global <-> Supabase =====
  // Berjalan untuk semua perangkat (desktop & mobile) agar perubahan lokasi/radius unit oleh
  // Superadmin langsung diterapkan ke seluruh akun Guru/Pegawai di perangkat mana pun.
  useEffect(() => {
    let cancelled = false

    const syncUnitsAndSettingsFromServer = async () => {
      const isSA = roleRef.current === ROLE_SUPERADMIN
      if (isSA) {
        await flushPendingUnitAndSettingsSync({
          isSuperadmin: true,
          localUnits: unitsRef.current,
        })
      }
      await flushPendingCoreSyncQueue()
      if (cancelled) return
      const [remoteSettings, remoteUnits, remoteStaff, remoteHolidays, refreshedProfile] = await Promise.all([
        fetchGlobalSettingsFromSupabase(),
        fetchUnitsFromSupabase(),
        fetchStaffFromSupabase(),
        fetchHolidaysFromSupabase(),
        refreshCurrentSupabaseUserProfile(),
      ])
      if (cancelled) return
      if (remoteSettings) {
        dispatch({ type: 'HYDRATE_SETTINGS_REMOTE', payload: remoteSettings })
      }
      if (Array.isArray(remoteUnits) && remoteUnits.length > 0) {
        dispatch({ type: 'HYDRATE_UNITS_REMOTE', payload: remoteUnits })
      }
      if (Array.isArray(remoteStaff) && remoteStaff.length > 0) {
        dispatch({ type: 'HYDRATE_STAFF_REMOTE', payload: remoteStaff })
      }
      if (Array.isArray(remoteHolidays) && remoteHolidays.length > 0) {
        dispatch({ type: 'HYDRATE_HOLIDAYS_REMOTE', payload: remoteHolidays })
      }
      if (refreshedProfile?.inactive) {
        clearStoredSession()
        dispatch({ type: 'LOGOUT' })
      } else if (refreshedProfile?.user) {
        dispatch({ type: 'REFRESH_CURRENT_USER', payload: refreshedProfile.user })
      }
    }

    void syncUnitsAndSettingsFromServer()

    const unsubRealtime = subscribeUnitsAndSettingsRealtime({
      onUnitsChange: () => {
        fetchUnitsFromSupabase().then((rows) => {
          if (!cancelled && Array.isArray(rows) && rows.length > 0) {
            dispatch({ type: 'HYDRATE_UNITS_REMOTE', payload: rows })
          }
        })
      },
      onSettingsChange: () => {
        fetchGlobalSettingsFromSupabase().then((patch) => {
          if (!cancelled && patch) {
            dispatch({ type: 'HYDRATE_SETTINGS_REMOTE', payload: patch })
          }
        })
      },
    })

    const unsubStaffUsers = subscribeStaffAndUsersRealtime({
      authUserId: state.currentUser?.authUid || null,
      onStaffChange: () => {
        fetchStaffFromSupabase().then((rows) => {
          if (!cancelled && Array.isArray(rows) && rows.length > 0) {
            dispatch({ type: 'HYDRATE_STAFF_REMOTE', payload: rows })
          }
        })
      },
      onCurrentUserChange: () => {
        refreshCurrentSupabaseUserProfile().then((res) => {
          if (cancelled || !res) return
          if (res.inactive) {
            clearStoredSession()
            dispatch({ type: 'LOGOUT' })
          } else if (res.user) {
            dispatch({ type: 'REFRESH_CURRENT_USER', payload: res.user })
          }
        })
      },
    })

    const onWindowFocus = () => {
      void syncUnitsAndSettingsFromServer()
    }
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void syncUnitsAndSettingsFromServer()
      }
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onWindowFocus)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange)
    }

    return () => {
      cancelled = true
      unsubRealtime()
      unsubStaffUsers()
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onWindowFocus)
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
    }
  }, [state.currentUser?.id, state.currentUser?.authUid, state.currentUser?.role])

  useEffect(() => {
    if (!state.currentUser) {
      // Keluar dari akun: sesi berikutnya menarik ulang data dari server.
      sesiRef.current = null
      return undefined
    }
    const kunciSesi = state.currentUser.id || state.currentUser.niy || state.currentUser.username
    if (!kunciSesi || sesiRef.current === kunciSesi) return undefined
    sesiRef.current = kunciSesi
    let dibatalkan = false

    const tarikRemote = async () => {
      const staffIdByNiy = {}
      ;(staffRef.current || []).forEach((s) => {
        if (s?.niy) staffIdByNiy[s.niy] = s.id
      })

      const remote = await ambilLeaveDariSupabase({ staffIdByNiy })
      if (!dibatalkan && remote.length) {
        dispatch({ type: 'HYDRATE_LEAVES_REMOTE', payload: remote })
      }

      // Pengajuan yang belum pernah punya refId (data lama/seed) diberi id
      // versi aplikasi lalu dikirim ke server, supaya perangkat lain ikut
      // melihat berkas suratnya.
      if (dibatalkan) return
      const perluRef = (state.leaves || []).filter((l) => l && !l.refId)
      if (!perluRef.length) return
      const peta = {}
      perluRef.forEach((l) => { peta[l.id] = refIdLeave(l) })
      dispatch({ type: 'SYNC_LEAVE_REF_IDS', payload: peta })

      const staffById = {}
      ;(staffRef.current || []).forEach((s) => {
        if (s?.id != null) staffById[s.id] = s
      })
      await simpanBanyakLeaveKeSupabase(
        perluRef.map((l) => ({ ...l, refId: peta[l.id] })),
        { staffById },
      )
    }

    const journalSyncHandlers = {
      teachingJournals: {
        upsert: (p) => syncTeachingJournalToSupabase(p, { queueOnError: false }),
        delete: (id) => deleteTeachingJournalFromSupabase(id, { queueOnError: false }),
      },
      homeroomJournals: {
        upsert: (p) => syncHomeroomJournalToSupabase(p, { queueOnError: false }),
        delete: (id) => deleteHomeroomJournalFromSupabase(id, { queueOnError: false }),
      },
      staffDailyJournals: {
        upsert: (p) => syncStaffDailyJournalToSupabase(p, { queueOnError: false }),
        delete: (id) => deleteStaffDailyJournalFromSupabase(id, { queueOnError: false }),
      },
      rppSubmissions: {
        upsert: (p) => syncRppSubmissionToSupabase(p, { queueOnError: false }),
        delete: (id) => deleteRppSubmissionFromSupabase(id, { queueOnError: false }),
      },
    }

    const tarikModulSekolah = async () => {
      await flushPendingModuleSync(journalSyncHandlers)
      if (dibatalkan) return
      const [modRes, jrnRes, rppRes] = await Promise.all([
        fetchSchoolModulesFromSupabase(),
        fetchJournalsFromSupabase(),
        fetchRppSubmissionsFromSupabase(),
      ])
      if (!dibatalkan && (modRes || jrnRes || rppRes)) {
        dispatch({
          type: 'HYDRATE_SCHOOL_MODULES_REMOTE',
          payload: { ...(modRes || {}), ...(jrnRes || {}), ...(rppRes || {}) },
        })
      }
    }

    tarikRemote()
    tarikModulSekolah()

    const unsubRpp = subscribeRppSubmissionsRealtime((evt) => {
      if (dibatalkan || !evt) return
      if ((evt.eventType === 'INSERT' || evt.eventType === 'UPDATE') && evt.new) {
        dispatch({ type: 'UPSERT_RPP_SUBMISSION_REALTIME', payload: rowToRppSubmission(evt.new) })
      } else if (evt.eventType === 'DELETE' && evt.old?.id) {
        dispatch({ type: 'DELETE_RPP_SUBMISSION_REALTIME', payload: evt.old.id })
      }
    })

    const unsubLeaves = subscribeLeavesRealtime((evt) => {
      if (dibatalkan || !evt) return
      if ((evt.eventType === 'INSERT' || evt.eventType === 'UPDATE') && evt.record) {
        const staffIdByNiy = {}
        ;(staffRef.current || []).forEach((s) => {
          if (s?.niy) {
            staffIdByNiy[s.niy] = s.id
            staffIdByNiy[String(s.niy).trim().toLowerCase()] = s.id
          }
        })
        const mapped = barisKeLeave(evt.record, { staffIdByNiy })
        dispatch({ type: 'HYDRATE_LEAVES_REMOTE', payload: [mapped] })
      }
    })

    return () => {
      dibatalkan = true
      unsubLeaves()
      unsubRpp()
    }
  }, [state.currentUser])

  // Tarik ulang data pengajuan & modul sekolah dari server saat tab kembali aktif, supaya
  // pengguna di perangkat lain langsung melihat perubahan tanpa memuat ulang halaman.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const handleFocus = () => {
      if (!state.currentUser) return
      const staffIdByNiy = {}
      ;(staffRef.current || []).forEach((s) => {
        if (s?.niy) staffIdByNiy[s.niy] = s.id
      })
      ambilLeaveDariSupabase({ staffIdByNiy }).then((remote) => {
        if (remote && remote.length) dispatch({ type: 'HYDRATE_LEAVES_REMOTE', payload: remote })
      })
      flushPendingModuleSync({
        teachingJournals: {
          upsert: (p) => syncTeachingJournalToSupabase(p, { queueOnError: false }),
          delete: (id) => deleteTeachingJournalFromSupabase(id, { queueOnError: false }),
        },
        homeroomJournals: {
          upsert: (p) => syncHomeroomJournalToSupabase(p, { queueOnError: false }),
          delete: (id) => deleteHomeroomJournalFromSupabase(id, { queueOnError: false }),
        },
        staffDailyJournals: {
          upsert: (p) => syncStaffDailyJournalToSupabase(p, { queueOnError: false }),
          delete: (id) => deleteStaffDailyJournalFromSupabase(id, { queueOnError: false }),
        },
        rppSubmissions: {
          upsert: (p) => syncRppSubmissionToSupabase(p, { queueOnError: false }),
          delete: (id) => deleteRppSubmissionFromSupabase(id, { queueOnError: false }),
        },
      }).then(() => Promise.all([
        fetchSchoolModulesFromSupabase(),
        fetchJournalsFromSupabase(),
        fetchRppSubmissionsFromSupabase(),
      ]))
        .then(([modRes, jrnRes, rppRes]) => {
          if (modRes || jrnRes || rppRes) {
            dispatch({
              type: 'HYDRATE_SCHOOL_MODULES_REMOTE',
              payload: { ...(modRes || {}), ...(jrnRes || {}), ...(rppRes || {}) },
            })
          }
        })
    }
    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [state.currentUser])

  // Kirim antrean pengajuan yang berubah ke server.
  useEffect(() => {
    const antrean = antreanLeaveSyncAmbil()
    if (!antrean.length) return

    const staffById = {}
    ;(staffRef.current || []).forEach((s) => {
      if (s?.id != null) staffById[s.id] = s
    })

    antrean.forEach((leave) => {
      const staff = staffById[leave.staffId] || null
      simpanLeaveKeSupabase(leave, { staff, unitId: leave.unitId || staff?.unitId || null })
    })
  }, [state.leaves])

  // attendance selalu turunan data pegawai (satu sumber data presensi).
  const value = useMemo(
    () => ({ state: { ...state, attendance: buildAttendance(attendanceSource(state)) }, dispatch }),
    [state],
  )
  return (
    <SimPresContext.Provider value={value}>
      {children}
    </SimPresContext.Provider>
  )
}

export function useSimPres() {
  const ctx = useContext(SimPresContext)
  if (!ctx) throw new Error('useSimPres must be used within <SimPresProvider>')
  return ctx
}

/**
 * Versi yang mengembalikan null alih-alih melempar error saat Provider belum
 * tersedia. Halaman yang harus menampilkan status memuat (bukan layar kosong
 * atau error) memakainya supaya render pertama tetap aman.
 */
export function useSimPresOptional() {
  return useContext(SimPresContext)
}

// Semua angka & tabel di bawah otomatis mengikuti unit terpilih karena
// filter unit berlaku di satu titik ini (sumber data tetap state.staff).
export function selectActiveStaff(state) {
  return selectScopedStaff(state).filter((s) => s.status === 'Aktif')
}

export function selectTotalPegawai(state) {
  return selectActiveStaff(state).length
}

export function selectHadirHariIni(state) {
  return selectActiveStaff(state).filter((s) => s.masuk !== null)
}

export function selectJumlahHadir(state) {
  return selectHadirHariIni(state).length
}

export function selectTerlambat(state, tanggal = getTrustedNowOrFallback()) {
  // Status tidak pernah dibaca dari field yang disimpan: dihitung ulang dari
  // jam masuk aktual vs batas jam kerja hari itu lewat fungsi yang sama dengan
  // halaman mobile dan laporan.
  return selectActiveStaff(state).filter((s) => calculateAttendanceStatus(tanggal, s.masuk, { unitId: s.unitId, settings: state.settings }).lateMinutes > 0)
}

export function selectJumlahTerlambat(state, tanggal = getTrustedNowOrFallback()) {
  return selectTerlambat(state, tanggal).length
}

export function selectAlpha(state) {
  const activeLeaveStaffIds = new Set(
    selectScopedLeaves(state)
      .filter((l) => isLeaveApproved(l.status) || isLeavePending(l.status))
      .map((l) => l.staffId),
  )
  return selectActiveStaff(state).filter(
    (s) => !s.masuk && !activeLeaveStaffIds.has(s.id),
  )
}

export function selectJumlahAlpha(state) {
  return selectAlpha(state).length
}

export function selectTingkatKehadiran(state) {
  const total = selectTotalPegawai(state)
  if (total === 0) return 0
  return ((selectJumlahHadir(state) / total) * 100).toFixed(1)
}

export function selectRataRataTerlambat(state) {
  const late = selectTerlambat(state)
  if (late.length === 0) return 0
  const totalMin = late.reduce((sum, s) => sum + (s.lateMinutes || 0), 0)
  return (totalMin / late.length).toFixed(1)
}

// Unit efektif untuk selector yang menerima parameter unit:
// "Semua Unit" hanya sah bila role memang berhak melihat seluruh unit.
export function resolveUnitFilter(state, unitId) {
  if (!selectIsAllUnits(state)) return selectActiveUnitId(state)
  return !unitId || unitId === ALL_UNITS ? null : unitId
}

export function selectUnitSummary(state) {
  return selectVisibleUnits(state).map((unit) => {
    const staffInUnit = state.staff.filter(
      (s) => s.unitId === unit.id && s.status === 'Aktif',
    )
    const total = staffInUnit.length
    const present = staffInUnit.filter((s) => s.masuk !== null).length
    const percentage = total > 0 ? ((present / total) * 100).toFixed(1) : 0
    return {
      id: unit.id,
      name: unit.nama,
      icon: unit.icon,
      present,
      total,
      percentage: Number(percentage),
    }
  })
}

export function selectRecentActivity(state) {
  return selectHadirHariIni(state)
    .slice()
    .sort((a, b) => {
      if (a.masuk > b.masuk) return -1
      if (a.masuk < b.masuk) return 1
      return 0
    })
}

export function selectTrendByRange(state, days) {
  return (days === 30 ? state.trend30 : state.weeklyTrend) || []
}

export function selectIzinCutiSummary(state) {
  const leaves = selectScopedLeaves(state)
  const menunggu = leaves.filter((l) => isLeavePending(l.status)).length
  const disetujui = leaves.filter((l) => isLeaveApproved(l.status)).length
  const ditolak = leaves.filter((l) => isLeaveRejected(l.status)).length
  return { menunggu, disetujui, ditolak, total: leaves.length }
}

export function selectBelumPresensi(state) {
  return selectActiveStaff(state).filter((s) => !s.masuk).length
}

export function selectLeavesByStatus(state, status) {
  const leaves = selectScopedLeaves(state)
  if (!status || status === 'semua') return leaves
  if (status === 'menunggu' || status === 'Menunggu') {
    return leaves.filter((l) => isLeavePending(l.status))
  }
  if (status === 'disetujui' || status === 'Disetujui') {
    return leaves.filter((l) => isLeaveApproved(l.status))
  }
  if (status === 'ditolak' || status === 'Ditolak') {
    return leaves.filter((l) => isLeaveRejected(l.status))
  }
  return leaves.filter((l) => l.status === status)
}

export function selectPendingLeaves(state) {
  return selectScopedLeaves(state).filter((l) => isLeavePending(l.status)).length
}

export function selectApprovedLeaves(state) {
  return selectScopedLeaves(state).filter((l) => isLeaveApproved(l.status)).length
}

export function selectRejectedLeaves(state) {
  return selectScopedLeaves(state).filter((l) => isLeaveRejected(l.status)).length
}

export function selectStaffById(state, id) {
  return state.staff.find((s) => s.id === id)
}

// Nomor berikutnya dihitung dari data yang ada, bukan dari state terpisah,
// sehingga tidak pernah bentrok walau ada impor massal.
function nextIdFrom(list, key = 'id') {
  return list.reduce((max, item) => {
    const n = Number(item[key])
    return Number.isFinite(n) && n > max ? n : max
  }, 0) + 1
}

export function nextStaffId(state) {
  return nextIdFrom(state.staff)
}

export function selectStaffByNiy(state, niy) {
  const key = String(niy ?? '').trim()
  if (!key) return undefined
  return state.staff.find((s) => String(s.niy).trim() === key)
}

// Jabatan untuk form = jabatan yang benar-benar ada di store, digabung dengan
// daftar baku supaya pegawai baru pun tetap bisa memilih jabatan yang relevan.
export function selectJabatanOptions(state) {
  const base = [
    'Guru Kelas', 'Guru Mapel', 'Guru PAI', 'Guru Tahfidz', 'Guru BK', 'Wali Kelas',
    'Guru Sentra', 'Guru Kelompok Bermain', 'Asisten Guru TK', 'Laboran',
    'Staf Administrasi', 'Staf TU', 'Kepala Unit',
  ]
  const fromStaff = state.staff.map((s) => s.role).filter(Boolean)
  return Array.from(new Set([...base, ...fromStaff])).sort((a, b) => a.localeCompare(b, 'id'))
}

// Satu-satunya sumber filtering tabel Data Guru/Pegawai: unit, status, dan
// pencarian (nama, NIY, jabatan, nama unit).
export function selectFilteredStaff(state, { unitId = ALL_UNITS, searchTerm = '', status = 'all' } = {}) {
  const q = String(searchTerm || '').trim().toLowerCase()
  const effUnit = resolveUnitFilter(state, unitId)
  return selectScopedStaff(state).filter((s) => {
    if (effUnit && s.unitId !== effUnit) return false
    if (status && status !== 'all' && s.status !== status) return false
    if (!q) return true
    const unit = state.units.find((u) => u.id === s.unitId)
    return (
      String(s.name || '').toLowerCase().includes(q) ||
      String(s.niy || '').toLowerCase().includes(q) ||
      String(s.role || '').toLowerCase().includes(q) ||
      String(unit ? unit.nama : '').toLowerCase().includes(q)
    )
  })
}

export function selectUnitById(state, id) {
  return state.units.find((u) => u.id === id)
}

export function selectUnitName(state, unitId) {
  const unit = selectUnitById(state, unitId)
  return unit ? unit.nama : '-'
}

export const ROLE_OPTIONS = [
  { value: 'Superadmin', label: 'Superadmin Pusat' },
  { value: 'Admin Unit', label: 'Admin Unit Sekolah' },
  { value: 'Guru', label: 'Guru / Staf' },
  { value: 'Kepala Sekolah', label: 'Kepala Sekolah' },
  { value: 'Petugas Presensi', label: 'Petugas Presensi' },
]

export const MENU_OPTIONS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'manajemenUnit', label: 'Manajemen Unit' },
  { key: 'manajemenAdminUser', label: 'Manajemen Admin' },
  { key: 'dataGuruPegawai', label: 'Data Guru/Pegawai' },
  { key: 'cetakKartuId', label: 'Cetak Kartu ID' },
  { key: 'akademikKelas', label: 'Akademik - Kelas' },
  { key: 'akademikMapel', label: 'Akademik - Mata Pelajaran' },
  { key: 'akademikJadwal', label: 'Akademik - Jadwal Pelajaran' },
  { key: 'akademikJurnal', label: 'Akademik - Jurnal Mengajar' },
  { key: 'akademikRpp', label: 'Akademik - RPP / RPM Semester' },
  { key: 'kesiswaanSiswa', label: 'Kesiswaan - Data Siswa' },
  { key: 'kesiswaanKehadiran', label: 'Kesiswaan - Kehadiran Siswa' },
  { key: 'sekolahAman', label: 'Kesiswaan - Sekolah Aman' },
  { key: 'piketGerbang', label: 'Piket Gerbang' },
  { key: 'presensi', label: 'Presensi' },
  { key: 'presensiManual', label: 'Presensi Manual' },
  { key: 'attendanceApprovals', label: 'Persetujuan Presensi' },
  { key: 'editPresensi', label: 'Edit Presensi' },
  { key: 'rekapLaporan', label: 'Rekap & Laporan' },
  { key: 'rankingKehadiran', label: 'Ranking Kehadiran' },
  { key: 'pengajuanIzinCuti', label: 'Pengajuan Izin/Cuti' },
  { key: 'logAktivitas', label: 'Log Aktivitas' },
  { key: 'pengaturanGlobal', label: 'Pengaturan Global' },
]

export function getRolePermissions(state, role) {
  return state.permissionMatrix?.[role] || {}
}

export function hasPermission(state, role, menuKey, action) {
  const normRole = normalisasiRole(role)
  const permissions = state.permissionMatrix?.[normRole] ?? state.permissionMatrix?.[role]
  if (!permissions) return false
  const perms = permissions[menuKey]
  return Array.isArray(perms) ? perms.includes(action) : false
}

export function selectAdminById(state, id) {
  return state.adminUsers.find((u) => u.id === id)
}

function syncStaffFromAdminUser(staff, adminUser, action) {
  const niy = adminUser.niy
  if (!niy) return staff

  const role = normalisasiRole(adminUser.role)
  const existingStaffIndex = staff.findIndex((s) => s.niy === niy)
  // Akun dengan role GURU_PEGAWAI (apa pun penulisan aslinya: Guru, Guru/Pegawai,
  // Staff, Pegawai) selalu punya baris pegawai.
  const isGuruOrStaff = role === ROLE_GURU_PEGAWAI || role === ROLE_KEPALA_SEKOLAH

  if (action === 'delete') {
    if (existingStaffIndex >= 0 && isGuruOrStaff) {
      return staff.filter((s) => s.niy !== niy)
    }
    return staff
  }

  if (action === 'add') {
    if (existingStaffIndex >= 0) {
      return staff.map((s, i) =>
        i === existingStaffIndex
          ? {
              ...s,
              ...(adminUser.unitId ? { unitId: adminUser.unitId } : {}),
              ...(adminUser.status ? { status: adminUser.status } : {}),
              ...(role ? { role } : {}),
            }
          : s,
      )
    }
    if (isGuruOrStaff) {
      const newStaff = {
        id: staff.length > 0 ? Math.max(...staff.map((s) => s.id)) + 1 : 1,
        niy: adminUser.niy,
        name: adminUser.name || 'Pegawai',
        role: role || 'Guru',
        unitId: adminUser.unitId || null,
        status: adminUser.status || 'Aktif',
        masuk: null,
        method: null,
        lateMinutes: 0,
      }
      return [...staff, newStaff]
    }
    return staff
  }

  if (action === 'update') {
    if (existingStaffIndex >= 0 && isGuruOrStaff) {
      return staff.map((s, i) =>
        i === existingStaffIndex
          ? {
              ...s,
              ...(adminUser.unitId ? { unitId: adminUser.unitId } : {}),
              ...(adminUser.status ? { status: adminUser.status } : {}),
              ...(role ? { role } : {}),
            }
          : s,
      )
    }
    if (isGuruOrStaff) {
      const newStaff = {
        id: staff.length > 0 ? Math.max(...staff.map((s) => s.id)) + 1 : 1,
        niy: adminUser.niy,
        name: adminUser.name || 'Pegawai',
        role: role || 'Guru',
        unitId: adminUser.unitId || null,
        status: adminUser.status || 'Aktif',
        masuk: null,
        method: null,
        lateMinutes: 0,
      }
      return [...staff, newStaff]
    }
    return staff
  }

  return staff
}

function syncAdminUserFromStaff(adminUsers, staffUser, action) {
  const niy = staffUser.niy
  if (!niy) return adminUsers

  const existingAdminIndex = adminUsers.findIndex((u) => u.niy === niy)
  const isGuruOrStaff = normalisasiRole(staffUser.role) === ROLE_GURU_PEGAWAI || normalisasiRole(staffUser.role) === ROLE_KEPALA_SEKOLAH

  if (action === 'add') {
    if (existingAdminIndex >= 0) {
      return adminUsers.map((u, i) =>
        i === existingAdminIndex
          ? { ...u, unitId: staffUser.unitId, status: staffUser.status }
          : u,
      )
    }
    return adminUsers
  }

  if (existingAdminIndex >= 0 && isGuruOrStaff) {
    return adminUsers.map((u, i) =>
      i === existingAdminIndex
        ? { ...u, unitId: staffUser.unitId, status: staffUser.status }
        : u,
    )
  }

  return adminUsers
}

export function resolveLeaveStaff(state, leave) {
  if (!state || !leave) return null
  const list = state.staff || []
  const leaveNiy = normalizeIdentifier(leave.niy)
  if (leaveNiy) {
    const byNiy = list.find((s) =>
      normalizeIdentifier(s.niy) === leaveNiy &&
      (!leave.unitId || s.unitId === leave.unitId),
    ) || list.find((s) => normalizeIdentifier(s.niy) === leaveNiy)
    if (byNiy) return byNiy
  }
  if (leave.staffId != null) {
    const byId = list.find((s) => String(s.id) === String(leave.staffId))
    if (byId && (!leave.unitId || byId.unitId === leave.unitId)) return byId
  }
  return null
}

export function selectLeavesEnriched(state) {
  return selectScopedLeaves(state).map((l) => {
    const staff = resolveLeaveStaff(state, l)
    const normalized = normalizeLeaveApprovals(l)
    const resolvedUnitId = staff ? staff.unitId : (l.unitId || null)
    return {
      ...normalized,
      staffId: staff ? staff.id : l.staffId,
      name: staff ? staff.name : (l.name || l.staffName || 'N/A'),
      niy: staff ? staff.niy : (l.niy || '-'),
      role: staff ? staff.role : (l.role || '-'),
      unitId: resolvedUnitId,
      unitName: resolvedUnitId ? selectUnitName(state, resolvedUnitId) : (l.unitName || '-'),
    }
  })
}

export function canRoleActOnLeave(state, leave, { allowOverride = false } = {}) {
  if (!state || !leave) return false
  const role = selectCurrentUserRole(state)
  if (role !== ROLE_SUPERADMIN && role !== ROLE_KEPALA_SEKOLAH) return false
  if (!hasPermission(state, role, 'pengajuanIzinCuti', 'edit')) return false

  const isSuperadmin = role === ROLE_SUPERADMIN
  const isApproved = isLeaveApproved(leave.status)
  const isRejected = isLeaveRejected(leave.status)
  const kepsekStatus = leave.approvalKepsek?.status
  const superadminStatus = leave.approvalSuperadmin?.status
  const isKepsekApproved = kepsekStatus === 'Disetujui'
  const isSuperadminApproved = superadminStatus === 'Disetujui'

  if (isSuperadmin) {
    if (allowOverride) return true
    if (isApproved || isRejected) return false
    return !isSuperadminApproved
  }

  const myUnitId = state.currentUser?.unitId || selectSelfStaff(state)?.unitId || null
  const leaveUnitId = leave.unitId || resolveLeaveStaff(state, leave)?.unitId || null
  if (myUnitId && leaveUnitId && leaveUnitId !== myUnitId) return false

  const selfStaffId = selectSelfStaffId(state)
  const selfNiy = normalizeIdentifier(state.currentUser?.niy || state.currentUser?.username)
  const leaveNiy = normalizeIdentifier(leave.niy)
  const isOwnLeave =
    (selfStaffId != null && leave.staffId != null && String(leave.staffId) === String(selfStaffId)) ||
    (Boolean(selfNiy) && Boolean(leaveNiy) && selfNiy === leaveNiy)
  if (isOwnLeave) return false

  if (isApproved || isRejected) return false
  return !isKepsekApproved
}

export function buildLeaveApprovalPayload(state, leave, { action = 'approve', note = '' } = {}) {
  const role = selectCurrentUserRole(state)
  const isSuperadmin = role === ROLE_SUPERADMIN
  const selfStaff = selectSelfStaff(state)
  const approverName = state.currentUser?.name || selfStaff?.name || (isSuperadmin ? 'Superadmin Yayasan' : 'Kepala Sekolah')
  const now = new Date().toISOString()
  const cleanNote = String(note || '').trim()
  const staff = resolveLeaveStaff(state, leave)
  const targetName = leave.name || staff?.name || 'Pegawai'
  const targetUnitId = leave.unitId || staff?.unitId || null

  if (action === 'approve') {
    if (!isSuperadmin) {
      const catatan = cleanNote || 'Disetujui oleh Kepala Sekolah'
      const superadminSudahSetuju = leave.approvalSuperadmin?.status === 'Disetujui'
      const nextStatus = superadminSudahSetuju ? 'Disetujui' : 'Menunggu Superadmin'
      const nextTahap = superadminSudahSetuju ? 3 : 2
      return {
        updateAction: {
          type: 'UPDATE_LEAVE_STATUS',
          id: leave.id,
          refId: leave.refId,
          status: nextStatus,
          tahapApproval: nextTahap,
          rejectedStage: null,
          approvalKepsek: {
            status: 'Disetujui',
            approverName,
            approverRole: 'Kepala Sekolah',
            tanggal: now,
            catatan,
          },
        },
        logMeta: {
          actionLabel: superadminSudahSetuju ? 'Persetujuan Final' : 'Persetujuan Tahap 1',
          target: `Cuti/Izin • ${targetName}`,
          desc: superadminSudahSetuju
            ? `Kepala Sekolah (${approverName}) menyetujui pengajuan ${leave.jenis} (${leave.durasi}) untuk ${targetName}. Status: Disetujui Penuh (Kepala Sekolah & Superadmin).${cleanNote ? ` Catatan: ${cleanNote}` : ''}`
            : `Kepala Sekolah (${approverName}) menyetujui pengajuan ${leave.jenis} (${leave.durasi}) untuk ${targetName}. Menunggu persetujuan Superadmin.${cleanNote ? ` Catatan: ${cleanNote}` : ''}`,
          approverName,
          role,
          unitId: targetUnitId,
        },
        feedbackMessage: superadminSudahSetuju
          ? `Pengajuan ${leave.jenis} untuk ${targetName} telah disetujui Kepala Sekolah & Superadmin (Status: Disetujui Penuh).`
          : `Pengajuan ${leave.jenis} untuk ${targetName} disetujui Kepala Sekolah. Menunggu persetujuan Superadmin.`,
      }
    }

    const catatanSuper = cleanNote || 'Disetujui oleh Superadmin'
    const applicantRole = normalisasiRole(staff?.role || leave.role || '')
    const isKepsekApplicant = applicantRole === ROLE_KEPALA_SEKOLAH
    const kepsekSudahSetuju = leave.approvalKepsek?.status === 'Disetujui'

    // Pengajuan guru/pegawai wajib disetujui Kepala Sekolah DAN Superadmin.
    // Hanya pengajuan pribadi milik Kepala Sekolah yang tidak perlu persetujuan Kepsek lagi.
    const approvalKepsek = (kepsekSudahSetuju || !isKepsekApplicant)
      ? (leave.approvalKepsek || {
          status: 'Menunggu',
          approverName: null,
          approverRole: 'Kepala Sekolah',
          tanggal: null,
          catatan: null,
        })
      : {
          ...(leave.approvalKepsek || {}),
          status: 'Disetujui',
          approverName: leave.approvalKepsek?.approverName || targetName,
          approverRole: 'Kepala Sekolah',
          tanggal: leave.approvalKepsek?.tanggal || leave.createdAt || now,
          catatan: leave.approvalKepsek?.catatan || 'Pengajuan pribadi Kepala Sekolah (menunggu persetujuan Superadmin)',
        }

    const keduaPihakSetuju = approvalKepsek?.status === 'Disetujui'
    const nextStatus = keduaPihakSetuju ? 'Disetujui' : 'Menunggu Kepsek'
    const nextTahap = keduaPihakSetuju ? 3 : 1

    return {
      updateAction: {
        type: 'UPDATE_LEAVE_STATUS',
        id: leave.id,
        refId: leave.refId,
        status: nextStatus,
        tahapApproval: nextTahap,
        rejectedStage: null,
        approvalKepsek,
        approvalSuperadmin: {
          status: 'Disetujui',
          approverName,
          approverRole: 'Superadmin',
          tanggal: now,
          catatan: catatanSuper,
        },
      },
      logMeta: {
        actionLabel: keduaPihakSetuju ? 'Persetujuan Final' : 'Persetujuan Superadmin',
        target: `Cuti/Izin • ${targetName}`,
        desc: keduaPihakSetuju
          ? `Superadmin (${approverName}) menyetujui pengajuan ${leave.jenis} (${leave.durasi}) untuk ${targetName}. Status: Disetujui Penuh.${cleanNote ? ` Catatan: ${cleanNote}` : ''}`
          : `Superadmin (${approverName}) menyetujui pengajuan ${leave.jenis} (${leave.durasi}) untuk ${targetName}. Menunggu persetujuan Kepala Sekolah unit.${cleanNote ? ` Catatan: ${cleanNote}` : ''}`,
        approverName,
        role,
        unitId: targetUnitId,
      },
      feedbackMessage: keduaPihakSetuju
        ? `Pengajuan ${leave.jenis} untuk ${targetName} berhasil disetujui penuh (Status: Disetujui).`
        : `Persetujuan Superadmin dicatat. Pengajuan ${leave.jenis} untuk ${targetName} masih menunggu persetujuan Kepala Sekolah.`,
    }
  }

  const stage = isSuperadmin ? 'superadmin' : 'kepsek'
  const rejectNote = cleanNote || (isSuperadmin ? 'Ditolak oleh Superadmin' : 'Ditolak oleh Kepala Sekolah')
  return {
    updateAction: {
      type: 'UPDATE_LEAVE_STATUS',
      id: leave.id,
      refId: leave.refId,
      status: 'Ditolak',
      tahapApproval: 3,
      rejectedStage: stage,
      ...(isSuperadmin
        ? {
            approvalSuperadmin: {
              status: 'Ditolak',
              approverName,
              approverRole: 'Superadmin',
              tanggal: now,
              catatan: rejectNote,
            },
          }
        : {
            approvalKepsek: {
              status: 'Ditolak',
              approverName,
              approverRole: 'Kepala Sekolah',
              tanggal: now,
              catatan: rejectNote,
            },
          }),
    },
    logMeta: {
      actionLabel: 'Penolakan',
      target: `Cuti/Izin • ${targetName}`,
      desc: `${isSuperadmin ? 'Superadmin' : 'Kepala Sekolah'} (${approverName}) menolak pengajuan ${leave.jenis} (${leave.durasi}) untuk ${targetName}. Alasan: ${rejectNote}`,
      approverName,
      role,
      unitId: targetUnitId,
    },
    feedbackMessage: `Pengajuan ${leave.jenis} untuk ${targetName} telah ditolak.`,
  }
}

export function selectActionablePendingLeavesCount(state) {
  if (!state) return 0
  const role = selectCurrentUserRole(state)
  if (role !== ROLE_SUPERADMIN && role !== ROLE_KEPALA_SEKOLAH) return 0
  return selectLeavesEnriched(state).filter((l) => canRoleActOnLeave(state, l)).length
}

// ===== Kartu ID Pegawai =====
// Tabel employee_card hanya boleh berisi baris untuk pegawai yang ada di
// source data. Fungsi ini menjaga kedua sisi tetap sinkron pada setiap
// tambah/ubah/hapus pegawai, tanpa menyalin field identitas ke tabel kartu.

function syncEmployeeCardsFromStaff(cards, staff, mode) {
  const list = cards || []
  if (!staff) return list
  if (mode === 'delete') return list.filter((c) => c.employee_id !== staff.id)

  const existing = list.find((c) => c.employee_id === staff.id)
  if (!existing) return [...list, buildEmployeeCard(staff)]

  // Hanya QR + barcode yang ikut berubah dari sisi pegawai (keduanya memuat
  // NIY). Masa berlaku dan riwayat cetak milik kartu, jadi tidak disentuh.
  const qr = cardQrValue(staff)
  const barcode = cardBarcodeValue(staff)
  if (existing.qr_code === qr && existing.barcode === barcode) return list
  return list.map((c) => (c.employee_id === staff.id ? { ...c, qr_code: qr, barcode } : c))
}

export function selectEmployeeCard(state, employeeId) {
  return (state.employeeCards || []).find((c) => c.employee_id === employeeId) || null
}

export function selectEmployeeCards(state) {
  return state.employeeCards || []
}

/**
 * Data siap cetak: satu baris per pegawai, digabung dengan baris employee_card
 * milik-nya. Identitas/jabatan/unit/foto diambil dari data pegawai terkini,
 * sedangkan masa berlaku & riwayat cetak diambil dari tabel kartu.
 */
export function selectCardRows(state, staffList) {
  const cards = new Map((state.employeeCards || []).map((c) => [c.employee_id, c]))
  return (staffList || []).map((staff) => {
    const card = cards.get(staff.id) || buildEmployeeCard(staff)
    return {
      staff,
      card,
      // QR & barcode dihitung ulang dari NIY terkini supaya kartu lama tetap
      // konsisten dengan data pegawai yang baru saja diedit.
      qr: cardQrValue(staff),
      barcode: cardBarcodeValue(staff),
      unit: selectUnitName(state, staff.unitId),
      unitKode: selectUnitById(state, staff.unitId)?.kode || '-',
      initials: initialsOf(staff.name),
      statusGroup: statusKepegawaianGroup(staff.statusPegawai),
    }
  })
}

/** Nilai status kepegawaian yang benar-benar ada pada data saat ini. */
export function selectStatusKepegawaianOptions(state) {
  const values = new Set(
    selectScopedStaff(state)
      .map((s) => String(s.statusPegawai || '').trim())
      .filter(Boolean),
  )
  return Array.from(values).sort((a, b) => a.localeCompare(b, 'id'))
}

/**
 * Satu-satunya sumber filtering halaman Cetak Kartu ID: pembatasan unit
 * (Superadmin = semua unit, role lain = unitnya sendiri) lalu pencarian
 * nama/NIY/jabatan dan filter status kepegawaian + status aktif.
 */
export function selectFilteredCardStaff(state, {
  unitId = ALL_UNITS,
  searchTerm = '',
  statusPegawai = 'all',
  status = 'all',
} = {}) {
  const q = String(searchTerm || '').trim().toLowerCase()
  const effUnit = resolveUnitFilter(state, unitId)
  return selectScopedStaff(state).filter((s) => {
    if (effUnit && s.unitId !== effUnit) return false
    if (status && status !== 'all' && s.status !== status) return false
    if (statusPegawai && statusPegawai !== 'all') {
      if (statusKepegawaianGroup(s.statusPegawai) !== statusPegawai) return false
    }
    if (!q) return true
    const unit = selectUnitById(state, s.unitId)
    return (
      String(s.name || '').toLowerCase().includes(q) ||
      String(s.gelar || '').toLowerCase().includes(q) ||
      String(s.niy || '').toLowerCase().includes(q) ||
      String(s.role || '').toLowerCase().includes(q) ||
      String(unit ? unit.nama : '').toLowerCase().includes(q)
    )
  })
}

export function selectCardSummary(state, staffList) {
  const list = staffList || []
  const cards = new Map((state.employeeCards || []).map((c) => [c.employee_id, c]))
  let belumPernahDicetak = 0
  let kadaluwarsa = 0
  const today = todayISO()
  for (const staff of list) {
    const card = cards.get(staff.id)
    if (!card || !card.last_printed_at) belumPernahDicetak++
    if (card?.expired_date && card.expired_date < today) kadaluwarsa++
  }
  return {
    total: list.length,
    aktif: list.filter((s) => s.status === 'Aktif').length,
    nonaktif: list.filter((s) => s.status !== 'Aktif').length,
    belumPernahDicetak,
    kadaluwarsa,
  }
}

/**
 * Tandai kartu sebagai tercetak. Sengaja memakai satu helper supaya halaman
 * cukup memanggil markCardsPrinted() tanpa harus tahu bentuk payload-nya.
 */
export function markCardsPrinted(dispatch, employeeIds) {
  if (!employeeIds || employeeIds.length === 0) return
  dispatch({
    type: 'MARK_CARDS_PRINTED',
    payload: { employeeIds, at: new Date().toISOString() },
  })
}

/** Perbarui masa berlaku kartu terpilih (tanggal terbit + masa berlaku). */
export function setCardsValidity(dispatch, employeeIds, { validityYears, issuedDate } = {}) {
  if (!employeeIds || employeeIds.length === 0) return
  const issued = issuedDate || todayISO()
  dispatch({
    type: 'SET_CARD_VALIDITY',
    payload: {
      employeeIds,
      issuedDate: issued,
      expiredDate: addYears(issued, validityYears || DEFAULT_VALIDITY_YEARS),
    },
  })
}

export function selectAttendance(state) {
  const scoped = selectScopedStaff(state)
  if (selectIsAllUnits(state)) return state.attendance || buildAttendance(scoped)
  return buildAttendance(scoped)
}

export function selectAttendanceByUnit(state, unitId) {
  const effUnit = resolveUnitFilter(state, unitId)
  const attendance = selectAttendance(state)
  if (!effUnit) return attendance
  return attendance.filter((a) => a.unitId === effUnit)
}

export function selectAttendanceSummary(state) {
  const attendance = selectAttendance(state)
  const hadir = attendance.filter((a) => a.status === 'Tepat Waktu').length
  const terlambat = attendance.filter((a) => a.status === 'Terlambat').length
  const belum = attendance.filter((a) => a.status === 'Belum Presensi').length
  const tidakAktif = attendance.filter((a) => a.status === 'Tidak Aktif').length
  return { hadir, terlambat, belum, tidakAktif }
}

export function selectFilterTabCounts(state, tanggal = new Date()) {
  const hadir = selectHadirHariIni(state)
  const tepat = hadir.filter((s) => calculateAttendanceStatus(tanggal, s.masuk, { unitId: s.unitId, settings: state.settings }).lateMinutes === 0).length
  const face = hadir.filter((s) => s.method === 'Face Recognition').length
  const qr = hadir.filter((s) => s.method === 'QR Code').length
  return { semua: hadir.length, tepat, terlambat: selectJumlahTerlambat(state, tanggal), face, qr }
}

// Baris tabel rekap. Kolom "Jam Kerja" menggantikan kolom shift/jam operasional:
// nilainya diambil dari jam kerja global hari ini, dan status keterlambatan
// dihitung calculateAttendanceStatus() — bukan dari field terpisah.
export function selectRekapTableData(state, unitId = null, period = 'Bulanan', tanggal = new Date()) {
  let staff = selectActiveStaff(state)
  const effUnit = resolveUnitFilter(state, unitId)
  if (effUnit) {
    staff = staff.filter((s) => s.unitId === effUnit)
  }
  const rules = jamKerjaRules(tanggal)
  return staff.map((s) => {
    const unit = state.units.find((u) => u.id === s.unitId)
    const isHadir = Boolean(s.masuk)
    const status = calculateAttendanceStatus(tanggal, s.masuk, { unitId: s.unitId, settings: state.settings })
    let stMasuk = 'Alpha'
    let stMasukType = 'alpha'
    let stPulang = 'Alpha'
    let stPulangType = 'alpha'
    let ket = 'Tanpa surat pemberitahuan'
    if (isHadir) {
      stMasuk = status.terlambat ? `${STATUS_TERLAMBAT} ${status.lateMinutes} menit` : STATUS_TEPAT_WAKTU
      stMasukType = status.terlambat ? 'late' : 'good'
      stPulang = s.pulang ? calculateCheckoutStatus(tanggal, s.pulang).label : 'Belum absen'
      stPulangType = 'good'
      ket = status.terlambat ? `Terlambat ${status.lateMinutes} menit (${s.method || 'Presensi'})` : (s.method || 'Hadir tepat waktu')
    } else if (s.status === 'Nonaktif') {
      stMasuk = 'Nonaktif'
      stMasukType = 'leave'
      stPulang = 'Nonaktif'
      stPulangType = 'leave'
      ket = 'Pegawai nonaktif'
    }
    const unitName = unit ? unit.nama : '-'
    const roleLabel = s.role
    return {
      id: s.id,
      initials: initialsOf(s.name),
      name: s.name,
      role: roleLabel,
      niy: s.niy,
      unit: unitName,
      hari: rules.hari,
      jamKerja: rules.jamKerja,
      jamMasuk: rules.jamMasuk,
      jamPulang: rules.jamPulang,
      masuk: isHadir ? `${s.masuk} WIB` : '-',
      pulang: isHadir ? (s.pulang ? `${s.pulang} WIB` : '-') : '-',
      lateMinutes: status.lateMinutes,
      stMasuk,
      stMasukType,
      stPulang,
      stPulangType,
      ket,
    }
  })
}

export function selectRekapReportData(state, unitId = null, period = 'Bulanan', tanggal = new Date(), periodeOpsi = {}) {
  let staff = selectActiveStaff(state)
  const effUnit = resolveUnitFilter(state, unitId)
  if (effUnit) {
    staff = staff.filter((s) => s.unitId === effUnit)
  }

  let attendance = buildAttendance(staff, tanggal)
  if (effUnit) {
    attendance = attendance.filter((a) => a.unitId === effUnit)
  }

  const periodeInfo = getPeriodeInfo({ jenis: period, tanggal, ...periodeOpsi })
  const startIso = periodeInfo.start ? tanggalISO(periodeInfo.start) : null
  const endIso = periodeInfo.end ? tanggalISO(periodeInfo.end) : null
  const history = state.attendanceHistory || []

  let daysInPeriod = 15
  switch (period) {
    case 'Harian': daysInPeriod = 1; break
    case 'Mingguan': daysInPeriod = 6; break
    case 'Bulanan': daysInPeriod = 22; break
    case 'Tahunan': daysInPeriod = 240; break
  }

  const leaves = selectScopedLeaves(state)
  const rules = jamKerjaRules(tanggal)

  return staff.map((s, idx) => {
    const unit = state.units.find((u) => u.id === s.unitId)
    const staffHistory = history.filter((h) => {
      if (h.staffId !== s.id) return false
      if (!startIso || !endIso) return true
      return h.date >= startIso && h.date <= endIso
    })
    const staffAttendance = attendance.filter((a) => a.staffId === s.id)

    let hadir = 0
    let tepatWaktu = 0
    let terlambat = 0
    let totalLateMinutes = 0

    if (period === 'Harian') {
      const targetRow = staffHistory[0] || staffAttendance.find((a) => a.masuk) || null
      if (targetRow && targetRow.masuk) {
        const res = calculateAttendanceStatus(targetRow.date || tanggal, targetRow.masuk, { unitId: s.unitId, settings: state.settings })
        hadir = 1
        tepatWaktu = res.lateMinutes === 0 ? 1 : 0
        terlambat = res.lateMinutes > 0 ? 1 : 0
        totalLateMinutes = res.lateMinutes
      }
    } else if (staffHistory.length > 0) {
      staffHistory.forEach((h) => {
        if (!h.masuk) return
        hadir += 1
        const res = calculateAttendanceStatus(h.date || tanggal, h.masuk, { unitId: s.unitId, settings: state.settings })
        if (res.lateMinutes > 0) {
          terlambat += 1
          totalLateMinutes += res.lateMinutes
        } else {
          tepatWaktu += 1
        }
      })
    } else {
      hadir = staffAttendance.filter((a) => a.masuk).length
      tepatWaktu = staffAttendance.filter((a) => a.masuk && a.lateMinutes === 0).length
      terlambat = staffAttendance.filter((a) => a.masuk && a.lateMinutes > 0).length
      totalLateMinutes = staffAttendance.reduce((sum, a) => sum + (a.lateMinutes || 0), 0)
    }

    const staffLeaves = leaves.filter((l) =>
      l.staffId === s.id &&
      (isLeaveApproved(l.status) || isLeavePending(l.status)) &&
      (!startIso || !endIso || !l.mulai || ((l.selesai || l.mulai) >= startIso && l.mulai <= endIso))
    )
    const izinSakit = staffLeaves.reduce((sum, l) => sum + (Number(l.durasiHari || l.durasi_hari) || 1), 0)
    // Untuk periode bulanan/mingguan/tahunan dengan riwayat demo (mis. 01-10 Des = 9 hari kerja),
    // hitung alpha relatif terhadap jumlah hari efektif yang tercatat pada periode tersebut
    const effectiveBasisDays = period !== 'Harian' && staffHistory.length > 0
      ? Math.max(hadir + izinSakit, Math.min(daysInPeriod, 9))
      : daysInPeriod
    const alpha = Math.max(0, effectiveBasisDays - hadir - izinSakit)
    const persentaseKehadiran = effectiveBasisDays > 0 ? ((hadir / effectiveBasisDays) * 100).toFixed(1) : '0.0'

    let status = 'Baik'
    let statusType = 'good'
    if (persentaseKehadiran < 75) {
      status = 'Perlu Perhatian'
      statusType = 'error'
    } else if (persentaseKehadiran < 90 || terlambat > 5) {
      status = 'Kurang Baik'
      statusType = 'late'
    }

    return {
      no: idx + 1,
      id: s.id,
      initials: initialsOf(s.name),
      name: s.name,
      niy: s.niy,
      unit: unit?.nama || '-',
      periode: periodeInfo.ringkas,
      totalHariKerja: effectiveBasisDays,
      // Jam Kerja menggantikan kolom shift: hari + rentang jam kerja global.
      hari: rules.hari,
      jamKerja: rules.jamKerja,
      jamMasuk: rules.jamMasuk,
      jamPulang: rules.jamPulang,
      hadir,
      tepatWaktu,
      terlambat,
      totalLateMinutes,
      izinSakit,
      alpha,
      persentaseKehadiran: parseFloat(persentaseKehadiran),
      status,
      statusType,
    }
  })
}

export function selectRekapSummary(state, unitId = null, period = 'Bulanan', tanggal = new Date()) {
  let staff = selectActiveStaff(state)
  const effUnit = resolveUnitFilter(state, unitId)
  if (effUnit) {
    staff = staff.filter((s) => s.unitId === effUnit)
  }
  const totalPegawai = staff.length
  const hadir = staff.filter((s) => s.masuk).length
  // Angka Tepat Waktu / Terlambat di ringkasan dashboard memakai fungsi status
  // yang sama dengan rekap dan laporan PDF.
  const statusHariIni = staff.map((s) => calculateAttendanceStatus(tanggal, s.masuk, { unitId: s.unitId, settings: state.settings }))
  const tepatWaktu = staff.filter((s, i) => s.masuk && statusHariIni[i].lateMinutes === 0).length
  const terlambat = staff.filter((s, i) => s.masuk && statusHariIni[i].lateMinutes > 0).length
  const totalLateMinutes = statusHariIni.reduce((sum, s) => sum + s.lateMinutes, 0)
  const rules = jamKerjaRules(tanggal)
  const leaves = selectScopedLeaves(state)
  const izinSakit = leaves.filter((l) =>
    (isLeaveApproved(l.status) || isLeavePending(l.status)) &&
    staff.some((s) => s.id === l.staffId)
  ).length
  const alpha = staff.filter((s) => !s.masuk && !leaves.some((l) =>
    (isLeaveApproved(l.status) || isLeavePending(l.status)) && l.staffId === s.id
  )).length
  const persentaseKehadiran = totalPegawai > 0 ? ((hadir / totalPegawai) * 100).toFixed(1) : '0.0'
  return {
    totalPegawai,
    hadir,
    tepatWaktu,
    terlambat,
    totalLateMinutes,
    hari: rules.hari,
    jamKerja: rules.jamKerja,
    jamMasuk: rules.jamMasuk,
    jamPulang: rules.jamPulang,
    izinSakit,
    alpha,
    persentaseKehadiran,
  }
}

export function selectRekapChartData(state, unitId = null, period = 'Bulanan') {
  let trendData = []
  let daysInPeriod = 15
  
  switch (period) {
    case 'Harian':
      trendData = state.weeklyTrend?.slice(0, 1) || []
      daysInPeriod = 1
      break
    case 'Mingguan':
      trendData = state.weeklyTrend || []
      daysInPeriod = 6
      break
    case 'Bulanan':
      trendData = state.trend30 || []
      daysInPeriod = 30
      break
    case 'Tahunan':
      trendData = state.trend30 || []
      daysInPeriod = 365
      break
    default:
      trendData = state.trend30 || []
      daysInPeriod = 30
  }

  let staff = selectActiveStaff(state)
  const effUnit = resolveUnitFilter(state, unitId)
  if (effUnit) {
    staff = staff.filter((s) => s.unitId === effUnit)
  }
  let attendance = state.attendance || buildAttendance(staff)
  if (effUnit) {
    attendance = attendance.filter((a) => a.unitId === effUnit)
  }
  const leaves = selectScopedLeaves(state)
  const approvedLeaves = leaves.filter((l) => isLeaveApproved(l.status) && staff.some((s) => s.id === l.staffId)).length
  const pendingLeaves = leaves.filter((l) => isLeavePending(l.status) && staff.some((s) => s.id === l.staffId)).length
  const alphaCount = attendance.filter((a) => a.alpha && !a.masuk).length

  const chartData = Array.from({ length: Math.min(daysInPeriod, trendData.length || daysInPeriod) }, (_, i) => {
    const dayNum = i + 1
    const isWeekend = dayNum % 7 === 6 || dayNum % 7 === 0
    const trendIdx = i % (trendData.length || 1)
    const trendDay = trendData[trendIdx] || { hadir: 0, terlambat: 0 }
    const izin = Math.round((approvedLeaves + pendingLeaves) / Math.max(daysInPeriod, 1))
    const alpha = Math.round(alphaCount / Math.max(daysInPeriod, 1))
    return {
      day: String(dayNum).padStart(2, '0'),
      hadir: trendDay.hadir,
      terlambat: trendDay.terlambat,
      izin: Math.max(0, izin),
      alpha: Math.max(0, alpha),
      weekend: isWeekend,
      current: dayNum === new Date().getDate(),
    }
  })
  return chartData
}

export function selectRekapKepatuhanChart(state, unitId = null, period = 'Bulanan') {
  let staff = selectActiveStaff(state)
  const effUnit = resolveUnitFilter(state, unitId)
  if (effUnit) {
    staff = staff.filter((s) => s.unitId === effUnit)
  }
  let attendance = state.attendance || buildAttendance(staff)
  if (effUnit) {
    attendance = attendance.filter((a) => a.unitId === effUnit)
  }
  const hadirTepat = attendance.filter((a) => a.status === 'Tepat Waktu').length
  const terlambat = attendance.filter((a) => a.status === 'Terlambat').length
  const total = hadirTepat + terlambat
  const kepatuhan = total > 0 ? ((hadirTepat / total) * 100).toFixed(1) : '0.0'
  return { kepatuhan, hadirTepat, terlambat, total }
}

export function selectRankingData(state) {
  const active = selectActiveStaff(state)
  const history = state.attendanceHistory || []
  
  // Build staff attendance stats from history
  const staffStats = new Map()
  
  active.forEach(staff => {
    staffStats.set(staff.id, {
      id: staff.id,
      name: staff.name,
      niy: staff.niy,
      role: staff.role,
      unitId: staff.unitId,
      unit: state.units.find(u => u.id === staff.unitId)?.nama || '-',
      initials: initialsOf(staff.name),
      totalDays: 0,
      hadirCount: 0,
      tepatWaktuCount: 0,
      terlambatCount: 0,
      totalLateMinutes: 0,
      lateMinutesList: [],
    })
  })
  
  // Aggregate from history
  history.forEach(record => {
    const stats = staffStats.get(record.staffId)
    if (!stats) return
    
    stats.totalDays++
    if (record.masuk) {
      stats.hadirCount++
      // Keterlambatan dihitung ulang dari tanggal baris tersebut, mengikuti jam
      // kerja hari itu (Sabtu 07:30, hari kerja lain 07:10).
      const menit = calculateAttendanceStatus(record.date, record.masuk).lateMinutes
      if (menit > 0) {
        stats.terlambatCount++
        stats.totalLateMinutes += menit
        stats.lateMinutesList.push(menit)
      } else {
        stats.tepatWaktuCount++
      }
    }
  })
  
  // Calculate derived stats
  const staffWithStats = Array.from(staffStats.values()).map(s => ({
    ...s,
    persentaseKehadiran: s.totalDays > 0 ? ((s.hadirCount / s.totalDays) * 100).toFixed(1) : '0.0',
    rataRataTerlambat: s.terlambatCount > 0 ? (s.totalLateMinutes / s.terlambatCount).toFixed(1) : '0.0',
  }))
  
  // Top 10 Paling Tepat Waktu
  // Urutkan: jumlah hadir tepat waktu (desc), persentase kehadiran (desc), jumlah keterlambatan (asc)
  const topOnTime = [...staffWithStats]
    .filter(s => s.hadirCount > 0)
    .sort((a, b) => {
      if (b.tepatWaktuCount !== a.tepatWaktuCount) return b.tepatWaktuCount - a.tepatWaktuCount
      if (parseFloat(b.persentaseKehadiran) !== parseFloat(a.persentaseKehadiran)) 
        return parseFloat(b.persentaseKehadiran) - parseFloat(a.persentaseKehadiran)
      return a.terlambatCount - b.terlambatCount
    })
    .slice(0, 10)
    .map((s, idx) => ({
      rank: idx + 1,
      initials: s.initials,
      name: s.name,
      niy: s.niy,
      unit: s.unit,
      role: s.role,
      persentaseKehadiran: s.persentaseKehadiran,
      tepatWaktuCount: s.tepatWaktuCount,
      terlambatCount: s.terlambatCount,
      late: `${s.terlambatCount}x Terlambat`,
      stat: `${s.persentaseKehadiran}% Kehadiran`,
      statSub: `${s.tepatWaktuCount}/${s.hadirCount} Tepat Waktu`,
      badgeColor: 'bg-secondary-fixed',
      badgeText: 'text-on-secondary-fixed',
    }))
  
  // Top 10 Paling Sering Terlambat
  // Urutkan: jumlah keterlambatan tertinggi (desc), total menit keterlambatan (desc)
  const topLate = [...staffWithStats]
    .filter(s => s.terlambatCount > 0)
    .sort((a, b) => {
      if (b.terlambatCount !== a.terlambatCount) return b.terlambatCount - a.terlambatCount
      return b.totalLateMinutes - a.totalLateMinutes
    })
    .slice(0, 10)
    .map((s, idx) => ({
      rank: idx + 1,
      initials: s.initials,
      name: s.name,
      niy: s.niy,
      unit: s.unit,
      role: s.role,
      persentaseKehadiran: s.persentaseKehadiran,
      terlambatCount: s.terlambatCount,
      totalLateMinutes: s.totalLateMinutes,
      rataRataTerlambat: s.rataRataTerlambat,
      count: `${s.terlambatCount} kali terlambat`,
      avg: `Rata-rata ${s.rataRataTerlambat} menit`,
      totalMin: `${s.totalLateMinutes} menit`,
      badge: idx === 0 ? 'Teguran' : 'Detail',
      badgeBg: idx === 0 ? 'bg-error-container' : 'bg-surface-container-low',
      badgeText: idx === 0 ? 'text-error' : 'text-on-surface-variant',
    }))
  
  // Insentif Disiplin (top 7 paling tepat waktu)
  const insentif = [...staffWithStats]
    .filter(s => s.hadirCount > 0)
    .sort((a, b) => {
      if (b.tepatWaktuCount !== a.tepatWaktuCount) return b.tepatWaktuCount - a.tepatWaktuCount
      if (parseFloat(b.persentaseKehadiran) !== parseFloat(a.persentaseKehadiran)) 
        return parseFloat(b.persentaseKehadiran) - parseFloat(a.persentaseKehadiran)
      return a.terlambatCount - b.terlambatCount
    })
    .slice(0, 7)
    .map(s => ({
      initials: s.initials,
      name: s.name,
      unit: s.unit,
      desc: `${s.terlambatCount}x Terlambat • ${s.persentaseKehadiran}% Kehadiran`,
    }))
  
  // Toleransi per unit (hanya unit yang terlihat pada scope aktif)
  const unitLateAvg = selectVisibleUnits(state).map(u => {
    const staffInUnit = staffWithStats.filter(s => s.unitId === u.id)
    const totalLate = staffInUnit.reduce((sum, s) => sum + s.terlambatCount, 0)
    const totalStaff = staffInUnit.length
    const avgLateCount = totalStaff > 0 ? (totalLate / totalStaff).toFixed(1) : '0.0'
    const avgLateMinutes = staffInUnit.length > 0 
      ? (staffInUnit.reduce((sum, s) => sum + s.totalLateMinutes, 0) / staffInUnit.length).toFixed(1)
      : '0.0'
    const pct = parseFloat(avgLateCount) > 5 ? 75 : Math.min(98, 85 + Math.round(parseFloat(avgLateCount) * 2))
    return {
      unit: u.nama,
      avg: `${avgLateMinutes} Mnt`,
      pct,
    }
  })
  
  // Pembinaan (staff dengan terlambat >= 5 kali)
  const pembinaan = staffWithStats
    .filter(s => s.terlambatCount >= 5)
    .sort((a, b) => b.terlambatCount - a.terlambatCount)
    .slice(0, 2)
    .map(s => ({
      initials: s.initials,
      name: s.name,
      unit: s.unit,
      action: 'Surat Pembinaan',
      icon: 'assignment',
    }))
  
  const hasAttendanceData = history.length > 0
  const totalStaffWithAttendance = staffWithStats.filter(s => s.totalDays > 0).length

  return { topOnTime, topLate, insentif, toleransi: unitLateAvg, pembinaan, hasAttendanceData, totalStaffWithAttendance }
}

export function selectRankingDataFiltered(state, { period = 'Bulanan', unitId = ALL_UNITS, dateRange = null } = {}) {
  const active = selectActiveStaff(state)
  const effUnit = resolveUnitFilter(state, unitId)
  const history = state.attendanceHistory || []
  
  // Filter history by period and date range
  let filteredHistory = history
  
  if (dateRange) {
    const { start, end } = dateRange
    filteredHistory = history.filter(record => record.date >= start && record.date <= end)
  } else if (period !== 'Semua') {
    // Calculate date range based on period
    const today = new Date()
    let startDate = new Date()
    
    switch (period) {
      case 'Harian':
        startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate())
        break
      case 'Mingguan':
        const dayOfWeek = today.getDay()
        startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dayOfWeek)
        break
      case 'Bulanan':
        startDate = new Date(today.getFullYear(), today.getMonth(), 1)
        break
      case 'Tahunan':
        startDate = new Date(today.getFullYear(), 0, 1)
        break
    }
    
    const startStr = startDate.toISOString().split('T')[0]
    const endStr = today.toISOString().split('T')[0]
    filteredHistory = history.filter(record => record.date >= startStr && record.date <= endStr)
  }
  
  // Filter by unit
  let targetStaffIds = active.map(s => s.id)
  if (effUnit) {
    targetStaffIds = active.filter(s => s.unitId === effUnit).map(s => s.id)
  }
  
  // Build staff attendance stats from filtered history
  const staffStats = new Map()
  
  active.forEach(staff => {
    if (!targetStaffIds.includes(staff.id)) return
    staffStats.set(staff.id, {
      id: staff.id,
      name: staff.name,
      niy: staff.niy,
      role: staff.role,
      unitId: staff.unitId,
      unit: state.units.find(u => u.id === staff.unitId)?.nama || '-',
      initials: initialsOf(staff.name),
      totalDays: 0,
      hadirCount: 0,
      tepatWaktuCount: 0,
      terlambatCount: 0,
      totalLateMinutes: 0,
      lateMinutesList: [],
    })
  })
  
  // Aggregate from filtered history
  filteredHistory.forEach(record => {
    const stats = staffStats.get(record.staffId)
    if (!stats) return
    
    stats.totalDays++
    if (record.masuk) {
      stats.hadirCount++
      // Keterlambatan dihitung ulang dari tanggal baris tersebut, mengikuti jam
      // kerja hari itu (Sabtu 07:30, hari kerja lain 07:10).
      const menit = calculateAttendanceStatus(record.date, record.masuk).lateMinutes
      if (menit > 0) {
        stats.terlambatCount++
        stats.totalLateMinutes += menit
        stats.lateMinutesList.push(menit)
      } else {
        stats.tepatWaktuCount++
      }
    }
  })
  
  // Calculate derived stats
  const staffWithStats = Array.from(staffStats.values()).map(s => ({
    ...s,
    persentaseKehadiran: s.totalDays > 0 ? ((s.hadirCount / s.totalDays) * 100).toFixed(1) : '0.0',
    rataRataTerlambat: s.terlambatCount > 0 ? (s.totalLateMinutes / s.terlambatCount).toFixed(1) : '0.0',
  }))
  
  // Top 10 Paling Tepat Waktu
  const topOnTime = [...staffWithStats]
    .filter(s => s.hadirCount > 0)
    .sort((a, b) => {
      if (b.tepatWaktuCount !== a.tepatWaktuCount) return b.tepatWaktuCount - a.tepatWaktuCount
      if (parseFloat(b.persentaseKehadiran) !== parseFloat(a.persentaseKehadiran)) 
        return parseFloat(b.persentaseKehadiran) - parseFloat(a.persentaseKehadiran)
      return a.terlambatCount - b.terlambatCount
    })
    .slice(0, 10)
    .map((s, idx) => ({
      rank: idx + 1,
      initials: s.initials,
      name: s.name,
      niy: s.niy,
      unit: s.unit,
      role: s.role,
      persentaseKehadiran: s.persentaseKehadiran,
      tepatWaktuCount: s.tepatWaktuCount,
      terlambatCount: s.terlambatCount,
      late: `${s.terlambatCount}x Terlambat`,
      stat: `${s.persentaseKehadiran}% Kehadiran`,
      statSub: `${s.tepatWaktuCount}/${s.hadirCount} Tepat Waktu`,
      badgeColor: 'bg-secondary-fixed',
      badgeText: 'text-on-secondary-fixed',
    }))
  
  // Top 10 Paling Sering Terlambat
  const topLate = [...staffWithStats]
    .filter(s => s.terlambatCount > 0)
    .sort((a, b) => {
      if (b.terlambatCount !== a.terlambatCount) return b.terlambatCount - a.terlambatCount
      return b.totalLateMinutes - a.totalLateMinutes
    })
    .slice(0, 10)
    .map((s, idx) => ({
      rank: idx + 1,
      initials: s.initials,
      name: s.name,
      niy: s.niy,
      unit: s.unit,
      role: s.role,
      persentaseKehadiran: s.persentaseKehadiran,
      terlambatCount: s.terlambatCount,
      totalLateMinutes: s.totalLateMinutes,
      rataRataTerlambat: s.rataRataTerlambat,
      count: `${s.terlambatCount} kali terlambat`,
      avg: `Rata-rata ${s.rataRataTerlambat} menit`,
      totalMin: `${s.totalLateMinutes} menit`,
      badge: idx === 0 ? 'Teguran' : 'Detail',
      badgeBg: idx === 0 ? 'bg-error-container' : 'bg-surface-container-low',
      badgeText: idx === 0 ? 'text-error' : 'text-on-surface-variant',
    }))
  
  // Insentif Disiplin
  const insentif = [...staffWithStats]
    .filter(s => s.hadirCount > 0)
    .sort((a, b) => {
      if (b.tepatWaktuCount !== a.tepatWaktuCount) return b.tepatWaktuCount - a.tepatWaktuCount
      if (parseFloat(b.persentaseKehadiran) !== parseFloat(a.persentaseKehadiran)) 
        return parseFloat(b.persentaseKehadiran) - parseFloat(a.persentaseKehadiran)
      return a.terlambatCount - b.terlambatCount
    })
    .slice(0, 7)
    .map(s => ({
      initials: s.initials,
      name: s.name,
      unit: s.unit,
      desc: `${s.terlambatCount}x Terlambat • ${s.persentaseKehadiran}% Kehadiran`,
    }))
  
  // Toleransi per unit (hanya unit yang sedang terlihat)
  const unitLateAvg = selectVisibleUnits(state).map(u => {
    if (effUnit && u.id !== effUnit) return null
    const staffInUnit = staffWithStats.filter(s => s.unitId === u.id)
    const totalLate = staffInUnit.reduce((sum, s) => sum + s.terlambatCount, 0)
    const totalStaff = staffInUnit.length
    const avgLateCount = totalStaff > 0 ? (totalLate / totalStaff).toFixed(1) : '0.0'
    const avgLateMinutes = staffInUnit.length > 0 
      ? (staffInUnit.reduce((sum, s) => sum + s.totalLateMinutes, 0) / staffInUnit.length).toFixed(1)
      : '0.0'
    const pct = parseFloat(avgLateCount) > 5 ? 75 : Math.min(98, 85 + Math.round(parseFloat(avgLateCount) * 2))
    return {
      unit: u.nama,
      avg: `${avgLateMinutes} Mnt`,
      pct,
    }
  }).filter(Boolean)
  
  // Pembinaan
  const pembinaan = staffWithStats
    .filter(s => s.terlambatCount >= 5)
    .sort((a, b) => b.terlambatCount - a.terlambatCount)
    .slice(0, 2)
    .map(s => ({
      initials: s.initials,
      name: s.name,
      unit: s.unit,
      action: 'Surat Pembinaan',
      icon: 'assignment',
    }))
  
  // Check if there's any attendance data in the filtered range
  const hasAttendanceData = filteredHistory.length > 0
  const totalStaffWithAttendance = staffWithStats.filter(s => s.totalDays > 0).length
  const totalFilteredStaff = targetStaffIds.length
  
  return { topOnTime, topLate, insentif, toleransi: unitLateAvg, pembinaan, hasAttendanceData, totalStaffWithAttendance, totalFilteredStaff }
}

export function selectMonitoringActivity(state, tanggal = new Date()) {
  return selectRecentActivity(state).map((s, idx) => {
    const unit = state.units.find((u) => u.id === s.unitId)
    const unitColor = unit?.id === 'sd' ? 'bg-blue-100 text-secondary dark:bg-blue-500/15 dark:text-blue-300'
      : unit?.id === 'smp' ? 'bg-slate-100 text-slate-800 dark:bg-slate-500/20 dark:text-slate-200'
        : unit?.id === 'sma' ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300'
          : unit?.id === 'tk' ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300'
            : 'bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300'

    // Keterlambatan dihitung dari jam kerja global hari ini (07:10, atau 07:30
    // untuk Sabtu) — bukan dari jam operasional unit seperti dulu.
    const presensi = calculateAttendanceStatus(tanggal, s.masuk, { unitId: s.unitId, settings: state.settings })
    const lateMinutes = presensi.lateMinutes
    let status = presensi.status
    let statusColor = 'bg-surface-container text-on-surface-variant'
    if (s.masuk && presensi.hariKerja) {
      if (lateMinutes > 0) {
        status = `${STATUS_TERLAMBAT} (${lateMinutes} mnt)`
        statusColor = 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
      } else {
        status = idx === 0 ? 'Baru Masuk' : STATUS_TEPAT_WAKTU
        statusColor = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
      }
    }

    // Metode presensi
    let methodIcon = 'help_outline'
    let methodLabel = '-'
    if (s.method) {
      if (s.method.includes('Face')) {
        methodIcon = 'face'
        methodLabel = 'Face Recognition'
      } else if (s.method.includes('QR')) {
        methodIcon = 'qr_code_scanner'
        methodLabel = 'QR Code'
      } else if (s.method.includes('Mobile') || s.method.includes('GPS')) {
        methodIcon = 'gps_fixed'
        methodLabel = 'Mobile GPS'
      } else {
        methodIcon = 'help_outline'
        methodLabel = s.method
      }
    }

    // Geofence
    const isOutsideRadius = s.outsideRadius === true
    const rawDist = Number(s.distanceMeters ?? s.distance)
    const hasDist = Number.isFinite(rawDist) && rawDist >= 0
    const distLabel = hasDist ? ` (${Math.round(rawDist)}m)` : ''
    const geofenceLabel = isOutsideRadius
      ? `Di Luar Radius${distLabel}`
      : s.masuk
        ? `Dalam Radius${distLabel}`
        : 'Menunggu lokasi'
    const geofenceColor = isOutsideRadius ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
    const geofenceIcon = isOutsideRadius ? 'gps_off' : 'gps_fixed'

    return {
      id: s.id,
      initials: initialsOf(s.name),
      name: s.name,
      niy: s.niy,
      unit: unit ? unit.nama : '-',
      unitColor,
      // Jam kerja global hari ini, menggantikan informasi shift.
      hari: presensi.hari,
      jamKerja: presensi.jamKerja,
      jamMasuk: presensi.jamMasuk,
      jamPulang: presensi.jamPulang,
      status,
      statusColor,
      method: { icon: methodIcon, label: methodLabel },
      location: { icon: geofenceIcon, label: geofenceLabel, color: geofenceColor },
      time: s.masuk ? `${s.masuk} WIB` : '-',
      timeAgo: `${idx * 4 + 12} detik lalu`,
      highlight: idx === 0,
      rowBg: lateMinutes > 0 ? 'bg-amber-50/30 dark:bg-amber-500/5' : '',
      outsideRadius: isOutsideRadius,
      lateMinutes,
    }
  })
}

export { initialsOf, buildAttendance }

export function selectCurrentUser(state) {
  return state.currentUser
}

// ===== SCOPE UNIT =====
// Satu sumber kebenaran untuk "unit terpilih": state.selectedUnitId,
// yang selalu divalidasi terhadap role pengguna.

export function selectCurrentUserRole(state) {
  return normalisasiRole(state.currentUser?.role) || ROLE_GURU
}

// Role yang boleh mengganti kata sandinya sendiri dari menu pengguna.
// Superadmin sengaja tidak ada di sini: akun pusat dikelola lewat prosedur
// operasional, sehingga UI pengguna tidak menawarkan aksi tersebut sama sekali.
const ROLES_CAN_CHANGE_PASSWORD = [ROLE_ADMIN_UNIT, ROLE_GURU, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI]

export function selectCanChangeOwnPassword(state) {
  return ROLES_CAN_CHANGE_PASSWORD.includes(selectCurrentUserRole(state))
}

/**
 * Apakah gerbang ganti kata sandi harus dibuka.
 *
 * Dua sumber:
 *  - `currentUser.mustChangePassword` (akun ditandai wajib ganti), dan
 *  - `passwordChangeRequested` (pengguna sendiri menekan "Ganti Password").
 *
 * Role mobile (Guru/Pegawai) TIDAK lagi dipaksa: setelah login langsung masuk
 * aplikasi mobile. Form tetap bisa dibuka secara sadar lewat menu
 * "Ubah password" di Profil, sehingga tidak ada fitur yang hilang.
 * Akun Superadmin dikecualikan (lihat selectCanChangeOwnPassword) sehingga tidak
 * pernah ikut terkunci.
 */
export function selectMustChangePassword(state) {
  if (!selectIsAuthenticated(state)) return false
  if (!selectCanChangeOwnPassword(state)) return false
  const dipaksa = appModeOfRole(selectCurrentUserRole(state)) !== MODE_MOBILE
    && Boolean(state.currentUser?.mustChangePassword)
  return dipaksa || Boolean(state.passwordChangeRequested)
}

// Id pegawai yang melekat pada akun ini. Akun portal bisa terikat lewat NIY
// yang sama dengan data pegawai, jadi portofolio pribadi tetap bisa ditemukan.
export function selectSelfStaffId(state) {
  const user = state.currentUser
  if (!user) return null
  if (user.staffId != null) return user.staffId
  if (user.pegawaiId != null) return user.pegawaiId
  const key = normalizeIdentifier(user.niy || user.username || user.email)
  if (!key) return null
  const match = (state.staff || []).find((s) =>
    normalizeIdentifier(s.niy) === key ||
    normalizeIdentifier(s.email) === key,
  )
  return match ? match.id : null
}

// Cakupan data pribadi: Guru/Pegawai hanya boleh melihat data dan presensi
// miliknya sendiri. Akun Guru yang tidak punya baris pegawai tidak di-scope
// ke diri sendiri supaya tidak berakhir dengan halaman kosong.
export function selectIsSelfScope(state) {
  if (selectCurrentUserRole(state) !== ROLE_GURU) return false
  return selectSelfStaffId(state) != null
}

// Baris pegawai milik akun yang sedang masuk. Akun portal yang tidak terikat
// ke data pegawai (mis. Superadmin Pusat) menghasilkan null, dan halaman
// "Presensi Saya" menampilkannya sebagai empty state, bukan halaman kosong.
export function selectSelfStaff(state) {
  const staffId = selectSelfStaffId(state)
  let found = null
  if (staffId != null) {
    found = state.staff?.find((s) => s.id === staffId)
  }
  const user = state.currentUser
  if (!found && user) {
    const niyMatch = user.niy ? state.staff?.find((s) => normalizeIdentifier(s.niy) === normalizeIdentifier(user.niy)) : null
    if (niyMatch) found = niyMatch
  }

  if (found) {
    const hasPlaceholder = !found.name ||
      /^kepala\s+sekolah/i.test(found.name) ||
      /^admin\s+(sd|tk|smp|sma|unit)/i.test(found.name)
    if (hasPlaceholder) {
      const configuredName = state?.settings?.penandatangan?.kepalaSekolah?.[found.unitId]?.nama
      if (configuredName && configuredName.trim()) {
        return { ...found, name: configuredName.trim() }
      }
    }
    return found
  }

  if (user) {
    const configuredName = state?.settings?.penandatangan?.kepalaSekolah?.[user.unitId]?.nama
    const finalName = (configuredName && configuredName.trim()) ? configuredName.trim() : (user.name || 'Pengguna')

    // Fallback virtual staff untuk akun role pimpinan/admin agar modul mobile tetap tampil normal
    return {
      id: user.staffId ?? user.pegawaiId ?? user.id,
      niy: user.niy || user.username || '00000000',
      name: finalName,
      role: user.role || 'Staf',
      unitId: user.unitId || 'sd',
      status: user.status || 'Aktif',
      foto: user.foto || null,
      masuk: null,
      pulang: null,
      method: null,
      lateMinutes: 0,
      email: user.email || '',
    }
  }
  return null
}

// "07:15" -> 435 dan sebaliknya sudah didefinisikan di data/jamKerja.js
// (dialiaskan sebagai jamToMenit / menitKeJam pada bagian atas file ini).

import { getUnitEffectiveRadius } from '../data/presensiMobile.js'

// Helper tunggal penentu radius geofence unit (Single Source of Truth)
export { getUnitEffectiveRadius }

// Aturan presensi untuk satu tanggal: jam kerja global berdasarkan hari
// (Senin-Kamis 07:10-16:00, Jumat 07:10 tanpa batas pulang, Sabtu 07:30-13:00)
// ditambah radius geofence unit. Tidak ada lagi jam operasional/toleransi
// per unit maupun konsep shift: kartu mobile, monitoring, dan rekap semua
// membaca hasil fungsi yang sama, jadi tidak mungkin berbeda antar halaman.
export function selectPresensiRules(state, unitId, tanggal = getTrustedNowOrFallback()) {
  const presensi = state.settings?.presensi || {}
  const unit = selectUnitById(state, unitId)
  const radius = getUnitEffectiveRadius(unit, state.settings)
  const settingsWithHolidays = {
    ...(state.settings || {}),
    holidays: state.holidays || state.settings?.holidays || [],
  }
  const jamKerja = jamKerjaRules(tanggal, unitId, settingsWithHolidays)
  return {
    ...jamKerja,
    jamMasuk: jamKerja.jamMasuk,
    jamPulang: jamKerja.jamPulang,
    jamKerja: jamKerja.jamKerja,
    labelJamKerja: labelJamKerja(jamKerja),
    radius,
    zonaWaktu: state.settings?.zonaWaktu || 'WIB',
    lokasiAktif: presensi.lokasiAktif !== false,
  }
}

// Ringkasan "Presensi Hari Ini" untuk halaman milik sendiri. Status kehadiran
// dihitung oleh calculateAttendanceStatus() — fungsi yang sama dipakai monitoring,
// rekap, dashboard, dan laporan PDF.
export function selectSelfPresensi(state, tanggal = getTrustedNowOrFallback()) {
  const staff = selectSelfStaff(state)
  if (!staff) return null
  const unit = selectUnitById(state, staff.unitId)
  const rules = selectPresensiRules(state, staff.unitId, tanggal)
  const status = calculateAttendanceStatus(tanggal, staff.masuk || null, { jamPulang: staff.pulang || null, rules })
  const pulang = staff.pulang ? calculateCheckoutStatus(tanggal, staff.pulang) : null
  return {
    staff,
    unit,
    rules,
    // Tanggal & hari kerja yang dipakai status di atas — halaman tinggal
    // menampilkan, tidak pernah menghitung sendiri.
    hari: status.hari,
    hariKerja: status.hariKerja,
    jamKerja: status.jamKerja,
    masuk: staff.masuk || null,
    pulang: staff.pulang || null,
    lateMinutes: status.lateMinutes,
    terlambat: status.terlambat,
    statusHari: status.status,
    statusMasuk: staff.masuk ? status.label : STATUS_BELUM_PRESENSI,
    method: staff.method || null,
    sudahMasuk: Boolean(staff.masuk),
    sudahPulang: Boolean(staff.pulang),
    // Batas presensi = jam masuk hari ini. Tidak ada toleransi tambahan lagi.
    batasMasuk: status.batasMasuk,
    jamMasukMenit: status.batasMasukMenit,
    jamPulangMenit: status.batasPulangMenit,
    pulangBebas: status.pulangBebas,
    statusPulang: pulang,
  }
}

// Riwayat presensi milik sendiri, terbaru dulu.
export function selectRiwayatPresensiSaya(state, limit = 7) {
  const staffId = selectSelfStaffId(state)
  if (staffId == null) return []
  return (state.attendanceHistory || [])
    .filter((h) => h.staffId === staffId)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, limit)
}

// Pengajuan izin/cuti milik sendiri, terurut dari yang terbaru dan sudah
// ternormalisasi status persetujuan 2 pihaknya (Kepala Sekolah & Superadmin).
export function selectSelfLeaves(state) {
  const user = state.currentUser
  if (!user) return []
  const staffId = selectSelfStaffId(state)
  const fallbackIds = new Set(
    [staffId, user.staffId, user.pegawaiId, user.id]
      .filter((v) => v != null)
      .map((v) => String(v)),
  )
  const selfNiy = normalizeIdentifier(user.niy || user.username)
  const selfEmail = normalizeIdentifier(user.email)
  if (fallbackIds.size === 0 && !selfNiy && !selfEmail) return []

  return (state.leaves || [])
    .filter((l) => {
      if (l.staffId != null && fallbackIds.has(String(l.staffId))) return true
      const resolved = resolveLeaveStaff(state, l)
      if (resolved && fallbackIds.has(String(resolved.id))) return true
      const lNiy = normalizeIdentifier(l.niy)
      if (selfNiy && lNiy && lNiy === selfNiy) return true
      if (selfEmail && resolved?.email && normalizeIdentifier(resolved.email) === selfEmail) return true
      return false
    })
    .map((l) => normalizeLeaveApprovals(l))
    .sort((a, b) => {
      const ta = Date.parse(a.createdAt || a.updatedAt || '') || 0
      const tb = Date.parse(b.createdAt || b.updatedAt || '') || 0
      if (tb !== ta) return tb - ta
      return (Number(b.id) || 0) - (Number(a.id) || 0)
    })
}

// Hanya Superadmin yang punya selector unit.
export function selectCanSwitchUnit(state) {
  return selectCurrentUserRole(state) === ROLE_SUPERADMIN
}

// Unit aktif hasil resolusi role: Superadmin bebas (all atau unit tertentu),
// role lain hanya boleh unit akunnya sendiri.
export function selectActiveUnitId(state) {
  const role = selectCurrentUserRole(state)
  if (role !== ROLE_SUPERADMIN) {
    if (!state.currentUser) return ALL_UNITS
    return state.currentUser?.unitId || null
  }
  const selected = state.selectedUnitId
  if (selected === ALL_UNITS) return ALL_UNITS
  return state.units.some((u) => u.id === selected) ? selected : ALL_UNITS
}

// Kata kunci pencarian global dari kotak pencarian di Header.
export function selectSearchTerm(state) {
  return state.searchTerm || ''
}

export function selectIsAllUnits(state) {
  return selectActiveUnitId(state) === ALL_UNITS
}

// Opsi unit sesuai hak akses role.
export function selectUnitOptions(state) {
  const units = selectUnitOptionsById(state)
  if (selectCanSwitchUnit(state)) {
    return ['Semua Unit (Pusat)', ...units.map((u) => u.nama)]
  }
  return units.length > 0 ? [units[0].nama] : []
}

export function selectUnitOptionsById(state) {
  if (selectCanSwitchUnit(state)) return state.units
  const activeId = selectActiveUnitId(state)
  return state.units.filter((u) => u.id === activeId)
}

export function selectActiveUnitLabel(state) {
  if (selectIsAllUnits(state)) return 'Semua Unit'
  return selectUnitName(state, selectActiveUnitId(state))
}

// Unit yang boleh dilihat role ini: Superadmin melihat seluruh unit saat
// "Semua Unit" aktif, role lain hanya unit sendiri.
export function selectVisibleUnits(state) {
  if (selectIsAllUnits(state)) return state.units
  return state.units.filter((u) => u.id === selectActiveUnitId(state))
}

// Staff setelah pembatasan unit terpilih — dipakai semua halaman.
export function selectScopedStaff(state) {
  if (selectIsSelfScope(state)) {
    const staffId = selectSelfStaffId(state)
    return state.staff.filter((s) => s.id === staffId)
  }
  if (selectIsAllUnits(state)) return state.staff
  const activeId = selectActiveUnitId(state)
  return state.staff.filter((s) => s.unitId === activeId)
}

export function selectScopedLeaves(state) {
  if (selectIsSelfScope(state)) {
    return selectSelfLeaves(state)
  }
  if (selectIsAllUnits(state)) return state.leaves
  const activeId = selectActiveUnitId(state)
  const scopedStaff = selectScopedStaff(state)
  const staffIds = new Set(scopedStaff.map((s) => s.id))
  const staffNiys = new Set(scopedStaff.map((s) => normalizeIdentifier(s.niy)).filter(Boolean))
  return state.leaves.filter((l) => {
    if (l.unitId) return l.unitId === activeId
    const lNiy = normalizeIdentifier(l.niy)
    if (lNiy && staffNiys.has(lNiy)) return true
    return staffIds.has(l.staffId)
  })
}

export function selectScopedLogs(state) {
  if (selectIsSelfScope(state)) {
    // Cakupan pribadi: hanya log aktivitas milik pengguna sendiri.
    const name = state.currentUser?.name
    return state.logs.filter((l) => l.actor === name)
  }
  if (selectIsAllUnits(state)) return state.logs
  const activeId = selectActiveUnitId(state)
  const unitName = selectUnitName(state, activeId)
  const staffNames = new Set(selectScopedStaff(state).map((s) => s.name))
  return state.logs.filter(
    (l) => (l.unitId && l.unitId === activeId) || l.unit === unitName || staffNames.has(l.actor),
  )
}

export function selectScopedAdminUsers(state) {
  // Guru/Pegawai tidak mengelola akun sama sekali, jadi daftar akun dikosongkan
  // walau role-nya punya izin "view" pada modul Manajemen Admin.
  if (selectIsSelfScope(state)) return []
  if (selectIsAllUnits(state)) return state.adminUsers
  const activeId = selectActiveUnitId(state)
  return state.adminUsers.filter((u) => u.unitId === activeId)
}

// Daftar kredensial demo siap pakai untuk halaman login. Disusun dari data
// aplikasi (akun portal bertanda `demo` + contoh akun pegawai), jadi tetap
// akurat kalau Superadmin menambah/menonaktifkan akun lewat portal.
export function selectDemoLoginAccounts(state) {
  const portals = state.adminUsers
    .filter((u) => u.demo && u.status === 'Aktif')
    .map((u) => ({
      username: accountLoginKey(u),
      password: u.password || u.niy || INITIAL_ACCOUNT_PASSWORD,
      role: normalisasiRole(u.role),
      unit: u.unitId ? selectUnitName(state, u.unitId) : 'Semua Unit',
      mustChangePassword: Boolean(u.mustChangePassword),
    }))

  // Contoh akun pegawai diambil dari tabel userAccounts, jadi username dan
  // kata sandinya benar-benar yang dipakai authenticateCredentials().
  const staffAccount = (state.userAccounts || []).find(
    (a) => a.status === 'Aktif' && a.unitId && state.units.some((u) => u.id === a.unitId),
  )
  const staff = staffAccount
    ? [{
        username: staffAccount.username,
        password: staffAccount.password || staffAccount.niy,
        role: staffAccount.role,
        unit: selectUnitName(state, staffAccount.unitId),
        mustChangePassword: Boolean(staffAccount.mustChangePassword),
      }]
    : []

  return [...portals, ...staff]
}

export function generateLogTime(zonaWaktu = 'WIB') {
  const p = extractZonedParts(getTrustedNowOrFallback(), zonaWaktu)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
  const day = String(p.day).padStart(2, '0')
  const month = months[p.month - 1] || 'Jan'
  const year = p.year
  const hours = String(p.hour).padStart(2, '0')
  const minutes = String(p.minute).padStart(2, '0')
  return `${day} ${month} ${year}, ${hours}:${minutes}`
}

export function createActivityLog(state, action, target, desc, actorName = null, actorRole = null, actorUnitId = null) {
  const currentUser = selectCurrentUser(state)
  const logId = state.logs.length === 0 ? 1 : Math.max(0, ...state.logs.map((l) => l.id)) + 1
  const actor = actorName || currentUser?.name || 'Sistem'
  const role = actorRole || currentUser?.role || 'Sistem'
  const unitId = actorUnitId || currentUser?.unitId
  let unit = '-'
  if (unitId) {
    const u = state.units.find((un) => un.id === unitId)
    if (u) unit = u.nama
  }
  return {
    id: logId,
    time: generateLogTime(),
    actor,
    role,
    unit,
    action,
    target,
    desc,
  }
}

export function addActivityLog(dispatch, state, action, target, desc, actorName = null, actorRole = null, actorUnitId = null) {
  const log = createActivityLog(state, action, target, desc, actorName, actorRole, actorUnitId)
  dispatch({ type: 'ADD_LOG', payload: log })
}

export function hasMenuPermission(state, menuKey) {
  const role = selectCurrentUserRole(state)
  const permissions = state.permissionMatrix?.[role]
  if (!permissions) return false
  const perms = permissions[menuKey]
  return Array.isArray(perms) ? perms.includes('view') : false
}

export function getVisibleMenuKeys(state) {
  return MENU_OPTIONS.filter((menu) => hasMenuPermission(state, menu.key)).map((m) => m.key)
}

// ===== ATTENDANCE HISTORY / APPROVAL SELECTORS =====
// Sumber kebenaran riwayat presensi untuk Rekap/Ranking/Monitoring. Setiap
// approval disetujui atau edit presensi harus menambah/update entri di sini.

export function selectAttendanceHistory(state) {
  return state.attendanceHistory || []
}

export function selectAttendanceHistoryByStaffDate(state, staffId, date) {
  return (state.attendanceHistory || []).find((h) => h.staffId === staffId && h.date === date) || null
}

export function selectAttendanceApprovals(state) {
  return state.attendanceApprovals || []
}

export function selectPendingApprovals(state) {
  return (state.attendanceApprovals || []).filter((a) => a.status === 'pending')
}

export function selectApprovalById(state, id) {
  return (state.attendanceApprovals || []).find((a) => a.id === id) || null
}

export function selectApprovalsByStaff(state, staffId) {
  return (state.attendanceApprovals || []).filter((a) => a.staff_id === staffId || a.staffId === staffId)
}

export function selectApprovalsByUnit(state, unitId) {
  return (state.attendanceApprovals || []).filter((a) => a.unit_id === unitId || a.unitId === unitId)
}

/**
 * Daftar pengajuan presensi manual sesuai cakupan unit & peran pengguna aktif.
 * - Superadmin: seluruh unit (mengikuti filter unit aktif bila dipilih).
 * - Kepala Sekolah / Admin Unit: terkunci ketat ke unit aktifnya sendiri.
 * - Guru / lainnya: kosong.
 */
export function selectScopedAttendanceApprovals(state) {
  const role = selectCurrentUserRole(state)
  const list = state.attendanceApprovals || []
  if (role === ROLE_SUPERADMIN) {
    if (selectIsAllUnits(state)) return list
    const activeId = selectActiveUnitId(state)
    return list.filter((a) => (a.unit_id || a.unitId) === activeId)
  }
  if (role === ROLE_KEPALA_SEKOLAH || role === ROLE_ADMIN_UNIT) {
    const activeId = selectActiveUnitId(state)
    if (!activeId || activeId === ALL_UNITS) return []
    return list.filter((a) => (a.unit_id || a.unitId) === activeId)
  }
  return []
}

/** Jumlah pengajuan presensi manual yang berstatus 'pending' dalam cakupan aktif. */
export function selectPendingManualApprovalsCount(state) {
  return selectScopedAttendanceApprovals(state).filter((a) => a.status === 'pending').length
}

/**
 * Apakah pengguna aktif berwenang menyetujui / menolak pengajuan presensi manual ini.
 * - Superadmin: berwenang lintas unit (monitor & override).
 * - Kepala Sekolah: hanya untuk unitnya sendiri & bukan pengajuan miliknya sendiri.
 * - Admin Unit / Guru / Petugas: tidak berwenang menyetujui.
 */
export function canActOnManualAttendanceApproval(state, approval) {
  if (!approval) return false
  const role = selectCurrentUserRole(state)
  if (role === ROLE_SUPERADMIN) return true
  if (role !== ROLE_KEPALA_SEKOLAH) return false
  const activeUnitId = selectActiveUnitId(state)
  const approvalUnitId = approval.unit_id || approval.unitId
  if (!activeUnitId || activeUnitId === ALL_UNITS || approvalUnitId !== activeUnitId) return false
  const selfStaffId = selectSelfStaffId(state)
  const approvalStaffId = approval.staff_id ?? approval.staffId
  if (selfStaffId != null && approvalStaffId != null && String(selfStaffId) === String(approvalStaffId)) {
    return false
  }
  return true
}

/**
 * Build entri riwayat presensi dari approval yang disetujui, sesuai format
 * attendanceHistory agar Rekap dan Ranking langsung terbaca.
 */
export function buildAttendanceHistoryEntryFromApproval(approval, staff, settings = null) {
  const tanggal = approval.tanggal
  const jamMasuk = approval.jam_masuk || null
  const jamPulang = approval.jam_pulang || null
  const rules = jamKerjaRules(new Date(tanggal), staff?.unitId || approval.unit_id, settings || approval.settings)
  const hasil = calculateAttendanceStatus(new Date(tanggal), jamMasuk, { jamPulang, rules })
  return {
    id: `approval-${approval.id}`,
    staffId: staff ? staff.id : approval.staff_id,
    unitId: staff ? staff.unitId : approval.unit_id,
    name: staff ? staff.name : (approval.staff_name || '-'),
    niy: staff ? staff.niy : (approval.staff_niy || '-'),
    role: staff ? staff.role : (approval.staff_role || '-'),
    date: tanggal,
    tanggal,
    hari: rules.hari,
    jamKerja: rules.jamKerja,
    jamMasuk: rules.jamMasuk,
    jamPulang: rules.jamPulang,
    masuk: jamMasuk,
    pulang: jamPulang,
    method: 'Manual',
    lateMinutes: hasil.lateMinutes,
    status: hasil.status,
    source: 'manual_approval',
    approvalId: approval.id,
    createdAt: approval.created_at || new Date().toISOString(),
  }
}

/**
 * Build entri riwayat presensi dari hasil edit presensi (pada tabel attendance).
 * Cocokkan format history agar Rekap/Ranking tidak beda.
 */
export function buildAttendanceHistoryEntryFromEdit(record, staff, settings = null) {
  const tanggal = record.tanggal
  const jamMasuk = record.jam_masuk || null
  const jamPulang = record.jam_pulang || null
  const rules = jamKerjaRules(new Date(tanggal), staff?.unitId || record.unit_id, settings || record.settings)
  const hasil = calculateAttendanceStatus(new Date(tanggal), jamMasuk, { jamPulang, rules })
  return {
    id: `edit-${record.id || record.staff_id}-${tanggal}`,
    staffId: staff ? staff.id : record.staff_id,
    unitId: staff ? staff.unitId : record.unit_id,
    name: staff ? staff.name : (record.staff_name || '-'),
    niy: staff ? staff.niy : (record.staff_niy || '-'),
    role: staff ? staff.role : (record.staff_role || '-'),
    date: tanggal,
    tanggal,
    hari: rules.hari,
    jamKerja: rules.jamKerja,
    jamMasuk: rules.jamMasuk,
    jamPulang: rules.jamPulang,
    masuk: jamMasuk,
    pulang: jamPulang,
    method: record.method || 'Manual',
    lateMinutes: record.late_minutes != null ? record.late_minutes : hasil.lateMinutes,
    status: record.status || hasil.status,
    source: 'manual_edit',
    editId: record.id,
    updatedAt: record.updated_at || new Date().toISOString(),
  }
}

// ============================================================================
// SELECTOR MODUL AKADEMIK, KESISWAAN, PIKET GERBANG, & SEKOLAH AMAN
// ============================================================================

function filterByActiveUnit(list = [], state) {
  if (selectIsAllUnits(state)) return list
  const unitId = selectActiveUnitId(state)
  return list.filter((item) => item.unitId === unitId)
}

export function selectScopedClasses(state) {
  return filterByActiveUnit(state.classes || [], state)
}

export function selectScopedSubjects(state) {
  return filterByActiveUnit(state.subjects || [], state)
}

export function selectScopedSchedules(state) {
  return filterByActiveUnit(state.classSchedules || [], state)
}

export function selectScopedStudents(state) {
  return filterByActiveUnit(state.students || [], state)
}

export function selectScopedStudentAttendances(state) {
  return filterByActiveUnit(state.studentAttendances || [], state)
}

export function selectScopedGateDutySchedules(state) {
  return filterByActiveUnit(state.gateDutySchedules || [], state)
}

export function selectScopedGateDutyLogs(state) {
  return filterByActiveUnit(state.gateDutyLogs || [], state)
}

/** Sinkronisasi otomatis: kelas di mana pegawai menjadi Wali Kelas (terisolasi pada unitnya). */
export function selectTeacherHomeroomClasses(state, staffOverride = null) {
  const staff = staffOverride || selectSelfStaff(state)
  if (!staff) return []
  return (state.classes || []).filter(
    (c) =>
      c.isActive !== false &&
      (!staff.unitId || c.unitId === staff.unitId) &&
      (c.homeroomTeacherId === staff.id || (staff.niy && c.homeroomTeacherNiy === staff.niy))
  )
}

/** Sinkronisasi otomatis: jadwal mengajar pribadi guru/pegawai (terisolasi pada unitnya). */
export function selectTeacherSchedules(state, staffOverride = null) {
  const staff = staffOverride || selectSelfStaff(state)
  if (!staff) return []
  return (state.classSchedules || []).filter(
    (sch) =>
      (!staff.unitId || sch.unitId === staff.unitId) &&
      (sch.teacherId === staff.id || (staff.niy && sch.teacherNiy === staff.niy))
  )
}

/** Kelas yang diampu oleh guru (gabungan Wali Kelas + Guru Mapel). */
export function selectTeacherAssignedClasses(state, staffOverride = null) {
  const staff = staffOverride || selectSelfStaff(state)
  if (!staff) return []
  const homeroom = selectTeacherHomeroomClasses(state, staff)
  const scheduleClassIds = new Set(selectTeacherSchedules(state, staff).map((s) => s.classId))
  const byId = new Map()
  homeroom.forEach((c) => byId.set(c.id, { ...c, isHomeroom: true, isSubjectTeacher: scheduleClassIds.has(c.id) }))
  ;(state.classes || []).forEach((c) => {
    if (scheduleClassIds.has(c.id) && !byId.has(c.id)) {
      byId.set(c.id, { ...c, isHomeroom: false, isSubjectTeacher: true })
    }
  })
  return Array.from(byId.values())
}

/** Daftar siswa di kelas ampuhan guru (Wali Kelas dan/atau Guru Mapel). */
export function selectTeacherStudents(state, staffOverride = null) {
  const assignedClasses = selectTeacherAssignedClasses(state, staffOverride)
  const classIds = new Set(assignedClasses.map((c) => c.id))
  return (state.students || []).filter((s) => classIds.has(s.classId))
}

/** Pengaturan Piket Gerbang per unit (waktu piket baku 06:40 – 07:15 WIB). */
export function selectUnitGateDutySettings(state, unitId = null) {
  const resolvedUnitId = unitId || state?.currentUser?.unitId || selectSelfStaff(state)?.unitId || 'sd'
  const raw = state?.gateDutySettings?.[resolvedUnitId] || {}
  return {
    ...DEFAULT_GATE_DUTY_SETTINGS,
    ...raw,
    unitId: resolvedUnitId,
    defaultStartTime: GATE_DUTY_DEFAULT_START_TIME,
    gateCutoffTime: GATE_DUTY_CUTOFF_TIME,
  }
}

/** Cek apakah pegawai berjabatan Wakil Kepala Sekolah / Wakasek / ditunjuk di unitnya. */
export function isVicePrincipalStaff(staff, unitGateSettings = null) {
  if (!staff) return false
  const roleText = String(staff.role || '').trim()
  if (/\b(wakil\s+kepala|wakasek|waka)\b/i.test(roleText)) return true
  const appointedIds = Array.isArray(unitGateSettings?.vicePrincipalStaffIds)
    ? unitGateSettings.vicePrincipalStaffIds.map(Number)
    : []
  return appointedIds.includes(Number(staff.id))
}

/** Kepala Sekolah, Wakil Kepala Sekolah, Admin Unit, dan Superadmin dapat mengelola & merekap piket gerbang. */
export function selectCanManageGateDuty(state, staffOverride = null) {
  const role = selectCurrentUserRole(state)
  if ([ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH].includes(role)) {
    return true
  }
  const staff = staffOverride || selectSelfStaff(state)
  if (!staff) return false
  const unitSettings = selectUnitGateDutySettings(state, staff.unitId)
  return isVicePrincipalStaff(staff, unitSettings)
}

/** Target koordinat & radius lokasi piket gerbang (mengikuti unit atau koordinat khusus pos gerbang). */
export function selectEffectiveGateGeofenceTarget(state, unitId = null) {
  const staff = selectSelfStaff(state)
  const resolvedUnitId = unitId || state?.currentUser?.unitId || staff?.unitId || 'sd'
  const unit = selectUnitById(state, resolvedUnitId)
  const gateSettings = selectUnitGateDutySettings(state, resolvedUnitId)
  const hasCustomCoords =
    gateSettings.useCustomLocation &&
    Number.isFinite(Number(gateSettings.customLatitude)) &&
    Number.isFinite(Number(gateSettings.customLongitude)) &&
    Number(gateSettings.customLatitude) !== 0 &&
    Number(gateSettings.customLongitude) !== 0

  if (hasCustomCoords) {
    return {
      ...(unit || { id: resolvedUnitId }),
      nama: gateSettings.gateLocationName || unit?.nama || 'Pos Gerbang Sekolah',
      latitude: Number(gateSettings.customLatitude),
      longitude: Number(gateSettings.customLongitude),
      radius: Number(gateSettings.customRadiusMeters) || unit?.radius || 75,
      geofenceActive: true,
      isCustomGateLocation: true,
    }
  }
  return {
    ...(unit || { id: resolvedUnitId, nama: 'Sekolah', radius: 75, geofenceActive: true }),
    geofenceActive: unit?.geofenceActive !== false,
    isCustomGateLocation: false,
  }
}

export function selectScopedGateDutyAttendances(state) {
  return filterByActiveUnit(state.gateDutyAttendances || [], state)
}

/** Jadwal piket gerbang milik pegawai (atau cek bertugas pada hari tertentu). */
export function selectTeacherGateDutySchedules(state, staffOverride = null) {
  const staff = staffOverride || selectSelfStaff(state)
  if (!staff) return []
  return (state.gateDutySchedules || []).filter(
    (g) =>
      g.isActive !== false &&
      (g.staffId === staff.id || (staff.niy && g.staffNiy === staff.niy))
  )
}

/** Jadwal piket gerbang milik pegawai khusus untuk tanggal/hari tertentu (WIB). */
export function selectSelfScheduledGateDutiesForDate(state, nowDate = new Date(), staffOverride = null) {
  const mySchedules = selectTeacherGateDutySchedules(state, staffOverride)
  const zona = state?.settings?.zonaWaktu || 'WIB'
  const epoch = nowDate instanceof Date ? nowDate.getTime() : Number(nowDate)
  const zoned = extractZonedParts(epoch, zona)
  const dayOfWeek = zoned.hariIndex
  const nowSeconds = (Number(zoned.jamDetik?.split(':')[0]) || 0) * 3600 + (Number(zoned.jamDetik?.split(':')[1]) || 0) * 60 + (Number(zoned.jamDetik?.split(':')[2]) || 0)
  return {
    todayIso: zoned.tanggalISO,
    dayOfWeek,
    nowTime: zoned.jamPendek,
    nowSeconds,
    schedules: mySchedules.filter((g) => Number(g.dayOfWeek) === dayOfWeek),
  }
}

/** Status lengkap wajib piket hari ini untuk Beranda & Halaman Piket Mobile. */
export function selectTodaySelfGateDutyStatus(state, nowDate = new Date(), staffOverride = null) {
  const staff = staffOverride || selectSelfStaff(state)
  if (!staff) {
    return {
      isScheduledToday: false,
      schedules: [],
      attendance: null,
      beforeWindow: false,
      pastCutoff: false,
      startTime: GATE_DUTY_DEFAULT_START_TIME,
      cutoff: GATE_DUTY_CUTOFF_TIME,
      windowLabel: `${GATE_DUTY_DEFAULT_START_TIME} – ${GATE_DUTY_CUTOFF_TIME} WIB`,
    }
  }
  const { todayIso, dayOfWeek, nowTime, nowSeconds, schedules } = selectSelfScheduledGateDutiesForDate(state, nowDate, staff)
  const isScheduledToday = schedules.length > 0
  const primarySchedule = schedules[0] || null
  const startTime = GATE_DUTY_DEFAULT_START_TIME
  const cutoff = GATE_DUTY_CUTOFF_TIME
  const startParts = startTime.split(':').map(Number)
  const cutoffParts = cutoff.split(':').map(Number)
  const startSeconds = (startParts[0] || 6) * 3600 + (startParts[1] || 40) * 60
  const cutoffSeconds = (cutoffParts[0] || 7) * 3600 + (cutoffParts[1] || 15) * 60
  const attendance = (state.gateDutyAttendances || []).find(
    (a) =>
      a &&
      String(a.staffId) === String(staff.id) &&
      String(a.dutyDate).slice(0, 10) === todayIso
  ) || null

  return {
    todayIso,
    dayOfWeek,
    nowTime,
    isScheduledToday,
    schedules,
    primarySchedule,
    attendance,
    isAttended: Boolean(attendance),
    beforeWindow: nowSeconds < startSeconds,
    pastCutoff: nowSeconds > cutoffSeconds,
    startTime,
    cutoff,
    windowLabel: `${startTime} – ${cutoff} WIB`,
  }
}

export function selectIsStaffOnGateDutyToday(state, staffOverride = null, date = new Date()) {
  const role = selectCurrentUserRole(state)
  if ([ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI].includes(role)) {
    return true
  }
  const dow = date.getDay() // 1..6 (0=Minggu)
  const mySchedules = selectTeacherGateDutySchedules(state, staffOverride)
  return mySchedules.some((g) => Number(g.dayOfWeek) === dow) || mySchedules.length > 0
}

/**
 * Selector SEKOLAH AMAN — SANGAT RAHASIA.
 * Hanya mengembalikan data untuk Superadmin dan Kepala Sekolah.
 * Admin Unit, Guru, dan Petugas Presensi selalu menerima [].
 */
export function selectAuthorizedSafeSchoolReports(state) {
  const role = selectCurrentUserRole(state)
  if (role !== ROLE_SUPERADMIN && role !== ROLE_KEPALA_SEKOLAH) return []
  return getAuthorizedSafeSchoolReports({
    role,
    unitId: state.currentUser?.unitId || null,
    selectedUnitId: selectActiveUnitId(state),
    reportsSource: state.safeSchoolReports || [],
  })
}

export function selectSafeSchoolUrgentCount(state) {
  const list = selectAuthorizedSafeSchoolReports(state)
  return list.filter((r) => r.isUrgent && !['Selesai', 'Tidak Terbukti'].includes(r.status)).length
}

export function selectSafeSchoolOpenCount(state) {
  const list = selectAuthorizedSafeSchoolReports(state)
  return list.filter((r) => r.status === 'Masuk').length
}

export function selectSafeSchoolSettings(state) {
  const role = selectCurrentUserRole(state)
  if (role !== ROLE_SUPERADMIN && role !== ROLE_KEPALA_SEKOLAH) return null
  return state.safeSchoolSettings || INITIAL_SAFE_SCHOOL_SETTINGS
}

// ============================================================================
// SELECTOR MODUL JURNAL HARIAN MENGAJAR (GURU MAPEL & WALI KELAS)
// ============================================================================

export function selectTeacherJournalMode(state, staffOverride = null) {
  const staff = staffOverride || selectSelfStaff(state)
  if (!staff) {
    return { mode: 'none', homeroomClasses: [], schedules: [], isHomeroom: false, isSubjectTeacher: false }
  }
  const homeroomClasses = selectTeacherHomeroomClasses(state, staff)
  const schedules = selectTeacherSchedules(state, staff)
  const isHomeroom = homeroomClasses.length > 0
  const isSubjectTeacher = schedules.length > 0
  let mode = 'none'
  if (isHomeroom && isSubjectTeacher) mode = 'both'
  else if (isHomeroom) mode = 'homeroom_only'
  else if (isSubjectTeacher) mode = 'subject_only'
  return { mode, homeroomClasses, schedules, isHomeroom, isSubjectTeacher }
}

/**
 * Mendeteksi apakah seorang pegawai merupakan tenaga non-pendidik (non-guru),
 * seperti Pegawai Tata Usaha (TU), Operator Sekolah, Staf Administrasi, dll.
 * Bila pegawai tercatat sebagai wali kelas atau memiliki jadwal mengajar,
 * maka tetap diperlakukan sebagai guru (mengisi Jurnal Mengajar).
 */
export function isNonTeachingStaff(staff, { schedules = [], homeroomClasses = [] } = {}) {
  if (!staff) return false
  if (Array.isArray(homeroomClasses) && homeroomClasses.length > 0) return false
  if (Array.isArray(schedules) && schedules.length > 0) return false

  const roleText = String(staff.jabatanAsli || staff.role || '').trim().toLowerCase()
  const empStatus = String(staff.statusPegawai || '').trim().toLowerCase()

  // Guru tetap dianggap pendidik walau merangkap (mis. "Guru Biologi & Laboran")
  if (/\b(guru|pendidik|pengajar|ustadz|ustadzah|wali\s*kelas|dosen)\b/i.test(roleText)) {
    return false
  }
  // Kepala Sekolah / Wakasek tidak dipaksa ke jurnal kerja staf kecuali berjabatan staf
  if (/\b(kepala\s+sekolah|kepsek|wakil\s+kepala|wakasek)\b/i.test(roleText)) {
    return false
  }
  // Jabatan non-guru eksplisit (TU, Operator, Staf, Administrasi, Keuangan, Pustakawan, dll.)
  if (/\b(pegawai|tata\s*usaha|tu|operator|staf|staff|administrasi|admin|bendahara|keuangan|pustakawan|perpustakaan|laboran|satpam|security|keamanan|kebersihan|cs|pramubakti|supir|driver|penjaga|kurir|tenaga\s*kependidikan|tendik|teknisi|sekretaris)\b/i.test(roleText)) {
    return true
  }
  // Fallback dari status kepegawaian
  if (empStatus.startsWith('pegawai')) {
    return true
  }
  return false
}

/**
 * Menentukan jenis jurnal yang sesuai untuk user/pegawai:
 * - 'staff_daily' : Pegawai non-guru (TU, Operator, Staf, dll.) -> Jurnal Harian kerja
 * - 'teaching'    : Guru (Mapel / Wali Kelas / Guru belum terjadwal) -> Jurnal Mengajar
 * - 'leader'      : Kepala Sekolah yang tidak memiliki jadwal mengajar
 */
export function selectStaffJournalKind(state, staffOverride = null) {
  const staff = staffOverride || selectSelfStaff(state)
  if (!staff) return 'teaching'
  const homeroomClasses = selectTeacherHomeroomClasses(state, staff)
  const schedules = selectTeacherSchedules(state, staff)
  if (isNonTeachingStaff(staff, { schedules, homeroomClasses })) {
    return 'staff_daily'
  }
  const roleText = String(staff.role || '').trim().toLowerCase()
  if (
    homeroomClasses.length === 0 &&
    schedules.length === 0 &&
    /\b(kepala\s+sekolah|kepsek|wakil\s+kepala|wakasek)\b/i.test(roleText)
  ) {
    return 'leader'
  }
  return 'teaching'
}

export function selectScopedStaffDailyJournals(state) {
  const role = selectCurrentUserRole(state)
  const all = state.staffDailyJournals || []
  if (role === ROLE_GURU) {
    const staff = selectSelfStaff(state)
    if (!staff) return []
    return all.filter((j) => j.staffId === staff.id || (staff.niy && j.staffNiy === staff.niy))
  }
  return filterByActiveUnit(all, state)
}

/**
 * Rekap kepatuhan pengisian Jurnal Harian Pegawai (non-guru) dalam rentang tanggal.
 * Menghitung hari kerja efektif yang sudah memiliki minimal 1 entri kegiatan kerja.
 */
export function selectPeriodStaffDailyCompliance(
  state,
  { startDate = '', endDate = '', staffId = 'all', maxDate = null } = {}
) {
  const holidaySet = buildHolidayIsoSet(state.holidays || [])
  const effectiveDates = startDate && endDate ? enumerateEffectiveDates(startDate, endDate, holidaySet, maxDate) : []
  const expectedDays = effectiveDates.length

  const scopedStaff = selectScopedStaff(state).filter((s) => {
    if (s.status !== 'Aktif') return false
    if (staffId !== 'all' && String(s.id) !== String(staffId)) return false
    return isNonTeachingStaff(s, {
      schedules: selectTeacherSchedules(state, s),
      homeroomClasses: selectTeacherHomeroomClasses(state, s),
    })
  })

  const inRange = (d) => {
    if (startDate && d < startDate) return false
    if (endDate && d > endDate) return false
    return true
  }

  const allEntries = selectScopedStaffDailyJournals(state).filter((j) => inRange(j.journalDate))

  return scopedStaff.map((s) => {
    const mine = allEntries.filter((j) => j.staffId === s.id || (s.niy && j.staffNiy === s.niy))
    const filledDates = new Set(mine.map((j) => String(j.journalDate || '').slice(0, 10)).filter(Boolean))
    const filledDays = filledDates.size
    const completedCount = mine.filter((j) => j.workStatus === 'Selesai').length
    const supervisedCount = mine.filter((j) => String(j.supervisionNote || '').trim().length > 0).length
    const complianceRate = expectedDays > 0
      ? Math.min(100, Math.round((filledDays / expectedDays) * 100))
      : (mine.length > 0 ? 100 : 0)

    return {
      staffId: s.id,
      niy: s.niy,
      name: s.name,
      role: s.role,
      unitId: s.unitId,
      expectedDays,
      filledDays,
      missingDays: Math.max(0, expectedDays - filledDays),
      totalEntries: mine.length,
      completedCount,
      supervisedCount,
      complianceRate,
    }
  })
}

/**
 * Tarik otomatis ringkasan Hadir, Sakit, Izin, Alpa dari student_attendances
 * untuk kelas, mapel/jadwal, dan tanggal yang sama.
 */
export function selectAttendanceSummaryForJournal(
  state,
  { mode = 'subject', classId, scheduleId = null, subjectId = null, date } = {}
) {
  const activeStudents = (state.students || []).filter(
    (s) => s.classId === classId && s.status === 'Aktif'
  )
  const totalActive = activeStudents.length
  const resolved = resolveClassAttendanceRows(state.studentAttendances || [], {
    mode, classId, scheduleId, subjectId, date,
  })
  const rows = resolved.rows

  if (rows.length === 0) {
    return {
      hadir: 0,
      sakit: 0,
      izin: 0,
      alpa: 0,
      totalActive,
      source: 'manual',
      isAttendanceComplete: false,
    }
  }

  const counts = { hadir: 0, sakit: 0, izin: 0, alpa: 0 }
  rows.forEach((r) => {
    const key = String(r.status || '').toLowerCase()
    if (counts[key] !== undefined) counts[key] += 1
  })
  return {
    ...counts,
    totalActive,
    source: 'auto',
    isAttendanceComplete: true,
    syncedFromSameDay: resolved.kind === 'fallback',
  }
}

/** Catatan kehadiran siswa untuk sesi (exact) atau hasil sinkron hari yang sama (fallback). */
export function selectResolvedClassAttendance(state, params = {}) {
  return resolveClassAttendanceRows(state.studentAttendances || [], params)
}

export function selectScopedTeachingJournals(state) {
  const role = selectCurrentUserRole(state)
  const all = state.teachingJournals || []
  if (role === ROLE_GURU) {
    const staff = selectSelfStaff(state)
    if (!staff) return []
    return all.filter((j) => j.teacherId === staff.id || (staff.niy && j.teacherNiy === staff.niy))
  }
  return filterByActiveUnit(all, state)
}

export function selectScopedHomeroomJournals(state) {
  const role = selectCurrentUserRole(state)
  const all = state.homeroomJournals || []
  if (role === ROLE_GURU) {
    const staff = selectSelfStaff(state)
    if (!staff) return []
    return all.filter((h) => h.homeroomTeacherId === staff.id || (staff.niy && h.homeroomTeacherNiy === staff.niy))
  }
  return filterByActiveUnit(all, state)
}

export function selectPendingJournalsCount() {
  return 0
}

export function selectUnfilledSchedulesForDate(state, dateStr) {
  if (!dateStr) return []
  const d = new Date(`${dateStr}T00:00:00`)
  const dow = d.getDay() // 1..6 (0=Minggu)
  if (dow === 0) return []
  const schedules = selectScopedSchedules(state).filter((s) => Number(s.dayOfWeek) === dow)
  const filledScheduleIds = new Set(
    selectScopedTeachingJournals(state)
      .filter((j) => j.journalDate === dateStr && j.scheduleId)
      .map((j) => j.scheduleId)
  )
  return schedules.filter((s) => !filledScheduleIds.has(s.id))
}

export function selectMonthlyJournalCompliance(state, yearMonth = '') {
  const scopedStaff = selectScopedStaff(state).filter((s) => s.status === 'Aktif')
  const schedules = selectScopedSchedules(state)
  const classes = selectScopedClasses(state)
  const teaching = selectScopedTeachingJournals(state).filter((j) =>
    yearMonth ? String(j.journalDate || '').startsWith(yearMonth) : true
  )
  const homeroom = selectScopedHomeroomJournals(state).filter((h) =>
    yearMonth ? String(h.journalDate || '').startsWith(yearMonth) : true
  )

  return scopedStaff
    .map((s) => {
      const mySchedules = schedules.filter((sch) => sch.teacherId === s.id || (s.niy && sch.teacherNiy === s.niy))
      const myHomerooms = classes.filter((c) => c.homeroomTeacherId === s.id || (s.niy && c.homeroomTeacherNiy === s.niy))
      const myT = teaching.filter((j) => j.teacherId === s.id || (s.niy && j.teacherNiy === s.niy))
      const myH = homeroom.filter((h) => h.homeroomTeacherId === s.id || (s.niy && h.homeroomTeacherNiy === s.niy))
      if (mySchedules.length === 0 && myHomerooms.length === 0 && myT.length === 0 && myH.length === 0) {
        return null
      }
      const allMine = [...myT, ...myH]
      return {
        staffId: s.id,
        niy: s.niy,
        name: s.name,
        unitId: s.unitId,
        weeklySchedules: mySchedules.length,
        isHomeroom: myHomerooms.length > 0,
        teachingCount: myT.length,
        homeroomCount: myH.length,
        totalJournals: allMine.length,
      }
    })
    .filter(Boolean)
}

const HOLIDAY_MONTH_MAP = {
  jan: '01', feb: '02', mar: '03', apr: '04', mei: '05', jun: '06',
  jul: '07', agu: '08', ags: '08', sep: '09', okt: '10', nov: '11', des: '12',
}

export function buildHolidayIsoSet(holidays = []) {
  const set = new Set()
  ;(holidays || []).forEach((h) => {
    const raw = String(h?.date || h || '').trim()
    if (!raw) return
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      set.add(raw.slice(0, 10))
      return
    }
    const m = raw.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/)
    if (m) {
      const mm = HOLIDAY_MONTH_MAP[m[2].toLowerCase().slice(0, 3)]
      if (mm) set.add(`${m[3]}-${mm}-${String(m[1]).padStart(2, '0')}`)
    }
  })
  return set
}

function enumerateEffectiveDates(startDate, endDate, holidaySet = new Set(), capToday = null) {
  if (!startDate || !endDate) return []
  const effectiveEnd = capToday && capToday < endDate ? capToday : endDate
  if (effectiveEnd < startDate) return []
  const [sy, sm, sd] = startDate.split('-').map(Number)
  const [ey, em, ed] = effectiveEnd.split('-').map(Number)
  if (!sy || !sm || !sd || !ey || !em || !ed) return []
  const out = []
  let cur = Date.UTC(sy, sm - 1, sd)
  const endMs = Date.UTC(ey, em - 1, ed)
  let safety = 0
  while (cur <= endMs && safety < 400) {
    const dt = new Date(cur)
    const dow = dt.getUTCDay()
    const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
    if (dow !== 0 && !holidaySet.has(iso)) {
      out.push({ iso, dow })
    }
    cur += 86400000
    safety += 1
  }
  return out
}

/**
 * Daftar sesi jadwal yang belum terisi jurnal dalam rentang tanggal [startDate, endDate]
 * (memperhitungkan hari efektif Senin-Sabtu dan hari libur).
 */
export function selectUnfilledSchedulesForRange(
  state,
  { startDate, endDate, teacherId = 'all', classId = 'all', subjectId = 'all', maxDate = null } = {}
) {
  if (!startDate || !endDate) return []
  const holidaySet = buildHolidayIsoSet(state.holidays || [])
  const dates = enumerateEffectiveDates(startDate, endDate, holidaySet, maxDate)
  if (dates.length === 0) return []

  const schedules = selectScopedSchedules(state).filter((s) => {
    if (teacherId !== 'all' && String(s.teacherId) !== String(teacherId)) return false
    if (classId !== 'all' && s.classId !== classId) return false
    if (subjectId !== 'all' && s.subjectId !== subjectId) return false
    return true
  })
  if (schedules.length === 0) return []

  const filledKeys = new Set(
    selectScopedTeachingJournals(state)
      .filter((j) => j.scheduleId && j.journalDate >= startDate && j.journalDate <= endDate)
      .map((j) => `${j.scheduleId}:${j.journalDate}`)
  )

  const unfilled = []
  dates.forEach(({ iso, dow }) => {
    schedules
      .filter((s) => Number(s.dayOfWeek) === dow)
      .forEach((sch) => {
        if (!filledKeys.has(`${sch.id}:${iso}`)) {
          unfilled.push({ ...sch, missingDate: iso })
        }
      })
  })
  return unfilled.sort((a, b) => String(b.missingDate).localeCompare(String(a.missingDate)) || String(a.startTime).localeCompare(String(b.startTime)))
}

/**
 * Rekap kepatuhan pengisian jurnal guru lintas periode (Harian, Mingguan, Bulanan,
 * Semester Ganjil/Genap, atau Rentang Kustom) dengan target sesi wajib aktual.
 */
export function selectPeriodJournalCompliance(
  state,
  { startDate = '', endDate = '', teacherId = 'all', maxDate = null } = {}
) {
  const scopedStaff = selectScopedStaff(state).filter((s) => {
    if (s.status !== 'Aktif') return false
    if (teacherId !== 'all' && String(s.id) !== String(teacherId)) return false
    return true
  })
  const schedules = selectScopedSchedules(state)
  const classes = selectScopedClasses(state)
  const holidaySet = buildHolidayIsoSet(state.holidays || [])
  const effectiveDates = startDate && endDate ? enumerateEffectiveDates(startDate, endDate, holidaySet, maxDate) : []
  const dowCounts = new Map()
  effectiveDates.forEach(({ dow }) => {
    dowCounts.set(dow, (dowCounts.get(dow) || 0) + 1)
  })

  const inRange = (d) => {
    if (startDate && d < startDate) return false
    if (endDate && d > endDate) return false
    return true
  }

  const teaching = selectScopedTeachingJournals(state).filter((j) => inRange(j.journalDate))
  const homeroom = selectScopedHomeroomJournals(state).filter((h) => inRange(h.journalDate))

  return scopedStaff
    .map((s) => {
      const mySchedules = schedules.filter((sch) => sch.teacherId === s.id || (s.niy && sch.teacherNiy === s.niy))
      const myHomerooms = classes.filter((c) => c.homeroomTeacherId === s.id || (s.niy && c.homeroomTeacherNiy === s.niy))
      const myT = teaching.filter((j) => j.teacherId === s.id || (s.niy && j.teacherNiy === s.niy))
      const myH = homeroom.filter((h) => h.homeroomTeacherId === s.id || (s.niy && h.homeroomTeacherNiy === s.niy))
      if (mySchedules.length === 0 && myHomerooms.length === 0 && myT.length === 0 && myH.length === 0) {
        return null
      }
      const expectedTeachingSessions = effectiveDates.length > 0
        ? mySchedules.reduce((acc, sch) => acc + (dowCounts.get(Number(sch.dayOfWeek)) || 0), 0)
        : mySchedules.length
      const expectedHomeroomSessions = myHomerooms.length > 0 ? effectiveDates.length * myHomerooms.length : 0
      const routineTeachingFilled = myT.filter((j) => !j.isSubstitute && j.scheduleId).length
      const substituteCount = myT.filter((j) => j.isSubstitute).length
      const supervisedCount = [...myT, ...myH].filter((x) => String(x.supervisionNote || '').trim().length > 0).length
      const missingTeachingSessions = Math.max(0, expectedTeachingSessions - routineTeachingFilled)
      const totalExpected = expectedTeachingSessions + expectedHomeroomSessions
      const totalMatched = Math.min(expectedTeachingSessions, routineTeachingFilled) + Math.min(expectedHomeroomSessions, myH.length)
      const complianceRate = totalExpected > 0
        ? Math.min(100, Math.round((totalMatched / totalExpected) * 100))
        : (myT.length + myH.length > 0 ? 100 : 0)

      return {
        staffId: s.id,
        niy: s.niy,
        name: s.name,
        role: s.role,
        unitId: s.unitId,
        weeklySchedules: mySchedules.length,
        isHomeroom: myHomerooms.length > 0,
        homeroomNames: myHomerooms.map((c) => c.name),
        expectedTeachingSessions,
        expectedHomeroomSessions,
        missingTeachingSessions,
        teachingCount: myT.length,
        substituteCount,
        homeroomCount: myH.length,
        totalJournals: myT.length + myH.length,
        supervisedCount,
        complianceRate,
      }
    })
    .filter(Boolean)
}

// ============================================================================
// SELECTOR MODUL UPLOAD, PRATINJAU, CATATAN PERBAIKAN & APPROVAL RPP/RPM
// ============================================================================

/** Dokumen RPP/RPM milik guru yang sedang login (terisolasi per guru & unit). */
export function selectSelfRppSubmissions(state, staffOverride = null) {
  const staff = staffOverride || selectSelfStaff(state)
  if (!staff) return []
  const myNiy = normalizeIdentifier(staff.niy)
  return (state.rppSubmissions || [])
    .filter((r) => {
      if (staff.unitId && r.unitId && r.unitId !== staff.unitId) return false
      return (
        (r.teacherId != null && String(r.teacherId) === String(staff.id)) ||
        (myNiy && r.teacherNiy && normalizeIdentifier(r.teacherNiy) === myNiy)
      )
    })
    .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))
}

/**
 * Daftar RPP/RPM terisolasi berdasarkan peran & unit:
 * - Guru: hanya miliknya sendiri.
 * - Kepala Sekolah & Admin Unit: terkunci khusus ke unitnya sendiri.
 * - Superadmin: mengikuti filter unit aktif (hanya pantau).
 */
export function selectScopedRppSubmissions(state) {
  const role = selectCurrentUserRole(state)
  if (role === ROLE_GURU) {
    return selectSelfRppSubmissions(state)
  }
  if (role === ROLE_ADMIN_UNIT) return []
  const all = state.rppSubmissions || []
  if (role === ROLE_KEPALA_SEKOLAH) {
    const myUnit = state.currentUser?.unitId || selectSelfStaff(state)?.unitId || null
    if (!myUnit) return []
    return all
      .filter((r) => r.unitId === myUnit)
      .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))
  }
  return filterByActiveUnit(all, state)
    .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))
}

/** Jumlah dokumen milik guru yang berstatus 'Perlu Perbaikan' (ada catatan Kepala Sekolah). */
export function selectSelfRevisionRppCount(state, staffOverride = null) {
  return selectSelfRppSubmissions(state, staffOverride).filter((r) => r.status === 'Perlu Perbaikan').length
}

/** Jumlah dokumen guru di unit Kepala Sekolah yang berstatus 'Menunggu Review'. */
export function selectUnitPendingRppCount(state) {
  const role = selectCurrentUserRole(state)
  if (role !== ROLE_KEPALA_SEKOLAH && role !== ROLE_SUPERADMIN) return 0
  return selectScopedRppSubmissions(state).filter((r) => r.status === 'Menunggu Review').length
}

/**
 * Rekap kepatuhan unggah & persetujuan RPP/RPM seluruh guru aktif (Wali Kelas & Guru Mapel)
 * pada unit aktif untuk Tahun Ajaran dan Semester terpilih.
 */
export function selectSemesterRppCompliance(state, { academicYear = '', semester = '' } = {}) {
  const scopedStaff = selectScopedStaff(state).filter((s) => s.status === 'Aktif')
  const classes = selectScopedClasses(state).filter((c) => c.isActive !== false)
  const schedules = selectScopedSchedules(state)
  const submissions = selectScopedRppSubmissions(state).filter((r) => {
    if (academicYear && r.academicYear !== academicYear) return false
    if (semester && r.semester !== semester) return false
    return true
  })

  return scopedStaff
    .map((s) => {
      const myHomerooms = classes.filter((c) => c.homeroomTeacherId === s.id || (s.niy && c.homeroomTeacherNiy === s.niy))
      const mySchedules = schedules.filter((sch) => sch.teacherId === s.id || (s.niy && sch.teacherNiy === s.niy))
      const mySubs = submissions.filter(
        (r) =>
          (r.teacherId != null && String(r.teacherId) === String(s.id)) ||
          (s.niy && r.teacherNiy && normalizeIdentifier(r.teacherNiy) === normalizeIdentifier(s.niy))
      )
      const isTeacherRole = /guru|wali|pengajar/i.test(String(s.role || ''))
      if (!isTeacherRole && myHomerooms.length === 0 && mySchedules.length === 0 && mySubs.length === 0) {
        return null
      }
      const roleLabels = []
      if (myHomerooms.length > 0) roleLabels.push('Wali Kelas')
      if (mySchedules.length > 0) roleLabels.push('Guru Mapel')
      if (roleLabels.length === 0) roleLabels.push('Guru')

      const approvedCount = mySubs.filter((r) => r.status === 'Disetujui').length
      const pendingCount = mySubs.filter((r) => r.status === 'Menunggu Review').length
      const revisionCount = mySubs.filter((r) => r.status === 'Perlu Perbaikan').length
      return {
        staffId: s.id,
        niy: s.niy,
        name: s.name,
        role: s.role,
        unitId: s.unitId,
        roleTypes: roleLabels,
        homeroomNames: myHomerooms.map((c) => c.name),
        totalSubmitted: mySubs.length,
        approvedCount,
        pendingCount,
        revisionCount,
        overallStatus:
          mySubs.length === 0
            ? 'Belum Upload'
            : revisionCount > 0
              ? 'Perlu Perbaikan'
              : pendingCount > 0
                ? 'Menunggu Review'
                : 'Disetujui',
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
}
