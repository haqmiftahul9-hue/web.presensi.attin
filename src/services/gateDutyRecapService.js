import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  resolveOfficialKopData,
  drawOfficialKopSuratPdf,
  drawOfficialTitleAndMetaPdf,
  drawOfficialSignaturePdf,
  drawPdfPageNumbers,
  OFFICIAL_PDF_TABLE_STYLES,
} from '../utils/officialReportLayout.js'
import { buildWordHtmlDocument, downloadWordDocument, escapeHtml } from '../utils/wordExport.js'
import {
  GATE_DUTY_LABEL,
  GATE_DUTY_DEFAULT_START_TIME,
  GATE_DUTY_CUTOFF_TIME,
} from '../data/academicStudentSeed.js'
import { extractZonedParts } from './antiFakeTimeService.js'
import { isLeaveApproved } from '../data/jenisIzinCuti.js'

const BULAN_INDO = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

const HARI_INDO = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

function pad2(n) {
  return String(n).padStart(2, '0')
}

function sanitizeFilename(value) {
  return String(value || 'rekap')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'rekap'
}

export function timeStringToSeconds(hhmmss = '00:00:00') {
  const parts = String(hhmmss || '00:00:00')
    .trim()
    .split(':')
    .map((x) => Number(x) || 0)
  const h = parts[0] || 0
  const m = parts[1] || 0
  const s = parts[2] || 0
  return h * 3600 + m * 60 + s
}

function parseIsoDateUtc(dateStr) {
  const safe = String(dateStr || '').slice(0, 10)
  const parts = safe.split('-').map(Number)
  if (parts.length !== 3 || parts.some((x) => !Number.isFinite(x))) {
    const now = new Date()
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  }
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
}

function formatUtcDate(dt) {
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
}

export function formatTanggalShort(iso) {
  const [y, m, d] = String(iso || '').split('-')
  if (!y || !m || !d) return iso || '-'
  return `${d}/${m}/${y}`
}

export function formatTanggalIndo(iso) {
  const [y, m, d] = String(iso || '').split('-')
  const idx = Number(m) - 1
  if (!y || idx < 0 || idx > 11 || !d) return iso || '-'
  return `${Number(d)} ${BULAN_INDO[idx]} ${y}`
}

function formatBulanLabel(ym) {
  const [y, m] = String(ym || '').split('-')
  const idx = Number(m) - 1
  if (!y || idx < 0 || idx > 11) return ym || '-'
  return `${BULAN_INDO[idx]} ${y}`
}

function formatJamWib(isoOrTime) {
  if (!isoOrTime) return '-'
  const str = String(isoOrTime)
  if (/^\d{2}:\d{2}/.test(str)) return str.slice(0, 5)
  const parts = extractZonedParts(new Date(str).getTime(), 'WIB')
  return parts?.jamPendek || '-'
}

/**
 * Validasi ketat jadwal & rentang waktu presensi piket gerbang.
 * - Piket hanya berlaku di hari sesuai jadwal dari Kepala Sekolah / Wakasek.
 * - Presensi dibuka pukul 06:40 WIB dan ditutup tepat pukul 07:15 WIB (tanpa toleransi).
 */
export function validateGateDutyCheckInWindow({
  schedules = [],
  scheduleId = null,
  nowDate = new Date(),
  startTime = GATE_DUTY_DEFAULT_START_TIME,
  cutoffTime = GATE_DUTY_CUTOFF_TIME,
  zonaWaktu = 'WIB',
} = {}) {
  const epoch = nowDate instanceof Date ? nowDate.getTime() : Number(nowDate)
  const zoned = extractZonedParts(epoch, zonaWaktu)
  const todayIso = zoned.tanggalISO
  const nowSeconds = timeStringToSeconds(zoned.jamDetik)
  const dayOfWeek = zoned.hariIndex
  const startLabel = String(startTime || GATE_DUTY_DEFAULT_START_TIME).slice(0, 5)
  const cutoffLabel = GATE_DUTY_CUTOFF_TIME

  const activeToday = (schedules || []).filter(
    (g) => g && g.isActive !== false && Number(g.dayOfWeek) === dayOfWeek
  )

  if (activeToday.length === 0) {
    return {
      allowed: false,
      code: 'NOT_SCHEDULED_TODAY',
      todayIso,
      dayOfWeek,
      nowTime: zoned.jamPendek,
      startTime: startLabel,
      cutoff: cutoffLabel,
      schedule: null,
      message: 'Hari ini bukan jadwal piket gerbang Anda.',
    }
  }

  const targetSchedule =
    (scheduleId ? activeToday.find((g) => String(g.id) === String(scheduleId)) : null) ||
    activeToday[0]

  const effectiveStart = GATE_DUTY_DEFAULT_START_TIME
  const effectiveCutoff = String(cutoffTime || GATE_DUTY_CUTOFF_TIME).slice(0, 5) > GATE_DUTY_CUTOFF_TIME
    ? GATE_DUTY_CUTOFF_TIME
    : String(cutoffTime || GATE_DUTY_CUTOFF_TIME).slice(0, 5)
  const startSeconds = timeStringToSeconds(`${effectiveStart}:00`)
  const cutoffSeconds = timeStringToSeconds(`${effectiveCutoff}:00`)

  if (nowSeconds < startSeconds) {
    return {
      allowed: false,
      code: 'BEFORE_WINDOW',
      todayIso,
      dayOfWeek,
      nowTime: zoned.jamPendek,
      startTime: effectiveStart,
      cutoff: effectiveCutoff,
      schedule: targetSchedule,
      message: `Presensi piket gerbang dibuka pukul ${effectiveStart} – ${effectiveCutoff} WIB.`,
    }
  }

  if (nowSeconds > cutoffSeconds) {
    return {
      allowed: false,
      code: 'PAST_CUTOFF',
      todayIso,
      dayOfWeek,
      nowTime: zoned.jamPendek,
      startTime: effectiveStart,
      cutoff: effectiveCutoff,
      schedule: targetSchedule,
      message: `Batas waktu presensi piket pukul ${effectiveCutoff} WIB telah berakhir (tanpa toleransi).`,
    }
  }

  return {
    allowed: true,
    code: 'OPEN',
    todayIso,
    dayOfWeek,
    nowTime: zoned.jamPendek,
    startTime: effectiveStart,
    cutoff: effectiveCutoff,
    schedule: targetSchedule,
    message: `Presensi piket terbuka pukul ${effectiveStart} – ${effectiveCutoff} WIB.`,
  }
}

/**
 * Kunci anti-kecurangan: kehadiran piket hanya sah untuk HARI INI (jam server, zona institusi).
 * Menolak tanggal kemarin/lampau, besok/mendatang, check-in yang tanggalnya tidak sama
 * dengan tanggal piket, dan hari-dalam-minggu yang tidak cocok.
 */
