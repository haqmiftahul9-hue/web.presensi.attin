import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'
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
import {
  newRecordId,
  toStableUuid,
  fromStableUuid,
  enqueueModuleSyncOp,
  clearModuleSyncOp,
} from './schoolModulesService.js'
import { resolveAttendancePeriodRange } from './studentAttendanceRecapService.js'
import { resolveClassAttendanceRows } from './attendanceSyncService.js'

export const JOURNAL_PERIOD_OPTIONS = [
  { value: 'daily', label: 'Harian' },
  { value: 'weekly', label: 'Mingguan' },
  { value: 'monthly', label: 'Bulanan' },
  { value: 'semester_ganjil', label: 'Sem. Ganjil' },
  { value: 'semester_genap', label: 'Sem. Genap' },
  { value: 'custom', label: 'Kustom' },
]

/**
 * Menghitung rentang tanggal [startDate, endDate] dan label periode untuk Jurnal Guru:
 * Harian, Mingguan (Senin-Sabtu), Bulanan, Semester Ganjil, Semester Genap, atau Rentang Kustom.
 */
export function resolveJournalPeriodRange({
  periodType = 'monthly',
  date = '',
  month = '',
  academicYear = '2026/2027',
  dateFrom = '',
  dateTo = '',
} = {}) {
  if (periodType === 'custom') {
    const startDate = String(dateFrom || '').slice(0, 10)
    const endDate = String(dateTo || '').slice(0, 10)
    const fmt = (iso) => {
      const [y, m, d] = String(iso || '').split('-')
      return y && m && d ? `${d}/${m}/${y}` : iso
    }
    const label = startDate && endDate
      ? `Rentang (${fmt(startDate)} - ${fmt(endDate)})`
      : startDate
        ? `Mulai ${fmt(startDate)}`
        : endDate
          ? `Sampai ${fmt(endDate)}`
          : 'Semua Tanggal'
    return { periodType: 'custom', startDate, endDate, label }
  }
  return resolveAttendancePeriodRange({ periodType, date, month, academicYear })
}

/**
 * Rekonsiliasi live kehadiran siswa dari tabel student_attendances untuk satu entri jurnal,
 * sekaligus menghasilkan daftar siswa yang tidak hadir (Sakit / Izin / Alpa).
 */
export function enrichJournalWithLiveAttendance(
  journal,
  { kind = 'teaching', studentAttendances = [], studentMap = new Map() } = {}
) {
  if (!journal) {
    return {
      summary: { hadir: 0, sakit: 0, izin: 0, alpa: 0, source: 'manual', isAttendanceComplete: false },
      absentStudents: [],
    }
  }
  const date = String(journal.journalDate || '').slice(0, 10)
  const matchedRows = resolveClassAttendanceRows(studentAttendances || [], {
    mode: kind === 'homeroom' ? 'homeroom_daily' : 'subject',
    classId: journal.classId,
    scheduleId: journal.scheduleId || null,
    subjectId: journal.subjectId || null,
    date,
  }).rows

  if (matchedRows.length === 0) {
    return {
      summary: journal.attendanceSummary || { hadir: 0, sakit: 0, izin: 0, alpa: 0, source: 'manual', isAttendanceComplete: false },
      absentStudents: [],
    }
  }

  const counts = { hadir: 0, sakit: 0, izin: 0, alpa: 0 }
  const absentStudents = []
  matchedRows.forEach((r) => {
    const key = String(r.status || '').toLowerCase()
    if (counts[key] !== undefined) counts[key] += 1
    if (r.status && r.status !== 'Hadir') {
      const std = studentMap instanceof Map ? studentMap.get(r.studentId) : null
      absentStudents.push({
        studentId: r.studentId,
        name: std?.fullName || 'Siswa',
        nis: std?.nis || '-',
        status: r.status,
        notes: r.notes || '',
      })
    }
  })

  return {
    summary: {
      ...(journal.attendanceSummary || {}),
      ...counts,
      source: 'auto',
      isAttendanceComplete: true,
    },
    absentStudents,
  }
}

export const JOURNAL_PHOTOS_BUCKET = 'journal-photos'
const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_RAW_PHOTO_BYTES = 10 * 1024 * 1024 // 10 MB sebelum kompresi
const TARGET_MAX_BYTES = 300 * 1024 // Target kompresi < 300 KB

/**
 * Validasi & kompresi otomatis foto dokumentasi kelas di sisi klien (< 300 KB).
 */
export async function compressJournalPhoto(file) {
  if (!file) throw new Error('File foto tidak ditemukan.')
  const ext = String(file.name || '').split('.').pop()?.toLowerCase()
  if (!ALLOWED_IMAGE_MIMES.includes(file.type) && !['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    throw new Error('Format foto harus JPG, PNG, atau WebP.')
  }
  if (file.size > MAX_RAW_PHOTO_BYTES) {
    throw new Error('Ukuran file mentah maksimal 10 MB.')
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Kompresi foto hanya tersedia di browser.')
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Gagal membaca gambar.'))
      image.src = objectUrl
    })

    const srcW = img.naturalWidth || img.width || 1024
    const srcH = img.naturalHeight || img.height || 768
    const maxDim = 1280
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH))
    const width = Math.max(1, Math.round(srcW * scale))
    const height = Math.max(1, Math.round(srcH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, width, height)

    let quality = 0.76
    let mimeType = 'image/webp'
    let dataUrl = canvas.toDataURL('image/webp', quality)
    if (!dataUrl.startsWith('data:image/webp')) {
      mimeType = 'image/jpeg'
      dataUrl = canvas.toDataURL('image/jpeg', quality)
    }

    let blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), mimeType, quality))
    // Turunkan kualitas bertahap bila ukuran masih > 300 KB
    while (blob && blob.size > TARGET_MAX_BYTES && quality > 0.35) {
      quality = Math.max(0.35, quality - 0.12)
      dataUrl = canvas.toDataURL(mimeType, quality)
      blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), mimeType, quality))
    }

    const baseName = String(file.name || 'dokumentasi').replace(/\.[^.]+$/, '')
    const outExt = mimeType === 'image/webp' ? 'webp' : 'jpg'
    return {
      id: `jp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${baseName}.${outExt}`,
      mimeType,
      size: blob?.size || dataUrl.length,
      width,
      height,
      dataUrl,
      blob,
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/**
 * Unggah foto dokumentasi ke storage bucket terstruktur:
 * journal-photos/{unit_id}/{tahun}/{bulan}/{filename}
 */
export async function uploadJournalPhoto(compressedItem, unitId = 'sd') {
  if (!compressedItem) return null
  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const ext = compressedItem.mimeType === 'image/webp' ? 'webp' : 'jpg'
  const safeUnit = String(unitId || 'sd').toLowerCase()
  const path = `${safeUnit}/${year}/${month}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`

  if (isSupabaseConfigured && supabase && compressedItem.blob) {
    try {
      const { error } = await supabase.storage
        .from(JOURNAL_PHOTOS_BUCKET)
        .upload(path, compressedItem.blob, {
          contentType: compressedItem.mimeType,
          upsert: false,
        })
      if (!error) {
        const { data: pub } = supabase.storage.from(JOURNAL_PHOTOS_BUCKET).getPublicUrl(path)
        return {
          id: compressedItem.id,
          name: compressedItem.name,
          path,
          url: pub?.publicUrl || compressedItem.dataUrl,
          size: compressedItem.size,
        }
      }
    } catch {
      /* fallback ke dataUrl lokal */
    }
  }

  return {
    id: compressedItem.id,
    name: compressedItem.name,
    path,
    url: compressedItem.dataUrl,
    size: compressedItem.size,
  }
}

export function teachingJournalToRow(item = {}) {
  return {
    id: toStableUuid(item.id),
    unit_id: item.unitId,
    teacher_id: Number(item.teacherId),
    teacher_niy: item.teacherNiy || null,
    teacher_name: item.teacherName,
    class_id: item.classId ? toStableUuid(item.classId) : null,
    subject_id: item.subjectId ? toStableUuid(item.subjectId) : null,
    schedule_id: item.scheduleId ? toStableUuid(item.scheduleId) : null,
    journal_date: String(item.journalDate || '').slice(0, 10),
    time_slot: item.timeSlot,
    is_substitute: Boolean(item.isSubstitute),
    replaced_teacher_id: Number.isFinite(Number(item.replacedTeacherId)) && Number(item.replacedTeacherId) > 0
      ? Number(item.replacedTeacherId)
      : null,
    replaced_teacher_name: item.replacedTeacherName || null,
    execution_status: item.executionStatus || 'Terlaksana',
    topic: item.topic,
    activities_methods: item.activitiesMethods || null,
    learning_outcome: item.learningOutcome || 'Tercapai',
    attendance_summary: item.attendanceSummary || {},
    notes_obstacles: item.notesObstacles || null,
    photo_urls: Array.isArray(item.photoUrls) ? item.photoUrls.slice(0, 2) : [],
    supervision_note: item.supervisionNote || null,
    note_author: item.noteAuthor || null,
  }
}

export function rowToTeachingJournal(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    teacherId: row.teacher_id != null ? Number(row.teacher_id) : null,
    teacherNiy: row.teacher_niy || '',
    teacherName: row.teacher_name || '',
    classId: row.class_id ? fromStableUuid(row.class_id) : '',
    subjectId: row.subject_id ? fromStableUuid(row.subject_id) : '',
    scheduleId: row.schedule_id ? fromStableUuid(row.schedule_id) : null,
    journalDate: String(row.journal_date || '').slice(0, 10),
    timeSlot: row.time_slot || '',
    isSubstitute: Boolean(row.is_substitute),
    replacedTeacherId: row.replaced_teacher_id != null ? Number(row.replaced_teacher_id) : null,
    replacedTeacherName: row.replaced_teacher_name || '',
    executionStatus: row.execution_status || 'Terlaksana',
    topic: row.topic || '',
    activitiesMethods: row.activities_methods || '',
    learningOutcome: row.learning_outcome || 'Tercapai',
    attendanceSummary: row.attendance_summary || { hadir: 0, sakit: 0, izin: 0, alpa: 0, source: 'auto', isAttendanceComplete: false },
    notesObstacles: row.notes_obstacles || '',
    photoUrls: Array.isArray(row.photo_urls) ? row.photo_urls : [],
    supervisionNote: row.supervision_note || '',
    noteAuthor: row.note_author || '',
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  }
}

