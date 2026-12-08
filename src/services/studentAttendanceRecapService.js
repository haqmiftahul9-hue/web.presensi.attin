import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { buildWordHtmlDocument, downloadWordDocument, escapeHtml } from '../utils/wordExport.js'
import {
  resolveOfficialKopData,
  drawOfficialKopSuratPdf,
  drawOfficialTitleAndMetaPdf,
  drawOfficialSignaturePdf,
  drawPdfPageNumbers,
  OFFICIAL_PDF_TABLE_STYLES,
} from '../utils/officialReportLayout.js'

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

function pad2(n) {
  return String(n).padStart(2, '0')
}

function formatUtcDate(dt) {
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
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

function formatTanggalShort(iso) {
  const [y, m, d] = String(iso || '').split('-')
  if (!y || !m || !d) return iso || '-'
  return `${d}/${m}/${y}`
}

function formatBulanLabel(ym) {
  const [y, m] = String(ym || '').split('-')
  const idx = Number(m) - 1
  if (!y || idx < 0 || idx > 11) return ym || '-'
  return `${BULAN_INDO[idx]} ${y}`
}

function parseAcademicYears(academicYear) {
  const match = String(academicYear || '').match(/(\d{4})\s*[/\-]\s*(\d{4})/)
  if (match) {
    return { startYear: Number(match[1]), endYear: Number(match[2]) }
  }
  const single = String(academicYear || '').match(/(\d{4})/)
  const baseYear = single ? Number(single[1]) : new Date().getFullYear()
  return { startYear: baseYear, endYear: baseYear + 1 }
}

export const ATTENDANCE_RECAP_PERIODS = [
  { value: 'daily', label: 'Harian' },
  { value: 'weekly', label: 'Mingguan' },
  { value: 'monthly', label: 'Bulanan' },
  { value: 'semester_ganjil', label: 'Sem. Ganjil' },
  { value: 'semester_genap', label: 'Sem. Genap' },
]

/**
 * Menghitung rentang tanggal [startDate, endDate] dan label periode
 * tanpa terkena pergeseran zona waktu lokal.
 */
export function resolveAttendancePeriodRange({
  periodType = 'daily',
  date = '',
  month = '',
  academicYear = '2026/2027',
} = {}) {
  const refDateStr = date || new Date().toISOString().slice(0, 10)
  const refMonth = month || refDateStr.slice(0, 7)

  if (periodType === 'weekly') {
    const dt = parseIsoDateUtc(refDateStr)
    const dow = dt.getUTCDay() // 0=Min, 1=Sen ... 6=Sab
    const diffToMonday = dow === 0 ? -6 : 1 - dow
    const monday = new Date(dt.getTime() + diffToMonday * 86400000)
    const saturday = new Date(monday.getTime() + 5 * 86400000)
    const startDate = formatUtcDate(monday)
    const endDate = formatUtcDate(saturday)
    return {
      periodType,
      startDate,
      endDate,
      label: `Mingguan (${formatTanggalShort(startDate)} - ${formatTanggalShort(endDate)})`,
    }
  }

  if (periodType === 'monthly') {
    const [yStr, mStr] = refMonth.split('-')
    const year = Number(yStr) || new Date().getFullYear()
    const mNum = Number(mStr) || 1
    const lastDay = new Date(Date.UTC(year, mNum, 0)).getUTCDate()
    const startDate = `${year}-${pad2(mNum)}-01`
    const endDate = `${year}-${pad2(mNum)}-${pad2(lastDay)}`
    return {
      periodType,
      startDate,
      endDate,
      label: `Bulanan (${formatBulanLabel(`${year}-${pad2(mNum)}`)})`,
    }
  }

  if (periodType === 'semester_ganjil') {
    const { startYear, endYear } = parseAcademicYears(academicYear)
    return {
      periodType,
      startDate: `${startYear}-07-01`,
      endDate: `${startYear}-12-31`,
      label: `Semester Ganjil TA ${startYear}/${endYear}`,
    }
  }

  if (periodType === 'semester_genap') {
    const { startYear, endYear } = parseAcademicYears(academicYear)
    return {
      periodType,
      startDate: `${endYear}-01-01`,
      endDate: `${endYear}-06-30`,
      label: `Semester Genap TA ${startYear}/${endYear}`,
    }
  }

  return {
    periodType: 'daily',
    startDate: refDateStr,
    endDate: refDateStr,
    label: `Harian (${formatTanggalShort(refDateStr)})`,
  }
}

/**
 * Mengakumulasi rekap kehadiran per siswa aktif pada kelas/sesi dan rentang periode terpilih.
 */
export function buildStudentAttendanceRecap({
  students = [],
  attendances = [],
  classId = '',
  mode = 'homeroom_daily',
  subjectId = null,
  scheduleId = null,
  periodType = 'daily',
  startDate = '',
  endDate = '',
} = {}) {
  const activeStudents = (students || [])
    .filter((s) => s.classId === classId && s.status === 'Aktif')
    .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName), 'id'))

  const filteredLogs = (attendances || [])
    .filter((a) => {
      if (a.classId !== classId) return false
      if (startDate && a.attendanceDate < startDate) return false
      if (endDate && a.attendanceDate > endDate) return false
      if (mode === 'homeroom_daily') {
        return a.attendanceMode === 'homeroom_daily'
      }
      if (a.attendanceMode !== 'subject') return false
      if (periodType === 'daily' && scheduleId) {
        return a.scheduleId === scheduleId
      }
      if (subjectId) {
        return a.subjectId === subjectId
      }
      return true
    })
    .sort((a, b) => String(a.attendanceDate).localeCompare(String(b.attendanceDate)))

  const byStudent = new Map()
  filteredLogs.forEach((log) => {
    if (!byStudent.has(log.studentId)) {
      byStudent.set(log.studentId, { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 })
    }
    const bucket = byStudent.get(log.studentId)
    if (bucket[log.status] !== undefined) {
      bucket[log.status] += 1
    }
  })

  const totals = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0, totalRecorded: 0 }

  const rows = activeStudents.map((std, idx) => {
    const counts = byStudent.get(std.id) || { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 }
    const totalRecorded = counts.Hadir + counts.Sakit + counts.Izin + counts.Alpa
    const attendancePct = totalRecorded > 0 ? Math.round((counts.Hadir / totalRecorded) * 100) : 0

    totals.Hadir += counts.Hadir
    totals.Sakit += counts.Sakit
    totals.Izin += counts.Izin
    totals.Alpa += counts.Alpa
    totals.totalRecorded += totalRecorded

    return {
      no: idx + 1,
      studentId: std.id,
      nis: std.nis || '-',
      nisn: std.nisn || '-',
      fullName: std.fullName,
      gender: std.gender || '-',
      hadir: counts.Hadir,
      sakit: counts.Sakit,
      izin: counts.Izin,
      alpa: counts.Alpa,
      totalRecorded,
      attendancePct,
    }
  })

  const distinctDates = new Set(filteredLogs.map((l) => l.attendanceDate)).size
  const classAttendancePct =
    totals.totalRecorded > 0 ? Math.round((totals.Hadir / totals.totalRecorded) * 100) : 0

  return {
    rows,
    totals: {
      ...totals,
      distinctDates,
      studentCount: activeStudents.length,
      classAttendancePct,
    },
    rawLogs: filteredLogs,
    studentMap: new Map(activeStudents.map((s) => [s.id, s])),
  }
}