export function validateGateDutySameDaySubmission({
  dutyDate,
  checkInTime = null,
  dayOfWeek = null,
  nowMs = Date.now(),
  zonaWaktu = 'WIB',
} = {}) {
  const todayParts = extractZonedParts(Number(nowMs), zonaWaktu)
  const todayIso = todayParts.tanggalISO
  const date = String(dutyDate || '').slice(0, 10)
  const fail = (code, message) => ({ ok: false, code, message, todayIso })
  if (!date) return fail('DATE_REQUIRED', 'Tanggal piket wajib diisi.')
  if (date < todayIso) return fail('PAST_DATE_FORBIDDEN', 'Kehadiran piket tidak dapat diisi untuk hari sebelumnya.')
  if (date > todayIso) return fail('FUTURE_DATE_FORBIDDEN', 'Kehadiran piket tidak dapat diisi untuk hari setelahnya.')
  if (checkInTime) {
    const t = new Date(checkInTime).getTime()
    if (Number.isFinite(t) && extractZonedParts(t, zonaWaktu).tanggalISO !== todayIso) {
      return fail('CHECKIN_DATE_MISMATCH', 'Waktu presensi piket harus pada hari ini.')
    }
  }
  if (dayOfWeek != null && Number(dayOfWeek) !== todayParts.hariIndex) {
    return fail('DAY_MISMATCH', 'Hari piket tidak sesuai dengan hari ini.')
  }
  return { ok: true, code: 'OK', message: 'Tanggal piket valid (hari ini).', todayIso }
}

export const GATE_RECAP_PERIODS = [
  { value: 'daily', label: 'Harian' },
  { value: 'monthly', label: 'Bulanan' },
  { value: 'range', label: 'Rentang Tanggal' },
]

/**
 * Resolusi rentang tanggal [startDate, endDate] tanpa pergeseran zona waktu.
 */
export function resolveGateDutyPeriodRange({
  periodType = 'daily',
  date = '',
  month = '',
  startDate = '',
  endDate = '',
} = {}) {
  const zonedToday = extractZonedParts(Date.now(), 'WIB').tanggalISO
  const refDate = String(date || zonedToday).slice(0, 10)
  const refMonth = String(month || refDate.slice(0, 7)).slice(0, 7)

  if (periodType === 'monthly') {
    const [yStr, mStr] = refMonth.split('-')
    const year = Number(yStr) || Number(zonedToday.slice(0, 4))
    const mNum = Number(mStr) || 1
    const lastDay = new Date(Date.UTC(year, mNum, 0)).getUTCDate()
    const s = `${year}-${pad2(mNum)}-01`
    const e = `${year}-${pad2(mNum)}-${pad2(lastDay)}`
    return {
      periodType: 'monthly',
      startDate: s,
      endDate: e,
      label: `Bulanan (${formatBulanLabel(`${year}-${pad2(mNum)}`)})`,
    }
  }

  if (periodType === 'range') {
    const rawStart = String(startDate || refDate).slice(0, 10)
    const rawEnd = String(endDate || rawStart).slice(0, 10)
    const s = rawStart <= rawEnd ? rawStart : rawEnd
    const e = rawStart <= rawEnd ? rawEnd : rawStart
    return {
      periodType: 'range',
      startDate: s,
      endDate: e,
      label: `Rentang ${formatTanggalShort(s)} - ${formatTanggalShort(e)}`,
    }
  }

  return {
    periodType: 'daily',
    startDate: refDate,
    endDate: refDate,
    label: `Harian (${HARI_INDO[parseIsoDateUtc(refDate).getUTCDay()]}, ${formatTanggalIndo(refDate)})`,
  }
}

function buildHolidaySet(holidays = [], unitId = null) {
  const set = new Set()
  ;(holidays || []).forEach((h) => {
    const d = String(h?.date || h?.tanggal || '').slice(0, 10)
    if (!d) return
    if (!h.unitId || !unitId || h.unitId === unitId) set.add(d)
  })
  return set
}

function buildApprovedLeaveIndex(leaves = []) {
  const items = (leaves || []).filter((l) => l && isLeaveApproved(l.status))
  return (staffId, isoDate) => {
    return items.some((l) => {
      if (String(l.staffId) !== String(staffId)) return false
      const start = String(l.mulai || l.startDate || '').slice(0, 10)
      const end = String(l.selesai || l.endDate || start).slice(0, 10)
      return start && isoDate >= start && isoDate <= end
    })
  }
}

/**
 * Menghitung rekap kepatuhan piket gerbang guru/pegawai untuk periode Harian, Bulanan, atau Rentang Tanggal.
 */
