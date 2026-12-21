import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'
import * as XLSX from 'xlsx'
import {
  INITIAL_CLASSES,
  INITIAL_SUBJECTS,
  INITIAL_CLASS_SCHEDULES,
  INITIAL_STUDENTS,
  INITIAL_STUDENT_ATTENDANCES,
  INITIAL_GATE_DUTY_SCHEDULES,
  INITIAL_GATE_DUTY_ATTENDANCES,
  INITIAL_GATE_DUTY_LOGS,
  INITIAL_TEACHING_JOURNALS,
  INITIAL_HOMEROOM_JOURNALS,
  INITIAL_STAFF_DAILY_JOURNALS,
  INITIAL_RPP_SUBMISSIONS,
  DEFAULT_GATE_DUTY_SETTINGS,
  GATE_DUTY_CUTOFF_TIME,
} from '../data/academicStudentSeed.js'

/**
 * Helper sinkronisasi Supabase untuk modul Akademik, Kesiswaan, Piket Gerbang, dan antrean sinkronisasi.
 * - Mendukung UUID asli maupun ID bawaan seed ('cls-sd-6a', 'std-sd-01', dll) lewat UUID deterministik (toStableUuid).
 * - Menyediakan read-back (hydrate) lintas perangkat dan antrean retry bila koneksi/urutan FK gagal sementara.
 */

export const MODULE_SYNC_QUEUE_KEY = 'simpres.moduleSyncQueue'

export function isUuid(val) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(val || '').trim())
}

export function newRecordId(prefix = 'rec') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const hex = 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/[x]/g, () =>
    Math.floor(Math.random() * 16).toString(16)
  )
  return isUuid(hex) ? hex : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Konversi ID non-UUID (seperti 'cls-sd-6a' atau 'std-sd-01') menjadi UUID v5 deterministik
 * agar kompatibel dengan kolom UUID PostgreSQL lintas perangkat. Jika sudah UUID, dikembalikan lowercase.
 */
export function toStableUuid(rawId) {
  if (rawId === null || rawId === undefined) return null
  const str = String(rawId).trim()
  if (!str) return null
  if (isUuid(str)) return str.toLowerCase()

  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  let h3 = 0x243f6a88
  let h4 = 0xb7e15162
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0
    h3 = Math.imul(h3 ^ (ch * 31 + 7), 0xc2b2ae35) >>> 0
    h4 = Math.imul(h4 ^ (ch + (i << 3)), 0x27d4eb2f) >>> 0
  }
  const hex =
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0')
  const vChar = '5'
  const rChar = ['8', '9', 'a', 'b'][parseInt(hex[16], 16) % 4]
  const out = hex.slice(0, 12) + vChar + hex.slice(13, 16) + rChar + hex.slice(17, 32)
  return `${out.slice(0, 8)}-${out.slice(8, 12)}-${out.slice(12, 16)}-${out.slice(16, 20)}-${out.slice(20, 32)}`
}

const SEED_ID_BY_UUID = new Map()
function registerSeedIds(items = []) {
  items.forEach((item) => {
    if (!item?.id) return
    const u = toStableUuid(item.id)
    if (u) SEED_ID_BY_UUID.set(u, item.id)
    if (Array.isArray(item.studentNotes)) {
      item.studentNotes.forEach((n) => {
        if (n?.id) {
          const nu = toStableUuid(n.id)
          if (nu) SEED_ID_BY_UUID.set(nu, n.id)
        }
      })
    }
  })
}

registerSeedIds([
  ...INITIAL_CLASSES,
  ...INITIAL_SUBJECTS,
  ...INITIAL_CLASS_SCHEDULES,
  ...INITIAL_STUDENTS,
  ...INITIAL_STUDENT_ATTENDANCES,
  ...INITIAL_GATE_DUTY_SCHEDULES,
  ...INITIAL_GATE_DUTY_ATTENDANCES,
  ...INITIAL_GATE_DUTY_LOGS,
  ...INITIAL_TEACHING_JOURNALS,
  ...INITIAL_HOMEROOM_JOURNALS,
  ...INITIAL_STAFF_DAILY_JOURNALS,
  ...INITIAL_RPP_SUBMISSIONS,
])

export function fromStableUuid(uuidVal) {
  if (uuidVal === null || uuidVal === undefined) return ''
  const norm = String(uuidVal).trim().toLowerCase()
  if (!norm) return ''
  return SEED_ID_BY_UUID.get(norm) || norm
}

export function computeStudentAttendanceKey(record = {}) {
  const mode = record.attendanceMode || record.attendance_mode || 'homeroom_daily'
  const studentUuid = toStableUuid(record.studentId || record.student_id)
  const rawScheduleId = record.scheduleId ?? record.schedule_id ?? null
  const scheduleUuid = mode === 'subject' && rawScheduleId ? toStableUuid(rawScheduleId) : null
  const dateStr = String(record.attendanceDate || record.attendance_date || '').slice(0, 10)
  return `${mode}:${studentUuid}:${scheduleUuid || '-'}:${dateStr}`
}

// ============================================================================
// ANTREAN SINKRONISASI LOKAL (RETRY QUEUE SAAT OFFLINE / GAGAL SEMENTARA)
// ============================================================================

