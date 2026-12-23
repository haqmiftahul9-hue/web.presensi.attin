import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'

/**
 * Layanan Autentikasi Server-Side (Supabase Auth) — Batch B Hardening (OWASP A01 / A07).
 *
 * Prinsip:
 * - Ketika `VITE_STRICT_SUPABASE_AUTH === 'true'`, autentikasi dan resolusi peran
 *   WAJIB berasal dari Supabase Auth (JWT) + `public.users`. Login lokal dan
 *   kepercayaan terhadap role di `localStorage` dinonaktifkan sepenuhnya.
 * - Pada mode transisi (`VITE_STRICT_SUPABASE_AUTH !== 'true'`), aplikasi mencoba
 *   Supabase Auth lebih dulu (jika dikonfigurasi) beserta lockout server, lalu hanya
 *   jatuh ke fallback lokal bila akun Supabase belum di-provisioned.
 */

function readEnvFlag(name) {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && name in import.meta.env) {
      return String(import.meta.env[name] || '')
    }
  } catch { /* abaikan */ }
  try {
    if (typeof process !== 'undefined' && process.env && name in process.env) {
      return String(process.env[name] || '')
    }
  } catch { /* abaikan */ }
  return ''
}

export function isStrictSupabaseAuthEnabled() {
  return readEnvFlag('VITE_STRICT_SUPABASE_AUTH').toLowerCase() === 'true' && isSupabaseConfigured
}

function normalizeIdentifier(identifier) {
  return String(identifier || '').trim().toLowerCase()
}

/**
 * Periksa status lockout percobaan login di server (PostgreSQL RPC).
 */
export async function checkServerLoginLockout(identifier) {
  const key = normalizeIdentifier(identifier)
  if (!isSupabaseConfigured || !supabase || !key) {
    return { available: false, locked: false, remainingSeconds: 0, failedCount: 0 }
  }
  try {
    const { data, error } = await supabase.rpc('check_login_lockout', { p_identifier: key })
    if (error || !data) {
      return { available: false, locked: false, remainingSeconds: 0, failedCount: 0 }
    }
    const row = Array.isArray(data) ? data[0] : data
    return {
      available: true,
      locked: Boolean(row?.is_locked),
      remainingSeconds: Number(row?.remaining_seconds || 0),
      failedCount: Number(row?.failed_count || 0),
    }
  } catch {
    return { available: false, locked: false, remainingSeconds: 0, failedCount: 0 }
  }
}

async function recordServerLoginAttempt(identifier, success) {
  const key = normalizeIdentifier(identifier)
  if (!isSupabaseConfigured || !supabase || !key) return null
  try {
    const { data, error } = await supabase.rpc('record_login_attempt', {
      p_identifier: key,
      p_success: Boolean(success),
    })
    if (error || !data) return null
    return Array.isArray(data) ? data[0] : data
  } catch {
    return null
  }
}

/**
 * Resolusi identifier (NIY / username / email) menjadi email login Supabase Auth.
 */
async function resolveAuthEmail(identifier) {
  const clean = normalizeIdentifier(identifier)
  if (!clean) return { email: null, status: null, rpcAvailable: false }

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('lookup_login_email', { p_identifier: clean })
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data
        if (row?.auth_email) {
          return { email: row.auth_email, status: row.account_status || 'Aktif', rpcAvailable: true }
        }
        return { email: null, status: row?.account_status || null, rpcAvailable: true }
      }
    } catch { /* RPC belum dipasang, lanjut fallback email langsung */ }
  }

  if (clean.includes('@')) {
    return { email: clean, status: null, rpcAvailable: false }
  }
  return { email: `${clean}@simpres.sch.id`, status: null, rpcAvailable: false }
}

/**
 * Ambil profil otoritatif pengguna dari `public.users` memakai JWT aktif.
 */