/**
 * Membangun ringkasan pemantauan (monitoring) presensi siswa untuk seluruh kelas
 * dalam satu unit/cakupan agar Kepala Sekolah / Pimpinan Unit dapat memantau
 * status pelaporan tiap kelas, persentase hadir, dan daftar siswa tidak hadir.
 */
export function buildUnitAttendanceMonitoringSummary({
  classes = [],
  students = [],
  attendances = [],
  startDate = '',
  endDate = '',
  mode = 'all',
  subjectId = null,
} = {}) {
  const activeClasses = (classes || [])
    .filter((c) => c && c.isActive !== false)
    .sort((a, b) => {
      const gradeDiff = (Number(a.gradeLevel) || 0) - (Number(b.gradeLevel) || 0)
      if (gradeDiff !== 0) return gradeDiff
      return String(a.name || '').localeCompare(String(b.name || ''), 'id')
    })

  const activeStudentsByClass = new Map()
  const studentById = new Map()
  ;(students || []).forEach((s) => {
    if (!s) return
    studentById.set(s.id, s)
    if (s.status !== 'Aktif') return
    if (!activeStudentsByClass.has(s.classId)) {
      activeStudentsByClass.set(s.classId, [])
    }
    activeStudentsByClass.get(s.classId).push(s)
  })

  const filteredLogs = (attendances || []).filter((a) => {
    if (!a) return false
    if (startDate && a.attendanceDate < startDate) return false
    if (endDate && a.attendanceDate > endDate) return false
    if (mode === 'homeroom_daily' && a.attendanceMode !== 'homeroom_daily') return false
    if (mode === 'subject' && a.attendanceMode !== 'subject') return false
    if (subjectId && subjectId !== 'all' && a.subjectId !== subjectId) return false
    return true
  })

  const logsByClass = new Map()
  filteredLogs.forEach((log) => {
    if (!logsByClass.has(log.classId)) logsByClass.set(log.classId, [])
    logsByClass.get(log.classId).push(log)
  })

  const totals = {
    totalClasses: activeClasses.length,
    reportedClasses: 0,
    unreportedClasses: 0,
    totalStudents: 0,
    Hadir: 0,
    Sakit: 0,
    Izin: 0,
    Alpa: 0,
    totalRecorded: 0,
    unitAttendancePct: 0,
  }

  const classSummaries = activeClasses.map((cls) => {
    const clsStudents = activeStudentsByClass.get(cls.id) || []
    const clsLogs = logsByClass.get(cls.id) || []
    const counts = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 }
    const distinctStudents = new Set()
    const distinctDates = new Set()
    const attentionStudents = []

    clsLogs.forEach((log) => {
      if (counts[log.status] !== undefined) counts[log.status] += 1
      if (log.studentId) distinctStudents.add(log.studentId)
      if (log.attendanceDate) distinctDates.add(log.attendanceDate)
      if (log.status && log.status !== 'Hadir') {
        const std = studentById.get(log.studentId)
        attentionStudents.push({
          id: log.id,
          studentId: log.studentId,
          fullName: std?.fullName || 'Siswa',
          nis: std?.nis || '-',
          status: log.status,
          notes: log.notes || '',
          attendanceDate: log.attendanceDate,
          attendanceMode: log.attendanceMode,
          subjectId: log.subjectId || null,
          recordedByName: log.recordedByName || '',
        })
      }
    })

    const statusOrder = { Alpa: 0, Sakit: 1, Izin: 2 }
    attentionStudents.sort((a, b) => {
      const dateCmp = String(b.attendanceDate || '').localeCompare(String(a.attendanceDate || ''))
      if (dateCmp !== 0) return dateCmp
      return (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9)
    })

    const totalRecorded = counts.Hadir + counts.Sakit + counts.Izin + counts.Alpa
    const attendancePct = totalRecorded > 0 ? Math.round((counts.Hadir / totalRecorded) * 100) : 0
    const isReported = totalRecorded > 0

    totals.totalStudents += clsStudents.length
    if (isReported) totals.reportedClasses += 1
    else totals.unreportedClasses += 1
    totals.Hadir += counts.Hadir
    totals.Sakit += counts.Sakit
    totals.Izin += counts.Izin
    totals.Alpa += counts.Alpa
    totals.totalRecorded += totalRecorded

    return {
      classId: cls.id,
      classObj: cls,
      className: cls.name || '-',
      unitId: cls.unitId || 'sd',
      gradeLevel: cls.gradeLevel || '',
      homeroomTeacherName: cls.homeroomTeacherName || '-',
      studentCount: clsStudents.length,
      recordedStudentCount: distinctStudents.size,
      distinctDatesCount: distinctDates.size,
      isReported,
      isComplete: clsStudents.length > 0 && distinctStudents.size >= clsStudents.length,
      hadir: counts.Hadir,
      sakit: counts.Sakit,
      izin: counts.Izin,
      alpa: counts.Alpa,
      totalRecorded,
      attendancePct,
      attentionStudents,
    }
  })

  totals.unitAttendancePct =
    totals.totalRecorded > 0 ? Math.round((totals.Hadir / totals.totalRecorded) * 100) : 0

  return {
    totals,
    classSummaries,
  }
}