export function readPendingModuleSyncQueue() {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(MODULE_SYNC_QUEUE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writePendingModuleSyncQueue(queue = []) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    if (!queue.length) {
      window.localStorage.removeItem(MODULE_SYNC_QUEUE_KEY)
    } else {
      window.localStorage.setItem(MODULE_SYNC_QUEUE_KEY, JSON.stringify(queue))
    }
  } catch {
    /* abaikan jika storage penuh */
  }
}

export function enqueueModuleSyncOp(entity, op, id, payload = null) {
  if (!entity || !id) return
  const key = `${entity}:${String(id)}`
  const current = readPendingModuleSyncQueue().filter((entry) => `${entry.entity}:${String(entry.id)}` !== key)
  current.push({ entity, op, id: String(id), payload, at: Date.now() })
  writePendingModuleSyncQueue(current)
}

export function clearModuleSyncOp(entity, id) {
  if (!entity || !id) return
  const key = `${entity}:${String(id)}`
  const current = readPendingModuleSyncQueue()
  const filtered = current.filter((entry) => `${entry.entity}:${String(entry.id)}` !== key)
  if (filtered.length !== current.length) writePendingModuleSyncQueue(filtered)
}

// ============================================================================
// MAPPING ROW DB <-> OBJECT APLIKASI
// ============================================================================

export function classToRow(cls = {}) {
  return {
    id: toStableUuid(cls.id),
    unit_id: cls.unitId,
    name: cls.name,
    grade_level: cls.gradeLevel,
    academic_year: cls.academicYear || '2026/2027',
    homeroom_teacher_id: Number.isFinite(Number(cls.homeroomTeacherId)) && Number(cls.homeroomTeacherId) > 0
      ? Number(cls.homeroomTeacherId)
      : null,
    homeroom_teacher_niy: cls.homeroomTeacherNiy || null,
    homeroom_teacher_name: cls.homeroomTeacherName || null,
    room_name: cls.roomName || null,
    capacity: Math.max(1, Number(cls.capacity) || 32),
    is_active: cls.isActive !== false,
  }
}

export function rowToClass(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    name: row.name || '',
    gradeLevel: row.grade_level || '',
    academicYear: row.academic_year || '2026/2027',
    homeroomTeacherId: row.homeroom_teacher_id != null ? Number(row.homeroom_teacher_id) : null,
    homeroomTeacherNiy: row.homeroom_teacher_niy || '',
    homeroomTeacherName: row.homeroom_teacher_name || '',
    roomName: row.room_name || '',
    capacity: Number(row.capacity) || 32,
    isActive: row.is_active !== false,
  }
}

export function subjectToRow(sub = {}) {
  return {
    id: toStableUuid(sub.id),
    unit_id: sub.unitId,
    code: sub.code,
    name: sub.name,
    level: sub.level || null,
    description: sub.description || null,
    is_active: sub.isActive !== false,
  }
}

export function rowToSubject(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    code: row.code || '',
    name: row.name || '',
    level: row.level || '',
    description: row.description || '',
    isActive: row.is_active !== false,
  }
}

export function scheduleToRow(sch = {}) {
  return {
    id: toStableUuid(sch.id),
    unit_id: sch.unitId,
    class_id: toStableUuid(sch.classId),
    subject_id: toStableUuid(sch.subjectId),
    teacher_id: Number(sch.teacherId),
    teacher_niy: sch.teacherNiy || null,
    teacher_name: sch.teacherName || null,
    day_of_week: Number(sch.dayOfWeek),
    day_name: sch.dayName,
    start_time: String(sch.startTime || '07:30').slice(0, 5),
    end_time: String(sch.endTime || '09:00').slice(0, 5),
    academic_year: sch.academicYear || '2026/2027',
    notes: sch.notes || null,
  }
}

export function rowToSchedule(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    classId: fromStableUuid(row.class_id),
    subjectId: fromStableUuid(row.subject_id),
    teacherId: row.teacher_id != null ? Number(row.teacher_id) : null,
    teacherNiy: row.teacher_niy || '',
    teacherName: row.teacher_name || '',
    dayOfWeek: Number(row.day_of_week) || 1,
    dayName: row.day_name || 'Senin',
    startTime: String(row.start_time || '07:30').slice(0, 5),
    endTime: String(row.end_time || '09:00').slice(0, 5),
    academicYear: row.academic_year || '2026/2027',
    notes: row.notes || '',
  }
}

export function studentToRow(std = {}) {
  return {
    id: toStableUuid(std.id),
    unit_id: std.unitId,
    class_id: std.classId ? toStableUuid(std.classId) : null,
    nis: std.nis,
    nisn: std.nisn || null,
    full_name: std.fullName,
    gender: std.gender,
    status: std.status || 'Aktif',
    parent_name: std.parentName || null,
    parent_phone: std.parentPhone || null,
    address: std.address || null,
  }
}

export function rowToStudent(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    classId: row.class_id ? fromStableUuid(row.class_id) : '',
    nis: row.nis || '',
    nisn: row.nisn || '',
    fullName: row.full_name || '',
    gender: row.gender || 'Laki-laki',
    status: row.status || 'Aktif',
    parentName: row.parent_name || '',
    parentPhone: row.parent_phone || '',
    address: row.address || '',
  }
}

