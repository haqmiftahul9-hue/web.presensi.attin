import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'
import { calculateAttendanceStatus, jamKerjaRules } from '../data/jamKerja.js'

const APPROVALS_KEY = 'simpres.attendanceApprovals'
const ATTENDANCE_KEY = 'simpres.attendanceTable'

async function getAccessToken() {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase.auth.getSession()
      if (data?.session?.access_token) return data.session.access_token
    } catch {
      /* fallback kosong */
    }
  }
  return ''
}

async function buildHeaders(extra = {}) {
  const token = await getAccessToken()
  return {
    apikey: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    'Content-Type': 'application/json',
    ...extra,
  }
}

function baseUrl() {
  return import.meta.env.VITE_SUPABASE_URL || ''
}

async function jsonOrText(res) {
  const ct = res.headers.get('content-type') || ''
  if (ct.includes('application/json')) return res.json()
  return res.text().then((t) => { try { return JSON.parse(t) } catch { return t } })
}

function lsRead(store) {
  if (typeof window === 'undefined') return []
  try { return JSON.parse(window.localStorage.getItem(store) || '[]') } catch { return [] }
}
function lsWrite(store, data) {
  if (typeof window === 'undefined') return
  try { window.localStorage.setItem(store, JSON.stringify(data)) } catch { /* storage full/disabled */ }
}

function stripEq(val) {
  return String(val || '').replace(/^eq\./, '')
}

async function supabaseRequest(path, opts = {}) {
  const url = `${baseUrl()}/rest/v1${path}`
  const headersObj = await buildHeaders(opts.headers || {})
  const res = await fetch(url, { ...opts, headers: headersObj })
  if (!res.ok) {
    const err = await jsonOrText(res).catch(() => ({}))
    throw new Error((err && err.message) || `Gagal ${opts.method || 'GET'} ${path} (${res.status})`)
  }
  if (res.status === 204) return []
  return jsonOrText(res)
}

function filterLocalRows(rows, qs) {
  let data = Array.isArray(rows) ? [...rows] : []
  if (qs.has('staff_id')) data = data.filter((d) => String(d.staff_id) === stripEq(qs.get('staff_id')))
  if (qs.has('unit_id')) data = data.filter((d) => String(d.unit_id) === stripEq(qs.get('unit_id')))
  if (qs.has('status')) data = data.filter((d) => String(d.status) === stripEq(qs.get('status')))
  if (qs.has('id')) data = data.filter((d) => String(d.id) === stripEq(qs.get('id')))
  return data
}

function sortRows(rows, order) {
  if (!order) return rows
  const field = order.replace('.asc', '').replace('.desc', '')
  const desc = order.includes('.desc')
  return [...rows].sort((a, b) => {
    const av = a[field] ?? ''
    const bv = b[field] ?? ''
    if (av < bv) return desc ? 1 : -1
    if (av > bv) return desc ? -1 : 1
    return 0
  })
}

async function request(path, opts = {}) {
  const method = opts.method || 'GET'
  const body = opts.body ? JSON.parse(opts.body) : null
  const isApprovals = path.includes('attendance_approvals')
  const store = isApprovals ? APPROVALS_KEY : ATTENDANCE_KEY
  const qs = new URLSearchParams((path.match(/\?(.*)$/) || [, ''])[1])
  const idParam = qs.has('id') ? stripEq(qs.get('id')) : ''
  const isLocalId = idParam.startsWith('loc-')

  if (isSupabaseConfigured && baseUrl() && !isLocalId) {
    try {
      const remoteData = await supabaseRequest(path, opts)
      // Untuk GET attendance_approvals: gabungkan data remote dengan antrean lokal (loc-*)
      // agar pengajuan sebelum migrasi 022 dijalankan di Supabase tidak hilang dari UI.
      if (method === 'GET' && isApprovals && Array.isArray(remoteData)) {
        const localOnly = filterLocalRows(lsRead(store), qs).filter((r) => String(r.id || '').startsWith('loc-'))
        if (localOnly.length === 0) return remoteData
        const seen = new Set(remoteData.map((r) => String(r.id)))
        const merged = [...remoteData, ...localOnly.filter((r) => !seen.has(String(r.id)))]
        return sortRows(merged, qs.get('order'))
      }
      return remoteData
    } catch (err) {
      console.warn(`Supabase request gagal (${path}), fallback ke localStorage:`, err.message)
    }
  }

  if (method === 'GET') {
    const data = filterLocalRows(lsRead(store), qs)
    return sortRows(data, qs.get('order'))
  }

  if (method === 'POST') {
    const data = lsRead(store)
    const onConflict = qs.get('on_conflict')
    if (onConflict) {
      const keys = onConflict.split(',').map((k) => k.trim()).filter(Boolean)
      const canMatch = keys.length > 0 && keys.every((k) => body && body[k] != null && body[k] !== '')
      if (canMatch) {
        const existIdx = data.findIndex((d) => keys.every((k) => String(d[k]) === String(body[k])))
        if (existIdx !== -1) {
          const merged = { ...data[existIdx], ...body, updated_at: new Date().toISOString() }
          data[existIdx] = merged
          lsWrite(store, data)
          return [merged]
        }
      }
    }
    const id = body?.id || `loc-${Date.now()}-${Math.floor(Math.random() * 1000)}`
    const row = { ...body, id, created_at: body?.created_at || new Date().toISOString() }
    data.push(row)
    lsWrite(store, data)
    return [row]
  }

  if (method === 'PATCH') {
    const data = lsRead(store)
    const idVal = stripEq(qs.get('id'))
    const idx = data.findIndex((d) => String(d.id) === idVal)
    if (idx === -1) throw new Error('Data tidak ditemukan')
    const updated = { ...data[idx], ...body, updated_at: new Date().toISOString() }
    data[idx] = updated
    lsWrite(store, data)
    return [updated]
  }

  if (method === 'DELETE') {
    const data = lsRead(store)
    const idVal = stripEq(qs.get('id'))
    const statusVal = qs.has('status') ? stripEq(qs.get('status')) : null
    const next = data.filter((d) => {
      if (String(d.id) !== idVal) return true
      if (statusVal && String(d.status) !== statusVal) return true
      return false
    })
    lsWrite(store, next)
    return []
  }

  throw new Error(`Metode ${method} tidak didukung`)
}