export function buildUnitGateDutyRecap({
  schedules = [],
  attendances = [],
  logs = [],
  leaves = [],
  holidays = [],
  staffList = [],
  unitId = 'sd',
  periodType = 'daily',
  date = '',
  month = '',
  startDate = '',
  endDate = '',
  shiftFilter = 'all',
  staffFilter = 'all',
  nowDate = new Date(),
} = {}) {
  const period = resolveGateDutyPeriodRange({ periodType, date, month, startDate, endDate })
  const zonedNow = extractZonedParts(nowDate instanceof Date ? nowDate.getTime() : Number(nowDate), 'WIB')
  const todayIso = zonedNow.tanggalISO
  const nowSeconds = timeStringToSeconds(zonedNow.jamDetik)

  const holidaySet = buildHolidaySet(holidays, unitId)
  const hasApprovedLeave = buildApprovedLeaveIndex(leaves)
  const staffMap = new Map((staffList || []).map((s) => [String(s.id), s]))

  const scopedSchedules = (schedules || []).filter((g) => {
    if (!g || g.isActive === false) return false
    if (unitId && unitId !== 'all' && g.unitId !== unitId) return false
    if (shiftFilter !== 'all' && GATE_DUTY_LABEL !== shiftFilter && g.shiftName !== shiftFilter) return false
    if (staffFilter !== 'all' && String(g.staffId) !== String(staffFilter)) return false
    return true
  })

  // Indeks kehadiran aktual berdasarkan unitId:staffId:dutyDate (normalisasi data lama 'Pagi' -> 'Piket')
  const attendanceMap = new Map()
  ;(attendances || []).forEach((a) => {
    if (!a) return
    if (unitId && unitId !== 'all' && a.unitId !== unitId) return
    const key = `${a.unitId}:${a.staffId}:${String(a.dutyDate).slice(0, 10)}`
    attendanceMap.set(key, a)
  })

  const filteredLogs = (logs || []).filter((l) => {
    if (!l) return false
    if (unitId && unitId !== 'all' && l.unitId !== unitId) return false
    const d = String(l.logDate || '').slice(0, 10)
    if (d < period.startDate || d > period.endDate) return false
    if (staffFilter !== 'all' && String(l.recordedByStaffId) !== String(staffFilter)) return false
    return true
  })

  const logCountByDateStaff = new Map()
  filteredLogs.forEach((l) => {
    const key = `${String(l.logDate).slice(0, 10)}:${l.recordedByStaffId || ''}`
    logCountByDateStaff.set(key, (logCountByDateStaff.get(key) || 0) + 1)
  })

  const dailyRows = []
  const staffAcc = new Map()

  const ensureStaffEntry = (sch) => {
    const key = String(sch.staffId)
    if (!staffAcc.has(key)) {
      const st = staffMap.get(key)
      const allMySchedules = (schedules || [])
        .filter((x) => x && x.isActive !== false && String(x.staffId) === key && (!unitId || unitId === 'all' || x.unitId === unitId))
        .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
      const uniqueDays = Array.from(new Set(allMySchedules.map((x) => x.dayName)))
      staffAcc.set(key, {
        staffId: sch.staffId,
        staffName: st?.name || sch.staffName || '-',
        staffNiy: st?.niy || sch.staffNiy || '-',
        staffRole: st?.role || 'Guru / Pegawai',
        unitId: sch.unitId,
        weeklyFrequency: allMySchedules.length,
        scheduledDaysLabel: uniqueDays.join(', ') || '-',
        requiredCount: 0,
        hadirCount: 0,
        izinCount: 0,
        absentCount: 0,
        pendingCount: 0,
        incidentLogsCount: 0,
      })
    }
    return staffAcc.get(key)
  }

  // Pastikan seluruh petugas yang memiliki jadwal pada filter ikut muncul meski periode pendek
  scopedSchedules.forEach((sch) => ensureStaffEntry(sch))

  const startDt = parseIsoDateUtc(period.startDate)
  const endDt = parseIsoDateUtc(period.endDate)
  const maxDays = 366
  let dayStep = 0

  for (let cur = new Date(startDt.getTime()); cur <= endDt && dayStep < maxDays; cur = new Date(cur.getTime() + 86400000)) {
    dayStep += 1
    const isoDate = formatUtcDate(cur)
    const dow = cur.getUTCDay()
    if (dow === 0 || holidaySet.has(isoDate)) continue

    const daySchedules = scopedSchedules
      .filter((g) => Number(g.dayOfWeek) === dow)
      .sort((a, b) => String(a.staffName || '').localeCompare(String(b.staffName || ''), 'id'))

    daySchedules.forEach((sch) => {
      const staffEntry = ensureStaffEntry(sch)
      const attKey = `${sch.unitId}:${sch.staffId}:${isoDate}`
      const att = attendanceMap.get(attKey) || null
      const effectiveCutoff = GATE_DUTY_CUTOFF_TIME
      const cutoffSec = timeStringToSeconds(`${effectiveCutoff}:00`)

      let status = 'Belum Piket'
      if (att) {
        status = 'Hadir'
        staffEntry.hadirCount += 1
        staffEntry.requiredCount += 1
      } else if (hasApprovedLeave(sch.staffId, isoDate)) {
        status = 'Izin/Cuti'
        staffEntry.izinCount += 1
        staffEntry.requiredCount += 1
      } else if (isoDate < todayIso || (isoDate === todayIso && nowSeconds > cutoffSec)) {
        status = 'Tidak Hadir'
        staffEntry.absentCount += 1
        staffEntry.requiredCount += 1
      } else {
        status = 'Menunggu Piket'
        staffEntry.pendingCount += 1
      }

      const logsOnDay = logCountByDateStaff.get(`${isoDate}:${sch.staffId}`) || 0
      staffEntry.incidentLogsCount += logsOnDay

      dailyRows.push({
        dutyDate: isoDate,
        dayName: HARI_INDO[dow] || sch.dayName,
        unitId: sch.unitId,
        scheduleId: sch.id,
        shiftName: GATE_DUTY_LABEL,
        scheduledWindow: `${GATE_DUTY_DEFAULT_START_TIME} - ${effectiveCutoff}`,
        staffId: sch.staffId,
        staffName: staffEntry.staffName,
        staffNiy: staffEntry.staffNiy,
        status,
        checkInTimeLabel: att?.checkInTime ? formatJamWib(att.checkInTime) : '-',
        distanceMeters: att?.distanceMeters != null ? Math.round(Number(att.distanceMeters)) : null,
        locationName: att?.locationName || '-',
        notes: att?.notes || '',
        logsCount: logsOnDay,
      })
    })
  }

  const staffSummaryRows = Array.from(staffAcc.values())
    .map((entry, idx) => {
      const effectiveRequired = Math.max(0, entry.requiredCount - entry.izinCount)
      const compliancePct = effectiveRequired > 0
        ? Math.round((entry.hadirCount / effectiveRequired) * 100)
        : (entry.hadirCount > 0 ? 100 : 0)
      return {
        no: idx + 1,
        ...entry,
        compliancePct,
      }
    })
    .sort((a, b) => String(a.staffName).localeCompare(String(b.staffName), 'id'))
    .map((row, idx) => ({ ...row, no: idx + 1 }))

  const totals = staffSummaryRows.reduce(
    (acc, r) => {
      acc.totalRequired += r.requiredCount
      acc.totalHadir += r.hadirCount
      acc.totalIzin += r.izinCount
      acc.totalAbsent += r.absentCount
      acc.totalPending += r.pendingCount
      acc.totalLogs += r.incidentLogsCount
      return acc
    },
    { totalRequired: 0, totalHadir: 0, totalIzin: 0, totalAbsent: 0, totalPending: 0, totalLogs: 0 }
  )

  const effectiveTotal = Math.max(0, totals.totalRequired - totals.totalIzin)
  totals.compliancePct = effectiveTotal > 0 ? Math.round((totals.totalHadir / effectiveTotal) * 100) : 0
  totals.totalStaff = staffSummaryRows.length

  return {
    period,
    dailyRows,
    staffSummaryRows,
    filteredLogs,
    totals,
  }
}

export function buildPersonalGateDutyRecap({
  schedules = [],
  attendances = [],
  logs = [],
  leaves = [],
  holidays = [],
  staff = null,
  periodType = 'monthly',
  date = '',
  month = '',
  startDate = '',
  endDate = '',
  nowDate = new Date(),
} = {}) {
  if (!staff) {
    return {
      period: resolveGateDutyPeriodRange({ periodType, date, month, startDate, endDate }),
      dailyRows: [],
      staffSummaryRows: [],
      filteredLogs: [],
      totals: { totalRequired: 0, totalHadir: 0, totalIzin: 0, totalAbsent: 0, totalPending: 0, totalLogs: 0, compliancePct: 0, totalStaff: 0 },
    }
  }
  return buildUnitGateDutyRecap({
    schedules,
    attendances,
    logs,
    leaves,
    holidays,
    staffList: [staff],
    unitId: staff.unitId || 'sd',
    periodType,
    date,
    month,
    startDate,
    endDate,
    staffFilter: staff.id,
    nowDate,
  })
}

/**
 * Ekspor PDF Resmi Rekap Piket Pribadi Guru / Pegawai.
 */