export async function syncTeachingJournalToSupabase(item, { queueOnError = true } = {}) {
  const row = item ? teachingJournalToRow(item) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase.from('teaching_journals').upsert(row)
    if (error) {
      console.warn('[syncTeachingJournalToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('teachingJournals', 'upsert', item.id, item)
      return false
    }
    clearModuleSyncOp('teachingJournals', item.id)
    return true
  } catch (err) {
    console.warn('[syncTeachingJournalToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('teachingJournals', 'upsert', item.id, item)
    return false
  }
}

export async function deleteTeachingJournalFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('teaching_journals').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteTeachingJournalFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('teachingJournals', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('teachingJournals', id)
    return true
  } catch (err) {
    console.warn('[deleteTeachingJournalFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('teachingJournals', 'delete', id, null)
    return false
  }
}

export function homeroomJournalToRow(item = {}) {
  return {
    id: toStableUuid(item.id),
    unit_id: item.unitId,
    homeroom_teacher_id: Number(item.homeroomTeacherId),
    homeroom_teacher_niy: item.homeroomTeacherNiy || null,
    homeroom_teacher_name: item.homeroomTeacherName,
    class_id: item.classId ? toStableUuid(item.classId) : null,
    journal_date: String(item.journalDate || '').slice(0, 10),
    habituation_items: Array.isArray(item.habituationItems) ? item.habituationItems : [],
    additional_habituation: item.additionalHabituation || null,
    class_condition: item.classCondition,
    attendance_summary: item.attendanceSummary || {},
    photo_urls: Array.isArray(item.photoUrls) ? item.photoUrls.slice(0, 2) : [],
    supervision_note: item.supervisionNote || null,
    note_author: item.noteAuthor || null,
  }
}

export function rowToHomeroomJournal(row = {}) {
  const rawNotes = Array.isArray(row.homeroom_journal_student_notes) ? row.homeroom_journal_student_notes : []
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    homeroomTeacherId: row.homeroom_teacher_id != null ? Number(row.homeroom_teacher_id) : null,
    homeroomTeacherNiy: row.homeroom_teacher_niy || '',
    homeroomTeacherName: row.homeroom_teacher_name || '',
    classId: row.class_id ? fromStableUuid(row.class_id) : '',
    journalDate: String(row.journal_date || '').slice(0, 10),
    habituationItems: Array.isArray(row.habituation_items) ? row.habituation_items : [],
    additionalHabituation: row.additional_habituation || '',
    classCondition: row.class_condition || '',
    attendanceSummary: row.attendance_summary || { hadir: 0, sakit: 0, izin: 0, alpa: 0, totalActive: 0, source: 'auto', isAttendanceComplete: false },
    studentNotes: rawNotes.map((n) => ({
      id: fromStableUuid(n.id),
      studentId: fromStableUuid(n.student_id),
      studentName: n.student_name || '',
      studentNis: n.student_nis || '',
      category: n.category || 'Apresiasi / Prestasi',
      description: n.description || '',
      followUp: n.follow_up || '',
    })),
    photoUrls: Array.isArray(row.photo_urls) ? row.photo_urls : [],
    supervisionNote: row.supervision_note || '',
    noteAuthor: row.note_author || '',
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  }
}