export function studentAttendanceToRow(rec = {}) {
  const mode = rec.attendanceMode || 'homeroom_daily'
  return {
    id: toStableUuid(rec.id || newRecordId('satt')),
    unit_id: rec.unitId,
    student_id: toStableUuid(rec.studentId),
    class_id: rec.classId ? toStableUuid(rec.classId) : null,
    attendance_mode: mode,
    schedule_id: mode === 'subject' && rec.scheduleId ? toStableUuid(rec.scheduleId) : null,
    subject_id: mode === 'subject' && rec.subjectId ? toStableUuid(rec.subjectId) : null,
    attendance_date: String(rec.attendanceDate || '').slice(0, 10),
    status: rec.status,
    notes: rec.notes || null,
    recorded_by_staff_id: Number.isFinite(Number(rec.recordedByStaffId)) && Number(rec.recordedByStaffId) > 0
      ? Number(rec.recordedByStaffId)
      : null,
    recorded_by_name: rec.recordedByName || null,
    attendance_key: computeStudentAttendanceKey(rec),
  }
}

export function rowToStudentAttendance(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    studentId: fromStableUuid(row.student_id),
    classId: row.class_id ? fromStableUuid(row.class_id) : '',
    attendanceMode: row.attendance_mode || 'homeroom_daily',
    scheduleId: row.schedule_id ? fromStableUuid(row.schedule_id) : null,
    subjectId: row.subject_id ? fromStableUuid(row.subject_id) : null,
    attendanceDate: String(row.attendance_date || '').slice(0, 10),
    status: row.status || 'Hadir',
    notes: row.notes || '',
    recordedByStaffId: row.recorded_by_staff_id != null ? Number(row.recorded_by_staff_id) : null,
    recordedByName: row.recorded_by_name || '',
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  }
}

export function computeGateDutyAttendanceKey(record = {}) {
  const unitId = String(record.unitId || record.unit_id || 'sd').trim().toLowerCase()
  const staffId = Number(record.staffId ?? record.staff_id ?? 0)
  const dutyDate = String(record.dutyDate || record.duty_date || '').slice(0, 10)
  const shiftName = String(record.shiftName || record.shift_name || 'Pagi').trim()
  return `${unitId}:${staffId}:${dutyDate}:${shiftName}`
}

export function gateDutyScheduleToRow(item = {}) {
  return {
    id: toStableUuid(item.id),
    unit_id: item.unitId,
    staff_id: Number(item.staffId),
    staff_niy: item.staffNiy || null,
    staff_name: item.staffName || null,
    day_of_week: Number(item.dayOfWeek),
    day_name: item.dayName,
    shift_name: item.shiftName || 'Pagi',
    start_time: String(item.startTime || '06:30').slice(0, 5),
    end_time: String(item.endTime || GATE_DUTY_CUTOFF_TIME).slice(0, 5),
    is_active: item.isActive !== false,
    notes: item.notes || null,
  }
}

export function rowToGateDutySchedule(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    staffId: row.staff_id != null ? Number(row.staff_id) : null,
    staffNiy: row.staff_niy || '',
    staffName: row.staff_name || '',
    dayOfWeek: Number(row.day_of_week) || 1,
    dayName: row.day_name || 'Senin',
    shiftName: row.shift_name || 'Pagi',
    startTime: String(row.start_time || '06:30').slice(0, 5),
    endTime: String(row.end_time || GATE_DUTY_CUTOFF_TIME).slice(0, 5),
    isActive: row.is_active !== false,
    notes: row.notes || '',
  }
}

export function gateDutyAttendanceToRow(item = {}) {
  return {
    id: toStableUuid(item.id || newRecordId('gda')),
    unit_id: item.unitId || 'sd',
    duty_schedule_id: item.dutyScheduleId ? toStableUuid(item.dutyScheduleId) : null,
    duty_date: String(item.dutyDate || '').slice(0, 10),
    day_of_week: Number(item.dayOfWeek) || 1,
    shift_name: item.shiftName || 'Pagi',
    scheduled_start: String(item.scheduledStart || '06:30').slice(0, 5),
    scheduled_end: String(item.scheduledEnd || GATE_DUTY_CUTOFF_TIME).slice(0, 5),
    staff_id: Number(item.staffId),
    staff_niy: item.staffNiy || null,
    staff_name: item.staffName || '-',
    check_in_time: item.checkInTime || new Date().toISOString(),
    attendance_status: 'Hadir',
    latitude: Number(item.latitude ?? 0),
    longitude: Number(item.longitude ?? 0),
    distance_meters: item.distanceMeters != null ? Number(item.distanceMeters) : null,
    radius_meters: item.radiusMeters != null ? Number(item.radiusMeters) : null,
    accuracy_meters: item.accuracyMeters != null ? Number(item.accuracyMeters) : null,
    location_name: item.locationName || null,
    notes: item.notes || null,
    attendance_key: computeGateDutyAttendanceKey(item),
  }
}