export function exportPersonalGateDutyPdf({
  recap,
  staff = {},
  unitObj = null,
  settings = {},
  gateSettings = null,
} = {}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const kop = resolveOfficialKopData({
    settings,
    unitObj,
    unitId: staff.unitId || unitObj?.id,
    unitLabel: unitObj?.nama,
  })

  const summary = recap?.staffSummaryRows?.[0]
  let cursorY = drawOfficialKopSuratPdf(doc, kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: 'LAPORAN REKAPITULASI PIKET GERBANG PRIBADI',
    subtitle: recap?.period?.label || 'Rekap Piket Gerbang',
    startY: cursorY,
    metaPairs: [
      { label: 'Nama Pegawai', value: staff.name || '-' },
      { label: 'NIY', value: staff.niy || '-' },
      { label: 'Jabatan', value: staff.role || 'Guru / Pegawai' },
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Jadwal Piket', value: summary ? `${summary.weeklyFrequency}x/minggu (${summary.scheduledDaysLabel})` : '-' },
      { label: 'Waktu Piket', value: `${GATE_DUTY_DEFAULT_START_TIME} – ${GATE_DUTY_CUTOFF_TIME} WIB (Ceklis Radius)` },
      { label: 'Kehadiran Piket', value: `${recap?.totals?.totalHadir ?? 0} dari ${recap?.totals?.totalRequired ?? 0} jadwal (${recap?.totals?.compliancePct ?? 0}%)` },
      { label: 'Izin / Tidak Hadir', value: `Izin: ${recap?.totals?.totalIzin ?? 0} • Tidak Hadir: ${recap?.totals?.totalAbsent ?? 0}` },
    ],
  })

  autoTable(doc, {
    ...OFFICIAL_PDF_TABLE_STYLES,
    startY: cursorY,
    margin: { left: 15, right: 15 },
    tableWidth: 180,
    head: [['No', 'Hari & Tanggal', 'Jadwal (WIB)', 'Jam Hadir', 'Lokasi GPS', 'Status', 'Catatan']],
    body: (recap?.dailyRows || []).length > 0
      ? recap.dailyRows.map((r, i) => [
          i + 1,
          `${r.dayName}, ${formatTanggalShort(r.dutyDate)}`,
          r.scheduledWindow,
          r.checkInTimeLabel !== '-' ? `${r.checkInTimeLabel} WIB` : '-',
          r.distanceMeters != null ? `${r.distanceMeters} m` : '-',
          r.status,
          r.notes || '-',
        ])
      : [['-', 'Tidak ada jadwal piket pada periode ini', '-', '-', '-', '-', '-']],
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { halign: 'left', cellWidth: 33 },
      2: { halign: 'center', cellWidth: 24 },
      3: { halign: 'center', cellWidth: 22 },
      4: { halign: 'center', cellWidth: 18 },
      5: { halign: 'center', cellWidth: 24, fontStyle: 'bold' },
      6: { halign: 'left', cellWidth: 50 },
    },
  })

  if ((recap?.filteredLogs || []).length > 0) {
    let nextY = (doc.lastAutoTable?.finalY || cursorY) + 7
    if (nextY + 25 > doc.internal.pageSize.getHeight() - 20) {
      doc.addPage()
      nextY = 20
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(15, 23, 42)
    doc.text('Catatan Kejadian Gerbang (Opsional)', 15, nextY)

    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: nextY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 180,
      head: [['No', 'Tanggal', 'Kategori', 'Siswa / Kelas', 'Keterangan']],
      body: recap.filteredLogs.map((l, idx) => [
        idx + 1,
        formatTanggalShort(l.logDate),
        l.logType,
        l.studentName ? `${l.studentName} (${l.className || '-'})` : '-',
        l.reason || '-',
      ]),
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        1: { halign: 'center', cellWidth: 23 },
        2: { halign: 'left', cellWidth: 30 },
        3: { halign: 'left', cellWidth: 44 },
        4: { halign: 'left', cellWidth: 74 },
      },
    })
  }

  drawOfficialSignaturePdf(doc, {
    leftTop: 'Mengetahui,',
    leftRole: `Kepala ${kop.unitNama},`,
    leftName: kop.principalName,
    rightCity: kop.city,
    rightRole: 'Guru / Pegawai Petugas Piket,',
    rightName: staff.name || '_______________________',
  })
  drawPdfPageNumbers(doc)

  const staffTag = sanitizeFilename(staff.name || 'Pegawai')
  const startTag = sanitizeFilename(recap?.period?.startDate || 'rekap')
  doc.save(`Rekap_Piket_Pribadi_${staffTag}_${startTag}.pdf`)
}

/**
 * Ekspor PDF Resmi Rekap Piket Gerbang Unit (Kepala Sekolah / Wakil Kepala Sekolah).
 * Mendukung mode Harian, Bulanan, dan Rentang Tanggal dengan hasil tata letak resmi.
 */
