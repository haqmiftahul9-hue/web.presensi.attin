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

export async function fetchJournalsFromSupabase() {
  if (!isSupabaseConfigured || !supabase) return null
  try {
    const [tjRes, hjRes] = await Promise.all([
      supabase.from('teaching_journals').select('*').order('journal_date', { ascending: false }),
      supabase.from('homeroom_journals').select('*, homeroom_journal_student_notes(*)').order('journal_date', { ascending: false }),
    ])
    return {
      teachingJournals: (!tjRes.error && Array.isArray(tjRes.data))
        ? { ok: true, rows: tjRes.data.map(rowToTeachingJournal) }
        : { ok: false, rows: [] },
      homeroomJournals: (!hjRes.error && Array.isArray(hjRes.data))
        ? { ok: true, rows: hjRes.data.map(rowToHomeroomJournal) }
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
  teachingJournals = [],
  homeroomJournals = [],
  classMap = new Map(),
  subjectMap = new Map(),
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const kop = resolveOfficialKopData({
    settings: yayasanName ? { ...settings, namaYayasan: yayasanName } : settings,
    unitObj,
    unitId,
    unitLabel: unitName,
    principalName,
  })

  let cursorY = drawOfficialKopSuratPdf(doc, kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: 'BUKU JURNAL HARIAN MENGAJAR GURU & WALI KELAS',
    subtitle: `Periode: ${formatBulanIndo(yearMonth)}`,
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
    doc.text('A. Jurnal Mata Pelajaran', 15, cursorY)
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 267,
      head: [['No', 'Tanggal / Jam', 'Kelas', 'Mata Pelajaran', 'Pelaksanaan, Materi Pokok & Kegiatan', 'Kehadiran (H/S/I/A)', 'Capaian']],
      body: teachingJournals.map((j, i) => {
        const att = j.attendanceSummary || {}
        const clsName = classMap.get(j.classId)?.name || '-'
        const subName = subjectMap.get(j.subjectId)?.name || '-'
        return [
          i + 1,
          `${j.journalDate}\n${j.timeSlot || '-'}${j.isSubstitute ? '\n(Inval)' : ''}`,
          clsName,
          subName,
          `[${j.executionStatus || 'Terlaksana'}] ${j.topic || '-'}${j.activitiesMethods ? `\nKegiatan: ${j.activitiesMethods}` : ''}`,
          `${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}`,
          j.learningOutcome || '-',
        ]
      }),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 34, halign: 'center' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 36, halign: 'left' },
        4: { cellWidth: 111, halign: 'left' },
        5: { cellWidth: 28, halign: 'center' },
        6: { cellWidth: 28, halign: 'center' },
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
      head: [['No', 'Tanggal', 'Kelas', 'Pembiasaan Harian', 'Kondisi Kelas & Catatan Siswa', 'Kehadiran (H/S/I/A)']],
      body: homeroomJournals.map((h, i) => {
        const att = h.attendanceSummary || {}
        const clsName = classMap.get(h.classId)?.name || '-'
        const habits = [...(h.habituationItems || []), h.additionalHabituation].filter(Boolean).join(', ')
        const sNotes = (h.studentNotes || [])
          .map((n) => `• ${n.studentName} [${n.category}]: ${n.description}`)
          .join('\n')
        return [
          i + 1,
          h.journalDate,
          clsName,
          habits || '-',
          `${h.classCondition}${sNotes ? `\n\nCatatan Siswa:\n${sNotes}` : ''}`,
          `${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}`,
        ]
      }),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 26, halign: 'center' },
        2: { cellWidth: 22, halign: 'center' },
        3: { cellWidth: 65, halign: 'left' },
        4: { cellWidth: 116, halign: 'left' },
        5: { cellWidth: 28, halign: 'center' },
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
  doc.save(`Jurnal_Mengajar_${safeName}_${yearMonth || 'Semua'}.pdf`)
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
  teachingJournals = [],
  homeroomJournals = [],
  classMap = new Map(),
  subjectMap = new Map(),
}) {
  const kop = resolveOfficialKopData({
    settings: yayasanName ? { ...settings, namaYayasan: yayasanName } : settings,
    unitObj,
    unitId,
    unitLabel: unitName,
    principalName,
  })
  const parts = []

  if (teachingJournals.length > 0) {
    const rowsHtml = teachingJournals
      .map((j, i) => {
        const att = j.attendanceSummary || {}
        const clsName = classMap.get(j.classId)?.name || '-'
        const subName = subjectMap.get(j.subjectId)?.name || '-'
        return `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(j.journalDate)}<br/>${escapeHtml(j.timeSlot || '-')}${j.isSubstitute ? '<br/><b>(Inval)</b>' : ''}</td>
            <td style="text-align:center;">${escapeHtml(clsName)}</td>
            <td>${escapeHtml(subName)}</td>
            <td><b>[${escapeHtml(j.executionStatus || 'Terlaksana')}]</b> ${escapeHtml(j.topic)}${
              j.activitiesMethods ? `<br/><span style="color:#475569;">Kegiatan: ${escapeHtml(j.activitiesMethods)}</span>` : ''
            }</td>
            <td style="text-align:center;">${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}</td>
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
            <th>Pelaksanaan, Materi Pokok &amp; Kegiatan</th>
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
        const att = h.attendanceSummary || {}
        const clsName = classMap.get(h.classId)?.name || '-'
        const habits = [...(h.habituationItems || []), h.additionalHabituation].filter(Boolean).join(', ')
        const sNotes = (h.studentNotes || [])
          .map((n) => `• ${n.studentName} [${n.category}]: ${n.description}`)
          .join('<br/>')
        return `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(h.journalDate)}</td>
            <td style="text-align:center;">${escapeHtml(clsName)}</td>
            <td>${escapeHtml(habits || '-')}</td>
            <td>${escapeHtml(h.classCondition)}${sNotes ? `<br/><br/><b>Catatan Siswa:</b><br/>${sNotes}` : ''}</td>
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
            <th>Kondisi Kelas &amp; Catatan Siswa</th>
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
    subtitle: `Periode: ${formatBulanIndo(yearMonth)}`,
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
 * Ekspor Buku Jurnal Mengajar Bulanan Pribadi Guru ke Microsoft Word (.doc) Landscape.
 */
export function exportPersonalJournalWord(params) {
  const html = buildPersonalJournalWordHtml(params)
  const safeName = String(params?.teacherName || 'Guru').replace(/[^a-zA-Z0-9]+/g, '_')
  downloadWordDocument({
    html,
    filename: `Jurnal_Mengajar_${safeName}_${params?.yearMonth || 'Semua'}.doc`,
  })
}

/**
 * Membangun struktur data sheet Excel untuk pratinjau di layar maupun ekspor XLSX.
 */
export function buildSchoolJournalExcelSheets({
  teachingJournals = [],
  homeroomJournals = [],
  complianceRows = [],
  classMap = new Map(),
  subjectMap = new Map(),
} = {}) {
  const complianceRowsData = complianceRows.map((c, i) => ({
    No: i + 1,
    NIY: c.niy || '-',
    'Nama Guru': c.name,
    'Total Jadwal Rutin/Minggu': c.weeklySchedules,
    'Jurnal Mapel Terisi': c.teachingCount,
    'Jurnal Wali Kelas Terisi': c.homeroomCount,
    'Total Jurnal': c.totalJournals,
  }))

  const mapelRowsData = teachingJournals.map((j, i) => ({
    No: i + 1,
    Tanggal: j.journalDate,
    Jam: j.timeSlot,
    Guru: j.teacherName,
    'Inval/Pengganti': j.isSubstitute ? `Ya (${j.replacedTeacherName || '-'})` : 'Tidak',
    Kelas: classMap.get(j.classId)?.name || '-',
    'Mata Pelajaran': subjectMap.get(j.subjectId)?.name || '-',
    Pelaksanaan: j.executionStatus,
    Materi: j.topic,
    Capaian: j.learningOutcome,
    Hadir: j.attendanceSummary?.hadir ?? 0,
    Sakit: j.attendanceSummary?.sakit ?? 0,
    Izin: j.attendanceSummary?.izin ?? 0,
    Alpa: j.attendanceSummary?.alpa ?? 0,
    'Catatan Pembinaan': j.supervisionNote || '-',
  }))

  const waliRowsData = homeroomJournals.map((h, i) => ({
    No: i + 1,
    Tanggal: h.journalDate,
    'Wali Kelas': h.homeroomTeacherName,
    Kelas: classMap.get(h.classId)?.name || '-',
    Pembiasaan: (h.habituationItems || []).join(', '),
    'Kondisi Kelas': h.classCondition,
    'Jumlah Catatan Siswa': (h.studentNotes || []).length,
    'Catatan Pembinaan': h.supervisionNote || '-',
  }))

  return [
    {
      name: 'Rekap Kepatuhan',
      columns: ['No', 'NIY', 'Nama Guru', 'Total Jadwal Rutin/Minggu', 'Jurnal Mapel Terisi', 'Jurnal Wali Kelas Terisi', 'Total Jurnal'],
      rows: complianceRowsData,
    },
    {
      name: 'Jurnal Mapel',
      columns: ['No', 'Tanggal', 'Jam', 'Guru', 'Inval/Pengganti', 'Kelas', 'Mata Pelajaran', 'Pelaksanaan', 'Materi', 'Capaian', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Catatan Pembinaan'],
      rows: mapelRowsData,
    },
    {
      name: 'Jurnal Wali Kelas',
      columns: ['No', 'Tanggal', 'Wali Kelas', 'Kelas', 'Pembiasaan', 'Kondisi Kelas', 'Jumlah Catatan Siswa', 'Catatan Pembinaan'],
      rows: waliRowsData,
    },
  ]
}

/**
 * Ekspor Rekap Kepatuhan & Jurnal Sekolah ke Excel.
 */
export function exportSchoolJournalExcel({
  teachingJournals = [],
  homeroomJournals = [],
  complianceRows = [],
  classMap = new Map(),
  subjectMap = new Map(),
  yearMonth = '',
}) {
  const wb = XLSX.utils.book_new()
  const sheets = buildSchoolJournalExcelSheets({
    teachingJournals,
    homeroomJournals,
    complianceRows,
    classMap,
    subjectMap,
  })
  sheets.forEach((sh) => {
    const ws = XLSX.utils.json_to_sheet(sh.rows)
    XLSX.utils.book_append_sheet(wb, ws, sh.name)
  })
  XLSX.writeFile(wb, `Rekap_Jurnal_Mengajar_${yearMonth || new Date().toISOString().slice(0, 7)}.xlsx`)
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
  complianceRows = [],
  teachingJournals = [],
  homeroomJournals = [],
  classMap = new Map(),
  subjectMap = new Map(),
  principalName = '',
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const kop = resolveOfficialKopData({ settings, unitObj, unitId, unitLabel, principalName })

  let cursorY = drawOfficialKopSuratPdf(doc, kop)
  cursorY = drawOfficialTitleAndMetaPdf(doc, {
    title: 'REKAP KEPATUHAN & JURNAL MENGAJAR GURU',
    subtitle: `Periode: ${formatBulanIndo(yearMonth)}`,
    startY: cursorY,
    metaPairs: [
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Total Guru', value: `${complianceRows.length} Orang` },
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
      head: [['No', 'NIY', 'Nama Guru / Pegawai', 'Jadwal/Minggu', 'Jurnal Mapel', 'Jurnal Wali', 'Total Jurnal']],
      body: complianceRows.map((c, i) => [
        i + 1,
        c.niy || '-',
        c.name,
        c.weeklySchedules,
        c.teachingCount,
        c.homeroomCount,
        c.totalJournals,
      ]),
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 34, halign: 'center' },
        2: { cellWidth: 95, halign: 'left' },
        3: { cellWidth: 32, halign: 'center' },
        4: { cellWidth: 32, halign: 'center' },
        5: { cellWidth: 32, halign: 'center' },
        6: { cellWidth: 30, halign: 'center', fontStyle: 'bold' },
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
    doc.text('B. Rincian Jurnal Mata Pelajaran', 15, cursorY)
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 267,
      head: [['No', 'Tanggal / Jam', 'Guru', 'Kelas', 'Mata Pelajaran', 'Pelaksanaan & Materi Pokok', 'H/S/I/A']],
      body: teachingJournals.map((j, i) => {
        const att = j.attendanceSummary || {}
        return [
          i + 1,
          `${j.journalDate}${j.timeSlot ? `\n${j.timeSlot}` : ''}`,
          j.teacherName || '-',
          classMap.get(j.classId)?.name || '-',
          subjectMap.get(j.subjectId)?.name || '-',
          `[${j.executionStatus || 'Terlaksana'}] ${j.topic || '-'}`,
          `${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}`,
        ]
      }),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 32, halign: 'center' },
        2: { cellWidth: 46, halign: 'left' },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 38, halign: 'left' },
        5: { cellWidth: 93, halign: 'left' },
        6: { cellWidth: 28, halign: 'center' },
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
    doc.text('C. Rincian Jurnal Wali Kelas', 15, cursorY)
    autoTable(doc, {
      ...OFFICIAL_PDF_TABLE_STYLES,
      startY: cursorY + 3,
      margin: { left: 15, right: 15 },
      tableWidth: 267,
      head: [['No', 'Tanggal', 'Wali Kelas', 'Kelas', 'Kondisi Kelas & Pembiasaan', 'H/S/I/A']],
      body: homeroomJournals.map((h, i) => {
        const att = h.attendanceSummary || {}
        return [
          i + 1,
          h.journalDate,
          h.homeroomTeacherName || '-',
          classMap.get(h.classId)?.name || '-',
          h.classCondition || '-',
          `${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}`,
        ]
      }),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 26, halign: 'center' },
        2: { cellWidth: 50, halign: 'left' },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 131, halign: 'left' },
        5: { cellWidth: 28, halign: 'center' },
      },
    })
  }

  drawOfficialSignaturePdf(doc, {
    leftTop: 'Mengetahui,',
    leftRole: `Kepala ${kop.unitNama},`,
    leftName: kop.principalName,
    rightCity: kop.city,
    rightRole: 'Admin Akademik / Operator,',
    rightName: '_______________________',
  })
  drawPdfPageNumbers(doc)

  doc.save(`Rekap_Jurnal_Sekolah_${yearMonth || 'Bulanan'}.pdf`)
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
  complianceRows = [],
  teachingJournals = [],
  homeroomJournals = [],
  classMap = new Map(),
  subjectMap = new Map(),
  principalName = '',
}) {
  const kop = resolveOfficialKopData({ settings, unitObj, unitId, unitLabel, principalName })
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
          <td style="text-align:center;">${c.teachingCount}</td>
          <td style="text-align:center;">${c.homeroomCount}</td>
          <td style="text-align:center;font-weight:bold;">${c.totalJournals}</td>
        </tr>
      `,
      )
      .join('')
    sections.push(`
      <h2 class="sec-title">A. Rekap Kepatuhan Pengisian Jurnal Guru</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:5%;" />
          <col style="width:14%;" />
          <col style="width:35%;" />
          <col style="width:12%;" />
          <col style="width:11%;" />
          <col style="width:11%;" />
          <col style="width:12%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">NIY</th>
            <th>Nama Guru / Pegawai</th>
            <th style="text-align:center;">Jadwal/Mg</th>
            <th style="text-align:center;">Mapel</th>
            <th style="text-align:center;">Wali Kelas</th>
            <th style="text-align:center;">Total</th>
          </tr>
        </thead>
        <tbody>${cRows}</tbody>
      </table>
    `)
  }

  if (teachingJournals.length > 0) {
    const tRows = teachingJournals
      .map((j, i) => {
        const att = j.attendanceSummary || {}
        return `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(j.journalDate)}${j.timeSlot ? `<br/>${escapeHtml(j.timeSlot)}` : ''}</td>
            <td>${escapeHtml(j.teacherName || '-')}</td>
            <td style="text-align:center;">${escapeHtml(classMap.get(j.classId)?.name || '-')}</td>
            <td>${escapeHtml(subjectMap.get(j.subjectId)?.name || '-')}</td>
            <td><b>[${escapeHtml(j.executionStatus || 'Terlaksana')}]</b> ${escapeHtml(j.topic || '-')}</td>
            <td style="text-align:center;">${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}</td>
          </tr>
        `
      })
      .join('')
    sections.push(`
      <h2 class="sec-title">B. Rincian Jurnal Mata Pelajaran</h2>
      <table class="data-table">
        <colgroup>
          <col style="width:4%;" />
          <col style="width:12%;" />
          <col style="width:17%;" />
          <col style="width:8%;" />
          <col style="width:14%;" />
          <col style="width:34%;" />
          <col style="width:11%;" />
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No</th>
            <th style="text-align:center;">Tanggal / Jam</th>
            <th>Guru</th>
            <th style="text-align:center;">Kelas</th>
            <th>Mata Pelajaran</th>
            <th>Pelaksanaan &amp; Materi Pokok</th>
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
        const att = h.attendanceSummary || {}
        return `
          <tr class="${i % 2 === 1 ? 'alt' : ''}">
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${escapeHtml(h.journalDate)}</td>
            <td>${escapeHtml(h.homeroomTeacherName || '-')}</td>
            <td style="text-align:center;">${escapeHtml(classMap.get(h.classId)?.name || '-')}</td>
            <td>${escapeHtml(h.classCondition || '-')}</td>
            <td style="text-align:center;">${att.hadir ?? 0}/${att.sakit ?? 0}/${att.izin ?? 0}/${att.alpa ?? 0}</td>
          </tr>
        `
      })
      .join('')
    sections.push(`
      <h2 class="sec-title">C. Rincian Jurnal Wali Kelas</h2>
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
            <th>Kondisi Kelas</th>
            <th style="text-align:center;">H/S/I/A</th>
          </tr>
        </thead>
        <tbody>${hRows}</tbody>
      </table>
    `)
  }

  const tglCetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  return buildWordHtmlDocument({
    kopData: kop,
    title: 'REKAP KEPATUHAN & JURNAL MENGAJAR GURU',
    subtitle: `Periode: ${formatBulanIndo(yearMonth)}`,
    orientation: 'landscape',
    metaPairs: [
      { label: 'Unit Sekolah', value: kop.unitNama },
      { label: 'Total Guru', value: `${complianceRows.length} Orang` },
      { label: 'Jurnal Mapel', value: `${teachingJournals.length} Laporan` },
      { label: 'Jurnal Wali', value: `${homeroomJournals.length} Laporan` },
    ],
    bodyHtml: sections.join(''),
    signature: {
      leftTop: 'Mengetahui,',
      leftRole: `Kepala ${kop.unitNama},`,
      leftName: kop.principalName,
      rightTop: `${kop.city}, ${tglCetak}`,
      rightRole: 'Admin Akademik / Operator,',
      rightName: '_______________________',
    },
  })
}

/**
 * Ekspor Rekap Kepatuhan & Jurnal Sekolah ke Microsoft Word (.doc) Landscape.
 */
export function exportSchoolComplianceWord(params) {
  const html = buildSchoolComplianceWordHtml(params)
  downloadWordDocument({
    html,
    filename: `Rekap_Jurnal_Sekolah_${params?.yearMonth || 'Bulanan'}.doc`,
  })
}