export function rowToGateDutyAttendance(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    dutyScheduleId: row.duty_schedule_id ? fromStableUuid(row.duty_schedule_id) : null,
    dutyDate: String(row.duty_date || '').slice(0, 10),
    dayOfWeek: Number(row.day_of_week) || 1,
    shiftName: row.shift_name || 'Pagi',
    scheduledStart: String(row.scheduled_start || '06:30').slice(0, 5),
    scheduledEnd: String(row.scheduled_end || GATE_DUTY_CUTOFF_TIME).slice(0, 5),
    staffId: row.staff_id != null ? Number(row.staff_id) : null,
    staffNiy: row.staff_niy || '',
    staffName: row.staff_name || '',
    checkInTime: row.check_in_time || null,
    attendanceStatus: row.attendance_status || 'Hadir',
    latitude: row.latitude != null ? Number(row.latitude) : null,
    longitude: row.longitude != null ? Number(row.longitude) : null,
    distanceMeters: row.distance_meters != null ? Number(row.distance_meters) : null,
    radiusMeters: row.radius_meters != null ? Number(row.radius_meters) : null,
    accuracyMeters: row.accuracy_meters != null ? Number(row.accuracy_meters) : null,
    locationName: row.location_name || '',
    notes: row.notes || '',
  }
}

export function gateDutySettingsToRow(item = {}) {
  return {
    unit_id: item.unitId,
    gate_cutoff_time: String(item.gateCutoffTime || GATE_DUTY_CUTOFF_TIME).slice(0, 5),
    default_start_time: String(item.defaultStartTime || '06:30').slice(0, 5),
    use_custom_location: Boolean(item.useCustomLocation),
    gate_location_name: item.gateLocationName || DEFAULT_GATE_DUTY_SETTINGS.gateLocationName,
    custom_latitude: item.customLatitude != null && item.customLatitude !== '' ? Number(item.customLatitude) : null,
    custom_longitude: item.customLongitude != null && item.customLongitude !== '' ? Number(item.customLongitude) : null,
    custom_radius_meters: Math.max(10, Math.min(1000, Number(item.customRadiusMeters) || 75)),
    vice_principal_staff_ids: Array.isArray(item.vicePrincipalStaffIds) ? item.vicePrincipalStaffIds.map(Number).filter(Number.isFinite) : [],
    vice_principal_name: item.vicePrincipalName || null,
    vice_principal_title: item.vicePrincipalTitle || DEFAULT_GATE_DUTY_SETTINGS.vicePrincipalTitle,
    updated_by_name: item.updatedByName || null,
  }
}

export function rowToGateDutySettings(row = {}) {
  return {
    unitId: row.unit_id || 'sd',
    gateCutoffTime: String(row.gate_cutoff_time || GATE_DUTY_CUTOFF_TIME).slice(0, 5),
    defaultStartTime: String(row.default_start_time || '06:30').slice(0, 5),
    useCustomLocation: Boolean(row.use_custom_location),
    gateLocationName: row.gate_location_name || DEFAULT_GATE_DUTY_SETTINGS.gateLocationName,
    customLatitude: row.custom_latitude != null ? Number(row.custom_latitude) : null,
    customLongitude: row.custom_longitude != null ? Number(row.custom_longitude) : null,
    customRadiusMeters: Number(row.custom_radius_meters) || 75,
    vicePrincipalStaffIds: Array.isArray(row.vice_principal_staff_ids) ? row.vice_principal_staff_ids.map(Number).filter(Number.isFinite) : [],
    vicePrincipalName: row.vice_principal_name || '',
    vicePrincipalTitle: row.vice_principal_title || DEFAULT_GATE_DUTY_SETTINGS.vicePrincipalTitle,
    updatedByName: row.updated_by_name || '',
  }
}

export function gateDutyLogToRow(item = {}) {
  return {
    id: toStableUuid(item.id),
    unit_id: item.unitId,
    duty_schedule_id: item.dutyScheduleId ? toStableUuid(item.dutyScheduleId) : null,
    log_date: String(item.logDate || '').slice(0, 10),
    event_time: item.eventTime || new Date().toISOString(),
    log_type: item.logType,
    student_id: item.studentId ? toStableUuid(item.studentId) : null,
    student_name: item.studentName || null,
    class_id: item.classId ? toStableUuid(item.classId) : null,
    class_name: item.className || null,
    late_minutes: Number(item.lateMinutes) || 0,
    reason: item.reason,
    follow_up: item.followUp || null,
    recorded_by_staff_id: Number.isFinite(Number(item.recordedByStaffId)) && Number(item.recordedByStaffId) > 0
      ? Number(item.recordedByStaffId)
      : null,
    recorded_by_name: item.recordedByName || 'Petugas Piket',
  }
}

export function rowToGateDutyLog(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    dutyScheduleId: row.duty_schedule_id ? fromStableUuid(row.duty_schedule_id) : null,
    logDate: String(row.log_date || '').slice(0, 10),
    eventTime: row.event_time || null,
    logType: row.log_type || 'Kejadian Harian',
    studentId: row.student_id ? fromStableUuid(row.student_id) : null,
    studentName: row.student_name || '',
    classId: row.class_id ? fromStableUuid(row.class_id) : null,
    className: row.class_name || '',
    lateMinutes: Number(row.late_minutes) || 0,
    reason: row.reason || '',
    followUp: row.follow_up || '',
    recordedByStaffId: row.recorded_by_staff_id != null ? Number(row.recorded_by_staff_id) : null,
    recordedByName: row.recorded_by_name || 'Petugas Piket',
  }
}

