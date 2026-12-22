/**
 * PushNotificationService - Manajemen push notification untuk PWA
 * Menggunakan Web Push API dengan VAPID keys & sesi Supabase Auth aktif.
 */
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || ''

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

  async subscribe(userId, explicitToken = '') {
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
      const authToken = await resolveBearerToken(explicitToken)
      if (!authToken || !SUPABASE_URL) return this.subscription

      const res = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions`, {
        method: 'POST',
        headers: {
          apikey: ANON_KEY,
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          user_id: userId,
          endpoint: subscriptionJson.endpoint,
          p256dh_key: subscriptionJson.keys?.p256dh || '',
          auth_key: subscriptionJson.keys?.auth || '',
          device_info: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        }),
      })

      if (!res.ok) throw new Error('Gagal menyimpan subscription')
      return this.subscription
    } catch (err) {
      console.error('Gagal subscribe push notification:', err)
      return null
    }
  }

  async unsubscribe(explicitToken = '') {
    if (this.subscription) {
      await this.subscription.unsubscribe()
      this.subscription = null
    }
    if (!isSupabaseConfigured || !SUPABASE_URL) return true
    try {
      const authToken = await resolveBearerToken(explicitToken)
      if (!authToken) return false
      const res = await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?is_active=eq.true`, {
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
    const rawData = window.atob(base64)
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

export async function sendNotificationToAll(_title, _body, _token = '') {
  console.warn('[PushNotificationService] RPC/Edge Function pengiriman push belum tersedia di backend.')
  return false
}

export async function sendNotificationToUser(_userId, _title, _body, _token = '') {
  console.warn('[PushNotificationService] RPC/Edge Function pengiriman push belum tersedia di backend.')
  return false
}
