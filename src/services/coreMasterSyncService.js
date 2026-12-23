import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'
import { extractAvatarStoragePath } from './photoStorageService.js'

/**
 * Sinkronisasi data master inti (Pegawai `staff`, Hari Libur `holidays`,
 * Log Aktivitas `activity_logs`, & Matriks Izin `global_settings.permission_matrix`)
 * antara store lokal dan Supabase dengan antrean retry offline.
 */

export const CORE_SYNC_QUEUE_KEY = 'simpres.coreMasterSyncQueue'

const ALLOWED_EMP_STATUS = new Set([
  'Guru Magang',
  'Guru Kontrak',
  'Guru Tetap Yayasan',
  'Pegawai Magang',
  'Pegawai Kontrak',
  'Pegawai Tetap Yayasan',
])

function readQueue() {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(CORE_SYNC_QUEUE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeQueue(queue) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    if (!queue.length) window.localStorage.removeItem(CORE_SYNC_QUEUE_KEY)
    else window.localStorage.setItem(CORE_SYNC_QUEUE_KEY, JSON.stringify(queue))
  } catch {
    /* ignore */
  }
}

function enqueue(entity, op, key, payload = null) {
  const idKey = `${entity}:${op}:${key}`
  const next = readQueue().filter((x) => `${x.entity}:${x.op}:${x.key}` !== idKey)
  next.push({ entity, op, key: String(key), payload, at: Date.now() })
  writeQueue(next)
}

function clearOp(entity, key) {
  const next = readQueue().filter((x) => !(x.entity === entity && String(x.key) === String(key)))
  writeQueue(next)
}

export function hasPendingStaffSync(niy) {
  const target = String(niy || '').trim().toLowerCase()
  if (!target) return false
  return readQueue().some(
    (x) => x.entity === 'staff' && x.op === 'upsert' && String(x.key || '').trim().toLowerCase() === target,
  )
}

export function staffToRow(staff = {}) {
  const empStatus = ALLOWED_EMP_STATUS.has(staff.statusPegawai)
    ? staff.statusPegawai
    : 'Guru Tetap Yayasan'
  const rawFoto = staff.foto || staff.foto_url || ''
  const isLocalBase64 = typeof rawFoto === 'string' && rawFoto.startsWith('data:')
  const fotoPath = staff.fotoPath || staff.foto_path || extractAvatarStoragePath(rawFoto) || null
  return {
    niy: String(staff.niy || '').trim(),
    name: String(staff.name || '').trim(),
    role: String(staff.role || 'Guru').trim(),
    jabatan_asli: staff.jabatanAsli || null,
    unit_id: staff.unitId || staff.unit_id || null,
    status: staff.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
    status_pegawai: empStatus,
    pendidikan_asal: staff.pendidikanAsal || null,
    pend_terakhir: staff.pendTerakhir || null,
    jurusan: staff.jurusan || null,
    gelar: staff.gelar || null,
    tempat_lahir: staff.tempatLahir || null,
    tanggal_lahir: staff.tanggalLahir && /^\d{4}-\d{2}-\d{2}$/.test(staff.tanggalLahir) ? staff.tanggalLahir : null,
    jenis_kelamin: staff.jenisKelamin === 'Perempuan' || staff.jenisKelamin === 'Laki-laki' ? staff.jenisKelamin : null,
    alamat: staff.alamat || null,
    kontak: staff.kontak || null,
    email: staff.email || null,
    tanggal_masuk: staff.tanggalMasuk && /^\d{4}-\d{2}-\d{2}$/.test(staff.tanggalMasuk) ? staff.tanggalMasuk : null,
    foto_url: rawFoto && !isLocalBase64 ? rawFoto : (rawFoto === '' ? null : undefined),
    foto_path: rawFoto === '' ? null : fotoPath,
  }
}