// ============================================================================
// OPERASI TULIS & HAPUS KE SUPABASE (+ ANTREAN RETRY OTOMATIS)
// ============================================================================

export async function syncClassToSupabase(cls, { queueOnError = true } = {}) {
  const row = cls ? classToRow(cls) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase.from('classes').upsert(row)
    if (error) {
      console.warn('[syncClassToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('classes', 'upsert', cls.id, cls)
      return false
    }
    clearModuleSyncOp('classes', cls.id)
    return true
  } catch (err) {
    console.warn('[syncClassToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('classes', 'upsert', cls.id, cls)
    return false
  }
}

export async function deleteClassFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('classes').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteClassFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('classes', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('classes', id)
    return true
  } catch (err) {
    console.warn('[deleteClassFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('classes', 'delete', id, null)
    return false
  }
}

export async function syncSubjectToSupabase(sub, { queueOnError = true } = {}) {
  const row = sub ? subjectToRow(sub) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase.from('subjects').upsert(row)
    if (error) {
      console.warn('[syncSubjectToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('subjects', 'upsert', sub.id, sub)
      return false
    }
    clearModuleSyncOp('subjects', sub.id)
    return true
  } catch (err) {
    console.warn('[syncSubjectToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('subjects', 'upsert', sub.id, sub)
    return false
  }
}

export async function deleteSubjectFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('subjects').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteSubjectFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('subjects', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('subjects', id)
    return true
  } catch (err) {
    console.warn('[deleteSubjectFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('subjects', 'delete', id, null)
    return false
  }
}

export async function syncScheduleToSupabase(sch, { queueOnError = true } = {}) {
  const row = sch ? scheduleToRow(sch) : null
  if (!isSupabaseConfigured || !supabase || !row?.id || !row.class_id || !row.subject_id) return false
  try {
    const { error } = await supabase.from('class_schedules').upsert(row)
    if (error) {
      console.warn('[syncScheduleToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('classSchedules', 'upsert', sch.id, sch)
      return false
    }
    clearModuleSyncOp('classSchedules', sch.id)
    return true
  } catch (err) {
    console.warn('[syncScheduleToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('classSchedules', 'upsert', sch.id, sch)
    return false
  }
}

export async function deleteScheduleFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('class_schedules').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteScheduleFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('classSchedules', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('classSchedules', id)
    return true
  } catch (err) {
    console.warn('[deleteScheduleFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('classSchedules', 'delete', id, null)
    return false
  }
}

export async function syncStudentToSupabase(std, { queueOnError = true } = {}) {
  const row = std ? studentToRow(std) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase.from('students').upsert(row)
    if (error) {
      console.warn('[syncStudentToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('students', 'upsert', std.id, std)
      return false
    }
    clearModuleSyncOp('students', std.id)
    return true
  } catch (err) {
    console.warn('[syncStudentToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('students', 'upsert', std.id, std)
    return false
  }
}

export async function syncStudentsBulkToSupabase(students = [], { queueOnError = true } = {}) {
  if (!isSupabaseConfigured || !supabase || !Array.isArray(students) || students.length === 0) return false
  const validRows = students.filter((s) => s?.id).map(studentToRow)
  if (validRows.length === 0) return false
  try {
    const { error } = await supabase.from('students').upsert(validRows)
    if (error) {
      console.warn('[syncStudentsBulkToSupabase]', error.message)
      if (queueOnError) {
        students.forEach((s) => {
          if (s?.id) enqueueModuleSyncOp('students', 'upsert', s.id, s)
        })
      }
      return false
    }
    students.forEach((s) => s?.id && clearModuleSyncOp('students', s.id))
    return true
  } catch (err) {
    console.warn('[syncStudentsBulkToSupabase]', err?.message || err)
    if (queueOnError) {
      students.forEach((s) => {
        if (s?.id) enqueueModuleSyncOp('students', 'upsert', s.id, s)
      })
    }
    return false
  }
}

export async function deleteStudentFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('students').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteStudentFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('students', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('students', id)
    return true
  } catch (err) {
    console.warn('[deleteStudentFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('students', 'delete', id, null)
    return false
  }
}

export async function syncStudentAttendancesToSupabase(
  records = [],
  { queueOnError = true, classes = [], students = [] } = {},
) {
  if (!isSupabaseConfigured || !supabase || !Array.isArray(records) || records.length === 0) return false
  const mappedRows = records
    .filter((r) => r?.studentId && r?.attendanceDate)
    .map(studentAttendanceToRow)
  if (mappedRows.length === 0) return false

  // Pastikan tidak ada attendance_key ganda dalam satu batch upsert Postgres
  const dedupedMap = new Map()
  mappedRows.forEach((row) => {
    if (row.attendance_key) dedupedMap.set(row.attendance_key, row)
  })
  const validRows = Array.from(dedupedMap.values())

  const upsertRows = async (rowsToSave) =>
    supabase.from('student_attendances').upsert(rowsToSave, { onConflict: 'attendance_key' })

  try {
    let { error } = await upsertRows(validRows)

    if (error) {
      const msg = String(error.message || '').toLowerCase()
      const isFkError = msg.includes('foreign key') || error.code === '23503'
      if (isFkError) {
        if (Array.isArray(classes) && classes.length > 0) {
          const classRows = classes.filter((c) => c?.id).map(classToRow)
          if (classRows.length > 0) {
            await supabase.from('classes').upsert(classRows)
          }
        }
        if (Array.isArray(students) && students.length > 0) {
          await syncStudentsBulkToSupabase(students, { queueOnError: false })
        }
        ;({ error } = await upsertRows(validRows))
      }

      if (error) {
        const keys = validRows.map((r) => r.attendance_key).filter(Boolean)
        if (keys.length > 0) {
          const { data: existingRows } = await supabase
            .from('student_attendances')
            .select('id, attendance_key')
            .in('attendance_key', keys)
          if (Array.isArray(existingRows) && existingRows.length > 0) {
            const existingIdByKey = new Map(existingRows.map((e) => [e.attendance_key, e.id]))
            const alignedRows = validRows.map((r) => ({
              ...r,
              id: existingIdByKey.get(r.attendance_key) || r.id,
            }))
            ;({ error } = await upsertRows(alignedRows))
          }
        }
      }
    }

    if (error) {
      console.warn('[syncStudentAttendancesToSupabase]', error.message)
      if (queueOnError) {
        records.forEach((r) => {
          if (r?.id) enqueueModuleSyncOp('studentAttendances', 'upsert', r.id, r)
        })
      }
      return false
    }
    records.forEach((r) => r?.id && clearModuleSyncOp('studentAttendances', r.id))
    return true
  } catch (err) {
    console.warn('[syncStudentAttendancesToSupabase]', err?.message || err)
    if (queueOnError) {
      records.forEach((r) => {
        if (r?.id) enqueueModuleSyncOp('studentAttendances', 'upsert', r.id, r)
      })
    }
    return false
  }
}

export async function syncGateDutyScheduleToSupabase(item, { queueOnError = true } = {}) {
  const row = item ? gateDutyScheduleToRow(item) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase.from('gate_duty_schedules').upsert(row)
    if (error) {
      console.warn('[syncGateDutyScheduleToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('gateDutySchedules', 'upsert', item.id, item)
      return false
    }
    clearModuleSyncOp('gateDutySchedules', item.id)
    return true
  } catch (err) {
    console.warn('[syncGateDutyScheduleToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('gateDutySchedules', 'upsert', item.id, item)
    return false
  }
}

export async function syncGateDutySchedulesBulkToSupabase(items = [], { queueOnError = true } = {}) {
  if (!isSupabaseConfigured || !supabase || !Array.isArray(items) || items.length === 0) return false
  const validRows = items.filter((g) => g?.id).map(gateDutyScheduleToRow)
  if (validRows.length === 0) return false
  try {
    const { error } = await supabase.from('gate_duty_schedules').upsert(validRows)
    if (error) {
      console.warn('[syncGateDutySchedulesBulkToSupabase]', error.message)
      if (queueOnError) {
        items.forEach((g) => g?.id && enqueueModuleSyncOp('gateDutySchedules', 'upsert', g.id, g))
      }
      return false
    }
    items.forEach((g) => g?.id && clearModuleSyncOp('gateDutySchedules', g.id))
    return true
  } catch (err) {
    console.warn('[syncGateDutySchedulesBulkToSupabase]', err?.message || err)
    if (queueOnError) {
      items.forEach((g) => g?.id && enqueueModuleSyncOp('gateDutySchedules', 'upsert', g.id, g))
    }
    return false
  }
}

export async function deleteGateDutyScheduleFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('gate_duty_schedules').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteGateDutyScheduleFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('gateDutySchedules', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('gateDutySchedules', id)
    return true
  } catch (err) {
    console.warn('[deleteGateDutyScheduleFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('gateDutySchedules', 'delete', id, null)
    return false
  }
}

export async function syncGateDutyAttendanceToSupabase(item, { queueOnError = true } = {}) {
  const row = item ? gateDutyAttendanceToRow(item) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase
      .from('gate_duty_attendances')
      .upsert(row, { onConflict: 'attendance_key' })
    if (error) {
      console.warn('[syncGateDutyAttendanceToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('gateDutyAttendances', 'upsert', item.id, item)
      return false
    }
    clearModuleSyncOp('gateDutyAttendances', item.id)
    return true
  } catch (err) {
    console.warn('[syncGateDutyAttendanceToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('gateDutyAttendances', 'upsert', item.id, item)
    return false
  }
}

export async function deleteGateDutyAttendanceFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('gate_duty_attendances').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteGateDutyAttendanceFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('gateDutyAttendances', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('gateDutyAttendances', id)
    return true
  } catch (err) {
    console.warn('[deleteGateDutyAttendanceFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('gateDutyAttendances', 'delete', id, null)
    return false
  }
}

export async function syncGateDutySettingsToSupabase(item, { queueOnError = true } = {}) {
  const row = item?.unitId ? gateDutySettingsToRow(item) : null
  if (!isSupabaseConfigured || !supabase || !row?.unit_id) return false
  try {
    const { error } = await supabase
      .from('gate_duty_settings')
      .upsert(row, { onConflict: 'unit_id' })
    if (error) {
      console.warn('[syncGateDutySettingsToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('gateDutySettings', 'upsert', item.unitId, item)
      return false
    }
    clearModuleSyncOp('gateDutySettings', item.unitId)
    return true
  } catch (err) {
    console.warn('[syncGateDutySettingsToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('gateDutySettings', 'upsert', item.unitId, item)
    return false
  }
}

export async function syncGateDutyLogToSupabase(item, { queueOnError = true } = {}) {
  const row = item ? gateDutyLogToRow(item) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase.from('gate_duty_logs').upsert(row)
    if (error) {
      console.warn('[syncGateDutyLogToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('gateDutyLogs', 'upsert', item.id, item)
      return false
    }
    clearModuleSyncOp('gateDutyLogs', item.id)
    return true
  } catch (err) {
    console.warn('[syncGateDutyLogToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('gateDutyLogs', 'upsert', item.id, item)
    return false
  }
}

export async function deleteGateDutyLogFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('gate_duty_logs').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteGateDutyLogFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('gateDutyLogs', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('gateDutyLogs', id)
    return true
  } catch (err) {
    console.warn('[deleteGateDutyLogFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('gateDutyLogs', 'delete', id, null)
    return false
  }
}

// ============================================================================
// READ-BACK (HYDRATION) & FLUSH ANTREAN MODUL SEKOLAH DARI SUPABASE
// ============================================================================

async function safeSelectTable(table, mapper, orderBy = null) {
  if (!isSupabaseConfigured || !supabase) return { ok: false, rows: [] }
  try {
    let query = supabase.from(table).select('*')
    if (orderBy) {
      query = query.order(orderBy.column, { ascending: Boolean(orderBy.ascending) })
    }
    const { data, error } = await query
    if (error || !Array.isArray(data)) {
      return { ok: false, rows: [] }
    }
    return { ok: true, rows: data.map(mapper) }
  } catch {
    return { ok: false, rows: [] }
  }
}

export async function fetchSchoolModulesFromSupabase() {
  if (!isSupabaseConfigured || !supabase) return null
  const [
    classes,
    subjects,
    classSchedules,
    students,
    studentAttendances,
    gateDutySchedules,
    gateDutyAttendances,
    gateDutyLogs,
    gateDutySettings,
  ] = await Promise.all([
    safeSelectTable('classes', rowToClass, { column: 'name', ascending: true }),
    safeSelectTable('subjects', rowToSubject, { column: 'name', ascending: true }),
    safeSelectTable('class_schedules', rowToSchedule, { column: 'day_of_week', ascending: true }),
    safeSelectTable('students', rowToStudent, { column: 'full_name', ascending: true }),
    safeSelectTable('student_attendances', rowToStudentAttendance, { column: 'attendance_date', ascending: false }),
    safeSelectTable('gate_duty_schedules', rowToGateDutySchedule, { column: 'day_of_week', ascending: true }),
    safeSelectTable('gate_duty_attendances', rowToGateDutyAttendance, { column: 'duty_date', ascending: false }),
    safeSelectTable('gate_duty_logs', rowToGateDutyLog, { column: 'event_time', ascending: false }),
    safeSelectTable('gate_duty_settings', rowToGateDutySettings, { column: 'unit_id', ascending: true }),
  ])
  return {
    classes,
    subjects,
    classSchedules,
    students,
    studentAttendances,
    gateDutySchedules,
    gateDutyAttendances,
    gateDutyLogs,
    gateDutySettings,
  }
}

const SYNC_ORDER = [
  'classes',
  'subjects',
  'students',
  'classSchedules',
  'studentAttendances',
  'gateDutySettings',
  'gateDutySchedules',
  'gateDutyAttendances',
  'gateDutyLogs',
  'teachingJournals',
  'homeroomJournals',
  'staffDailyJournals',
  'rppSubmissions',
]

export async function flushPendingModuleSync(extraHandlers = {}) {
  if (!isSupabaseConfigured || !supabase) return 0
  const queue = readPendingModuleSyncQueue()
  if (!queue.length) return 0

  const handlers = {
    classes: { upsert: (p) => syncClassToSupabase(p, { queueOnError: false }), delete: (id) => deleteClassFromSupabase(id, { queueOnError: false }) },
    subjects: { upsert: (p) => syncSubjectToSupabase(p, { queueOnError: false }), delete: (id) => deleteSubjectFromSupabase(id, { queueOnError: false }) },
    classSchedules: { upsert: (p) => syncScheduleToSupabase(p, { queueOnError: false }), delete: (id) => deleteScheduleFromSupabase(id, { queueOnError: false }) },
    students: { upsert: (p) => syncStudentToSupabase(p, { queueOnError: false }), delete: (id) => deleteStudentFromSupabase(id, { queueOnError: false }) },
    studentAttendances: { upsert: (p) => syncStudentAttendancesToSupabase([p], { queueOnError: false }), delete: async () => true },
    gateDutySettings: { upsert: (p) => syncGateDutySettingsToSupabase(p, { queueOnError: false }), delete: async () => true },
    gateDutySchedules: { upsert: (p) => syncGateDutyScheduleToSupabase(p, { queueOnError: false }), delete: (id) => deleteGateDutyScheduleFromSupabase(id, { queueOnError: false }) },
    gateDutyAttendances: { upsert: (p) => syncGateDutyAttendanceToSupabase(p, { queueOnError: false }), delete: (id) => deleteGateDutyAttendanceFromSupabase(id, { queueOnError: false }) },
    gateDutyLogs: { upsert: (p) => syncGateDutyLogToSupabase(p, { queueOnError: false }), delete: (id) => deleteGateDutyLogFromSupabase(id, { queueOnError: false }) },
    ...extraHandlers,
  }

  const ordered = [...queue].sort((a, b) => {
    const ai = SYNC_ORDER.indexOf(a.entity)
    const bi = SYNC_ORDER.indexOf(b.entity)
    if (a.op !== b.op) return a.op === 'upsert' ? -1 : 1
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
  })

  let flushed = 0
  for (const item of ordered) {
    const handler = handlers[item.entity]?.[item.op]
    if (!handler) continue
    const ok = item.op === 'delete' ? await handler(item.id) : await handler(item.payload)
    if (ok) {
      clearModuleSyncOp(item.entity, item.id)
      flushed += 1
    }
  }
  return flushed
}

/**
 * Parsing file Excel/CSV untuk impor data siswa massal.
 */
export async function parseStudentsSpreadsheet(file, { classes = [], defaultUnitId = 'sd' } = {}) {
  if (!file) throw new Error('File wajib dipilih.')
  if (!/\.(xlsx|xls|csv|txt)$/i.test(file.name)) {
    throw new Error('Format file harus .xlsx, .xls, atau .csv.')
  }
  const buffer = await file.arrayBuffer()
  const wb = XLSX.read(buffer, { type: 'array', raw: false })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) throw new Error('Worksheet kosong.')
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false })
  if (!rows.length) throw new Error('Tidak ada baris data siswa pada file.')

  const normKey = (k) => String(k || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  const classByName = new Map(classes.map((c) => [String(c.name || '').trim().toLowerCase(), c]))

  const valid = []
  const errors = []

  rows.forEach((rawRow, idx) => {
    const mapped = {}
    Object.entries(rawRow).forEach(([k, v]) => {
      mapped[normKey(k)] = String(v ?? '').trim()
    })

    const nis = mapped.nis || mapped.nomorinduk || ''
    const nisn = mapped.nisn || ''
    const fullName = mapped.namalengkap || mapped.nama || mapped.namasiswa || mapped.fullname || ''
    const genderRaw = (mapped.jeniskelamin || mapped.jk || mapped.gender || 'Laki-laki').toLowerCase()
    const gender = genderRaw.startsWith('p') || genderRaw.includes('perempuan') ? 'Perempuan' : 'Laki-laki'
    const className = mapped.kelas || mapped.namakelas || mapped.class || ''
    const matchedClass = classByName.get(className.toLowerCase()) || null
    const unitId = matchedClass?.unitId || mapped.unitid || mapped.unit || defaultUnitId
    const parentName = mapped.namaorangtua || mapped.orangtua || mapped.wali || mapped.parentname || ''
    const parentPhone = mapped.kontakorangtua || mapped.nohportu || mapped.nohp || mapped.telepon || mapped.whatsapp || ''
    const status = mapped.status || 'Aktif'
    const address = mapped.alamat || ''

    if (!nis || !fullName) {
      errors.push(`Baris ${idx + 2}: NIS dan Nama Lengkap wajib diisi.`)
      return
    }
    valid.push({
      id: newRecordId('std'),
      unitId,
      classId: matchedClass?.id || '',
      nis,
      nisn,
      fullName,
      gender,
      status: ['Aktif', 'Pindah', 'Lulus', 'Nonaktif'].includes(status) ? status : 'Aktif',
      parentName,
      parentPhone,
      address,
    })
  })

  return { valid, errors }
}

/**
 * Download template Excel impor data siswa.
 */
export function downloadStudentImportTemplate(unitLabel = 'SDIT') {
  const sample = [
    {
      NIS: '2606099',
      NISN: '0139990099',
      'Nama Lengkap': 'Abdullah Faqih',
      'Jenis Kelamin': 'Laki-laki',
      Kelas: '6A Al-Fatih',
      'Nama Orang Tua': 'Bapak Ahmad',
      'Kontak Orang Tua': '081234567890',
      Status: 'Aktif',
      Alamat: 'Jl. Cendekia No. 1',
    },
  ]
  const ws = XLSX.utils.json_to_sheet(sample)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Template Siswa')
  XLSX.writeFile(wb, `Template_Impor_Siswa_${unitLabel.replace(/\s+/g, '_')}.xlsx`)
}