export async function syncHomeroomJournalToSupabase(item, { queueOnError = true } = {}) {
  const row = item ? homeroomJournalToRow(item) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase.from('homeroom_journals').upsert(row)
    if (error) {
      console.warn('[syncHomeroomJournalToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('homeroomJournals', 'upsert', item.id, item)
      return false
    }

    if (Array.isArray(item.studentNotes)) {
      await supabase.from('homeroom_journal_student_notes').delete().eq('homeroom_journal_id', row.id)
      const validNotes = item.studentNotes
        .filter((n) => n?.studentId)
        .map((n) => ({
          id: toStableUuid(n.id || newRecordId('hjsn')),
          homeroom_journal_id: row.id,
          student_id: toStableUuid(n.studentId),
          student_name: n.studentName || null,
          student_nis: n.studentNis || null,
          category: n.category,
          description: n.description,
          follow_up: n.followUp || null,
        }))
      if (validNotes.length > 0) {
        const { error: noteErr } = await supabase.from('homeroom_journal_student_notes').insert(validNotes)
        if (noteErr) console.warn('[syncHomeroomJournalStudentNotes]', noteErr.message)
      }
    }
    clearModuleSyncOp('homeroomJournals', item.id)
    return true
  } catch (err) {
    console.warn('[syncHomeroomJournalToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('homeroomJournals', 'upsert', item.id, item)
    return false
  }
}

export async function deleteHomeroomJournalFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('homeroom_journals').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteHomeroomJournalFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('homeroomJournals', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('homeroomJournals', id)
    return true
  } catch (err) {
    console.warn('[deleteHomeroomJournalFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('homeroomJournals', 'delete', id, null)
    return false
  }
}

export function staffDailyJournalToRow(item = {}) {
  return {
    id: toStableUuid(item.id),
    unit_id: item.unitId,
    staff_id: Number(item.staffId),
    staff_niy: item.staffNiy || null,
    staff_name: item.staffName,
    staff_position: item.staffPosition || null,
    journal_date: String(item.journalDate || '').slice(0, 10),
    start_time: String(item.startTime || '07:10').slice(0, 5),
    end_time: String(item.endTime || '16:00').slice(0, 5),
    work_category: item.workCategory || 'Lainnya',
    activity_title: item.activityTitle || '',
    activity_details: item.activityDetails || null,
    output_result: item.outputResult || null,
    work_status: item.workStatus || 'Selesai',
    notes_obstacles: item.notesObstacles || null,
    photo_urls: Array.isArray(item.photoUrls) ? item.photoUrls.slice(0, 2) : [],
    supervision_note: item.supervisionNote || null,
    note_author: item.noteAuthor || null,
  }
}

export function rowToStaffDailyJournal(row = {}) {
  return {
    id: fromStableUuid(row.id),
    unitId: row.unit_id || 'sd',
    staffId: row.staff_id != null ? Number(row.staff_id) : null,
    staffNiy: row.staff_niy || '',
    staffName: row.staff_name || '',
    staffPosition: row.staff_position || '',
    journalDate: String(row.journal_date || '').slice(0, 10),
    startTime: String(row.start_time || '07:10').slice(0, 5),
    endTime: String(row.end_time || '16:00').slice(0, 5),
    workCategory: row.work_category || 'Lainnya',
    activityTitle: row.activity_title || '',
    activityDetails: row.activity_details || '',
    outputResult: row.output_result || '',
    workStatus: row.work_status || 'Selesai',
    notesObstacles: row.notes_obstacles || '',
    photoUrls: Array.isArray(row.photo_urls) ? row.photo_urls : [],
    supervisionNote: row.supervision_note || '',
    noteAuthor: row.note_author || '',
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  }
}

export async function syncStaffDailyJournalToSupabase(item, { queueOnError = true } = {}) {
  const row = item ? staffDailyJournalToRow(item) : null
  if (!isSupabaseConfigured || !supabase || !row?.id) return false
  try {
    const { error } = await supabase.from('staff_daily_journals').upsert(row)
    if (error) {
      console.warn('[syncStaffDailyJournalToSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('staffDailyJournals', 'upsert', item.id, item)
      return false
    }
    clearModuleSyncOp('staffDailyJournals', item.id)
    return true
  } catch (err) {
    console.warn('[syncStaffDailyJournalToSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('staffDailyJournals', 'upsert', item.id, item)
    return false
  }
}

export async function deleteStaffDailyJournalFromSupabase(id, { queueOnError = true } = {}) {
  const uuid = toStableUuid(id)
  if (!isSupabaseConfigured || !supabase || !uuid) return false
  try {
    const { error } = await supabase.from('staff_daily_journals').delete().eq('id', uuid)
    if (error) {
      console.warn('[deleteStaffDailyJournalFromSupabase]', error.message)
      if (queueOnError) enqueueModuleSyncOp('staffDailyJournals', 'delete', id, null)
      return false
    }
    clearModuleSyncOp('staffDailyJournals', id)
    return true
  } catch (err) {
    console.warn('[deleteStaffDailyJournalFromSupabase]', err?.message || err)
    if (queueOnError) enqueueModuleSyncOp('staffDailyJournals', 'delete', id, null)
    return false
  }
}

export async function fetchJournalsFromSupabase() {
  if (!isSupabaseConfigured || !supabase) return null
  try {
    const [tjRes, hjRes, sdjRes] = await Promise.all([
      supabase.from('teaching_journals').select('*').order('journal_date', { ascending: false }),
      supabase.from('homeroom_journals').select('*, homeroom_journal_student_notes(*)').order('journal_date', { ascending: false }),
      supabase.from('staff_daily_journals').select('*').order('journal_date', { ascending: false }),
    ])
    return {
      teachingJournals: (!tjRes.error && Array.isArray(tjRes.data))
        ? { ok: true, rows: tjRes.data.map(rowToTeachingJournal) }
        : { ok: false, rows: [] },
      homeroomJournals: (!hjRes.error && Array.isArray(hjRes.data))
        ? { ok: true, rows: hjRes.data.map(rowToHomeroomJournal) }
        : { ok: false, rows: [] },
      staffDailyJournals: (!sdjRes.error && Array.isArray(sdjRes.data))
        ? { ok: true, rows: sdjRes.data.map(rowToStaffDailyJournal) }
        : { ok: false, rows: [] },
    }
  } catch {
    return null
  }
}

function formatBulanIndo(yearMonth) {
  if (!yearMonth || !/^\d{4}-\d{2}$/.test(yearMonth)) return yearMonth || 'Semua Periode'
  const [y, m] = yearMonth.split('-').map(Number)
  const bulan = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ]
  return `${bulan[m - 1] || m} ${y}`
}

/**
 * Cetak / Unduh Buku Jurnal Mengajar Bulanan Pribadi Guru (PDF resmi berkop surat Landscape).
 */
export function exportPersonalJournalPdf({
  teacherName,
  teacherNiy,
  unitName,
  unitId = '',
  unitObj = null,
  settings = {},
  yayasanName = '',
  principalName = '',
  yearMonth = '',
  periodLabel = '',
  teachingJournals = [],
  homeroomJournals = [],
  classMap = new Map(),
  subjectMap = new Map(),
  studentAttendances = [],
  studentMap = new Map(),
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const kop = resolveOfficialKopData({
    settings: yayasanName ? { ...settings, namaYayasan: yayasanName } : settings,
    unitObj,
    unitId,
    unitLabel: unitName,
    principalName,
  })
  const resolvedPeriodText = periodLabel || formatBulanIndo(yearMonth)

  let cursorY = drawOfficialKopSuratPdf(doc, kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: 'BUKU JURNAL HARIAN MENGAJAR GURU & WALI KELAS',
    subtitle: `Periode: ${resolvedPeriodText}`,
    startY: cursorY,
    metaPairs: [
      { label: 'Nama Guru', value: teacherName || '-' },
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'NIY', value: teacherNiy || '-' },
      { label: 'Total Entri', value: `${teachingJournals.length} Mapel • ${homeroomJournals.length} Wali Kelas` },
    ],
  })

  if (teachingJournals.length > 0) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(15, 23, 42)
    doc.text('A. Jurnal Mata Pelajaran (Mendetail)', 15, cursorY)
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 267,
      head: [['No', 'Tanggal / Jam', 'Kelas', 'Mata Pelajaran', 'Pelaksanaan, Materi, Kegiatan & Kendala', 'Kehadiran & Tidak Hadir', 'Capaian & Pembinaan']],
      body: teachingJournals.map((j, i) => {
        const live = enrichJournalWithLiveAttendance(j, { kind: 'teaching', studentAttendances, studentMap })
        const att = live.summary
        const clsName = classMap.get(j.classId)?.name || '-'
        const subName = subjectMap.get(j.subjectId)?.name || '-'
        const absentText = live.absentStudents.length > 0
          ? `\n(${live.absentStudents.map((a) => `${a.name}: ${a.status}`).join('; ')})`
          : ''
        const detailLines = [
          `[${j.executionStatus || 'Terlaksana'}] ${j.topic || '-'}`,
          j.activitiesMethods ? `Kegiatan: ${j.activitiesMethods}` : '',
          j.notesObstacles ? `Kendala: ${j.notesObstacles}` : '',
        ].filter(Boolean).join('\n')
        const capLines = [
          j.learningOutcome || '-',
          j.supervisionNote ? `Pembinaan: ${j.supervisionNote}` : '',
        ].filter(Boolean).join('\n')
        return [
          i + 1,
          `${j.journalDate}\n${j.timeSlot || '-'}${j.isSubstitute ? `\n(Inval: ${j.replacedTeacherName || '-'})` : ''}`,
          clsName,
          subName,
          detailLines,
          `${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}${absentText}`,
          capLines,
        ]
      }),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 32, halign: 'center' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 34, halign: 'left' },
        4: { cellWidth: 101, halign: 'left' },
        5: { cellWidth: 36, halign: 'center' },
        6: { cellWidth: 34, halign: 'left' },
      },
    })
    cursorY = (doc.lastAutoTable?.finalY || cursorY) + 8
  }

  if (homeroomJournals.length > 0) {
    if (cursorY > 152) {
      doc.addPage()
      cursorY = 18
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(15, 23, 42)
    doc.text('B. Jurnal Pendampingan Wali Kelas', 15, cursorY)
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 267,
      head: [['No', 'Tanggal', 'Kelas', 'Pembiasaan Harian', 'Kondisi Kelas, Catatan Siswa & Pembinaan', 'Kehadiran (H/S/I/A)']],
      body: homeroomJournals.map((h, i) => {
        const live = enrichJournalWithLiveAttendance(h, { kind: 'homeroom', studentAttendances, studentMap })
        const att = live.summary
        const clsName = classMap.get(h.classId)?.name || '-'
        const habits = [...(h.habituationItems || []), h.additionalHabituation].filter(Boolean).join(', ')
        const sNotes = (h.studentNotes || [])
          .map((n) => `• ${n.studentName} [${n.category}]: ${n.description}${n.followUp ? ` (TL: ${n.followUp})` : ''}`)
          .join('\n')
        const supLine = h.supervisionNote ? `\n\nPembinaan Kepsek: ${h.supervisionNote}` : ''
        const absentText = live.absentStudents.length > 0
          ? `\n(${live.absentStudents.map((a) => `${a.name}: ${a.status}`).join('; ')})`
          : ''
        return [
          i + 1,
          h.journalDate,
          clsName,
          habits || '-',
          `${h.classCondition}${sNotes ? `\n\nCatatan Siswa:\n${sNotes}` : ''}${supLine}`,
          `${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}${absentText}`,
        ]
      }),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 26, halign: 'center' },
        2: { cellWidth: 22, halign: 'center' },
        3: { cellWidth: 60, halign: 'left' },
        4: { cellWidth: 113, halign: 'left' },
        5: { cellWidth: 36, halign: 'center' },
      },
    })
  }

  drawOfficialSignaturePdf(doc, {
    leftTop: 'Mengetahui,',
    leftRole: `Kepala ${kop.unitNama},`,
    leftName: kop.principalName,
    rightCity: kop.city,
    rightRole: 'Guru / Wali Kelas,',
    rightName: teacherName || '_______________________',
  })
  drawPdfPageNumbers(doc)

  const safeName = String(teacherName || 'Guru').replace(/[^a-zA-Z0-9]+/g, '_')
  const safePeriod = String(resolvedPeriodText || yearMonth || 'Semua').replace(/[^a-zA-Z0-9]+/g, '_')
  doc.save(`Jurnal_Mengajar_${safeName}_${safePeriod}.pdf`)
}

/**
 * Membangun HTML Word berorientasi Landscape untuk Buku Jurnal Mengajar Pribadi Guru.
 */