export function exportUnitGateDutyPdf({
  recap,
  meta = {},
  includeIncidentLogs = true,
} = {}) {
  const isDaily = recap?.period?.periodType === 'daily'
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const kop = resolveOfficialKopData({
    settings: meta.settings,
    unitObj: meta.unitObj,
    unitId: meta.unitId,
    unitLabel: meta.unitName,
    principalName: meta.principalName,
  })

  const totals = recap?.totals || {}
  const vpName = meta.vicePrincipalName || meta.gateSettings?.vicePrincipalName || ''
  const vpTitle = meta.vicePrincipalTitle || meta.gateSettings?.vicePrincipalTitle || 'Wakil Kepala Sekolah'

  let cursorY = drawOfficialKopSuratPdf(doc, kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: 'REKAPITULASI KEHADIRAN PIKET GERBANG',
    subtitle: recap?.period?.label || 'Rekap Piket Gerbang Sekolah',
    startY: cursorY,
    metaPairs: [
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Periode', value: recap?.period?.label || '-' },
      { label: 'Waktu Piket', value: `${GATE_DUTY_DEFAULT_START_TIME} – ${GATE_DUTY_CUTOFF_TIME} WIB (Ceklis Radius)` },
      { label: 'Jumlah Petugas', value: `${totals.totalStaff ?? 0} guru/pegawai` },
      { label: 'Rekap Kehadiran', value: `Hadir: ${totals.totalHadir ?? 0} • Izin: ${totals.totalIzin ?? 0} • Tidak Hadir: ${totals.totalAbsent ?? 0}` },
      { label: 'Kepatuhan Unit', value: `${totals.compliancePct ?? 0}%` },
    ],
  })

  if (isDaily) {
    // Mode Harian: langsung tabel kehadiran petugas pada hari tersebut
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY,
      margin: { left: 15, right: 15 },
      tableWidth: 180,
      head: [['No', 'Nama Guru / Pegawai', 'NIY', 'Jadwal (WIB)', 'Jam Hadir', 'Jarak GPS', 'Status', 'Catatan']],
      body: (recap?.dailyRows || []).length > 0
        ? recap.dailyRows.map((r, idx) => [
            idx + 1,
            r.staffName,
            r.staffNiy,
            r.scheduledWindow,
            r.checkInTimeLabel !== '-' ? `${r.checkInTimeLabel} WIB` : '-',
            r.distanceMeters != null ? `${r.distanceMeters} m` : '-',
            r.status,
            r.notes || '-',
          ])
        : [['-', 'Tidak ada petugas piket terjadwal pada tanggal ini', '-', '-', '-', '-', '-', '-']],
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        1: { halign: 'left', cellWidth: 42 },
        2: { halign: 'center', cellWidth: 21 },
        3: { halign: 'center', cellWidth: 23 },
        4: { halign: 'center', cellWidth: 19 },
        5: { halign: 'center', cellWidth: 16 },
        6: { halign: 'center', cellWidth: 22, fontStyle: 'bold' },
        7: { halign: 'left', cellWidth: 28 },
      },
    })
  } else {
    // Mode Bulanan / Rentang Tanggal: Tabel I Rekapitulasi per Pegawai + Tabel II Rincian Harian
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(15, 23, 42)
    doc.text('I. Ringkasan Kepatuhan Piket per Guru / Pegawai', 15, cursorY)

    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 180,
      head: [['No', 'Nama Guru / Pegawai', 'NIY', 'Jadwal / Minggu', 'Wajib', 'Hadir', 'Izin', 'Tidak Hadir', '%']],
      body: (recap?.staffSummaryRows || []).length > 0
        ? recap.staffSummaryRows.map((r) => [
            r.no,
            r.staffName,
            r.staffNiy,
            `${r.weeklyFrequency}x (${r.scheduledDaysLabel})`,
            r.requiredCount,
            r.hadirCount,
            r.izinCount,
            r.absentCount,
            `${r.compliancePct}%`,
          ])
        : [['-', 'Belum ada jadwal piket yang ditetapkan', '-', '-', 0, 0, 0, 0, '0%']],
      foot: [[
        '',
        'TOTAL UNIT',
        '',
        '',
        totals.totalRequired ?? 0,
        totals.totalHadir ?? 0,
        totals.totalIzin ?? 0,
        totals.totalAbsent ?? 0,
        `${totals.compliancePct ?? 0}%`,
      ]],
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { halign: 'left', cellWidth: 44 },
        2: { halign: 'center', cellWidth: 20 },
        3: { halign: 'left', cellWidth: 42 },
        4: { halign: 'center', cellWidth: 12 },
        5: { halign: 'center', cellWidth: 12 },
        6: { halign: 'center', cellWidth: 11 },
        7: { halign: 'center', cellWidth: 17 },
        8: { halign: 'center', cellWidth: 14, fontStyle: 'bold' },
      },
    })

    if ((recap?.dailyRows || []).length > 0) {
      let detailY = (doc.lastAutoTable?.finalY || cursorY) + 8
      if (detailY + 28 > doc.internal.pageSize.getHeight() - 20) {
        doc.addPage()
        detailY = 20
      }
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9.5)
      doc.setTextColor(15, 23, 42)
      doc.text('II. Rincian Pelaksanaan Piket Harian', 15, detailY)

      autoTable(doc, {
        ...OFFICIAL_PDF_TABLE_STYLES,
        startY: detailY + 3,
        margin: { left: 15, right: 15 },
        tableWidth: 180,
        head: [['No', 'Tanggal', 'Petugas Piket', 'Jadwal', 'Jam Hadir', 'Jarak', 'Status']],
        body: recap.dailyRows.map((r, idx) => [
          idx + 1,
          `${r.dayName}, ${formatTanggalShort(r.dutyDate)}`,
          r.staffName,
          r.scheduledWindow,
          r.checkInTimeLabel !== '-' ? `${r.checkInTimeLabel} WIB` : '-',
          r.distanceMeters != null ? `${r.distanceMeters} m` : '-',
          r.status,
        ]),
        columnStyles: {
          0: { halign: 'center', cellWidth: 9 },
          1: { halign: 'left', cellWidth: 33 },
          2: { halign: 'left', cellWidth: 48 },
          3: { halign: 'center', cellWidth: 24 },
          4: { halign: 'center', cellWidth: 21 },
          5: { halign: 'center', cellWidth: 18 },
          6: { halign: 'center', cellWidth: 27, fontStyle: 'bold' },
        },
      })
    }
  }

  if (includeIncidentLogs && (recap?.filteredLogs || []).length > 0) {
    let logsY = (doc.lastAutoTable?.finalY || cursorY) + 8
    if (logsY + 28 > doc.internal.pageSize.getHeight() - 20) {
      doc.addPage()
      logsY = 20
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(15, 23, 42)
    doc.text(
      isDaily ? 'II. Catatan Kejadian Gerbang (Opsional)' : 'III. Catatan Kejadian Gerbang (Opsional)',
      15,
      logsY,
    )

    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: logsY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 180,
      head: [['No', 'Tanggal', 'Kategori', 'Siswa / Kelas', 'Keterangan', 'Petugas']],
      body: recap.filteredLogs.map((l, idx) => [
        idx + 1,
        formatTanggalShort(l.logDate),
        l.logType,
        l.studentName ? `${l.studentName} (${l.className || '-'})` : '-',
        l.reason || '-',
        l.recordedByName || '-',
      ]),
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { halign: 'center', cellWidth: 21 },
        2: { halign: 'left', cellWidth: 27 },
        3: { halign: 'left', cellWidth: 36 },
        4: { halign: 'left', cellWidth: 53 },
        5: { halign: 'left', cellWidth: 35 },
      },
    })
  }

  const rightRoleLabel = meta.signerRightRole || (vpName ? `${vpTitle},` : 'Koordinator Piket Gerbang,')
  const rightNameLabel = meta.signerRightName || vpName || meta.actorName || '_______________________'

  drawOfficialSignaturePdf(doc, {
    leftTop: 'Mengetahui,',
    leftRole: `Kepala ${kop.unitNama},`,
    leftName: kop.principalName,
    rightCity: kop.city,
    rightRole: rightRoleLabel,
    rightName: rightNameLabel,
  })
  drawPdfPageNumbers(doc)

  const unitTag = sanitizeFilename(kop.acronym || meta.unitId || 'Unit')
  const periodTag = sanitizeFilename(recap?.period?.periodType || 'rekap')
  const dateTag = sanitizeFilename(recap?.period?.startDate || 'tanggal')
  doc.save(`Rekap_Piket_Gerbang_${unitTag}_${periodTag}_${dateTag}.pdf`)
}

/**
 * Membangun HTML Word/Pratinjau A4 Portrait untuk Rekap Piket Gerbang Pribadi.
 */