function sanitizeFilename(text) {
  return String(text || 'Rekap')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

/**
 * Membangun struktur data sheet Excel untuk pratinjau maupun ekspor XLSX Rekap Kehadiran Siswa.
 */
export function buildStudentAttendanceRecapExcelSheets({ recap } = {}) {
  const summaryRows = (recap?.rows || []).map((r) => ({
    No: r.no,
    NIS: r.nis,
    NISN: r.nisn,
    'Nama Siswa': r.fullName,
    'L/P': r.gender === 'Perempuan' ? 'P' : 'L',
    Hadir: r.hadir,
    Sakit: r.sakit,
    Izin: r.izin,
    Alpa: r.alpa,
    'Total Tercatat': r.totalRecorded,
    'Persentase Hadir (%)': r.attendancePct,
  }))

  const logRows = (recap?.rawLogs || []).map((log, i) => {
    const std = recap?.studentMap?.get(log.studentId)
    return {
      No: i + 1,
      Tanggal: log.attendanceDate,
      NIS: std?.nis || '-',
      'Nama Siswa': std?.fullName || '-',
      Status: log.status,
      Catatan: log.notes || '-',
      Pencatat: log.recordedByName || '-',
    }
  })

  const sheets = [
    {
      name: 'Rekap Per Siswa',
      columns: ['No', 'NIS', 'NISN', 'Nama Siswa', 'L/P', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Total Tercatat', 'Persentase Hadir (%)'],
      rows: summaryRows,
    },
  ]
  if (logRows.length > 0) {
    sheets.push({
      name: 'Rincian Catatan',
      columns: ['No', 'Tanggal', 'NIS', 'Nama Siswa', 'Status', 'Catatan', 'Pencatat'],
      rows: logRows,
    })
  }
  return sheets
}

/**
 * Membangun sheet Excel untuk pratinjau daftar log kehadiran siswa sekolah (Desktop Monitoring).
 */
export function buildStudentAttendanceLogExcelSheets({
  rows = [],
  studentMap = new Map(),
  classMap = new Map(),
  subjectMap = new Map(),
} = {}) {
  return [
    {
      name: 'Kehadiran Siswa',
      columns: ['No', 'Tanggal', 'NIS', 'Nama Siswa', 'Kelas', 'Mode', 'Mata Pelajaran', 'Status', 'Catatan', 'Dicatat Oleh'],
      rows: rows.map((r, i) => ({
        No: i + 1,
        Tanggal: r.attendanceDate,
        NIS: studentMap.get(r.studentId)?.nis || '-',
        'Nama Siswa': studentMap.get(r.studentId)?.fullName || '-',
        Kelas: classMap.get(r.classId)?.name || '-',
        Mode: r.attendanceMode === 'homeroom_daily' ? 'Harian Wali Kelas' : 'Per Mata Pelajaran',
        'Mata Pelajaran': r.subjectId ? subjectMap.get(r.subjectId)?.name || '-' : 'Harian Kelas',
        Status: r.status,
        Catatan: r.notes || '-',
        'Dicatat Oleh': r.recordedByName || '-',
      })),
    },
  ]
}

/**
 * Ekspor Rekap Kehadiran Siswa ke Excel (.xlsx) dengan 2 worksheet:
 * Rekap Per Siswa dan Rincian Harian.
 */
export function exportStudentAttendanceRecapExcel({ recap, meta = {} }) {
  const wb = XLSX.utils.book_new()
  const sheets = buildStudentAttendanceRecapExcelSheets({ recap })

  sheets.forEach((sh, idx) => {
    const data = idx === 0 && sh.rows.length === 0
      ? [{ Keterangan: 'Tidak ada data siswa pada kelas terpilih' }]
      : sh.rows
    const ws = XLSX.utils.json_to_sheet(data)
    XLSX.utils.book_append_sheet(wb, ws, sh.name)
  })

  const clsTag = sanitizeFilename(meta.className || 'Kelas')
  const periodTag = sanitizeFilename(meta.periodType || 'rekap')
  const startTag = sanitizeFilename(meta.startDate || new Date().toISOString().slice(0, 10))
  XLSX.writeFile(wb, `Rekap_Kehadiran_${clsTag}_${periodTag}_${startTag}.xlsx`)
}

/**
 * Ekspor Rekap Kehadiran Siswa ke PDF Siap Cetak (Portrait) dengan Kop Surat Resmi.
 */
export function exportStudentAttendanceRecapPdf({ recap, meta = {} }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const kop = resolveOfficialKopData({
    settings: meta.yayasanName ? { ...(meta.settings || {}), namaYayasan: meta.yayasanName } : meta.settings,
    unitObj: meta.unitObj,
    unitId: meta.unitId,
    unitLabel: meta.unitName,
    principalName: meta.principalName,
  })

  let cursorY = drawOfficialKopSuratPdf(doc, kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: 'REKAP KEHADIRAN SISWA',
    subtitle: meta.periodLabel || 'Rekap Kehadiran',
    startY: cursorY,
    metaPairs: [
      { label: 'Kelas', value: meta.className || '-' },
      { label: 'Guru / Wali', value: meta.teacherName || '-' },
      { label: 'Mode / Mapel', value: meta.subjectOrModeLabel || 'Harian Wali Kelas' },
      { label: 'Hari Tercatat', value: String(recap?.totals?.distinctDates ?? 0) },
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Rata-rata Hadir', value: `${recap?.totals?.classAttendancePct ?? 0}%` },
    ],
  })

  autoTable(doc, {
    ...OFFICIAL_PDF_TABLE_STYLES,
    startY: cursorY,
    margin: { left: 15, right: 15 },
    tableWidth: 180,
    head: [['No', 'NIS', 'Nama Siswa', 'H', 'S', 'I', 'A', 'Total', '%']],
    body: (recap?.rows || []).map((r) => [
      r.no,
      r.nis,
      r.fullName,
      r.hadir,
      r.sakit,
      r.izin,
      r.alpa,
      r.totalRecorded,
      `${r.attendancePct}%`,
    ]),
    foot: [
      [
        '',
        '',
        'TOTAL KELAS',
        recap?.totals?.Hadir ?? 0,
        recap?.totals?.Sakit ?? 0,
        recap?.totals?.Izin ?? 0,
        recap?.totals?.Alpa ?? 0,
        recap?.totals?.totalRecorded ?? 0,
        `${recap?.totals?.classAttendancePct ?? 0}%`,
      ],
    ],
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { halign: 'center', cellWidth: 22 },
      2: { halign: 'left', cellWidth: 77 },
      3: { halign: 'center', cellWidth: 11 },
      4: { halign: 'center', cellWidth: 11 },
      5: { halign: 'center', cellWidth: 11 },
      6: { halign: 'center', cellWidth: 11 },
      7: { halign: 'center', cellWidth: 13 },
      8: { halign: 'center', cellWidth: 15, fontStyle: 'bold' },
    },
  })

  drawOfficialSignaturePdf(doc, {
    leftTop: 'Mengetahui,',
    leftRole: `Kepala ${kop.unitNama},`,
    leftName: kop.principalName,
    rightCity: kop.city,
    rightRole: 'Guru / Wali Kelas,',
    rightName: meta.teacherName || '_______________________',
  })
  drawPdfPageNumbers(doc)

  const clsTag = sanitizeFilename(meta.className || 'Kelas')
  const periodTag = sanitizeFilename(meta.periodType || 'rekap')
  const startTag = sanitizeFilename(meta.startDate || new Date().toISOString().slice(0, 10))
  doc.save(`Rekap_Kehadiran_${clsTag}_${periodTag}_${startTag}.pdf`)
}