export function buildPersonalJournalWordHtml({
  teacherName,
  teacherNiy,
  unitName,
  unitId = '',
  unitObj = null,
  settings = {},
  yayasanName = '',
  principalName = '',
  yearMonth = '',
  periodLabel = '',
  teachingJournals = [],
  homeroomJournals = [],
  classMap = new Map(),
  subjectMap = new Map(),
  studentAttendances = [],
  studentMap = new Map(),
}) {
  const kop = resolveOfficialKopData({
    settings: yayasanName ? { ...settings, namaYayasan: yayasanName } : settings,
    unitObj,
    unitId,
    unitLabel: unitName,
    principalName,
  })
  const resolvedPeriodText = periodLabel || formatBulanIndo(yearMonth)
  const parts = []

  if (teachingJournals.length > 0) {
    const rowsHtml = teachingJournals
      .map((j, i) => {
        const live = enrichJournalWithLiveAttendance(j, { kind: 'teaching', studentAttendances, studentMap })
        const att = live.summary
        const clsName = classMap.get(j.classId)?.name || '-'
        const subName = subjectMap.get(j.subjectId)?.name || '-'
        const absentHtml = live.absentStudents.length > 0
          ? `<br/><span style="color:#475569;font-size:8.5pt;">(${escapeHtml(live.absentStudents.map((a) => `${a.name}: ${a.status}`).join(', '))})</span>`
          : ''
        return `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(j.journalDate)}<br/>${escapeHtml(j.timeSlot || '-')}${j.isSubstitute ? `<br/><b>(Inval: ${escapeHtml(j.replacedTeacherName || '-')})</b>` : ''}</td>
            <td style="text-align:center;">${escapeHtml(clsName)}</td>
            <td>${escapeHtml(subName)}</td>
            <td><b>[${escapeHtml(j.executionStatus || 'Terlaksana')}]</b> ${escapeHtml(j.topic)}${
              j.activitiesMethods ? `<br/><span style="color:#475569;">Kegiatan: ${escapeHtml(j.activitiesMethods)}</span>` : ''
            }${
              j.notesObstacles ? `<br/><span style="color:#b45309;">Kendala: ${escapeHtml(j.notesObstacles)}</span>` : ''
            }${
              j.supervisionNote ? `<br/><span style="color:#1e293b;"><b>Pembinaan:</b> ${escapeHtml(j.supervisionNote)}</span>` : ''
            }</td>
            <td style="text-align:center;">${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}${absentHtml}</td>
            <td style="text-align:center;">${escapeHtml(j.learningOutcome || '-')}</td>
          </tr>
        `
      })
      .join('')
    parts.push(`
      <h2 class="sec-title">A. Jurnal Mata Pelajaran</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:4%;" />
          <col style="width:13%;" />
          <col style="width:8%;" />
          <col style="width:15%;" />
          <col style="width:38%;" />
          <col style="width:11%;" />
          <col style="width:11%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">Tanggal / Jam</th>
            <th style="text-align:center;">Kelas</th>
            <th>Mata Pelajaran</th>
            <th>Pelaksanaan, Materi, Kegiatan &amp; Pembinaan</th>
            <th style="text-align:center;">H/S/I/A</th>
            <th style="text-align:center;">Capaian</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `)
  }

  if (homeroomJournals.length > 0) {
    const hRowsHtml = homeroomJournals
      .map((h, i) => {
        const live = enrichJournalWithLiveAttendance(h, { kind: 'homeroom', studentAttendances, studentMap })
        const att = live.summary
        const clsName = classMap.get(h.classId)?.name || '-'
        const habits = [...(h.habituationItems || []), h.additionalHabituation].filter(Boolean).join(', ')
        const sNotes = (h.studentNotes || [])
          .map((n) => `• ${escapeHtml(n.studentName)} [${escapeHtml(n.category)}]: ${escapeHtml(n.description)}${n.followUp ? ` (TL: ${escapeHtml(n.followUp)})` : ''}`)
          .join('<br/>')
        return `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(h.journalDate)}</td>
            <td style="text-align:center;">${escapeHtml(clsName)}</td>
            <td>${escapeHtml(habits || '-')}</td>
            <td>${escapeHtml(h.classCondition)}${sNotes ? `<br/><br/><b>Catatan Siswa:</b><br/>${sNotes}` : ''}${
              h.supervisionNote ? `<br/><br/><b>Pembinaan Kepsek:</b> ${escapeHtml(h.supervisionNote)}` : ''
            }</td>
            <td style="text-align:center;">${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}</td>
          </tr>
        `
      })
      .join('')
    parts.push(`
      <h2 class="sec-title">B. Jurnal Pendampingan Wali Kelas</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:4%;" />
          <col style="width:11%;" />
          <col style="width:9%;" />
          <col style="width:24%;" />
          <col style="width:41%;" />
          <col style="width:11%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">Tanggal</th>
            <th style="text-align:center;">Kelas</th>
            <th>Pembiasaan Harian</th>
            <th>Kondisi Kelas, Catatan Siswa &amp; Pembinaan</th>
            <th style="text-align:center;">H/S/I/A</th>
          </tr>
        </thead>
        <tbody>${hRowsHtml}</tbody>
      </table>
    `)
  }

  const tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  return buildWordHtmlDocument({
    kopData: kop,
    title: 'BUKU JURNAL HARIAN MENGAJAR GURU & WALI KELAS',
    subtitle: `Periode: ${resolvedPeriodText}`,
    orientation: 'landscape',
    metaPairs: [
      { label: 'Nama Guru', value: teacherName || '-' },
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'NIY', value: teacherNiy || '-' },
      { label: 'Total Entri', value: `${teachingJournals.length} Mapel • ${homeroomJournals.length} Wali Kelas` },
    ],
    bodyHtml: parts.join(''),
    signature: {
      leftTop: 'Mengetahui,',
      leftRole: `Kepala ${kop.unitNama},`,
      leftName: kop.principalName,
      rightTop: `${kop.city}, ${tglCetak}`,
      rightRole: 'Guru / Wali Kelas,',
      rightName: teacherName || '_______________________',
    },
  })
}

/**
 * Ekspor Buku Jurnal Mengajar Pribadi Guru ke Microsoft Word (.doc) Landscape.
 */
export function exportPersonalJournalWord(params) {
  const html = buildPersonalJournalWordHtml(params)
  const safeName = String(params?.teacherName || 'Guru').replace(/[^a-zA-Z0-9]+/g, '_')
  const safePeriod = String(params?.periodLabel || params?.yearMonth || 'Semua').replace(/[^a-zA-Z0-9]+/g, '_')
  downloadWordDocument({
    html,
    filename: `Jurnal_Mengajar_${safeName}_${safePeriod}.doc`,
  })
}

/**
 * Cetak / Unduh Buku Jurnal Harian Kerja Pribadi Pegawai (Non-Guru) PDF Landscape berkop surat resmi.
 */
export function exportPersonalStaffJournalPdf({
  staffName,
  staffNiy,
  staffPosition = 'Pegawai',
  unitName,
  unitId = '',
  unitObj = null,
  settings = {},
  yayasanName = '',
  principalName = '',
  yearMonth = '',
  periodLabel = '',
  staffDailyJournals = [],
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const kop = resolveOfficialKopData({
    settings: yayasanName ? { ...settings, namaYayasan: yayasanName } : settings,
    unitObj,
    unitId,
    unitLabel: unitName,
    principalName,
  })
  const resolvedPeriodText = periodLabel || formatBulanIndo(yearMonth)

  let cursorY = drawOfficialKopSuratPdf(doc, kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: 'BUKU JURNAL HARIAN KERJA PEGAWAI',
    subtitle: `Periode: ${resolvedPeriodText}`,
    startY: cursorY,
    metaPairs: [
      { label: 'Nama Pegawai', value: staffName || '-' },
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'NIY / Jabatan', value: `${staffNiy || '-'} / ${staffPosition || 'Pegawai'}` },
      { label: 'Total Kegiatan', value: `${staffDailyJournals.length} Entri Pekerjaan` },
    ],
  })

  autoTable(doc, {
    ...OFFICIAL_PDF_TABLE_STYLES,
    startY: cursorY,
    margin: { left: 15, right: 15 },
    tableWidth: 267,
    head: [['No', 'Tanggal / Waktu', 'Kategori Tugas', 'Kegiatan & Rincian Pekerjaan', 'Hasil / Output Pekerjaan', 'Status', 'Catatan / Pembinaan']],
    body: staffDailyJournals.map((item, i) => {
      const workLines = [
        item.activityTitle || '-',
        item.activityDetails ? `Rincian: ${item.activityDetails}` : '',
      ].filter(Boolean).join('\n')
      const noteLines = [
        item.notesObstacles ? `Kendala: ${item.notesObstacles}` : '',
        item.supervisionNote ? `Pembinaan: ${item.supervisionNote}` : '',
      ].filter(Boolean).join('\n') || '-'
      return [
        i + 1,
        `${item.journalDate}\n${item.startTime || '07:10'} - ${item.endTime || '16:00'}`,
        item.workCategory || 'Lainnya',
        workLines,
        item.outputResult || '-',
        item.workStatus || 'Selesai',
        noteLines,
      ]
    }),
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 28, halign: 'center' },
      2: { cellWidth: 36, halign: 'left' },
      3: { cellWidth: 82, halign: 'left' },
      4: { cellWidth: 50, halign: 'left' },
      5: { cellWidth: 22, halign: 'center' },
      6: { cellWidth: 39, halign: 'left' },
    },
  })

  drawOfficialSignaturePdf(doc, {
    leftTop: 'Mengetahui,',
    leftRole: `Kepala ${kop.unitNama},`,
    leftName: kop.principalName,
    rightCity: kop.city,
    rightRole: staffPosition || 'Pegawai,',
    rightName: staffName || '_______________________',
  })
  drawPdfPageNumbers(doc)

  const safeName = String(staffName || 'Pegawai').replace(/[^a-zA-Z0-9]+/g, '_')
  const safePeriod = String(resolvedPeriodText || yearMonth || 'Semua').replace(/[^a-zA-Z0-9]+/g, '_')
  doc.save(`Jurnal_Harian_Pegawai_${safeName}_${safePeriod}.pdf`)
}

/**
 * Membangun HTML Word berorientasi Landscape untuk Buku Jurnal Harian Kerja Pribadi Pegawai (Non-Guru).
 */