export function buildPersonalGateDutyWordHtml({
  recap,
  staff = {},
  unitObj = null,
  settings = {},
} = {}) {
  const kop = resolveOfficialKopData({
    settings,
    unitObj,
    unitId: staff.unitId || unitObj?.id,
    unitLabel: unitObj?.nama,
  })
  const summary = recap?.staffSummaryRows?.[0]
  const rows = recap?.dailyRows || []
  const logs = recap?.filteredLogs || []

  const bodyRowsHtml = rows.length > 0
    ? rows
        .map(
          (r, i) => `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td>${escapeHtml(r.dayName)}, ${escapeHtml(formatTanggalShort(r.dutyDate))}</td>
            <td style="text-align:center;">${escapeHtml(r.scheduledWindow)}</td>
            <td style="text-align:center;">${r.checkInTimeLabel !== '-' ? `${escapeHtml(r.checkInTimeLabel)} WIB` : '-'}</td>
            <td style="text-align:center;">${r.distanceMeters != null ? `${r.distanceMeters} m` : '-'}</td>
            <td style="text-align:center;font-weight:bold;">${escapeHtml(r.status)}</td>
            <td>${escapeHtml(r.notes || '-')}</td>
          </tr>
        `,
        )
        .join('')
    : '<tr><td colspan="7" style="text-align:center;">Tidak ada jadwal piket pada periode ini.</td></tr>'

  const parts = [
    `
    <table class="data-table">
      <colgroup>
        <col style="width:6%;" />
        <col style="width:19%;" />
        <col style="width:14%;" />
        <col style="width:12%;" />
        <col style="width:10%;" />
        <col style="width:14%;" />
        <col style="width:25%;" />
      </colgroup>
      <thead>
        <tr>
          <th style="text-align:center;">No</th>
          <th>Hari &amp; Tanggal</th>
          <th style="text-align:center;">Waktu Piket</th>
          <th style="text-align:center;">Jam Hadir</th>
          <th style="text-align:center;">Jarak GPS</th>
          <th style="text-align:center;">Status</th>
          <th>Catatan</th>
        </tr>
      </thead>
      <tbody>${bodyRowsHtml}</tbody>
    </table>
    `,
  ]

  if (logs.length > 0) {
    const logRowsHtml = logs
      .map(
        (l, idx) => `
        <tr class="${idx % 2 === 1 ? 'alt' : ''}">
          <td style="text-align:center;">${idx + 1}</td>
          <td style="text-align:center;">${escapeHtml(formatTanggalShort(l.logDate))}</td>
          <td>${escapeHtml(l.logType)}</td>
          <td>${escapeHtml(l.studentName ? `${l.studentName} (${l.className || '-'})` : '-')}</td>
          <td>${escapeHtml(l.reason || '-')}</td>
        </tr>
      `,
      )
      .join('')
    parts.push(`
      <h2 class="sec-title">Catatan Kejadian Gerbang (Opsional)</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:6%;" />
          <col style="width:14%;" />
          <col style="width:18%;" />
          <col style="width:24%;" />
          <col style="width:38%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">Tanggal</th>
            <th>Kategori</th>
            <th>Siswa / Kelas</th>
            <th>Keterangan</th>
          </tr>
        </thead>
        <tbody>${logRowsHtml}</tbody>
      </table>
    `)
  }

  const tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  return buildWordHtmlDocument({
    kopData: kop,
    title: 'LAPORAN REKAPITULASI PIKET GERBANG PRIBADI',
    subtitle: recap?.period?.label || 'Rekap Piket Gerbang',
    orientation: 'portrait',
    metaPairs: [
      { label: 'Nama Pegawai', value: staff.name || '-' },
      { label: 'NIY', value: staff.niy || '-' },
      { label: 'Jabatan', value: staff.role || 'Guru / Pegawai' },
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Jadwal Piket', value: summary ? `${summary.weeklyFrequency}x/minggu (${summary.scheduledDaysLabel})` : '-' },
      { label: 'Waktu Piket', value: `${GATE_DUTY_DEFAULT_START_TIME} – ${GATE_DUTY_CUTOFF_TIME} WIB (Ceklis Radius)` },
      { label: 'Kehadiran Piket', value: `${recap?.totals?.totalHadir ?? 0} dari ${recap?.totals?.totalRequired ?? 0} jadwal (${recap?.totals?.compliancePct ?? 0}%)` },
      { label: 'Izin / Tidak Hadir', value: `Izin: ${recap?.totals?.totalIzin ?? 0} • Tidak Hadir: ${recap?.totals?.totalAbsent ?? 0}` },
    ],
    bodyHtml: parts.join(''),
    signature: {
      leftTop: 'Mengetahui,',
      leftRole: `Kepala ${kop.unitNama},`,
      leftName: kop.principalName,
      rightTop: `${kop.city}, ${tglCetak}`,
      rightRole: 'Guru / Pegawai Petugas Piket,',
      rightName: staff.name || '_______________________',
    },
  })
}

export function exportPersonalGateDutyWord(params = {}) {
  const html = buildPersonalGateDutyWordHtml(params)
  const staffTag = sanitizeFilename(params?.staff?.name || 'Pegawai')
  const startTag = sanitizeFilename(params?.recap?.period?.startDate || 'rekap')
  downloadWordDocument({
    html,
    filename: `Rekap_Piket_Pribadi_${staffTag}_${startTag}.doc`,
  })
}

export function buildPersonalGateDutyExcelSheets({ recap } = {}) {
  const dailyCols = ['No', 'Tanggal', 'Hari', 'Jenis', 'Waktu Piket (WIB)', 'Jam Hadir', 'Jarak GPS (m)', 'Status', 'Catatan']
  const dailyRows = (recap?.dailyRows || []).map((r, idx) => ({
    No: idx + 1,
    Tanggal: r.dutyDate,
    Hari: r.dayName,
    Jenis: GATE_DUTY_LABEL,
    'Waktu Piket (WIB)': r.scheduledWindow,
    'Jam Hadir': r.checkInTimeLabel,
    'Jarak GPS (m)': r.distanceMeters ?? '-',
    Status: r.status,
    Catatan: r.notes || '-',
  }))

  const sheets = [
    { name: 'Rincian Kehadiran Piket', columns: dailyCols, rows: dailyRows },
  ]

  if ((recap?.filteredLogs || []).length > 0) {
    const logCols = ['No', 'Tanggal', 'Kategori', 'Siswa', 'Kelas', 'Terlambat (mnt)', 'Keterangan', 'Tindak Lanjut']
    sheets.push({
      name: 'Catatan Kejadian Opsional',
      columns: logCols,
      rows: recap.filteredLogs.map((l, idx) => ({
        No: idx + 1,
        Tanggal: l.logDate,
        Kategori: l.logType,
        Siswa: l.studentName || '-',
        Kelas: l.className || '-',
        'Terlambat (mnt)': l.lateMinutes || 0,
        Keterangan: l.reason || '-',
        'Tindak Lanjut': l.followUp || '-',
      })),
    })
  }
  return sheets
}

export function exportPersonalGateDutyExcel({ recap, staff = {} } = {}) {
  const wb = XLSX.utils.book_new()
  const sheets = buildPersonalGateDutyExcelSheets({ recap })
  sheets.forEach((sh) => {
    const data = sh.rows.length > 0 ? sh.rows : [{ Keterangan: `Tidak ada data pada sheet ${sh.name}` }]
    const ws = XLSX.utils.json_to_sheet(data)
    XLSX.utils.book_append_sheet(wb, ws, sh.name)
  })
  const staffTag = sanitizeFilename(staff.name || 'Pegawai')
  const startTag = sanitizeFilename(recap?.period?.startDate || new Date().toISOString().slice(0, 10))
  XLSX.writeFile(wb, `Rekap_Piket_Pribadi_${staffTag}_${startTag}.xlsx`)
}

/**
 * Membangun HTML Word/Pratinjau A4 Portrait untuk Rekap Piket Gerbang Unit.
 */
