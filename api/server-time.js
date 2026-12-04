/**
 * Vercel Serverless Function: Otoritas Waktu Server (Anti-Fake Time)
 * Mengembalikan timestamp epoch milidetik server tanpa caching.
 */
export default function handler(req, res) {
  const nowMs = Date.now()
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  res.status(200).json({
    epochMs: nowMs,
    iso: new Date(nowMs).toISOString(),
  })
}
