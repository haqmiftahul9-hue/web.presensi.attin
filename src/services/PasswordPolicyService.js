/**
 * PasswordPolicyService - Validasi dan manajemen kebijakan password
 * Membaca policy dari Supabase tabel password_policies menggunakan sesi Supabase Auth aktif.
 */
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

async function resolveBearerToken(explicitToken = '') {
  if (explicitToken) return explicitToken
  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase.auth.getSession()
      if (data?.session?.access_token) return data.session.access_token
    } catch {
      /* abaikan */
    }
  }
  return ''
}

export async function getPasswordPolicy(token = '') {
  if (!isSupabaseConfigured || !SUPABASE_URL) return null
  try {
    const authToken = await resolveBearerToken(token)
    const headers = { apikey: ANON_KEY }
    if (authToken) headers.Authorization = `Bearer ${authToken}`
    const res = await fetch(`${SUPABASE_URL}/rest/v1/password_policies?is_active=eq.true&order=created_at.desc&limit=1`, {
      headers,
    })
    if (!res.ok) return null
    const data = await res.json()
    return data && data[0] ? data[0] : null
  } catch (err) {
    console.error('Gagal memuat password policy:', err)
    return null
  }
}

export function validatePassword(password, policy) {
  const errors = []
  const p = policy || { min_length: 8 }

  if (!password) {
    errors.push('Password tidak boleh kosong')
    return { valid: false, errors, score: 0 }
  }

  if (password.length < p.min_length) {
    errors.push(`Minimal ${p.min_length} karakter`)
  }
  if (p.require_uppercase && !/[A-Z]/.test(password)) {
    errors.push('Minimal 1 huruf besar')
  }
  if (p.require_lowercase && !/[a-z]/.test(password)) {
    errors.push('Minimal 1 huruf kecil')
  }
  if (p.require_numbers && !/[0-9]/.test(password)) {
    errors.push('Minimal 1 angka')
  }
  if (p.require_symbols && !/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
    errors.push('Minimal 1 simbol (!@#$%^&*)')
  }

  let score = 0
  if (password.length >= 8) score++
  if (/[A-Z]/.test(password)) score++
  if (/[a-z]/.test(password)) score++
  if (/[0-9]/.test(password)) score++
  if (/[!@#$%^&*(),.?":{}|<>]/.test(password)) score++

  return {
    valid: errors.length === 0,
    errors,
    score: Math.min(score, 4),
  }
}

export function getPasswordStrengthLabel(score) {
  switch (score) {
    case 0: return { label: 'Sangat Lemah', color: 'text-rose-500' }
    case 1: return { label: 'Lemah', color: 'text-rose-600' }
    case 2: return { label: 'Sedang', color: 'text-amber-600' }
    case 3: return { label: 'Kuat', color: 'text-emerald-600' }
    case 4: return { label: 'Sangat Kuat', color: 'text-emerald-700' }
    default: return { label: 'Tidak diketahui', color: 'text-muted-foreground' }
  }
}

export async function checkPasswordHistory(_password, _userId, _token = '') {
  return { isReused: false }
}

export async function recordPasswordChange(userId, newPasswordHash, token = '') {
  if (!isSupabaseConfigured || !SUPABASE_URL) return false
  try {
    const authToken = await resolveBearerToken(token)
    if (!authToken) return false
    const sessionData = supabase ? (await supabase.auth.getSession())?.data?.session : null
    const authUserId = sessionData?.user?.id || null
    const res = await fetch(`${SUPABASE_URL}/rest/v1/password_change_history`, {
      method: 'POST',
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        auth_user_id: authUserId,
        user_id: Number.isFinite(Number(userId)) ? Number(userId) : null,
        password_hash: newPasswordHash,
        changed_at: new Date().toISOString(),
      }),
    })
    return res.ok
  } catch (err) {
    console.error('Gagal mencatat perubahan password:', err)
    return false
  }
}