export function buildPersonalStaffJournalWordHtml({
  staffName,
  staffNiy,
  staffPosition = 'Pegawai',
  unitName,
  unitId = '',
  unitObj = null,
  settings = {},
  yayasanName = '',
  principalName = '',
  yearMonth = '',
  periodLabel = '',
  staffDailyJournals = [],
}) {
  const kop = resolveOfficialKopData({
    settings: yayasanName ? { ...settings, namaYayasan: yayasanName } : settings,
    unitObj,
    unitId,
    unitLabel: unitName,
    principalName,
  })
  const resolvedPeriodText = periodLabel || formatBulanIndo(yearMonth)

  const rowsHtml = staffDailyJournals
    .map(
      (item, i) => `
      <tr class="${i % 2 === 1 ? 'alt' : ''}">
        <td style="text-align:center;">${i + 1}</td>
        <td style="text-align:center;">${escapeHtml(item.journalDate)}<br/>${escapeHtml(item.startTime || '07:10')} - ${escapeHtml(item.endTime || '16:00')}</td>
        <td>${escapeHtml(item.workCategory || 'Lainnya')}</td>
        <td><b>${escapeHtml(item.activityTitle || '-')}</b>${
          item.activityDetails ? `<br/><span style="color:#475569;">${escapeHtml(item.activityDetails)}</span>` : ''
        }</td>
        <td>${escapeHtml(item.outputResult || '-')}</td>
        <td style="text-align:center;">${escapeHtml(item.workStatus || 'Selesai')}</td>
        <td>${
          [
            item.notesObstacles ? `<span style="color:#b45309;">Kendala: ${escapeHtml(item.notesObstacles)}</span>` : '',
            item.supervisionNote ? `<b>Pembinaan:</b> ${escapeHtml(item.supervisionNote)}` : '',
          ].filter(Boolean).join('<br/>') || '-'
        }</td>
      </tr>
    `,
    )
    .join('')

  const bodyHtml = `
    <h2 class="sec-title">Catatan Kegiatan Kerja Harian Pegawai</h2>
    <table class="data-table">
      <colgroup>
        <col style="width:4%;" />
        <col style="width:12%;" />
        <col style="width:14%;" />
        <col style="width:29%;" />
        <col style="width:18%;" />
        <col style="width:8%;" />
        <col style="width:15%;" />
      </colgroup>
      <thead>
        <tr>
          <th style="text-align:center;">No</th>
          <th style="text-align:center;">Tanggal / Waktu</th>
          <th>Kategori Tugas</th>
          <th>Kegiatan &amp; Rincian Pekerjaan</th>
          <th>Hasil / Output</th>
          <th style="text-align:center;">Status</th>
          <th>Catatan / Pembinaan</th>
        </tr>
      </thead>
      <tbody>${rowsHtml || '<tr><td colspan="7" style="text-align:center;">Belum ada catatan kegiatan pada periode ini.</td></tr>'}</tbody>
    </table>
  `

  const tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  return buildWordHtmlDocument({
    kopData: kop,
    title: 'BUKU JURNAL HARIAN KERJA PEGAWAI',
    subtitle: `Periode: ${resolvedPeriodText}`,
    orientation: 'landscape',
    metaPairs: [
      { label: 'Nama Pegawai', value: staffName || '-' },
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'NIY / Jabatan', value: `${staffNiy || '-'} / ${staffPosition || 'Pegawai'}` },
      { label: 'Total Kegiatan', value: `${staffDailyJournals.length} Entri Pekerjaan` },
    ],
    bodyHtml,
    signature: {
      leftTop: 'Mengetahui,',
      leftRole: `Kepala ${kop.unitNama},`,
      leftName: kop.principalName,
      rightTop: `${kop.city}, ${tglCetak}`,
      rightRole: `${staffPosition || 'Pegawai'},`,
      rightName: staffName || '_______________________',
    },
  })
}

export function exportPersonalStaffJournalWord(params) {
  const html = buildPersonalStaffJournalWordHtml(params)
  const safeName = String(params?.staffName || 'Pegawai').replace(/[^a-zA-Z0-9]+/g, '_')
  const safePeriod = String(params?.periodLabel || params?.yearMonth || 'Semua').replace(/[^a-zA-Z0-9]+/g, '_')
  downloadWordDocument({
    html,
    filename: `Jurnal_Harian_Pegawai_${safeName}_${safePeriod}.doc`,
  })
}

/**
 * Membangun struktur data sheet Excel untuk pratinjau di layar maupun ekspor XLSX.
 * Mendukung mode detail maupun ringkas, periode fleksibel, serta rekonsiliasi siswa tidak hadir.
 */
export function buildSchoolJournalExcelSheets({
  teachingJournals = [],
  homeroomJournals = [],
  staffDailyJournals = [],
  complianceRows = [],
  staffComplianceRows = [],
  unfilledSchedules = [],
  classMap = new Map(),
  subjectMap = new Map(),
  unitMap = new Map(),
  studentAttendances = [],
  studentMap = new Map(),
  detailMode = 'detailed',
} = {}) {
  const complianceRowsData = complianceRows.map((c, i) => ({
    No: i + 1,
    Unit: unitMap.get(c.unitId)?.nama || String(c.unitId || '-').toUpperCase(),
    NIY: c.niy || '-',
    'Nama Guru': c.name,
    'Jadwal Rutin/Minggu': c.weeklySchedules,
    'Target Sesi Periode': c.expectedTeachingSessions ?? c.weeklySchedules,
    'Jurnal Mapel Terisi': c.teachingCount,
    'Inval/Pengganti': c.substituteCount ?? 0,
    'Jurnal Wali Kelas': c.homeroomCount,
    'Sesi Belum Diisi': c.missingTeachingSessions ?? 0,
    'Total Jurnal': c.totalJournals,
    'Kepatuhan (%)': c.complianceRate != null ? `${c.complianceRate}%` : '-',
    'Sudah Dibina': c.supervisedCount ?? 0,
  }))

  const mapelRowsData = teachingJournals.map((j, i) => {
    const live = enrichJournalWithLiveAttendance(j, { kind: 'teaching', studentAttendances, studentMap })
    const att = live.summary
    const absentStr = live.absentStudents.map((a) => `${a.name} (${a.status}${a.notes ? `: ${a.notes}` : ''})`).join('; ')
    const base = {
      No: i + 1,
      Unit: unitMap.get(j.unitId)?.nama || String(j.unitId || '-').toUpperCase(),
      Tanggal: j.journalDate,
      Jam: j.timeSlot,
      Guru: j.teacherName,
      'Inval/Pengganti': j.isSubstitute ? `Ya (${j.replacedTeacherName || '-'})` : 'Tidak',
      Kelas: classMap.get(j.classId)?.name || '-',
      'Mata Pelajaran': subjectMap.get(j.subjectId)?.name || '-',
      Pelaksanaan: j.executionStatus,
      Materi: j.topic,
    }
    if (detailMode === 'detailed') {
      base['Kegiatan & Metode'] = j.activitiesMethods || '-'
      base['Kendala / Tindak Lanjut'] = j.notesObstacles || '-'
    }
    return {
      ...base,
      Capaian: j.learningOutcome,
      Hadir: att?.hadir ?? 0,
      Sakit: att?.sakit ?? 0,
      Izin: att?.izin ?? 0,
      Alpa: att?.alpa ?? 0,
      ...(detailMode === 'detailed' ? { 'Siswa Tidak Hadir': absentStr || '-' } : {}),
      'Catatan Pembinaan': j.supervisionNote || '-',
      'Pembina / Author': j.noteAuthor || '-',
    }
  })

  const waliRowsData = homeroomJournals.map((h, i) => {
    const live = enrichJournalWithLiveAttendance(h, { kind: 'homeroom', studentAttendances, studentMap })
    const att = live.summary
    const studentNotesDetail = (h.studentNotes || [])
      .map((n) => `${n.studentName} [${n.category}]: ${n.description}${n.followUp ? ` (TL: ${n.followUp})` : ''}`)
      .join(' | ')
    const base = {
      No: i + 1,
      Unit: unitMap.get(h.unitId)?.nama || String(h.unitId || '-').toUpperCase(),
      Tanggal: h.journalDate,
      'Wali Kelas': h.homeroomTeacherName,
      Kelas: classMap.get(h.classId)?.name || '-',
      Pembiasaan: [...(h.habituationItems || []), h.additionalHabituation].filter(Boolean).join(', '),
      'Kondisi Kelas': h.classCondition,
      Hadir: att?.hadir ?? 0,
      Sakit: att?.sakit ?? 0,
      Izin: att?.izin ?? 0,
      Alpa: att?.alpa ?? 0,
      'Jumlah Catatan Siswa': (h.studentNotes || []).length,
    }
    if (detailMode === 'detailed') {
      base['Rincian Catatan Siswa'] = studentNotesDetail || '-'
    }
    base['Catatan Pembinaan'] = h.supervisionNote || '-'
    return base
  })

  const sheets = [
    {
      name: 'Rekap Kepatuhan',
      columns: ['No', 'Unit', 'NIY', 'Nama Guru', 'Jadwal Rutin/Minggu', 'Target Sesi Periode', 'Jurnal Mapel Terisi', 'Inval/Pengganti', 'Jurnal Wali Kelas', 'Sesi Belum Diisi', 'Total Jurnal', 'Kepatuhan (%)', 'Sudah Dibina'],
      rows: complianceRowsData,
    },
    {
      name: 'Jurnal Mapel',
      columns: Object.keys(mapelRowsData[0] || { No: 1, Unit: '', Tanggal: '', Jam: '', Guru: '', 'Inval/Pengganti': '', Kelas: '', 'Mata Pelajaran': '', Pelaksanaan: '', Materi: '', 'Kegiatan & Metode': '', 'Kendala / Tindak Lanjut': '', Capaian: '', Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0, 'Siswa Tidak Hadir': '', 'Catatan Pembinaan': '', 'Pembina / Author': '' }),
      rows: mapelRowsData,
    },
    {
      name: 'Jurnal Wali Kelas',
      columns: Object.keys(waliRowsData[0] || { No: 1, Unit: '', Tanggal: '', 'Wali Kelas': '', Kelas: '', Pembiasaan: '', 'Kondisi Kelas': '', Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0, 'Jumlah Catatan Siswa': 0, 'Rincian Catatan Siswa': '', 'Catatan Pembinaan': '' }),
      rows: waliRowsData,
    },
  ]

  if (staffDailyJournals.length > 0 || staffComplianceRows.length > 0) {
    sheets.push({
      name: 'Jurnal Harian Pegawai',
      columns: ['No', 'Unit', 'Tanggal', 'Waktu', 'NIY', 'Nama Pegawai', 'Jabatan', 'Kategori Tugas', 'Kegiatan Utama', ...(detailMode === 'detailed' ? ['Rincian Pekerjaan', 'Kendala / Tindak Lanjut'] : []), 'Hasil / Output', 'Status', 'Catatan Pembinaan', 'Pembina'],
      rows: staffDailyJournals.map((item, i) => ({
        No: i + 1,
        Unit: unitMap.get(item.unitId)?.nama || String(item.unitId || '-').toUpperCase(),
        Tanggal: item.journalDate,
        Waktu: `${item.startTime || '07:10'} - ${item.endTime || '16:00'}`,
        NIY: item.staffNiy || '-',
        'Nama Pegawai': item.staffName || '-',
        Jabatan: item.staffPosition || 'Pegawai',
        'Kategori Tugas': item.workCategory || 'Lainnya',
        'Kegiatan Utama': item.activityTitle || '-',
        ...(detailMode === 'detailed'
          ? {
              'Rincian Pekerjaan': item.activityDetails || '-',
              'Kendala / Tindak Lanjut': item.notesObstacles || '-',
            }
          : {}),
        'Hasil / Output': item.outputResult || '-',
        Status: item.workStatus || 'Selesai',
        'Catatan Pembinaan': item.supervisionNote || '-',
        Pembina: item.noteAuthor || '-',
      })),
    })
  }

  if (unfilledSchedules.length > 0) {
    sheets.push({
      name: 'Jadwal Belum Diisi',
      columns: ['No', 'Unit', 'Tanggal', 'Hari', 'Jam', 'Guru Pengampu', 'Kelas', 'Mata Pelajaran'],
      rows: unfilledSchedules.map((sch, i) => ({
        No: i + 1,
        Unit: unitMap.get(sch.unitId)?.nama || String(sch.unitId || '-').toUpperCase(),
        Tanggal: sch.missingDate || '-',
        Hari: sch.dayName || '-',
        Jam: `${sch.startTime || ''} - ${sch.endTime || ''}`,
        'Guru Pengampu': sch.teacherName || '-',
        Kelas: classMap.get(sch.classId)?.name || '-',
        'Mata Pelajaran': subjectMap.get(sch.subjectId)?.name || '-',
      })),
    })
  }

  return sheets
}

