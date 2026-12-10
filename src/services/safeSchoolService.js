import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'
import { secureRandomInt } from '../utils/secureRandom.js'
import {
  DEFAULT_SAFE_SCHOOL_LOCATIONS,
  INITIAL_SAFE_SCHOOL_REPORTS,
  INITIAL_SAFE_SCHOOL_SETTINGS,
  SAFE_SCHOOL_CATEGORIES,
  SAFE_SCHOOL_INVOLVEMENT_TYPES,
  SAFE_SCHOOL_REPORTER_ROLES,
  SAFE_SCHOOL_STATUSES,
  SAFE_SCHOOL_TIME_PERIODS,
} from '../data/academicStudentSeed.js'

export const SAFE_SCHOOL_EVIDENCE_BUCKET = 'safe-school-evidence'
export const PERSISTED_SAFE_SCHOOL_REPORTS_KEY = 'simpres.safeSchoolReports'
export const PERSISTED_SAFE_SCHOOL_SETTINGS_KEY = 'simpres.safeSchoolSettings'

const ALLOWED_SAFE_SCHOOL_ROLES = ['Superadmin', 'Kepala Sekolah']
const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_ORIGINAL_FILE_BYTES = 10 * 1024 * 1024 // 10 MB sebelum kompresi klien

function canManageSafeSchoolRole(role) {
  return ALLOWED_SAFE_SCHOOL_ROLES.includes(String(role || '').trim())
}

function readLocalJson(key, fallback) {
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

function writeLocalJson(key, value) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage penuh / diblokir */
  }
}

export function generateTicketCode(existingTickets = []) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const year = new Date().getFullYear()
  const used = new Set((existingTickets || []).map((t) => String(t).toUpperCase()))
  for (let attempt = 0; attempt < 50; attempt++) {
    let suffix = ''
    for (let i = 0; i < 4; i++) {
      suffix += chars[secureRandomInt(chars.length)]
    }
    const code = `SA-${year}-${suffix}`
    if (!used.has(code)) return code
  }
  return `SA-${year}-${Date.now().toString().slice(-4)}`
}

/**
 * Validasi tipe berkas gambar bukti Sekolah Aman.
 */
export function validateEvidenceImage(file) {
  if (!file) return 'File gambar tidak ditemukan.'
  const ext = String(file.name || '').split('.').pop()?.toLowerCase()
  const okExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext)
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type) && !okExt) {
    return 'Hanya gambar JPG, PNG, atau WebP yang diperbolehkan.'
  }
  if (file.size > MAX_ORIGINAL_FILE_BYTES) {
    return 'Ukuran gambar mentah maksimal 10 MB.'
  }
  return null
}

/**
 * Kompresi gambar bukti di sisi klien menggunakan Canvas sebelum diunggah ke storage.
 * - Dimensi maksimal: 1280px (menjaga rasio aspek)
 * - Format output: WebP kualitas 0.78 (fallback JPEG jika WebP tidak didukung)
 */
