/**
 * Vercel Serverless Function: Otoritas Waktu Server (Anti-Fake Time)
 * Mengembalikan timestamp epoch milidetik server tanpa caching.
 * Hanya menerima GET/HEAD (OWASP A05: kurangi permukaan serangan).
 */
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  res.setHeader('X-Content-Type-Options', 'nosniff')

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    res.status(405).json({ error: 'Method Not Allowed' })
    return
  }

  const nowMs = Date.now()
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.status(200).json({
    epochMs: nowMs,
    iso: new Date(nowMs).toISOString(),
  })
}