/**
 * Ekspor Rekap Kepatuhan & Jurnal Sekolah ke Excel.
 */
export function exportSchoolJournalExcel({
  teachingJournals = [],
  homeroomJournals = [],
  staffDailyJournals = [],
  complianceRows = [],
  staffComplianceRows = [],
  unfilledSchedules = [],
  classMap = new Map(),
  subjectMap = new Map(),
  unitMap = new Map(),
  studentAttendances = [],
  studentMap = new Map(),
  detailMode = 'detailed',
  yearMonth = '',
  periodLabel = '',
  selectedTeacherName = '',
}) {
  const wb = XLSX.utils.book_new()
  const sheets = buildSchoolJournalExcelSheets({
    teachingJournals,
    homeroomJournals,
    staffDailyJournals,
    complianceRows,
    staffComplianceRows,
    unfilledSchedules,
    classMap,
    subjectMap,
    unitMap,
    studentAttendances,
    studentMap,
    detailMode,
  })
  sheets.forEach((sh) => {
    const data = sh.rows.length > 0 ? sh.rows : [{ Keterangan: `Tidak ada data pada sheet ${sh.name}` }]
    const ws = XLSX.utils.json_to_sheet(data)
    XLSX.utils.book_append_sheet(wb, ws, sh.name)
  })
  const scopeTag = selectedTeacherName ? `${selectedTeacherName.replace(/[^a-zA-Z0-9]+/g, '_')}_` : ''
  const periodTag = String(periodLabel || yearMonth || new Date().toISOString().slice(0, 7)).replace(/[^a-zA-Z0-9]+/g, '_')
  XLSX.writeFile(wb, `Rekap_Jurnal_Mengajar_${scopeTag}${periodTag}.xlsx`)
}

/**
 * Ekspor Rekap Kepatuhan & Jurnal Sekolah ke PDF Siap Cetak (Landscape dengan Kop Surat Resmi).
 */