/**
 * Membangun HTML Word berorientasi Portrait untuk Rekap Kehadiran Siswa per periode.
 */
export function buildStudentAttendanceRecapWordHtml({ recap, meta = {} }) {
  const kop = resolveOfficialKopData({
    settings: meta.yayasanName ? { ...(meta.settings || {}), namaYayasan: meta.yayasanName } : meta.settings,
    unitObj: meta.unitObj,
    unitId: meta.unitId,
    unitLabel: meta.unitName,
    principalName: meta.principalName,
  })

  const rowsHtml = (recap?.rows || [])
    .map(
      (r, idx) => `
      <tr class="${idx % 2 === 1 ? 'alt' : ''}">
        <td style="text-align:center;">${r.no}</td>
        <td style="text-align:center;">${escapeHtml(r.nis)}</td>
        <td>${escapeHtml(r.fullName)}</td>
        <td style="text-align:center;">${r.hadir}</td>
        <td style="text-align:center;">${r.sakit}</td>
        <td style="text-align:center;">${r.izin}</td>
        <td style="text-align:center;">${r.alpa}</td>
        <td style="text-align:center;">${r.totalRecorded}</td>
        <td style="text-align:center;font-weight:bold;">${r.attendancePct}%</td>
      </tr>
    `,
    )
    .join('')

  const bodyHtml = `
    <table class="data-table">
      <colgroup>
        <col style="width:6%;" />
        <col style="width:14%;" />
        <col style="width:36%;" />
        <col style="width:7%;" />
        <col style="width:7%;" />
        <col style="width:7%;" />
        <col style="width:7%;" />
        <col style="width:8%;" />
        <col style="width:8%;" />
      </colgroup>
      <thead>
        <tr>
          <th style="text-align:center;">No</th>
          <th style="text-align:center;">NIS</th>
          <th>Nama Siswa</th>
          <th style="text-align:center;">H</th>
          <th style="text-align:center;">S</th>
          <th style="text-align:center;">I</th>
          <th style="text-align:center;">A</th>
          <th style="text-align:center;">Total</th>
          <th style="text-align:center;">%</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot>
        <tr>
          <td colspan="3" style="text-align:center;">TOTAL KELAS</td>
          <td style="text-align:center;">${recap?.totals?.Hadir ?? 0}</td>
          <td style="text-align:center;">${recap?.totals?.Sakit ?? 0}</td>
          <td style="text-align:center;">${recap?.totals?.Izin ?? 0}</td>
          <td style="text-align:center;">${recap?.totals?.Alpa ?? 0}</td>
          <td style="text-align:center;">${recap?.totals?.totalRecorded ?? 0}</td>
          <td style="text-align:center;">${recap?.totals?.classAttendancePct ?? 0}%</td>
        </tr>
      </tfoot>
    </table>
  `

  const tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  return buildWordHtmlDocument({
    kopData: kop,
    title: 'REKAP KEHADIRAN SISWA',
    subtitle: meta.periodLabel || 'Rekap Kehadiran',
    orientation: 'portrait',
    metaPairs: [
      { label: 'Kelas', value: meta.className || '-' },
      { label: 'Guru / Wali', value: meta.teacherName || '-' },
      { label: 'Mode / Mapel', value: meta.subjectOrModeLabel || 'Harian Wali Kelas' },
      { label: 'Hari Tercatat', value: String(recap?.totals?.distinctDates ?? 0) },
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Rata-rata Hadir', value: `${recap?.totals?.classAttendancePct ?? 0}%` },
    ],
    bodyHtml,
    signature: {
      leftTop: 'Mengetahui,',
      leftRole: `Kepala ${kop.unitNama},`,
      leftName: kop.principalName,
      rightTop: `${kop.city}, ${tglCetak}`,
      rightRole: 'Guru / Wali Kelas,',
      rightName: meta.teacherName || '_______________________',
    },
  })
}

