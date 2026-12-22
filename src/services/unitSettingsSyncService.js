import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'

export const UNIT_SYNC_QUEUE_KEY = 'simpres.unitSyncQueue'
export const GLOBAL_SETTINGS_SYNC_PENDING_KEY = 'simpres.globalSettingsSyncPending'

function readUnitSyncQueue() {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(UNIT_SYNC_QUEUE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeUnitSyncQueue(queue = []) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    if (!queue.length) {
      window.localStorage.removeItem(UNIT_SYNC_QUEUE_KEY)
    } else {
      window.localStorage.setItem(UNIT_SYNC_QUEUE_KEY, JSON.stringify(queue))
    }
  } catch {
    /* ignore storage quota */
  }
}

export function enqueueUnitSyncOp(op, id, payload = null) {
  if (!id) return
  const key = String(id)
  const current = readUnitSyncQueue().filter((entry) => String(entry.id) !== key)
  current.push({ op, id: key, payload, at: Date.now() })
  writeUnitSyncQueue(current)
}

export function clearUnitSyncOp(id) {
  if (!id) return
  const key = String(id)
  const current = readUnitSyncQueue()
  const filtered = current.filter((entry) => String(entry.id) !== key)
  if (filtered.length !== current.length) writeUnitSyncQueue(filtered)
}

export function unitToRow(unit = {}) {
  const hasLat = unit.latitude != null && unit.latitude !== ''
  const hasLng = unit.longitude != null && unit.longitude !== ''
  const lat = hasLat ? Number(unit.latitude) : NaN
  const lng = hasLng ? Number(unit.longitude) : NaN
  const rad = Number(unit.radius ?? unit.radius_meter)
  return {
    id: String(unit.id || '').trim(),
    kode: String(unit.kode || `UNT-${String(unit.id || '').toUpperCase()}`),
    nama: String(unit.nama || unit.name || '').trim(),
    alamat: unit.alamat ?? unit.address ?? null,
    telepon: unit.telepon ?? null,
    email: unit.email ?? null,
    latitude: Number.isFinite(lat) ? lat : -6.28945,
    longitude: Number.isFinite(lng) ? lng : 106.79234,
    radius_meter: Number.isFinite(rad) && rad > 0 ? Math.round(rad) : 50,
    geofence_active: unit.geofenceActive !== undefined ? Boolean(unit.geofenceActive) : (unit.geofence_active ?? true),
    icon: unit.icon || 'school',
    logo_url: unit.logoUrl ?? unit.logo_url ?? null,
  }
}

export function rowToUnit(row = {}, existing = null) {
  const rad = Number(row.radius_meter ?? row.radius)
  const hasLat = row.latitude != null && row.latitude !== ''
  const hasLng = row.longitude != null && row.longitude !== ''
  const lat = hasLat ? Number(row.latitude) : NaN
  const lng = hasLng ? Number(row.longitude) : NaN
  return {
    ...(existing || {}),
    id: row.id,
    kode: row.kode || existing?.kode || `UNT-${String(row.id || '').toUpperCase()}`,
    nama: row.nama || existing?.nama || '',
    alamat: row.alamat ?? existing?.alamat ?? '',
    telepon: row.telepon ?? existing?.telepon ?? '',
    email: row.email ?? existing?.email ?? '',
    latitude: Number.isFinite(lat) ? lat : (existing?.latitude ?? -6.28945),
    longitude: Number.isFinite(lng) ? lng : (existing?.longitude ?? 106.79234),
    radius: Number.isFinite(rad) && rad > 0 ? rad : (existing?.radius ?? 50),
    radius_meter: Number.isFinite(rad) && rad > 0 ? rad : (existing?.radius ?? 50),
    geofenceActive: row.geofence_active !== undefined ? Boolean(row.geofence_active) : (existing?.geofenceActive ?? true),
    icon: row.icon || existing?.icon || 'school',
    logoUrl: row.logo_url ?? existing?.logoUrl ?? null,
    updatedAt: row.updated_at || existing?.updatedAt || null,
  }
}

export async function syncUnitToSupabase(unit, { queueOnError = true } = {}) {
  const row = unit?.id ? unitToRow(unit) : null
  if (!row?.id || !row.nama) return false
  if (!isSupabaseConfigured || !supabase) {
    if (queueOnError) enqueueUnitSyncOp('upsert', row.id, unit)
    return false
  }
  try {
    const { data, error } = await supabase
      .from('units')
      .upsert(row, { onConflict: 'id' })
      .select('id')
    if (error || !Array.isArray(data) || data.length === 0) {
      if (queueOnError) enqueueUnitSyncOp('upsert', row.id, unit)
      return false
    }
    clearUnitSyncOp(row.id)
    return true
  } catch {
    if (queueOnError) enqueueUnitSyncOp('upsert', row.id, unit)
    return false
  }
}

