/**
 * PushNotificationService - Manajemen push notification untuk PWA
 * Menggunakan Web Push API dengan VAPID keys, sesi Supabase Auth aktif,
 * dan Edge Function `send-push`.
 */
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'

const env = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : {}
const SUPABASE_URL = env.VITE_SUPABASE_URL || ''
const ANON_KEY = env.VITE_SUPABASE_ANON_KEY || ''
const VAPID_PUBLIC_KEY = env.VITE_VAPID_PUBLIC_KEY || ''

async function resolveSession(explicitToken = '') {
  let token = explicitToken || ''
  let authUserId = null
  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase.auth.getSession()
      if (!token && data?.session?.access_token) token = data.session.access_token
      authUserId = data?.session?.user?.id || null
    } catch {
      /* abaikan */
    }
  }
  return { token, authUserId }
}

export class PushNotificationService {
  constructor() {
    this.registration = null
    this.subscription = null
  }

  isConfigured() {
    return Boolean(VAPID_PUBLIC_KEY && SUPABASE_URL && isSupabaseConfigured)
  }

  async init() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false
    if (typeof window === 'undefined' || !('PushManager' in window)) return false
    try {
      this.registration = await navigator.serviceWorker.register('/sw.js')
      return true
    } catch (err) {
      console.error('Gagal mendaftarkan Service Worker:', err)
      return false
    }
  }

  async subscribe(userId, explicitToken = '', { unitId = null } = {}) {
    if (!VAPID_PUBLIC_KEY) {
      console.warn('Web Push belum dikonfigurasi: VITE_VAPID_PUBLIC_KEY belum diisi.')
      return null
    }
    if (!this.registration) {
      const ok = await this.init()
      if (!ok) return null
    }

    try {
      this.subscription = await this.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: this.urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      })

      const subscriptionJson = this.subscription.toJSON()
      const { token: authToken, authUserId } = await resolveSession(explicitToken)
      if (!authToken || !SUPABASE_URL) return this.subscription

      const numericUserId = Number.isFinite(Number(userId)) ? Number(userId) : null
      const res = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?on_conflict=endpoint`, {
        method: 'POST',
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify({
          user_id: numericUserId,
          auth_user_id: authUserId,
          unit_id: unitId || null,
          endpoint: subscriptionJson.endpoint,
          p256dh_key: subscriptionJson.keys?.p256dh || '',
          auth_key: subscriptionJson.keys?.auth || '',
          device_info: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          is_active: true,
        }),
      })

      if (!res.ok) {
        const errBody = await res.text().catch(() => '')
        throw new Error(`Gagal menyimpan subscription (${res.status}): ${errBody}`)
      }
      return this.subscription
    } catch (err) {
      console.error('Gagal subscribe push notification:', err)
      return null
    }
  }

  async unsubscribe(explicitToken = '') {
    let endpoint = ''
    if (this.registration && !this.subscription) {
      this.subscription = await this.registration.pushManager.getSubscription().catch(() => null)
    }
    if (this.subscription) {
      endpoint = this.subscription.endpoint || ''
      await this.subscription.unsubscribe()
      this.subscription = null
    }
    if (!isSupabaseConfigured || !SUPABASE_URL) return true
    try {
      const { token: authToken } = await resolveSession(explicitToken)
      if (!authToken) return false
      const filter = endpoint
        ? `endpoint=eq.${encodeURIComponent(endpoint)}`
        : 'is_active=eq.true'
      const res = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?${filter}`, {
        method: 'PATCH',
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ is_active: false }),
      })
      return res.ok
    } catch (err) {
      console.error('Gagal unsubscribe:', err)
      return false
    }
  }

  urlBase64ToUint8Array(base64String) {
    if (!base64String) {
      throw new Error('VITE_VAPID_PUBLIC_KEY belum dikonfigurasi.')
    }
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
    const rawData = typeof window !== 'undefined' && typeof window.atob === 'function'
      ? window.atob(base64)
      : globalThis.atob(base64)
    const outputArray = new Uint8Array(rawData.length)
    for (let i = 0; i < rawData.length; i++) {
      outputArray[i] = rawData.charCodeAt(i)
    }
    return outputArray
  }

  async isSubscribed() {
    if (!this.registration) return false
    const subscription = await this.registration.pushManager.getSubscription()
    return Boolean(subscription)
  }
}

export const pushService = new PushNotificationService()

export async function sendPushNotification(payload = {}, explicitToken = '') {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, sent: 0, failed: 0, deactivated: 0, total: 0, error: 'Supabase belum dikonfigurasi.' }
  }
  const { token } = await resolveSession(explicitToken)
  if (!token) {
    return { ok: false, sent: 0, failed: 0, deactivated: 0, total: 0, error: 'Sesi Supabase Auth belum aktif.' }
  }
  try {
    const { data, error } = await supabase.functions.invoke('send-push', {
      body: payload,
      headers: { Authorization: `Bearer ${token}` },
    })
    if (error) {
      console.warn('[PushNotificationService] Edge Function send-push gagal:', error.message)
      return { ok: false, sent: 0, failed: 0, deactivated: 0, total: 0, error: error.message }
    }
    if (!data?.ok) {
      return {
        ok: false,
        sent: Number(data?.sent || 0),
        failed: Number(data?.failed || 0),
        deactivated: Number(data?.deactivated || 0),
        total: Number(data?.total || 0),
        error: data?.error || 'Pengiriman push gagal.',
      }
    }
    return {
      ok: true,
      sent: Number(data.sent || 0),
      failed: Number(data.failed || 0),
      deactivated: Number(data.deactivated || 0),
      total: Number(data.total || 0),
      error: null,
    }
  } catch (err) {
    const msg = err?.message || 'Gagal menghubungi Edge Function send-push.'
    console.warn('[PushNotificationService] Exception send-push:', msg)
    return { ok: false, sent: 0, failed: 0, deactivated: 0, total: 0, error: msg }
  }
}

export async function sendNotificationToAll(title, body, token = '', options = {}) {
  const res = await sendPushNotification(
    { target: 'all', title, body, ...options },
    token,
  )
  return res.ok
}

export async function sendNotificationToUser(userId, title, body, token = '', options = {}) {
  const res = await sendPushNotification(
    { target: 'user', userId, title, body, ...options },
    token,
  )
  return res.ok
}