export const attendanceApprovalService = {
  async listApprovals(params = {}) {
    const qs = new URLSearchParams()
    if (params.status) {
      const s = String(params.status)
      qs.set('status', s.startsWith('eq.') ? s : `eq.${s}`)
    }
    if (params.unit_id) {
      const u = String(params.unit_id)
      qs.set('unit_id', u.startsWith('eq.') ? u : `eq.${u}`)
    }
    if (params.order) qs.set('order', params.order)
    const query = qs.toString()
    return request(`/attendance_approvals${query ? `?${query}` : ''}`, { method: 'GET' })
  },
  async createApproval(payload) {
    if (!payload?.staff_id && !payload?.staffId) {
      throw new Error('Pegawai wajib dipilih.')
    }
    if (!payload?.unit_id && !payload?.unitId) {
      throw new Error('Unit pegawai tidak ditemukan.')
    }
    if (!payload?.tanggal) {
      throw new Error('Tanggal presensi wajib diisi.')
    }
    if (!payload?.jam_masuk && !payload?.jam_pulang) {
      throw new Error('Minimal isi jam masuk atau jam pulang.')
    }
    if (String(payload?.catatan || '').trim().length < 5) {
      throw new Error('Alasan kondisi mendesak wajib diisi minimal 5 karakter.')
    }
    const cleanPayload = {
      ...payload,
      staff_id: payload.staff_id ?? payload.staffId,
      unit_id: payload.unit_id ?? payload.unitId,
      status: payload.status || 'pending',
      method: 'Manual',
      catatan: String(payload.catatan || '').trim(),
      created_at: payload.created_at || new Date().toISOString(),
    }
    return request('/attendance_approvals', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(cleanPayload),
    })
  },
  async updateApproval(id, changes) {
    return request(`/attendance_approvals?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(changes),
    })
  },
  async deleteApproval(id) {
    return request(`/attendance_approvals?id=eq.${encodeURIComponent(id)}&status=eq.pending`, { method: 'DELETE' })
  },
  async upsertApprovedAttendance(approval, staff = null, settings = null, actor = null) {
    const tanggal = approval.tanggal
    const unitId = approval.unit_id || approval.unitId || staff?.unitId
    const staffId = approval.staff_id ?? approval.staffId ?? staff?.id
    const jamMasuk = approval.jam_masuk || null
    const jamPulang = approval.jam_pulang || null
    const rules = jamKerjaRules(new Date(tanggal), unitId, settings)
    const hasil = calculateAttendanceStatus(new Date(tanggal), jamMasuk, {
      jamPulang,
      unitId,
      settings,
      rules,
    })
    const approverLabel = actor?.role === 'Superadmin'
      ? `Superadmin (${actor?.name || 'Override'})`
      : `Kepala Sekolah (${actor?.name || 'Unit'})`
    const payload = {
      staff_id: staffId,
      unit_id: unitId,
      tanggal,
      hari: rules.hari,
      jam_kerja: rules.jamKerja,
      jam_masuk: jamMasuk,
      jam_pulang: jamPulang,
      status: hasil.status === 'Belum Presensi' ? 'Tepat Waktu' : hasil.status,
      late_minutes: hasil.lateMinutes || 0,
      method: 'Manual',
      presensi_id: `${staffId}-${tanggal}`,
      catatan: `Disetujui ${approverLabel}: ${approval.catatan || '-'}`,
      photo_bucket: null,
      updated_at: new Date().toISOString(),
    }
    const res = await this.upsertAttendance(payload)
    const historyEntry = {
      id: `approval-${approval.id}`,
      staffId,
      unitId,
      name: staff ? staff.name : (approval.staff_name || '-'),
      niy: staff ? staff.niy : (approval.staff_niy || '-'),
      role: staff ? staff.role : (approval.staff_role || '-'),
      date: tanggal,
      tanggal,
      hari: rules.hari,
      jamKerja: rules.jamKerja,
      jamMasuk: hasil.jamMasuk || jamMasuk,
      jamPulang: hasil.jamPulang || jamPulang,
      masuk: jamMasuk,
      pulang: jamPulang,
      method: 'Manual',
      lateMinutes: hasil.lateMinutes || 0,
      status: hasil.status === 'Belum Presensi' ? 'Tepat Waktu' : hasil.status,
      source: 'manual_approval',
      approvalId: approval.id,
      catatan: payload.catatan,
      createdAt: new Date().toISOString(),
    }
    return { res, historyEntry, rules, hasil }
  },
  async listAttendance(params = {}) {
    const qs = new URLSearchParams()
    if (params.unit_id) {
      const u = String(params.unit_id)
      qs.set('unit_id', u.startsWith('eq.') ? u : `eq.${u}`)
    }
    if (params.order) qs.set('order', params.order)
    const query = qs.toString()
    return request(`/attendance${query ? `?${query}` : ''}`, { method: 'GET' })
  },
  async upsertAttendance(payload) {
    return request('/attendance?on_conflict=staff_id,tanggal', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(payload),
    })
  },
  async patchAttendance(id, changes) {
    return request(`/attendance?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(changes),
    })
  },
  async deleteAttendance(id) {
    return request(`/attendance?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' })
  },
}