export function buildUnitGateDutyWordHtml({
  recap,
  meta = {},
  includeIncidentLogs = true,
} = {}) {
  const isDaily = recap?.period?.periodType === 'daily'
  const kop = resolveOfficialKopData({
    settings: meta.settings,
    unitObj: meta.unitObj,
    unitId: meta.unitId,
    unitLabel: meta.unitName,
    principalName: meta.principalName,
  })
  const totals = recap?.totals || {}
  const vpName = meta.vicePrincipalName || meta.gateSettings?.vicePrincipalName || ''
  const vpTitle = meta.vicePrincipalTitle || meta.gateSettings?.vicePrincipalTitle || 'Wakil Kepala Sekolah'
  const parts = []

  if (isDaily) {
    const dailyHtml = (recap?.dailyRows || []).length > 0
      ? recap.dailyRows
          .map(
            (r, idx) => `
            <tr class="${idx % 2 === 1 ? 'alt' : ''}">
              <td style="text-align:center;">${idx + 1}</td>
              <td>${escapeHtml(r.staffName)}</td>
              <td style="text-align:center;">${escapeHtml(r.staffNiy)}</td>
              <td style="text-align:center;">${escapeHtml(r.scheduledWindow)}</td>
              <td style="text-align:center;">${r.checkInTimeLabel !== '-' ? `${escapeHtml(r.checkInTimeLabel)} WIB` : '-'}</td>
              <td style="text-align:center;">${r.distanceMeters != null ? `${r.distanceMeters} m` : '-'}</td>
              <td style="text-align:center;font-weight:bold;">${escapeHtml(r.status)}</td>
              <td>${escapeHtml(r.notes || '-')}</td>
            </tr>
          `,
          )
          .join('')
      : '<tr><td colspan="8" style="text-align:center;">Tidak ada petugas piket terjadwal pada tanggal ini.</td></tr>'
    parts.push(`
      <table class="data-table">
        <colgroup>
          <col style="width:5%;" />
          <col style="width:24%;" />
          <col style="width:12%;" />
          <col style="width:12%;" />
          <col style="width:10%;" />
          <col style="width:9%;" />
          <col style="width:12%;" />
          <col style="width:16%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th>Nama Guru / Pegawai</th>
            <th style="text-align:center;">NIY</th>
            <th style="text-align:center;">Waktu Piket</th>
            <th style="text-align:center;">Jam Hadir</th>
            <th style="text-align:center;">Jarak GPS</th>
            <th style="text-align:center;">Status</th>
            <th>Catatan</th>
          </tr>
        </thead>
        <tbody>${dailyHtml}</tbody>
      </table>
    `)
  } else {
    const summaryHtml = (recap?.staffSummaryRows || []).length > 0
      ? recap.staffSummaryRows
          .map(
            (r, idx) => `
            <tr class="${idx % 2 === 1 ? 'alt' : ''}">
              <td style="text-align:center;">${r.no}</td>
              <td>${escapeHtml(r.staffName)}</td>
              <td style="text-align:center;">${escapeHtml(r.staffNiy)}</td>
              <td>${r.weeklyFrequency}x (${escapeHtml(r.scheduledDaysLabel)})</td>
              <td style="text-align:center;">${r.requiredCount}</td>
              <td style="text-align:center;">${r.hadirCount}</td>
              <td style="text-align:center;">${r.izinCount}</td>
              <td style="text-align:center;">${r.absentCount}</td>
              <td style="text-align:center;font-weight:bold;">${r.compliancePct}%</td>
            </tr>
          `,
          )
          .join('')
      : '<tr><td colspan="9" style="text-align:center;">Belum ada jadwal piket yang ditetapkan.</td></tr>'
    parts.push(`
      <h2 class="sec-title">I. Ringkasan Kepatuhan Piket per Guru / Pegawai</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:5%;" />
          <col style="width:24%;" />
          <col style="width:12%;" />
          <col style="width:23%;" />
          <col style="width:7%;" />
          <col style="width:7%;" />
          <col style="width:6%;" />
          <col style="width:9%;" />
          <col style="width:7%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th>Nama Guru / Pegawai</th>
            <th style="text-align:center;">NIY</th>
            <th>Jadwal / Minggu</th>
            <th style="text-align:center;">Wajib</th>
            <th style="text-align:center;">Hadir</th>
            <th style="text-align:center;">Izin</th>
            <th style="text-align:center;">Tidak Hadir</th>
            <th style="text-align:center;">%</th>
          </tr>
        </thead>
        <tbody>
          ${summaryHtml}
          <tr style="background:#f1f5f9;font-weight:bold;">
            <td></td>
            <td colspan="3">TOTAL UNIT</td>
            <td style="text-align:center;">${totals.totalRequired ?? 0}</td>
            <td style="text-align:center;">${totals.totalHadir ?? 0}</td>
            <td style="text-align:center;">${totals.totalIzin ?? 0}</td>
            <td style="text-align:center;">${totals.totalAbsent ?? 0}</td>
            <td style="text-align:center;">${totals.compliancePct ?? 0}%</td>
          </tr>
        </tbody>
      </table>
    `)

    if ((recap?.dailyRows || []).length > 0) {
      const detailHtml = recap.dailyRows
        .map(
          (r, idx) => `
          <tr class="${idx % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${idx + 1}</td>
            <td>${escapeHtml(r.dayName)}, ${escapeHtml(formatTanggalShort(r.dutyDate))}</td>
            <td>${escapeHtml(r.staffName)}</td>
            <td style="text-align:center;">${escapeHtml(r.scheduledWindow)}</td>
            <td style="text-align:center;">${r.checkInTimeLabel !== '-' ? `${escapeHtml(r.checkInTimeLabel)} WIB` : '-'}</td>
            <td style="text-align:center;">${r.distanceMeters != null ? `${r.distanceMeters} m` : '-'}</td>
            <td style="text-align:center;font-weight:bold;">${escapeHtml(r.status)}</td>
          </tr>
        `,
        )
        .join('')
      parts.push(`
        <h2 class="sec-title">II. Rincian Pelaksanaan Piket Harian</h2>
        <table class="data-table">
          <colgroup>
            <col style="width:5%;" />
            <col style="width:18%;" />
            <col style="width:27%;" />
            <col style="width:14%;" />
            <col style="width:12%;" />
            <col style="width:10%;" />
            <col style="width:14%;" />
          </colgroup>
          <thead>
            <tr>
              <th style="text-align:center;">No</th>
              <th>Tanggal</th>
              <th>Petugas Piket</th>
              <th style="text-align:center;">Waktu Piket</th>
              <th style="text-align:center;">Jam Hadir</th>
              <th style="text-align:center;">Jarak</th>
              <th style="text-align:center;">Status</th>
            </tr>
          </thead>
          <tbody>${detailHtml}</tbody>
        </table>
      `)
    }
  }

  if (includeIncidentLogs && (recap?.filteredLogs || []).length > 0) {
    const logRowsHtml = recap.filteredLogs
      .map(
        (l, idx) => `
        <tr class="${idx % 2 === 1 ? 'alt' : ''}">
          <td style="text-align:center;">${idx + 1}</td>
          <td style="text-align:center;">${escapeHtml(formatTanggalShort(l.logDate))}</td>
          <td>${escapeHtml(l.logType)}</td>
          <td>${escapeHtml(l.studentName ? `${l.studentName} (${l.className || '-'})` : '-')}</td>
          <td>${escapeHtml(l.reason || '-')}</td>
          <td>${escapeHtml(l.recordedByName || '-')}</td>
        </tr>
      `,
      )
      .join('')
    parts.push(`
      <h2 class="sec-title">${isDaily ? 'II' : 'III'}. Catatan Kejadian Gerbang (Opsional)</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:5%;" />
          <col style="width:12%;" />
          <col style="width:15%;" />
          <col style="width:20%;" />
          <col style="width:30%;" />
          <col style="width:18%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">Tanggal</th>
            <th>Kategori</th>
            <th>Siswa / Kelas</th>
            <th>Keterangan</th>
            <th>Petugas</th>
          </tr>
        </thead>
        <tbody>${logRowsHtml}</tbody>
      </table>
    `)
  }

  const tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  const rightRoleLabel = meta.signerRightRole || (vpName ? `${vpTitle},` : 'Koordinator Piket Gerbang,')
  const rightNameLabel = meta.signerRightName || vpName || meta.actorName || '_______________________'

  return buildWordHtmlDocument({
    kopData: kop,
    title: 'REKAPITULASI KEHADIRAN PIKET GERBANG',
    subtitle: recap?.period?.label || 'Rekap Piket Gerbang Sekolah',
    orientation: 'portrait',
    metaPairs: [
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Periode', value: recap?.period?.label || '-' },
      { label: 'Waktu Piket', value: `${GATE_DUTY_DEFAULT_START_TIME} – ${GATE_DUTY_CUTOFF_TIME} WIB (Ceklis Radius)` },
      { label: 'Jumlah Petugas', value: `${totals.totalStaff ?? 0} guru/pegawai` },
      { label: 'Rekap Kehadiran', value: `Hadir: ${totals.totalHadir ?? 0} • Izin: ${totals.totalIzin ?? 0} • Tidak Hadir: ${totals.totalAbsent ?? 0}` },
      { label: 'Kepatuhan Unit', value: `${totals.compliancePct ?? 0}%` },
    ],
    bodyHtml: parts.join(''),
    signature: {
      leftTop: 'Mengetahui,',
      leftRole: `Kepala ${kop.unitNama},`,
      leftName: kop.principalName,
      rightTop: `${kop.city}, ${tglCetak}`,
      rightRole: rightRoleLabel,
      rightName: rightNameLabel,
    },
  })
}