export async function compressEvidenceImage(file, options = {}) {
  const err = validateEvidenceImage(file)
  if (err) throw new Error(err)

  const maxDim = options.maxDimension || 1280
  const quality = options.quality ?? 0.78

  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Kompresi gambar hanya tersedia di browser.')
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Gagal membaca file gambar.'))
      image.src = objectUrl
    })

    const srcW = img.naturalWidth || img.width || 800
    const srcH = img.naturalHeight || img.height || 600
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH))
    const width = Math.max(1, Math.round(srcW * scale))
    const height = Math.max(1, Math.round(srcH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, width, height)

    let mimeType = 'image/webp'
    let dataUrl = canvas.toDataURL('image/webp', quality)
    if (!dataUrl.startsWith('data:image/webp')) {
      mimeType = 'image/jpeg'
      dataUrl = canvas.toDataURL('image/jpeg', quality)
    }

    const blob = await new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), mimeType, quality)
    })

    const baseName = String(file.name || 'bukti').replace(/\.[^.]+$/, '')
    const ext = mimeType === 'image/webp' ? 'webp' : 'jpg'
    return {
      id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fileName: `${baseName}.${ext}`,
      mimeType,
      width,
      height,
      originalSize: file.size,
      compressedSize: blob?.size || dataUrl.length,
      dataUrl,
      blob,
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/**
 * Unggah bukti gambar terkompresi ke private bucket 'safe-school-evidence'.
 * Bila Supabase belum terkonfigurasi atau bucket tidak aktif di mode demo lokal,
 * kembalikan metadata aman termasuk dataUrl terkompresi agar pratinjau tetap berjalan.
 */
export async function uploadSafeSchoolEvidence(compressedItem) {
  if (!compressedItem) return null
  const storagePath = `reports/${new Date().getFullYear()}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${compressedItem.mimeType === 'image/webp' ? 'webp' : 'jpg'}`

  if (isSupabaseConfigured && supabase && compressedItem.blob) {
    try {
      const { error } = await supabase.storage
        .from(SAFE_SCHOOL_EVIDENCE_BUCKET)
        .upload(storagePath, compressedItem.blob, {
          contentType: compressedItem.mimeType,
          upsert: false,
        })
      if (!error) {
        return {
          id: compressedItem.id,
          name: compressedItem.fileName,
          path: storagePath,
          mimeType: compressedItem.mimeType,
          size: compressedItem.compressedSize,
          width: compressedItem.width,
          height: compressedItem.height,
        }
      }
    } catch {
      /* fallback ke penyimpanan lokal pratinjau */
    }
  }

  return {
    id: compressedItem.id,
    name: compressedItem.fileName,
    path: storagePath,
    mimeType: compressedItem.mimeType,
    size: compressedItem.compressedSize,
    width: compressedItem.width,
    height: compressedItem.height,
    previewDataUrl: compressedItem.dataUrl,
  }
}

/**
 * Resolve signed URL untuk bukti foto pada private bucket (hanya Superadmin & Kepala Sekolah).
 */
export async function resolveEvidenceSignedUrl(evidence, role) {
  if (!canManageSafeSchoolRole(role)) {
    throw new Error('Akses ditolak: Anda tidak berwenang melihat lampiran bukti Sekolah Aman.')
  }
  if (!evidence) return ''
  if (evidence.previewDataUrl) return evidence.previewDataUrl
  if (evidence.path && isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.storage
        .from(SAFE_SCHOOL_EVIDENCE_BUCKET)
        .createSignedUrl(evidence.path, 3600)
      if (!error && data?.signedUrl) return data.signedUrl
    } catch {
      return ''
    }
  }
  return ''
}

// ============================================================================
// PORTAL PUBLIK (TANPA LOGIN) — KONFIGURASI, KIRIM LAPORAN, & CEK STATUS
// ============================================================================

export function readLocalSafeSchoolSettings() {
  const saved = readLocalJson(PERSISTED_SAFE_SCHOOL_SETTINGS_KEY, null)
  if (!saved || typeof saved !== 'object') return INITIAL_SAFE_SCHOOL_SETTINGS
  return {
    ...INITIAL_SAFE_SCHOOL_SETTINGS,
    ...saved,
    locations: Array.isArray(saved.locations) && saved.locations.length > 0
      ? saved.locations
      : [...DEFAULT_SAFE_SCHOOL_LOCATIONS],
  }
}

export async function getPublicSafeSchoolConfig(unitId = null) {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('get_public_safe_school_config', {
        p_unit_id: unitId || null,
      })
      if (!error && data) {
        return {
          isChannelActive: data.is_channel_active !== false,
          unitId: data.unit_id || unitId || null,
          unitName: data.unit_name || 'Yayasan Islam Attin Indonesia',
          welcomeMessage: data.welcome_message || INITIAL_SAFE_SCHOOL_SETTINGS.welcomeMessage,
          locations: Array.isArray(data.locations) && data.locations.length > 0
            ? data.locations
            : [...DEFAULT_SAFE_SCHOOL_LOCATIONS],
        }
      }
    } catch {
      /* fallback ke config lokal */
    }
  }
  const local = readLocalSafeSchoolSettings()
  return {
    isChannelActive: local.isChannelActive !== false,
    unitId: unitId || local.unitId || null,
    unitName: 'Yayasan Islam Attin Indonesia',
    welcomeMessage: local.welcomeMessage || INITIAL_SAFE_SCHOOL_SETTINGS.welcomeMessage,
    locations: local.locations,
  }
}