/**
 * Ekspor Rekap Kehadiran Siswa ke Microsoft Word (.doc) Portrait.
 */
export function exportStudentAttendanceRecapWord({ recap, meta = {} }) {
  const html = buildStudentAttendanceRecapWordHtml({ recap, meta })
  const clsTag = sanitizeFilename(meta.className || 'Kelas')
  const periodTag = sanitizeFilename(meta.periodType || 'rekap')
  const startTag = sanitizeFilename(meta.startDate || new Date().toISOString().slice(0, 10))
  downloadWordDocument({
    html,
    filename: `Rekap_Kehadiran_${clsTag}_${periodTag}_${startTag}.doc`,
  })
}

/**
 * Ekspor Daftar Kehadiran Siswa Sekolah (Desktop Monitoring) ke PDF Portrait ber-Kop Surat Resmi.
 */
export function exportStudentAttendanceLogPdf({
  rows = [],
  unitLabel = 'Semua Unit',
  unitId = '',
  unitObj = null,
  settings = {},
  studentMap = new Map(),
  classMap = new Map(),
  subjectMap = new Map(),
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const kop = resolveOfficialKopData({ settings, unitObj, unitId, unitLabel })

  let cursorY = drawOfficialKopSuratPdf(doc, kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: 'REKAP KEHADIRAN SISWA',
    subtitle: `Unit: ${kop.unitNama}`,
    startY: cursorY,
    metaPairs: [
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Total Catatan', value: `${rows.length} Baris` },
    ],
  })

  autoTable(doc, {
    ...OFFICIAL_PDF_TABLE_STYLES,
    startY: cursorY,
    margin: { left: 15, right: 15 },
    tableWidth: 180,
    head: [['No', 'Tanggal', 'NIS', 'Nama Siswa', 'Kelas', 'Mode / Mapel', 'Status']],
    body: rows.map((r, i) => [
      i + 1,
      r.attendanceDate,
      studentMap.get(r.studentId)?.nis || '-',
      studentMap.get(r.studentId)?.fullName || '-',
      classMap.get(r.classId)?.name || '-',
      r.attendanceMode === 'homeroom_daily'
        ? 'Harian Wali'
        : subjectMap.get(r.subjectId)?.name || 'Mapel',
      r.status,
    ]),
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 21 },
      2: { halign: 'center', cellWidth: 18 },
      3: { halign: 'left', cellWidth: 52 },
      4: { halign: 'center', cellWidth: 16 },
      5: { halign: 'left', cellWidth: 47 },
      6: { halign: 'center', cellWidth: 18, fontStyle: 'bold' },
    },
  })

  drawOfficialSignaturePdf(doc, {
    leftTop: 'Mengetahui,',
    leftRole: `Kepala ${kop.unitNama},`,
    leftName: kop.principalName,
    rightCity: kop.city,
    rightRole: 'Admin Kesiswaan / Operator,',
    rightName: '_______________________',
  })
  drawPdfPageNumbers(doc)

  doc.save(`Rekap_Kehadiran_Siswa_${new Date().toISOString().slice(0, 10)}.pdf`)
}