export async function syncUnitsBulkToSupabase(units = [], { queueOnError = false } = {}) {
  if (!isSupabaseConfigured || !supabase || !Array.isArray(units) || !units.length) return false
  const rows = units.filter((u) => u?.id && (u?.nama || u?.name)).map(unitToRow)
  if (!rows.length) return false
  try {
    const { data, error } = await supabase
      .from('units')
      .upsert(rows, { onConflict: 'id' })
      .select('id')
    if (error || !Array.isArray(data) || data.length === 0) {
      if (queueOnError) units.forEach((u) => u?.id && enqueueUnitSyncOp('upsert', u.id, u))
      return false
    }
    rows.forEach((r) => clearUnitSyncOp(r.id))
    return true
  } catch {
    if (queueOnError) units.forEach((u) => u?.id && enqueueUnitSyncOp('upsert', u.id, u))
    return false
  }
}

export async function deleteUnitFromSupabase(unitId, { queueOnError = true } = {}) {
  const id = String(unitId || '').trim()
  if (!id) return false
  if (!isSupabaseConfigured || !supabase) {
    if (queueOnError) enqueueUnitSyncOp('delete', id, null)
    return false
  }
  try {
    const { error } = await supabase.from('units').delete().eq('id', id)
    if (error) {
      if (queueOnError) enqueueUnitSyncOp('delete', id, null)
      return false
    }
    clearUnitSyncOp(id)
    return true
  } catch {
    if (queueOnError) enqueueUnitSyncOp('delete', id, null)
    return false
  }
}

export async function fetchUnitsFromSupabase() {
  if (!isSupabaseConfigured || !supabase) return null
  try {
    const { data, error } = await supabase
      .from('units')
      .select('*')
      .order('id', { ascending: true })
    if (error || !Array.isArray(data) || data.length === 0) return null
    return data
  } catch {
    return null
  }
}

export function settingsToRow(settings = {}) {
  return {
    id: 1,
    nama_aplikasi: settings.namaAplikasi || 'Attin Smartschool System',
    tagline: settings.tagline || 'Sistem Presensi Kepegawaian Terpadu',
    nama_yayasan: settings.namaYayasan || 'Yayasan Islam Attin Indonesia',
    alamat_yayasan: settings.alamatYayasan || '',
    no_whatsapp: settings.noWhatsapp || '',
    email_sekretariat: settings.emailSekretariat || '',
    zona_waktu: settings.zonaWaktu || 'WIB',
    logo_yayasan_url: settings.logo || null,
    logo_per_unit: settings.logoPerUnit || { tk: null, sd: null, smp: null, sma: null },
    presensi_settings: {
      ...(settings.presensi || {}),
      ...(settings.niy ? { niy: settings.niy } : {}),
      ...(settings.skYayasan ? { skYayasan: settings.skYayasan } : {}),
    },
    rekap_settings: settings.rekap || {},
    notifikasi_settings: settings.notifikasi || {},
    keamanan_settings: settings.keamanan || {},
    penandatangan: settings.penandatangan || {},
  }
}

export function rowToSettingsPatch(row = {}) {
  if (!row || typeof row !== 'object') return null
  const presensiRaw = row.presensi_settings && typeof row.presensi_settings === 'object'
    ? row.presensi_settings
    : {}
  const { niy, skYayasan, ...presensi } = presensiRaw
  const hasOwn = (key) => Object.prototype.hasOwnProperty.call(row, key)
  return {
    ...(hasOwn('nama_aplikasi') ? { namaAplikasi: row.nama_aplikasi ?? '' } : {}),
    ...(hasOwn('tagline') ? { tagline: row.tagline ?? '' } : {}),
    ...(hasOwn('nama_yayasan') ? { namaYayasan: row.nama_yayasan ?? '' } : {}),
    ...(hasOwn('alamat_yayasan') ? { alamatYayasan: row.alamat_yayasan ?? '' } : {}),
    ...(hasOwn('no_whatsapp') ? { noWhatsapp: row.no_whatsapp ?? '' } : {}),
    ...(hasOwn('email_sekretariat') ? { emailSekretariat: row.email_sekretariat ?? '' } : {}),
    ...(hasOwn('zona_waktu') && row.zona_waktu ? { zonaWaktu: row.zona_waktu } : {}),
    ...(hasOwn('logo_yayasan_url') ? { logo: row.logo_yayasan_url || '' } : {}),
    ...(hasOwn('logo_per_unit') && row.logo_per_unit && typeof row.logo_per_unit === 'object' ? { logoPerUnit: row.logo_per_unit } : {}),
    ...(Object.keys(presensi).length ? { presensi } : {}),
    ...(niy && typeof niy === 'object' ? { niy } : {}),
    ...(Object.prototype.hasOwnProperty.call(presensiRaw, 'skYayasan') ? { skYayasan: skYayasan ?? '' } : {}),
    ...(row.rekap_settings && typeof row.rekap_settings === 'object' ? { rekap: row.rekap_settings } : {}),
    ...(row.notifikasi_settings && typeof row.notifikasi_settings === 'object' ? { notifikasi: row.notifikasi_settings } : {}),
    ...(row.keamanan_settings && typeof row.keamanan_settings === 'object' ? { keamanan: row.keamanan_settings } : {}),
    ...(row.penandatangan && typeof row.penandatangan === 'object' ? { penandatangan: row.penandatangan } : {}),
    ...(row.permission_matrix && typeof row.permission_matrix === 'object' ? { permissionMatrix: row.permission_matrix } : {}),
    remoteUpdatedAt: row.updated_at || null,
  }
}