/**
 * Validasi payload laporan publik di sisi klien + sebelum kirim.
 */
export function validateSafeSchoolPayload(payload = {}) {
  const reporterRoles = SAFE_SCHOOL_REPORTER_ROLES.map((r) => r.value)
  const involvements = SAFE_SCHOOL_INVOLVEMENT_TYPES.map((r) => r.value)

  if (!reporterRoles.includes(payload.reporterRole)) {
    return 'Pilih peran pelapor yang valid.'
  }
  if (!involvements.includes(payload.involvementType)) {
    return 'Pilih keterlibatan kejadian yang valid.'
  }
  if (!SAFE_SCHOOL_CATEGORIES.includes(payload.category)) {
    return 'Pilih jenis kejadian yang valid.'
  }
  if (!payload.incidentDate) {
    return 'Tanggal kejadian wajib diisi.'
  }
  if (!String(payload.location || '').trim()) {
    return 'Lokasi kejadian wajib dipilih.'
  }
  if (!SAFE_SCHOOL_TIME_PERIODS.includes(payload.incidentTimePeriod)) {
    return 'Pilih waktu kejadian yang valid.'
  }
  const chronology = String(payload.chronology || '').trim()
  if (chronology.length < 10) {
    return 'Kronologi kejadian wajib diisi minimal 10 karakter.'
  }
  const isAnonymous = payload.isAnonymous !== false
  if (!isAnonymous) {
    if (!String(payload.reporterName || '').trim()) {
      return 'Nama lengkap wajib diisi bila tidak mengirim secara anonim.'
    }
    if (!String(payload.reporterPhone || '').trim()) {
      return 'Nomor WhatsApp/HP wajib diisi bila tidak mengirim secara anonim.'
    }
    if (!String(payload.reporterRelationDetail || '').trim()) {
      return 'Kelas/Jabatan/Hubungan wajib diisi bila tidak mengirim secara anonim.'
    }
  }
  return null
}

