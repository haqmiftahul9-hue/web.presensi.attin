import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'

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

async function request(path, opts = {}) {
  const method = opts.method || 'GET'
  const body = opts.body ? JSON.parse(opts.body) : null

  if (isSupabaseConfigured && baseUrl()) {
    try {
      return await supabaseRequest(path, opts)
    } catch (err) {
      console.warn(`Supabase request gagal (${path}), fallback ke localStorage:`, err.message)
    }
  }

  const store = path.includes('attendance_approvals') ? APPROVALS_KEY : ATTENDANCE_KEY
  const qs = new URLSearchParams((path.match(/\?(.*)$/) || [, ''])[1])

  if (method === 'GET') {
    let data = lsRead(store)
    if (qs.has('staff_id')) data = data.filter((d) => String(d.staff_id) === stripEq(qs.get('staff_id')))
    if (qs.has('unit_id')) data = data.filter((d) => String(d.unit_id) === stripEq(qs.get('unit_id')))
    if (qs.has('status')) data = data.filter((d) => String(d.status) === stripEq(qs.get('status')))
    if (qs.has('id')) data = data.filter((d) => String(d.id) === stripEq(qs.get('id')))
    if (qs.has('order')) {
      const order = qs.get('order')
      const field = order.replace('.asc', '').replace('.desc', '')
      const desc = order.includes('.desc')
      data.sort((a, b) => {
        const av = a[field]
        const bv = b[field]
        if (av < bv) return desc ? 1 : -1
        if (av > bv) return desc ? -1 : 1
        return 0
      })
    }
    return data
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
    return request('/attendance_approvals', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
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