function savePendingSettings(settings) {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    if (!settings) window.localStorage.removeItem(GLOBAL_SETTINGS_SYNC_PENDING_KEY)
    else window.localStorage.setItem(GLOBAL_SETTINGS_SYNC_PENDING_KEY, JSON.stringify({ settings, at: Date.now() }))
  } catch {
    /* ignore */
  }
}

function readPendingSettings() {
  if (typeof window === 'undefined' || !window.localStorage) return null
  try {
    const raw = window.localStorage.getItem(GLOBAL_SETTINGS_SYNC_PENDING_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export async function syncGlobalSettingsToSupabase(settings, { queueOnError = true } = {}) {
  if (!settings || typeof settings !== 'object') return false
  if (!isSupabaseConfigured || !supabase) {
    if (queueOnError) savePendingSettings(settings)
    return false
  }
  try {
    const row = settingsToRow(settings)
    const { data, error } = await supabase
      .from('global_settings')
      .upsert(row, { onConflict: 'id' })
      .select('id')
    if (error || !Array.isArray(data) || data.length === 0) {
      if (queueOnError) savePendingSettings(settings)
      return false
    }
    savePendingSettings(null)
    return true
  } catch {
    if (queueOnError) savePendingSettings(settings)
    return false
  }
}

export async function fetchGlobalSettingsFromSupabase() {
  if (!isSupabaseConfigured || !supabase) return null
  try {
    const { data, error } = await supabase
      .from('global_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle()
    if (error || !data) return null
    return rowToSettingsPatch(data)
  } catch {
    return null
  }
}

export async function flushPendingUnitAndSettingsSync({ isSuperadmin = false, localUnits = [] } = {}) {
  if (!isSupabaseConfigured || !supabase) return { unitsFlushed: 0, settingsFlushed: false }
  let unitsFlushed = 0
  let settingsFlushed = false

  const queue = readUnitSyncQueue()
  for (const item of queue) {
    const ok = item.op === 'delete'
      ? await deleteUnitFromSupabase(item.id, { queueOnError: false })
      : await syncUnitToSupabase(item.payload, { queueOnError: false })
    if (ok) {
      clearUnitSyncOp(item.id)
      unitsFlushed += 1
    }
  }

  // Migrasi satu kali untuk koordinat yang sebelumnya hanya tersimpan di localStorage Superadmin
  // sebelum fitur sinkronisasi server ditambahkan (mis. saat remote masih di titik default seed Jakarta).
  if (isSuperadmin && Array.isArray(localUnits) && localUnits.length > 0 && queue.length === 0) {
    const remoteRows = await fetchUnitsFromSupabase()
    if (Array.isArray(remoteRows)) {
      const remoteMap = new Map(remoteRows.map((r) => [r.id, r]))
      const isSeedDefaultCoord = (lat, lng) =>
        Math.abs(Number(lat) - (-6.2896)) < 0.001 && Math.abs(Number(lng) - 106.7925) < 0.001

      for (const localUnit of localUnits) {
        const remote = remoteMap.get(localUnit.id)
        const localIsCustom = !isSeedDefaultCoord(localUnit.latitude, localUnit.longitude)
        const remoteIsSeed = !remote || isSeedDefaultCoord(remote.latitude, remote.longitude)
        const radiusDiffers = remote && Number(localUnit.radius) > 0 && Number(remote.radius_meter) !== Number(localUnit.radius)
        if ((localIsCustom && remoteIsSeed) || (localIsCustom && radiusDiffers)) {
          const ok = await syncUnitToSupabase(localUnit, { queueOnError: false })
          if (ok) unitsFlushed += 1
        }
      }
    }
  }

  const pendingSettings = readPendingSettings()
  if (pendingSettings?.settings) {
    settingsFlushed = await syncGlobalSettingsToSupabase(pendingSettings.settings, { queueOnError: false })
  }

  return { unitsFlushed, settingsFlushed }
}

export function subscribeUnitsAndSettingsRealtime({ onUnitsChange, onSettingsChange } = {}) {
  if (!isSupabaseConfigured || !supabase) return () => {}
  const channel = supabase
    .channel('simpres-units-settings-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'units' }, () => {
      onUnitsChange?.()
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'global_settings' }, () => {
      onSettingsChange?.()
    })
    .subscribe()

  return () => {
    try {
      supabase.removeChannel(channel)
    } catch {
      /* ignore */
    }
  }
}