export async function submitPublicSafeSchoolReport(payload = {}) {
  const errMsg = validateSafeSchoolPayload(payload)
  if (errMsg) throw new Error(errMsg)

  const localSettings = readLocalSafeSchoolSettings()
  if (localSettings.isChannelActive === false) {
    throw new Error('Kanal pelaporan Sekolah Aman sedang dinonaktifkan sementara.')
  }

  const isAnonymous = payload.isAnonymous !== false
  const cleanParties = Array.isArray(payload.involvedParties)
    ? payload.involvedParties
        .filter((p) => p && (String(p.nameOrTrait || '').trim() || String(p.className || '').trim()))
        .map((p) => ({
          nameOrTrait: String(p.nameOrTrait || '').trim(),
          className: String(p.className || '').trim(),
          partyRole: String(p.partyRole || '').trim(),
        }))
    : []

  const uploadedEvidence = []
  if (Array.isArray(payload.evidenceItems) && payload.evidenceItems.length > 0) {
    for (const item of payload.evidenceItems) {
      const uploaded = await uploadSafeSchoolEvidence(item)
      if (uploaded) uploadedEvidence.push(uploaded)
    }
  }

  const nowIso = new Date().toISOString()

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('submit_safe_school_report', {
        p_unit_id: payload.unitId || null,
        p_reporter_role: payload.reporterRole,
        p_involvement_type: payload.involvementType,
        p_category: payload.category,
        p_incident_date: payload.incidentDate,
        p_location: String(payload.location).trim(),
        p_incident_time_period: payload.incidentTimePeriod,
        p_location_detail: String(payload.locationDetail || '').trim() || null,
        p_chronology: String(payload.chronology).trim(),
        p_involved_parties: cleanParties,
        p_evidence_files: uploadedEvidence.map(({ previewDataUrl, ...rest }) => rest),
        p_is_anonymous: isAnonymous,
        p_reporter_name: isAnonymous ? null : String(payload.reporterName).trim(),
        p_reporter_phone: isAnonymous ? null : String(payload.reporterPhone).trim(),
        p_reporter_relation_detail: isAnonymous ? null : String(payload.reporterRelationDetail).trim(),
        p_is_urgent: Boolean(payload.isUrgent),
      })
      if (!error && data?.ticket_code) {
        return {
          id: data.id,
          ticketCode: data.ticket_code,
          status: data.status || 'Masuk',
          createdAt: data.created_at || nowIso,
          syncedRemote: true,
        }
      }
    } catch {
      /* fallback ke penyimpanan lokal bila RPC belum terpasang */
    }
  }

  const existing = readLocalJson(PERSISTED_SAFE_SCHOOL_REPORTS_KEY, INITIAL_SAFE_SCHOOL_REPORTS)
  const list = Array.isArray(existing) ? existing : INITIAL_SAFE_SCHOOL_REPORTS
  const ticketCode = generateTicketCode(list.map((r) => r.ticketCode))
  const reportId = `ssr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

  const newReport = {
    id: reportId,
    ticketCode,
    unitId: payload.unitId || null,
    reporterRole: payload.reporterRole,
    involvementType: payload.involvementType,
    category: payload.category,
    incidentDate: payload.incidentDate,
    location: String(payload.location).trim(),
    incidentTimePeriod: payload.incidentTimePeriod,
    locationDetail: String(payload.locationDetail || '').trim(),
    chronology: String(payload.chronology).trim(),
    involvedParties: cleanParties,
    evidenceFiles: uploadedEvidence,
    isAnonymous,
    reporterName: isAnonymous ? null : String(payload.reporterName).trim(),
    reporterPhone: isAnonymous ? null : String(payload.reporterPhone).trim(),
    reporterRelationDetail: isAnonymous ? null : String(payload.reporterRelationDetail).trim(),
    isUrgent: Boolean(payload.isUrgent),
    status: 'Masuk',
    internalNotes: '',
    publicNotes: '',
    handledByName: null,
    handledAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    timeline: [
      {
        id: `ssrl-${Date.now()}`,
        status: 'Masuk',
        publicNote: 'Laporan telah diterima oleh sistem Sekolah Aman dan menunggu verifikasi tim berwenang.',
        internalNote: 'Laporan baru masuk melalui Portal Publik Sekolah Aman.',
        actorName: 'Sistem Sekolah Aman',
        actorRole: 'Sistem',
        createdAt: nowIso,
      },
    ],
  }

  writeLocalJson(PERSISTED_SAFE_SCHOOL_REPORTS_KEY, [newReport, ...list])

  return {
    id: reportId,
    ticketCode,
    status: 'Masuk',
    createdAt: nowIso,
    syncedRemote: false,
    reportRecord: newReport,
  }
}

/**
 * Cek status laporan publik berdasarkan Kode Tiket.
 * Keamanan ketat: hanya mengembalikan field status, tanggal, kategori, lokasi, dan catatan publik.
 * Tidak pernah mengembalikan nama pelapor, telepon, kronologi, pihak terlibat, bukti, atau catatan internal.
 */
export async function checkPublicSafeSchoolStatus(ticketCode) {
  const code = String(ticketCode || '').trim().toUpperCase()
  if (!code) return { found: false }

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('check_safe_school_report_status', {
        p_ticket_code: code,
      })
      if (!error && data && data.found) {
        return {
          found: true,
          ticketCode: data.ticket_code,
          category: data.category,
          status: data.status,
          isUrgent: Boolean(data.is_urgent),
          incidentDate: data.incident_date,
          location: data.location,
          publicNotes: data.public_notes || '',
          createdAt: data.created_at,
          updatedAt: data.updated_at,
          timeline: Array.isArray(data.timeline)
            ? data.timeline.map((t) => ({
                status: t.status,
                publicNote: t.public_note || '',
                createdAt: t.created_at,
              }))
            : [],
        }
      }
    } catch {
      /* fallback ke pengecekan lokal */
    }
  }

  const list = readLocalJson(PERSISTED_SAFE_SCHOOL_REPORTS_KEY, INITIAL_SAFE_SCHOOL_REPORTS)
  const found = (Array.isArray(list) ? list : []).find(
    (r) => String(r.ticketCode || '').trim().toUpperCase() === code
  )
  if (!found) return { found: false }

  return {
    found: true,
    ticketCode: found.ticketCode,
    category: found.category,
    status: found.status,
    isUrgent: Boolean(found.isUrgent),
    incidentDate: found.incidentDate,
    location: found.location,
    publicNotes: found.publicNotes || '',
    createdAt: found.createdAt,
    updatedAt: found.updatedAt,
    timeline: (found.timeline || []).map((t) => ({
      status: t.status,
      publicNote: t.publicNote || '',
      createdAt: t.createdAt,
    })),
  }
}

// ============================================================================
// AKSES INTERNAL DASHBOARD SEKOLAH AMAN (KHUSUS SUPERADMIN & KEPALA SEKOLAH)
// ============================================================================

export function getAuthorizedSafeSchoolReports({ role, unitId = null, selectedUnitId = 'all', reportsSource = null } = {}) {
  if (!canManageSafeSchoolRole(role)) {
    return []
  }
  const source = Array.isArray(reportsSource)
    ? reportsSource
    : readLocalJson(PERSISTED_SAFE_SCHOOL_REPORTS_KEY, INITIAL_SAFE_SCHOOL_REPORTS)

  const list = Array.isArray(source) ? source : []
  if (role === 'Superadmin') {
    if (!selectedUnitId || selectedUnitId === 'all') return list
    return list.filter((r) => !r.unitId || r.unitId === selectedUnitId)
  }
  // Kepala Sekolah hanya melihat laporan unit miliknya (atau laporan umum yayasan tanpa unit spesifik)
  return list.filter((r) => !r.unitId || r.unitId === unitId)
}

export async function updateSafeSchoolReportStatusRemote({
  reportId,
  status,
  internalNote,
  publicNote,
  actorName,
  actorRole,
}) {
  if (!canManageSafeSchoolRole(actorRole)) {
    throw new Error('Akses ditolak: hanya Superadmin atau Kepala Sekolah yang dapat menindaklanjuti laporan.')
  }
  if (!SAFE_SCHOOL_STATUSES.includes(status)) {
    throw new Error('Status laporan tidak valid.')
  }
  if (!isSupabaseConfigured || !supabase) return false

  try {
    const nowIso = new Date().toISOString()
    const { error: upErr } = await supabase
      .from('safe_school_reports')
      .update({
        status,
        ...(internalNote !== undefined ? { internal_notes: internalNote } : {}),
        ...(publicNote !== undefined ? { public_notes: publicNote } : {}),
        handled_by_name: actorName || actorRole,
        handled_at: nowIso,
      })
      .eq('id', reportId)

    if (upErr) return false

    await supabase.from('safe_school_report_logs').insert({
      report_id: reportId,
      status,
      internal_note: internalNote || null,
      public_note: publicNote || null,
      actor_name: actorName || actorRole,
      actor_role: actorRole,
    })
    return true
  } catch {
    return false
  }
}

export async function saveSafeSchoolSettingsRemote(settings, actorRole) {
  if (!canManageSafeSchoolRole(actorRole)) {
    throw new Error('Akses ditolak: hanya Superadmin atau Kepala Sekolah yang dapat mengubah setelan Sekolah Aman.')
  }
  writeLocalJson(PERSISTED_SAFE_SCHOOL_SETTINGS_KEY, settings)
  if (!isSupabaseConfigured || !supabase) return false
  try {
    const { error } = await supabase
      .from('safe_school_settings')
      .upsert(
        {
          unit_id: settings.unitId || null,
          channel_slug: settings.channelSlug || 'yayasan',
          is_channel_active: settings.isChannelActive !== false,
          welcome_message: settings.welcomeMessage || '',
          locations: settings.locations || DEFAULT_SAFE_SCHOOL_LOCATIONS,
        },
        { onConflict: 'channel_slug' }
      )
    return !error
  } catch {
    return false
  }
}