/**
 * Membangun HTML Word Portrait untuk Daftar Kehadiran Siswa Sekolah (Desktop Monitoring).
 */
export function buildStudentAttendanceLogWordHtml({
  rows = [],
  unitLabel = 'Semua Unit',
  unitId = '',
  unitObj = null,
  settings = {},
  studentMap = new Map(),
  classMap = new Map(),
  subjectMap = new Map(),
}) {
  const kop = resolveOfficialKopData({ settings, unitObj, unitId, unitLabel })

  const rowsHtml = rows
    .map((r, i) => {
      const std = studentMap.get(r.studentId)
      const cls = classMap.get(r.classId)
      const modeLabel =
        r.attendanceMode === 'homeroom_daily'
          ? 'Harian Wali Kelas'
          : subjectMap.get(r.subjectId)?.name || 'Mapel'
      return `
        <tr class="${i % 2 === 1 ? 'alt' : ''}">
          <td style="text-align:center;">${i + 1}</td>
          <td style="text-align:center;">${escapeHtml(r.attendanceDate)}</td>
          <td style="text-align:center;">${escapeHtml(std?.nis || '-')}</td>
          <td>${escapeHtml(std?.fullName || '-')}</td>
          <td style="text-align:center;">${escapeHtml(cls?.name || '-')}</td>
          <td>${escapeHtml(modeLabel)}</td>
          <td style="text-align:center;font-weight:bold;">${escapeHtml(r.status)}</td>
          <td>${escapeHtml(r.recordedByName || '-')}</td>
        </tr>
      `
    })
    .join('')

  const tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  return buildWordHtmlDocument({
    kopData: kop,
    title: 'REKAP KEHADIRAN SISWA',
    subtitle: `Unit: ${kop.unitNama}`,
    orientation: 'portrait',
    metaPairs: [
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Total Catatan', value: `${rows.length} Baris` },
    ],
    bodyHtml: `
      <table class="data-table">
        <colgroup>
          <col style="width:5%;" />
          <col style="width:12%;" />
          <col style="width:11%;" />
          <col style="width:24%;" />
          <col style="width:9%;" />
          <col style="width:17%;" />
          <col style="width:9%;" />
          <col style="width:13%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">Tanggal</th>
            <th style="text-align:center;">NIS</th>
            <th>Nama Siswa</th>
            <th style="text-align:center;">Kelas</th>
            <th>Mode / Mapel</th>
            <th style="text-align:center;">Status</th>
            <th>Pencatat</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `,
    signature: {
      leftTop: 'Mengetahui,',
      leftRole: `Kepala ${kop.unitNama},`,
      leftName: kop.principalName,
      rightTop: `${kop.city}, ${tglCetak}`,
      rightRole: 'Admin Kesiswaan / Operator,',
      rightName: '_______________________',
    },
  })
}

/**
 * Ekspor Daftar Kehadiran Siswa Sekolah ke Microsoft Word (.doc) Portrait.
 */
export function exportStudentAttendanceLogWord(params) {
  const html = buildStudentAttendanceLogWordHtml(params)
  downloadWordDocument({
    html,
    filename: `Rekap_Kehadiran_Siswa_${new Date().toISOString().slice(0, 10)}.doc`,
  })
}
