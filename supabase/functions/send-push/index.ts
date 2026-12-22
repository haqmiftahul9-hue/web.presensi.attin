import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import webpush from 'npm:web-push@3.6.7'

const ALLOWED_SENDER_ROLES = new Set([
  'Superadmin',
  'Admin Unit',
  'Kepala Sekolah',
  'Petugas Presensi',
])

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method tidak diizinkan.' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || ''
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || ''
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:sekretariat@attinsumbar.sch.id'

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ ok: false, error: 'Konfigurasi Supabase server belum lengkap.' }, 500)
  }
  if (!vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse(
      { ok: false, error: 'VAPID_PUBLIC_KEY atau VAPID_PRIVATE_KEY belum diatur di Supabase Secrets.' },
      500,
    )
  }

  const authHeader = req.headers.get('Authorization') || ''
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!jwt) {
    return jsonResponse({ ok: false, error: 'Autentikasi diperlukan.' }, 401)
  }

  // Verifikasi JWT pengguna melalui Auth server (tidak percaya klaim user_metadata).
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  })
  const { data: userData, error: userErr } = await userClient.auth.getUser(jwt)
  if (userErr || !userData?.user) {
    return jsonResponse({ ok: false, error: 'Sesi pengguna tidak valid atau kedaluwarsa.' }, 401)
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey)
  const { data: caller, error: callerErr } = await adminClient
    .from('users')
    .select('id, role, unit_id, status')
    .eq('id', userData.user.id)
    .maybeSingle()

  if (callerErr || !caller || caller.status === 'Nonaktif') {
    return jsonResponse({ ok: false, error: 'Akun pengirim tidak ditemukan atau nonaktif.' }, 403)
  }
  if (!ALLOWED_SENDER_ROLES.has(String(caller.role || ''))) {
    return jsonResponse({ ok: false, error: 'Anda tidak memiliki izin mengirim push notification.' }, 403)
  }

  let body: Record<string, unknown> = {}
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return jsonResponse({ ok: false, error: 'Body JSON tidak valid.' }, 400)
  }

  const title = String(body.title || '').trim().slice(0, 120)
  const message = String(body.body || '').trim().slice(0, 500)
  if (!title || !message) {
    return jsonResponse({ ok: false, error: 'Judul dan isi notifikasi wajib diisi.' }, 400)
  }

  const target = body.target === 'user' ? 'user' : 'all'
  const targetUserId = body.userId != null ? Number(body.userId) : null
  const targetAuthUserId = typeof body.authUserId === 'string' && body.authUserId.trim() ? body.authUserId.trim() : null
  const requestedUnitId = typeof body.unitId === 'string' && body.unitId.trim() ? body.unitId.trim() : null
  const isSuperadmin = String(caller.role) === 'Superadmin'
  const scopedUnitId = isSuperadmin ? requestedUnitId : String(caller.unit_id || '')

  if (!isSuperadmin && !scopedUnitId) {
    return jsonResponse({ ok: false, error: 'Unit pengirim tidak terdaftar.' }, 403)
  }

  let query = adminClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh_key, auth_key, user_id, auth_user_id, unit_id')
    .eq('is_active', true)

  if (target === 'user') {
    if (targetAuthUserId) {
      query = query.eq('auth_user_id', targetAuthUserId)
    } else if (Number.isFinite(targetUserId)) {
      query = query.eq('user_id', targetUserId)
    } else {
      return jsonResponse({ ok: false, error: 'Target userId/authUserId wajib diisi.' }, 400)
    }
  }
  if (scopedUnitId) {
    query = query.eq('unit_id', scopedUnitId)
  }

  const { data: subs, error: subsErr } = await query
  if (subsErr) {
    return jsonResponse({ ok: false, error: `Gagal memuat daftar subscription: ${subsErr.message}` }, 500)
  }
  if (!subs || subs.length === 0) {
    return jsonResponse({ ok: true, sent: 0, failed: 0, deactivated: 0, total: 0 })
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

  const notificationPayload = JSON.stringify({
    title,
    body: message,
    tag: typeof body.tag === 'string' && body.tag.trim() ? body.tag.trim() : 'attin-smartschool-notification',
    data: {
      url: typeof body.url === 'string' && body.url.startsWith('/') ? body.url : '/',
      ...(body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : {}),
    },
  })

  let sent = 0
  let failed = 0
  const staleIds: string[] = []

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh_key,
              auth: sub.auth_key,
            },
          },
          notificationPayload,
          { TTL: 3600 },
        )
        sent += 1
      } catch (err) {
        failed += 1
        const statusCode = Number((err as { statusCode?: number })?.statusCode || 0)
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(String(sub.id))
        } else {
          console.error('[send-push] Gagal kirim ke endpoint:', statusCode, (err as Error)?.message)
        }
      }
    }),
  )

  if (staleIds.length > 0) {
    await adminClient
      .from('push_subscriptions')
      .update({ is_active: false })
      .in('id', staleIds)
  }

  return jsonResponse({
    ok: true,
    sent,
    failed,
    deactivated: staleIds.length,
    total: subs.length,
  })
})