export async function fetchAuthorizedUserProfile(authUser) {
  if (!isSupabaseConfigured || !supabase || !authUser?.id) return null
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, username, niy, email, name, role, unit_id, staff_id, status, must_change_password, avatar_url')
      .eq('id', authUser.id)
      .maybeSingle()

    if (error || !data) {
      const meta = authUser.app_metadata || authUser.user_metadata || {}
      if (!meta.role) return null
      return {
        id: authUser.id,
        authUid: authUser.id,
        username: meta.username || authUser.email?.split('@')[0] || '',
        niy: meta.niy || '',
        email: authUser.email || '',
        name: meta.name || authUser.email || 'Pengguna',
        role: meta.role,
        unitId: meta.unit_id || null,
        staffId: meta.staff_id != null ? Number(meta.staff_id) : null,
        pegawaiId: meta.staff_id != null ? Number(meta.staff_id) : null,
        isStaffAccount: meta.role === 'Guru' || meta.role === 'Kepala Sekolah',
        status: meta.status || 'Aktif',
        mustChangePassword: Boolean(meta.must_change_password),
        avatar: meta.avatar_url || null,
        supabaseAuthenticated: true,
      }
    }

    return {
      id: data.id,
      authUid: data.id,
      username: data.username || data.niy || '',
      niy: data.niy || '',
      email: data.email || authUser.email || '',
      name: data.name || 'Pengguna',
      role: data.role,
      unitId: data.unit_id || null,
      staffId: data.staff_id != null ? Number(data.staff_id) : null,
      pegawaiId: data.staff_id != null ? Number(data.staff_id) : null,
      isStaffAccount: data.role === 'Guru' || data.role === 'Kepala Sekolah',
      status: data.status || 'Aktif',
      mustChangePassword: Boolean(data.must_change_password),
      avatar: data.avatar_url || null,
      supabaseAuthenticated: true,
    }
  } catch {
    return null
  }
}

/**
 * Login melalui Supabase Auth (server-side verification + JWT).
 * Mengembalikan `{ ok, user, session, notProvisioned, locked, remainingSeconds, error, code }`.
 */
export async function signInWithSupabase({ identifier, password }) {
  if (!isSupabaseConfigured || !supabase || typeof supabase.auth?.signInWithPassword !== 'function') {
    return { ok: false, notProvisioned: true }
  }

  const lock = await checkServerLoginLockout(identifier)
  if (lock.locked) {
    return {
      ok: false,
      locked: true,
      remainingSeconds: lock.remainingSeconds,
      code: 'AKUN_TERKUNCI',
      error: `Terlalu banyak percobaan gagal. Akun terkunci sementara (${lock.remainingSeconds} detik lagi).`,
    }
  }

  const resolved = await resolveAuthEmail(identifier)
  if (resolved.status && resolved.status !== 'Aktif') {
    return {
      ok: false,
      code: 'AKUN_NONAKTIF',
      error: 'Akun Anda berstatus nonaktif. Hubungi administrator unit atau Superadmin.',
    }
  }

  if (!resolved.email) {
    return { ok: false, notProvisioned: !resolved.rpcAvailable, code: 'AKUN_TIDAK_DITEMUKAN', error: 'Akun tidak ditemukan.' }
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: resolved.email,
      password: String(password ?? ''),
    })

    if (error || !data?.session || !data?.user) {
      const attempt = await recordServerLoginAttempt(identifier, false)
      const msg = String(error?.message || '').toLowerCase()
      const invalidCreds = msg.includes('invalid login credentials') || msg.includes('email not confirmed')
      return {
        ok: false,
        notProvisioned: invalidCreds && !resolved.rpcAvailable,
        locked: Boolean(attempt?.is_locked),
        remainingSeconds: Number(attempt?.remaining_seconds || 0),
        code: attempt?.is_locked ? 'AKUN_TERKUNCI' : 'PASSWORD_SALAH',
        error: attempt?.is_locked
          ? 'Terlalu banyak percobaan gagal. Akun terkunci di server selama 5 menit.'
          : 'Kredensial tidak valid. Periksa kembali NIY/username dan kata sandi Anda.',
      }
    }

    const profile = await fetchAuthorizedUserProfile(data.user)
    if (!profile) {
      await supabase.auth.signOut()
      return {
        ok: false,
        code: 'ROLE_TIDAK_TERSEDIA',
        error: 'Profil pengguna pada database belum terhubung. Hubungi Superadmin.',
      }
    }
    if (profile.status !== 'Aktif') {
      await supabase.auth.signOut()
      return {
        ok: false,
        code: 'AKUN_NONAKTIF',
        error: 'Akun pegawai ini telah dinonaktifkan.',
      }
    }

    await recordServerLoginAttempt(identifier, true)
    return {
      ok: true,
      user: profile,
      session: data.session,
    }
  } catch {
    return { ok: false, notProvisioned: true }
  }
}