export function exportSchoolCompliancePdf({
  unitLabel = 'Semua Unit',
  unitId = '',
  unitObj = null,
  settings = {},
  yearMonth = '',
  periodLabel = '',
  selectedTeacher = null,
  detailMode = 'detailed',
  complianceRows = [],
  staffComplianceRows = [],
  teachingJournals = [],
  homeroomJournals = [],
  staffDailyJournals = [],
  classMap = new Map(),
  subjectMap = new Map(),
  studentAttendances = [],
  studentMap = new Map(),
  principalName = '',
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const kop = resolveOfficialKopData({ settings, unitObj, unitId, unitLabel, principalName })
  const resolvedPeriod = periodLabel || formatBulanIndo(yearMonth)

  let cursorY = drawOfficialKopSuratPdf(doc, kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: selectedTeacher
      ? 'LAPORAN JURNAL MENGAJAR & KEPATUHAN GURU (INDIVIDUAL)'
      : 'REKAP KEPATUHAN & JURNAL MENGAJAR GURU',
    subtitle: `Periode: ${resolvedPeriod}${detailMode === 'detailed' ? ' • Mode Mendetail' : ''}`,
    startY: cursorY,
    metaPairs: [
      { label: 'Unit Sekolah', value: kop.unitNama },
      selectedTeacher
        ? { label: 'Guru / Pegawai', value: `${selectedTeacher.name} (${selectedTeacher.niy || '-'})` }
        : { label: 'Total Guru', value: `${complianceRows.length} Orang` },
      { label: 'Jurnal Mapel', value: `${teachingJournals.length} Laporan` },
      { label: 'Jurnal Wali', value: `${homeroomJournals.length} Laporan` },
    ],
  })

  if (complianceRows.length > 0) {
    doc.setTextColor(15, 23, 42)
    doc.setFontSize(9.5)
    doc.setFont('helvetica', 'bold')
    doc.text('A. Rekap Kepatuhan Pengisian Jurnal Guru', 15, cursorY)
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 267,
      head: [['No', 'NIY', 'Nama Guru / Pegawai', 'Jadwal/Mg', 'Target Sesi', 'Jurnal Mapel', 'Jurnal Wali', 'Belum Isi', 'Total & Kepatuhan']],
      body: complianceRows.map((c, i) => [
        i + 1,
        c.niy || '-',
        c.name,
        c.weeklySchedules,
        c.expectedTeachingSessions ?? c.weeklySchedules,
        `${c.teachingCount}${c.substituteCount ? ` (+${c.substituteCount} inval)` : ''}`,
        c.homeroomCount,
        c.missingTeachingSessions ?? 0,
        `${c.totalJournals} (${c.complianceRate != null ? `${c.complianceRate}%` : '-'})`,
      ]),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 28, halign: 'center' },
        2: { cellWidth: 73, halign: 'left' },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 24, halign: 'center' },
        5: { cellWidth: 32, halign: 'center' },
        6: { cellWidth: 24, halign: 'center' },
        7: { cellWidth: 22, halign: 'center' },
        8: { cellWidth: 32, halign: 'center', fontStyle: 'bold' },
      },
    })
    cursorY = (doc.lastAutoTable?.finalY || cursorY) + 8
  }

  if (teachingJournals.length > 0) {
    if (cursorY > 152) {
      doc.addPage()
      cursorY = 18
    }
    doc.setTextColor(15, 23, 42)
    doc.setFontSize(9.5)
    doc.setFont('helvetica', 'bold')
    doc.text(`B. Rincian Jurnal Mata Pelajaran${detailMode === 'detailed' ? ' (Mendetail)' : ''}`, 15, cursorY)
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 267,
      head: [['No', 'Tanggal / Jam', 'Guru', 'Kelas', 'Mata Pelajaran', 'Pelaksanaan, Materi, Kegiatan & Kendala', 'H/S/I/A & Siswa Absen']],
      body: teachingJournals.map((j, i) => {
        const live = enrichJournalWithLiveAttendance(j, { kind: 'teaching', studentAttendances, studentMap })
        const att = live.summary
        const absentText = detailMode === 'detailed' && live.absentStudents.length > 0
          ? `\n(${live.absentStudents.map((a) => `${a.name}: ${a.status}`).join('; ')})`
          : ''
        const detailText = detailMode === 'detailed'
          ? [
              `[${j.executionStatus || 'Terlaksana'}] ${j.topic || '-'}`,
              j.activitiesMethods ? `Kegiatan: ${j.activitiesMethods}` : '',
              `Capaian: ${j.learningOutcome || '-'}`,
              j.notesObstacles ? `Kendala: ${j.notesObstacles}` : '',
              j.supervisionNote ? `Pembinaan Kepsek: ${j.supervisionNote}` : '',
            ].filter(Boolean).join('\n')
          : `[${j.executionStatus || 'Terlaksana'}] ${j.topic || '-'}`
        return [
          i + 1,
          `${j.journalDate}${j.timeSlot ? `\n${j.timeSlot}` : ''}`,
          `${j.teacherName || '-'}${j.isSubstitute ? `\n(Inval ${j.replacedTeacherName || '-'})` : ''}`,
          classMap.get(j.classId)?.name || '-',
          subjectMap.get(j.subjectId)?.name || '-',
          detailText,
          `${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}${absentText}`,
        ]
      }),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 28, halign: 'center' },
        2: { cellWidth: 40, halign: 'left' },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 32, halign: 'left' },
        5: { cellWidth: 101, halign: 'left' },
        6: { cellWidth: 36, halign: 'center' },
      },
    })
    cursorY = (doc.lastAutoTable?.finalY || cursorY) + 8
  }

  if (homeroomJournals.length > 0) {
    if (cursorY > 152) {
      doc.addPage()
      cursorY = 18
    }
    doc.setTextColor(15, 23, 42)
    doc.setFontSize(9.5)
    doc.setFont('helvetica', 'bold')
    doc.text(`C. Rincian Jurnal Wali Kelas${detailMode === 'detailed' ? ' (Mendetail)' : ''}`, 15, cursorY)
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 267,
      head: [['No', 'Tanggal', 'Wali Kelas', 'Kelas', 'Pembiasaan, Kondisi Kelas & Catatan Siswa', 'H/S/I/A']],
      body: homeroomJournals.map((h, i) => {
        const live = enrichJournalWithLiveAttendance(h, { kind: 'homeroom', studentAttendances, studentMap })
        const att = live.summary
        const habits = [...(h.habituationItems || []), h.additionalHabituation].filter(Boolean).join(', ')
        const sNotes = (h.studentNotes || [])
          .map((n) => `• ${n.studentName} [${n.category}]: ${n.description}${n.followUp ? ` (TL: ${n.followUp})` : ''}`)
          .join('\n')
        const detailBody = detailMode === 'detailed'
          ? [
              habits ? `Pembiasaan: ${habits}` : '',
              `Kondisi: ${h.classCondition || '-'}`,
              sNotes ? `Catatan Siswa:\n${sNotes}` : '',
              h.supervisionNote ? `Pembinaan Kepsek: ${h.supervisionNote}` : '',
            ].filter(Boolean).join('\n')
          : (h.classCondition || '-')
        return [
          i + 1,
          h.journalDate,
          h.homeroomTeacherName || '-',
          classMap.get(h.classId)?.name || '-',
          detailBody,
          `${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}`,
        ]
      }),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 26, halign: 'center' },
        2: { cellWidth: 46, halign: 'left' },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 135, halign: 'left' },
        5: { cellWidth: 28, halign: 'center' },
      },
    })
    cursorY = (doc.lastAutoTable?.finalY || cursorY) + 8
  }

  if (staffDailyJournals.length > 0) {
    if (cursorY > 152) {
      doc.addPage()
      cursorY = 18
    }
    doc.setTextColor(15, 23, 42)
    doc.setFontSize(9.5)
    doc.setFont('helvetica', 'bold')
    doc.text(`D. Rincian Jurnal Harian Pegawai (Non-Guru)${detailMode === 'detailed' ? ' (Mendetail)' : ''}`, 15, cursorY)
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 267,
      head: [['No', 'Tanggal / Waktu', 'Pegawai / Jabatan', 'Kategori', 'Kegiatan, Rincian & Pembinaan', 'Hasil / Output', 'Status']],
      body: staffDailyJournals.map((item, i) => {
        const detailBody = detailMode === 'detailed'
          ? [
              item.activityTitle || '-',
              item.activityDetails ? `Rincian: ${item.activityDetails}` : '',
              item.notesObstacles ? `Kendala: ${item.notesObstacles}` : '',
              item.supervisionNote ? `Pembinaan Kepsek: ${item.supervisionNote}` : '',
            ].filter(Boolean).join('\n')
          : (item.activityTitle || '-')
        return [
          i + 1,
          `${item.journalDate}\n${item.startTime || '07:10'} - ${item.endTime || '16:00'}`,
          `${item.staffName || '-'}\n(${item.staffPosition || 'Pegawai'})`,
          item.workCategory || 'Lainnya',
          detailBody,
          item.outputResult || '-',
          item.workStatus || 'Selesai',
        ]
      }),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 26, halign: 'center' },
        2: { cellWidth: 42, halign: 'left' },
        3: { cellWidth: 32, halign: 'left' },
        4: { cellWidth: 89, halign: 'left' },
        5: { cellWidth: 46, halign: 'left' },
        6: { cellWidth: 22, halign: 'center' },
      },
    })
  }

  drawOfficialSignaturePdf(doc, {
    leftTop: 'Mengetahui,',
    leftRole: `Kepala ${kop.unitNama},`,
    leftName: kop.principalName,
    rightCity: kop.city,
    rightRole: selectedTeacher ? 'Guru / Pegawai,' : 'Admin Akademik / Operator,',
    rightName: selectedTeacher?.name || '_______________________',
  })
  drawPdfPageNumbers(doc)

  const scopeTag = selectedTeacher ? `${String(selectedTeacher.name).replace(/[^a-zA-Z0-9]+/g, '_')}_` : ''
  const periodTag = String(resolvedPeriod || yearMonth || 'Bulanan').replace(/[^a-zA-Z0-9]+/g, '_')
  doc.save(`Rekap_Jurnal_Sekolah_${scopeTag}${periodTag}.pdf`)
}

/**
 * Membangun HTML Word berorientasi Landscape untuk Rekap Kepatuhan & Jurnal Sekolah.
 */