export function rowToStaffPatch(row = {}) {
  if (!row || typeof row !== 'object') return null
  return {
    ...(row.id != null ? { remoteId: row.id } : {}),
    ...(row.niy ? { niy: row.niy } : {}),
    ...(row.name ? { name: row.name } : {}),
    ...(row.role ? { role: row.role } : {}),
    ...(row.jabatan_asli ? { jabatanAsli: row.jabatan_asli } : {}),
    ...(row.unit_id ? { unitId: row.unit_id } : {}),
    ...(row.status ? { status: row.status } : {}),
    ...(row.status_pegawai ? { statusPegawai: row.status_pegawai } : {}),
    pendidikanAsal: row.pendidikan_asal ?? '',
    pendTerakhir: row.pend_terakhir ?? '',
    jurusan: row.jurusan ?? '',
    gelar: row.gelar ?? '',
    tempatLahir: row.tempat_lahir ?? '',
    tanggalLahir: row.tanggal_lahir ?? '',
    jenisKelamin: row.jenis_kelamin ?? '',
    alamat: row.alamat ?? '',
    kontak: row.kontak ?? '',
    email: row.email ?? '',
    tanggalMasuk: row.tanggal_masuk ?? '',
    foto: row.foto_url || '',
    fotoPath: row.foto_path || extractAvatarStoragePath(row.foto_url) || '',
  }
}

export async function syncStaffToSupabase(staff, { queueOnError = true } = {}) {
  if (!isSupabaseConfigured || !supabase || !staff?.niy) return false
  const raw = staffToRow(staff)
  const cleanRow = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined))
  try {
    const { error } = await supabase
      .from('staff')
      .upsert(cleanRow, { onConflict: 'niy' })
    if (error) {
      // Fallback bila kolom foto_path atau jabatan_asli belum dimigrasi pada database lama
      if (/foto_path|jabatan_asli/i.test(error.message || '')) {
        const cleaned = { ...cleanRow }
        if (/foto_path/i.test(error.message || '')) delete cleaned.foto_path
        if (/jabatan_asli/i.test(error.message || '')) delete cleaned.jabatan_asli
        const retry = await supabase.from('staff').upsert(cleaned, { onConflict: 'niy' })
        if (!retry.error) {
          clearOp('staff', staff.niy)
          return true
        }
      }
      console.warn('[coreMasterSync] Gagal sync staff:', error.message)
      if (queueOnError) enqueue('staff', 'upsert', staff.niy, staff)
      return false
    }
    clearOp('staff', staff.niy)
    return true
  } catch (err) {
    console.warn('[coreMasterSync] Exception sync staff:', err?.message || err)
    if (queueOnError) enqueue('staff', 'upsert', staff.niy, staff)
    return false
  }
}

export async function deleteStaffFromSupabase(niy, { queueOnError = true } = {}) {
  if (!isSupabaseConfigured || !supabase || !niy) return false
  try {
    const { error } = await supabase.from('staff').delete().eq('niy', String(niy).trim())
    if (error) {
      console.warn('[coreMasterSync] Gagal hapus staff:', error.message)
      if (queueOnError) enqueue('staff', 'delete', niy, null)
      return false
    }
    clearOp('staff', niy)
    return true
  } catch (err) {
    console.warn('[coreMasterSync] Exception hapus staff:', err?.message || err)
    if (queueOnError) enqueue('staff', 'delete', niy, null)
    return false
  }
}

export async function fetchStaffFromSupabase() {
  if (!isSupabaseConfigured || !supabase) return null
  try {
    const { data, error } = await supabase.from('staff').select('*').order('id', { ascending: true })
    if (error || !Array.isArray(data)) return null
    return data.map(rowToStaffPatch).filter(Boolean)
  } catch {
    return null
  }
}

export async function syncHolidayToSupabase(holiday, { queueOnError = true } = {}) {
  const dateStr = String(holiday?.date || holiday?.holiday_date || '').slice(0, 10)
  if (!isSupabaseConfigured || !supabase || !dateStr) return false
  try {
    const { error } = await supabase.from('holidays').upsert({
      holiday_date: dateStr,
      name: String(holiday.name || 'Hari Libur').trim(),
      description: holiday.description || null,
      is_national: holiday.isNational !== false,
    }, { onConflict: 'holiday_date' })
    if (error) {
      console.warn('[coreMasterSync] Gagal sync holiday:', error.message)
      if (queueOnError) enqueue('holidays', 'upsert', dateStr, holiday)
      return false
    }
    clearOp('holidays', dateStr)
    return true
  } catch (err) {
    if (queueOnError) enqueue('holidays', 'upsert', dateStr, holiday)
    return false
  }
}