export function exportUnitGateDutyWord(params = {}) {
  const html = buildUnitGateDutyWordHtml(params)
  const unitTag = sanitizeFilename(params?.meta?.unitName || params?.meta?.unitId || 'Unit')
  const periodTag = sanitizeFilename(params?.recap?.period?.periodType || 'rekap')
  const dateTag = sanitizeFilename(params?.recap?.period?.startDate || 'tanggal')
  downloadWordDocument({
    html,
    filename: `Rekap_Piket_Gerbang_${unitTag}_${periodTag}_${dateTag}.doc`,
  })
}

/**
 * Membangun struktur sheet Excel untuk pratinjau di layar maupun ekspor XLSX.
 */
export function buildUnitGateDutyExcelSheets({ recap, includeIncidentLogs = true } = {}) {
  const summaryCols = ['No', 'Nama Guru / Pegawai', 'NIY', 'Frekuensi / Minggu', 'Wajib Piket', 'Hadir', 'Izin / Cuti', 'Tidak Hadir', 'Kepatuhan (%)', 'Catatan Kejadian (Opsional)']
  const summaryRows = (recap?.staffSummaryRows || []).map((r) => ({
    No: r.no,
    'Nama Guru / Pegawai': r.staffName,
    NIY: r.staffNiy,
    'Frekuensi / Minggu': `${r.weeklyFrequency}x (${r.scheduledDaysLabel})`,
    'Wajib Piket': r.requiredCount,
    Hadir: r.hadirCount,
    'Izin / Cuti': r.izinCount,
    'Tidak Hadir': r.absentCount,
    'Kepatuhan (%)': `${r.compliancePct}%`,
    'Catatan Kejadian (Opsional)': r.incidentLogsCount,
  }))

  const dailyCols = ['No', 'Tanggal', 'Hari', 'Nama Guru / Pegawai', 'NIY', 'Jenis', 'Waktu Piket (WIB)', 'Jam Hadir', 'Jarak GPS (m)', 'Status', 'Catatan']
  const dailyRows = (recap?.dailyRows || []).map((r, idx) => ({
    No: idx + 1,
    Tanggal: r.dutyDate,
    Hari: r.dayName,
    'Nama Guru / Pegawai': r.staffName,
    NIY: r.staffNiy,
    Jenis: GATE_DUTY_LABEL,
    'Waktu Piket (WIB)': r.scheduledWindow,
    'Jam Hadir': r.checkInTimeLabel,
    'Jarak GPS (m)': r.distanceMeters ?? '-',
    Status: r.status,
    Catatan: r.notes || '-',
  }))

  const sheets = [
    { name: 'Rekap Kepatuhan Piket', columns: summaryCols, rows: summaryRows },
    { name: 'Rincian Kehadiran Harian', columns: dailyCols, rows: dailyRows },
  ]

  if (includeIncidentLogs && (recap?.filteredLogs || []).length > 0) {
    const logCols = ['No', 'Tanggal', 'Kategori', 'Siswa', 'Kelas', 'Terlambat (mnt)', 'Keterangan', 'Tindak Lanjut', 'Petugas']
    sheets.push({
      name: 'Catatan Kejadian Opsional',
      columns: logCols,
      rows: recap.filteredLogs.map((l, idx) => ({
        No: idx + 1,
        Tanggal: l.logDate,
        Kategori: l.logType,
        Siswa: l.studentName || '-',
        Kelas: l.className || '-',
        'Terlambat (mnt)': l.lateMinutes || 0,
        Keterangan: l.reason || '-',
        'Tindak Lanjut': l.followUp || '-',
        Petugas: l.recordedByName || '-',
      })),
    })
  }

  return sheets
}

/**
 * Ekspor Excel multi-sheet untuk rekap kepatuhan piket guru/pegawai.
 */
export function exportUnitGateDutyExcel({ recap, meta = {}, includeIncidentLogs = true } = {}) {
  const wb = XLSX.utils.book_new()
  const sheets = buildUnitGateDutyExcelSheets({ recap, includeIncidentLogs })
  sheets.forEach((sh) => {
    const data = sh.rows.length > 0 ? sh.rows : [{ Keterangan: `Tidak ada data pada sheet ${sh.name}` }]
    const ws = XLSX.utils.json_to_sheet(data)
    XLSX.utils.book_append_sheet(wb, ws, sh.name)
  })

  const unitTag = sanitizeFilename(meta.unitName || meta.unitId || 'Unit')
  const dateTag = sanitizeFilename(recap?.period?.startDate || new Date().toISOString().slice(0, 10))
  XLSX.writeFile(wb, `Rekap_Piket_Gerbang_${unitTag}_${dateTag}.xlsx`)
}