export function buildSchoolComplianceWordHtml({
  unitLabel = 'Semua Unit',
  unitId = '',
  unitObj = null,
  settings = {},
  yearMonth = '',
  periodLabel = '',
  selectedTeacher = null,
  detailMode = 'detailed',
  complianceRows = [],
  staffComplianceRows = [],
  teachingJournals = [],
  homeroomJournals = [],
  staffDailyJournals = [],
  classMap = new Map(),
  subjectMap = new Map(),
  studentAttendances = [],
  studentMap = new Map(),
  principalName = '',
}) {
  const kop = resolveOfficialKopData({ settings, unitObj, unitId, unitLabel, principalName })
  const resolvedPeriod = periodLabel || formatBulanIndo(yearMonth)
  const sections = []

  if (complianceRows.length > 0) {
    const cRows = complianceRows
      .map(
        (c, i) => `
        <tr class="${i % 2 === 1 ? 'alt' : ''}">
          <td style="text-align:center;">${i + 1}</td>
          <td style="text-align:center;">${escapeHtml(c.niy || '-')}</td>
          <td>${escapeHtml(c.name)}</td>
          <td style="text-align:center;">${c.weeklySchedules}</td>
          <td style="text-align:center;">${c.expectedTeachingSessions ?? c.weeklySchedules}</td>
          <td style="text-align:center;">${c.teachingCount}</td>
          <td style="text-align:center;">${c.homeroomCount}</td>
          <td style="text-align:center;">${c.missingTeachingSessions ?? 0}</td>
          <td style="text-align:center;font-weight:bold;">${c.totalJournals} (${c.complianceRate != null ? `${c.complianceRate}%` : '-'})</td>
        </tr>
      `,
      )
      .join('')
    sections.push(`
      <h2 class="sec-title">A. Rekap Kepatuhan Pengisian Jurnal Guru</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:4%;" />
          <col style="width:12%;" />
          <col style="width:28%;" />
          <col style="width:9%;" />
          <col style="width:9%;" />
          <col style="width:9%;" />
          <col style="width:9%;" />
          <col style="width:9%;" />
          <col style="width:11%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">NIY</th>
            <th>Nama Guru / Pegawai</th>
            <th style="text-align:center;">Jadwal/Mg</th>
            <th style="text-align:center;">Target</th>
            <th style="text-align:center;">Mapel</th>
            <th style="text-align:center;">Wali Kelas</th>
            <th style="text-align:center;">Belum Isi</th>
            <th style="text-align:center;">Total (%)</th>
          </tr>
        </thead>
        <tbody>${cRows}</tbody>
      </table>
    `)
  }

  if (teachingJournals.length > 0) {
    const tRows = teachingJournals
      .map((j, i) => {
        const live = enrichJournalWithLiveAttendance(j, { kind: 'teaching', studentAttendances, studentMap })
        const att = live.summary
        const absentHtml = detailMode === 'detailed' && live.absentStudents.length > 0
          ? `<br/><span style="color:#475569;font-size:8.5pt;">(${escapeHtml(live.absentStudents.map((a) => `${a.name}: ${a.status}`).join(', '))})</span>`
          : ''
        const detailHtml = detailMode === 'detailed'
          ? `<b>[${escapeHtml(j.executionStatus || 'Terlaksana')}]</b> ${escapeHtml(j.topic || '-')}${
              j.activitiesMethods ? `<br/><span style="color:#475569;">Kegiatan: ${escapeHtml(j.activitiesMethods)}</span>` : ''
            }<br/><span style="color:#0f172a;">Capaian: ${escapeHtml(j.learningOutcome || '-')}</span>${
              j.notesObstacles ? `<br/><span style="color:#b45309;">Kendala: ${escapeHtml(j.notesObstacles)}</span>` : ''
            }${
              j.supervisionNote ? `<br/><span style="color:#1e293b;"><b>Pembinaan:</b> ${escapeHtml(j.supervisionNote)}</span>` : ''
            }`
          : `<b>[${escapeHtml(j.executionStatus || 'Terlaksana')}]</b> ${escapeHtml(j.topic || '-')}`
        return `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(j.journalDate)}${j.timeSlot ? `<br/>${escapeHtml(j.timeSlot)}` : ''}</td>
            <td>${escapeHtml(j.teacherName || '-')}${j.isSubstitute ? `<br/><b>(Inval: ${escapeHtml(j.replacedTeacherName || '-')})</b>` : ''}</td>
            <td style="text-align:center;">${escapeHtml(classMap.get(j.classId)?.name || '-')}</td>
            <td>${escapeHtml(subjectMap.get(j.subjectId)?.name || '-')}</td>
            <td>${detailHtml}</td>
            <td style="text-align:center;">${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}${absentHtml}</td>
          </tr>
        `
      })
      .join('')
    sections.push(`
      <h2 class="sec-title">B. Rincian Jurnal Mata Pelajaran${detailMode === 'detailed' ? ' (Mendetail)' : ''}</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:4%;" />
          <col style="width:12%;" />
          <col style="width:16%;" />
          <col style="width:8%;" />
          <col style="width:13%;" />
          <col style="width:34%;" />
          <col style="width:13%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">Tanggal / Jam</th>
            <th>Guru</th>
            <th style="text-align:center;">Kelas</th>
            <th>Mata Pelajaran</th>
            <th>Pelaksanaan, Materi, Kegiatan &amp; Pembinaan</th>
            <th style="text-align:center;">H/S/I/A</th>
          </tr>
        </thead>
        <tbody>${tRows}</tbody>
      </table>
    `)
  }

  if (homeroomJournals.length > 0) {
    const hRows = homeroomJournals
      .map((h, i) => {
        const live = enrichJournalWithLiveAttendance(h, { kind: 'homeroom', studentAttendances, studentMap })
        const att = live.summary
        const habits = [...(h.habituationItems || []), h.additionalHabituation].filter(Boolean).join(', ')
        const sNotes = (h.studentNotes || [])
          .map((n) => `• ${escapeHtml(n.studentName)} [${escapeHtml(n.category)}]: ${escapeHtml(n.description)}${n.followUp ? ` (TL: ${escapeHtml(n.followUp)})` : ''}`)
          .join('<br/>')
        const detailHtml = detailMode === 'detailed'
          ? `${habits ? `<b>Pembiasaan:</b> ${escapeHtml(habits)}<br/>` : ''}<b>Kondisi:</b> ${escapeHtml(h.classCondition || '-')}${
              sNotes ? `<br/><br/><b>Catatan Siswa:</b><br/>${sNotes}` : ''
            }${h.supervisionNote ? `<br/><br/><b>Pembinaan Kepsek:</b> ${escapeHtml(h.supervisionNote)}` : ''}`
          : escapeHtml(h.classCondition || '-')
        return `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(h.journalDate)}</td>
            <td>${escapeHtml(h.homeroomTeacherName || '-')}</td>
            <td style="text-align:center;">${escapeHtml(classMap.get(h.classId)?.name || '-')}</td>
            <td>${detailHtml}</td>
            <td style="text-align:center;">${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}</td>
          </tr>
        `
      })
      .join('')
    sections.push(`
      <h2 class="sec-title">C. Rincian Jurnal Wali Kelas${detailMode === 'detailed' ? ' (Mendetail)' : ''}</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:4%;" />
          <col style="width:11%;" />
          <col style="width:19%;" />
          <col style="width:9%;" />
          <col style="width:46%;" />
          <col style="width:11%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">Tanggal</th>
            <th>Wali Kelas</th>
            <th style="text-align:center;">Kelas</th>
            <th>Pembiasaan, Kondisi Kelas &amp; Catatan Siswa</th>
            <th style="text-align:center;">H/S/I/A</th>
          </tr>
        </thead>
        <tbody>${hRows}</tbody>
      </table>
    `)
  }

  if (staffDailyJournals.length > 0) {
    const sRows = staffDailyJournals
      .map((item, i) => {
        const detailHtml = detailMode === 'detailed'
          ? `<b>${escapeHtml(item.activityTitle || '-')}</b>${
              item.activityDetails ? `<br/><span style="color:#475569;">Rincian: ${escapeHtml(item.activityDetails)}</span>` : ''
            }${item.notesObstacles ? `<br/><span style="color:#b45309;">Kendala: ${escapeHtml(item.notesObstacles)}</span>` : ''}${
              item.supervisionNote ? `<br/><b>Pembinaan Kepsek:</b> ${escapeHtml(item.supervisionNote)}` : ''
            }`
          : `<b>${escapeHtml(item.activityTitle || '-')}</b>`
        return `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(item.journalDate)}<br/>${escapeHtml(item.startTime || '07:10')} - ${escapeHtml(item.endTime || '16:00')}</td>
            <td>${escapeHtml(item.staffName || '-')}<br/><span style="color:#475569;">${escapeHtml(item.staffPosition || 'Pegawai')}</span></td>
            <td>${escapeHtml(item.workCategory || 'Lainnya')}</td>
            <td>${detailHtml}</td>
            <td>${escapeHtml(item.outputResult || '-')}</td>
            <td style="text-align:center;">${escapeHtml(item.workStatus || 'Selesai')}</td>
          </tr>
        `
      })
      .join('')
    sections.push(`
      <h2 class="sec-title">D. Rincian Jurnal Harian Pegawai (Non-Guru)${detailMode === 'detailed' ? ' (Mendetail)' : ''}</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:4%;" />
          <col style="width:12%;" />
          <col style="width:16%;" />
          <col style="width:13%;" />
          <col style="width:30%;" />
          <col style="width:17%;" />
          <col style="width:8%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">Tanggal / Waktu</th>
            <th>Pegawai / Jabatan</th>
            <th>Kategori</th>
            <th>Kegiatan, Rincian &amp; Pembinaan</th>
            <th>Hasil / Output</th>
            <th style="text-align:center;">Status</th>
          </tr>
        </thead>
        <tbody>${sRows}</tbody>
      </table>
    `)
  }

  const tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  return buildWordHtmlDocument({
    kopData: kop,
    title: selectedTeacher
      ? 'LAPORAN JURNAL MENGAJAR & KEPATUHAN GURU (INDIVIDUAL)'
      : 'REKAP KEPATUHAN & JURNAL MENGAJAR GURU',
    subtitle: `Periode: ${resolvedPeriod}${detailMode === 'detailed' ? ' • Mode Mendetail' : ''}`,
    orientation: 'landscape',
    metaPairs: [
      { label: 'Unit Sekolah', value: kop.unitNama },
      selectedTeacher
        ? { label: 'Guru / Pegawai', value: `${selectedTeacher.name} (${selectedTeacher.niy || '-'})` }
        : { label: 'Total Guru', value: `${complianceRows.length} Orang` },
      { label: 'Jurnal Mapel', value: `${teachingJournals.length} Laporan` },
      { label: 'Jurnal Wali', value: `${homeroomJournals.length} Laporan` },
    ],
    bodyHtml: sections.join(''),
    signature: {
      leftTop: 'Mengetahui,',
      leftRole: `Kepala ${kop.unitNama},`,
      leftName: kop.principalName,
      rightTop: `${kop.city}, ${tglCetak}`,
      rightRole: selectedTeacher ? 'Guru / Pegawai,' : 'Admin Akademik / Operator,',
      rightName: selectedTeacher?.name || '_______________________',
    },
  })
}

/**
 * Ekspor Rekap Kepatuhan & Jurnal Sekolah ke Microsoft Word (.doc) Landscape.
 */
export function exportSchoolComplianceWord(params) {
  const html = buildSchoolComplianceWordHtml(params)
  const scopeTag = params?.selectedTeacher ? `${String(params.selectedTeacher.name).replace(/[^a-zA-Z0-9]+/g, '_')}_` : ''
  const periodTag = String(params?.periodLabel || params?.yearMonth || 'Bulanan').replace(/[^a-zA-Z0-9]+/g, '_')
  downloadWordDocument({
    html,
    filename: `Rekap_Jurnal_Sekolah_${scopeTag}${periodTag}.doc`,
  })
}