export async function deleteHolidayFromSupabase(dateStr, { queueOnError = true } = {}) {
  const cleanDate = String(dateStr || '').slice(0, 10)
  if (!isSupabaseConfigured || !supabase || !cleanDate) return false
  try {
    const { error } = await supabase.from('holidays').delete().eq('holiday_date', cleanDate)
    if (error) {
      if (queueOnError) enqueue('holidays', 'delete', cleanDate, null)
      return false
    }
    clearOp('holidays', cleanDate)
    return true
  } catch {
    if (queueOnError) enqueue('holidays', 'delete', cleanDate, null)
    return false
  }
}

export async function fetchHolidaysFromSupabase() {
  if (!isSupabaseConfigured || !supabase) return null
  try {
    const { data, error } = await supabase.from('holidays').select('*').order('holiday_date', { ascending: true })
    if (error || !Array.isArray(data)) return null
    return data.map((r) => ({
      id: r.id,
      date: String(r.holiday_date || '').slice(0, 10),
      name: r.name || 'Hari Libur',
      description: r.description || '',
      isNational: r.is_national !== false,
    }))
  } catch {
    return null
  }
}

export async function syncActivityLogToSupabase(entry) {
  if (!isSupabaseConfigured || !supabase || !entry) return false
  try {
    const { data: sess } = await supabase.auth.getSession()
    if (!sess?.session?.access_token) return false
    const { error } = await supabase.from('activity_logs').insert({
      actor: String(entry.actor || 'Sistem'),
      role: String(entry.role || 'Sistem'),
      action: String(entry.actionType || entry.action || 'Aktivitas'),
      target: String(entry.target || '-'),
      desc_text: String(entry.desc || ''),
      unit_id: entry.unit && entry.unit !== 'all' ? entry.unit : null,
    })
    if (error) {
      console.warn('[coreMasterSync] Gagal insert activity_log:', error.message)
      return false
    }
    return true
  } catch {
    return false
  }
}

export async function syncPermissionMatrixToSupabase(permissionMatrix) {
  if (!isSupabaseConfigured || !supabase || !permissionMatrix) return false
  try {
    const { error } = await supabase
      .from('global_settings')
      .update({ permission_matrix: permissionMatrix })
      .eq('id', 1)
    if (error) {
      console.warn('[coreMasterSync] Gagal sync permission_matrix:', error.message)
      return false
    }
    return true
  } catch {
    return false
  }
}

export async function flushPendingCoreSyncQueue() {
  if (!isSupabaseConfigured || !supabase) return { flushed: 0, remaining: readQueue().length }
  const queue = readQueue()
  if (!queue.length) return { flushed: 0, remaining: 0 }
  let flushed = 0
  for (const op of queue) {
    let ok = false
    if (op.entity === 'staff' && op.op === 'upsert') ok = await syncStaffToSupabase(op.payload, { queueOnError: false })
    if (op.entity === 'staff' && op.op === 'delete') ok = await deleteStaffFromSupabase(op.key, { queueOnError: false })
    if (op.entity === 'holidays' && op.op === 'upsert') ok = await syncHolidayToSupabase(op.payload, { queueOnError: false })
    if (op.entity === 'holidays' && op.op === 'delete') ok = await deleteHolidayFromSupabase(op.key, { queueOnError: false })
    if (ok) flushed += 1
  }
  return { flushed, remaining: readQueue().length }
}

/**
 * Langganan Realtime lintas perangkat untuk perubahan data/role pegawai (`public.staff`)
 * dan profil akses akun yang sedang login (`public.users`).
 */
export function subscribeStaffAndUsersRealtime({ authUserId = null, onStaffChange, onCurrentUserChange } = {}) {
  if (!isSupabaseConfigured || !supabase || typeof supabase.channel !== 'function') return () => {}
  const channelName = authUserId
    ? `simpres-staff-user-sync-${authUserId}`
    : 'simpres-staff-sync'
  let channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'staff' }, () => {
      onStaffChange?.()
    })
  if (authUserId) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'users', filter: `id=eq.${authUserId}` },
      () => {
        onCurrentUserChange?.()
      },
    )
  }
  channel.subscribe()
  return () => {
    try {
      supabase.removeChannel(channel)
    } catch {
      /* ignore */
    }
  }
}
