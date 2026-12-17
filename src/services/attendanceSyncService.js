import { newRecordId } from './schoolModulesService.js'

/**
 * Sinkronisasi dua arah Kehadiran Siswa <-> Jurnal Mengajar pada kelas & tanggal yang sama.
 *
 * Sumber kebenaran tunggal: state.studentAttendances.
 * - exact    : catatan milik sesi itu sendiri (dan paling baru pada hari itu).
 * - fallback : belum ada catatan sesi itu, ATAU ada perubahan lebih baru di sesi lain /
 *              harian pada kelas & tanggal yang sama -> otomatis mengikuti (tetap bisa diedit).
 * - none     : belum ada catatan sama sekali.
 */

function isExactRow(a, { mode, scheduleId, subjectId }) {
  if (mode === 'homeroom_daily') return a.attendanceMode === 'homeroom_daily'
  if (a.attendanceMode !== 'subject') return false
  if (scheduleId) return a.scheduleId === scheduleId
  return !a.scheduleId && (a.subjectId || null) === (subjectId || null)
}

function maxStamp(rows = []) {
  let max = ''
  rows.forEach((r) => {
    const s = String(r.updatedAt || r.createdAt || '')
    if (s > max) max = s
  })
  return max
}

function latestGroup(rows) {
  const groups = new Map()
  rows.forEach((r) => {
    const key = `${r.attendanceMode}|${r.scheduleId || r.subjectId || '-'}`
    const g = groups.get(key) || { rows: [], at: '' }
    g.rows.push(r)
    const stamp = String(r.updatedAt || r.createdAt || '')
    if (stamp > g.at) g.at = stamp
    groups.set(key, g)
  })
  let best = null
  groups.forEach((g) => {
    if (!best || g.at > best.at) best = g
  })
  return best || { rows: [], at: '' }
}

export function resolveClassAttendanceRows(
  attendances = [],
  { mode = 'subject', classId, scheduleId = null, subjectId = null, date } = {},
) {
  const sameDay = (attendances || []).filter((a) => a && a.classId === classId && a.attendanceDate === date)
  const exact = sameDay.filter((a) => isExactRow(a, { mode, scheduleId, subjectId }))
  const otherSameDay = sameDay.filter((a) => !isExactRow(a, { mode, scheduleId, subjectId }))
  const otherLatest = latestGroup(otherSameDay)

  if (exact.length > 0) {
    const exactStamp = maxStamp(exact)
    if (otherLatest.rows.length > 0 && otherLatest.at > exactStamp) {
      return { rows: otherLatest.rows, kind: 'fallback', exactRows: exact }
    }
    return { rows: exact, kind: 'exact', exactRows: exact }
  }

  const homeroom = otherSameDay.filter((a) => a.attendanceMode === 'homeroom_daily')
  const fallbackRows =
    mode === 'subject' && homeroom.length > 0 && maxStamp(homeroom) >= otherLatest.at
      ? homeroom
      : otherLatest.rows
  if (fallbackRows.length > 0) return { rows: fallbackRows, kind: 'fallback', exactRows: [] }
  return { rows: [], kind: 'none', exactRows: [] }
}

export function countsFromRows(rows = []) {
  const counts = { hadir: 0, sakit: 0, izin: 0, alpa: 0 }
  rows.forEach((r) => {
    const key = String(r.status || '').toLowerCase()
    if (counts[key] !== undefined) counts[key] += 1
  })
  return counts
}

export function buildDraftFromRows(students = [], rows = []) {
  const byStudent = new Map(rows.map((r) => [r.studentId, r]))
  const draft = {}
  students.forEach((s) => {
    const r = byStudent.get(s.id)
    draft[s.id] = { status: r?.status || 'Hadir', notes: r?.notes || '' }
  })
  return draft
}

export function countsFromDraft(students = [], draft = {}) {
  const counts = { hadir: 0, sakit: 0, izin: 0, alpa: 0 }
  students.forEach((s) => {
    const key = String(draft[s.id]?.status || 'Hadir').toLowerCase()
    if (counts[key] !== undefined) counts[key] += 1
  })
  return counts
}

export function buildSessionAttendanceRecords({
  students = [],
  draft = {},
  existingRows = [],
  mode,
  classId,
  unitId,
  scheduleId = null,
  subjectId = null,
  date,
  staff = null,
} = {}) {
  const existingByStudent = new Map(existingRows.map((r) => [r.studentId, r]))
  return students.map((std) => {
    const d = draft[std.id] || { status: 'Hadir', notes: '' }
    return {
      id: existingByStudent.get(std.id)?.id || newRecordId('satt'),
      unitId: unitId || std.unitId || staff?.unitId || 'sd',
      studentId: std.id,
      classId,
      attendanceMode: mode,
      scheduleId: mode === 'subject' ? scheduleId || null : null,
      subjectId: mode === 'subject' ? subjectId || null : null,
      attendanceDate: date,
      status: d.status || 'Hadir',
      notes: String(d.notes || '').trim(),
      recordedByStaffId: staff?.id || null,
      recordedByName: staff?.name || 'Guru',
    }
  })
}