export async function restoreSupabaseSession() {
  if (!isSupabaseConfigured || !supabase || typeof supabase.auth?.getSession !== 'function') {
    return null
  }
  try {
    const { data, error } = await supabase.auth.getSession()
    if (error || !data?.session?.user) return null
    const profile = await fetchAuthorizedUserProfile(data.session.user)
    if (!profile || profile.status !== 'Aktif') {
      await supabase.auth.signOut()
      return null
    }
    return { user: profile, session: data.session }
  } catch {
    return null
  }
}

/**
 * Ambil ulang profil otoritatif pengguna aktif dari `public.users` tanpa
 * mewajibkan login ulang — dipakai saat event Realtime/focus lintas perangkat.
 */
export async function refreshCurrentSupabaseUserProfile() {
  if (!isSupabaseConfigured || !supabase || typeof supabase.auth?.getSession !== 'function') {
    return null
  }
  try {
    const { data, error } = await supabase.auth.getSession()
    if (error || !data?.session?.user) return null
    const profile = await fetchAuthorizedUserProfile(data.session.user)
    if (!profile) return null
    if (profile.status !== 'Aktif') {
      await supabase.auth.signOut()
      return { inactive: true, user: profile }
    }
    return { inactive: false, user: profile }
  } catch {
    return null
  }
}

export async function updateSupabasePassword(newPassword) {
  if (!isSupabaseConfigured || !supabase || typeof supabase.auth?.updateUser !== 'function') {
    return { ok: false, skipped: true }
  }
  try {
    const { data: sessionData } = await supabase.auth.getSession()
    if (!sessionData?.session?.user) return { ok: false, skipped: true }

    const { error } = await supabase.auth.updateUser({ password: String(newPassword) })
    if (error) {
      return { ok: false, error: error.message || 'Gagal memperbarui kata sandi pada server.' }
    }

    await supabase
      .from('users')
      .update({ must_change_password: false })
      .eq('id', sessionData.session.user.id)

    return { ok: true }
  } catch (err) {
    return { ok: false, error: err?.message || 'Gagal memperbarui kata sandi.' }
  }
}

export async function signOutSupabase() {
  if (!isSupabaseConfigured || !supabase || typeof supabase.auth?.signOut !== 'function') return
  try {
    await supabase.auth.signOut()
  } catch { /* abaikan kesalahan jaringan saat logout */ }
}

export function subscribeSupabaseAuthState(callback) {
  if (!isSupabaseConfigured || !supabase || typeof supabase.auth?.onAuthStateChange !== 'function') {
    return () => {}
  }
  const { data } = supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_OUT') {
      callback('SIGNED_OUT', null)
      return
    }
    if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
      const profile = await fetchAuthorizedUserProfile(session.user)
      if (profile && profile.status === 'Aktif') {
        callback('SIGNED_IN', profile)
      }
    }
  })
  return () => {
    try { data?.subscription?.unsubscribe?.() } catch { /* ignore */ }
  }
}
