import { useCallback, useEffect, useRef, useState } from 'react'
import {
  extractZonedParts,
  getTrustedNowMs,
  inspectTimeSecurity,
  isServerTimeSynced,
  STALE_SYNC_THRESHOLD_MS,
  syncServerTime,
  verifyServerTimeStrict,
} from '../services/antiFakeTimeService.js'

/**
 * Hook waktu otoritatif server untuk halaman mobile (Beranda & Presensi).
 *
 * - Menampilkan detik berjalan berdasarkan jam server yang di-anchor ke
 *   timer hardware monotonik (`performance.now`), bukan `new Date()` HP.
 * - Otomatis sinkron ulang saat tab/aplikasi kembali aktif (`visibilitychange`/`focus`),
 *   saat jaringan kembali online, dan setiap 60 detik.
 * - Mengembalikan status keamanan waktu (`isTampered`, `isOffline`, `tamperReason`)
 *   untuk memblokir presensi bila jam atau zona waktu HP dimanipulasi.
 */
export function useTrustedClock({ zonaWaktu = 'WIB', autoSync = true } = {}) {
  const initialSynced = isServerTimeSynced()
  const initialMs = getTrustedNowMs() ?? Date.now()

  const [nowMs, setNowMs] = useState(initialMs)
  const [isSynced, setIsSynced] = useState(initialSynced)
  const [isSyncing, setIsSyncing] = useState(false)
  const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine === false : false))
  const [security, setSecurity] = useState(() =>
    initialSynced
      ? inspectTimeSecurity({ zonaWaktu })
      : { ok: true, isTampered: false, isSynced: false, code: 'INITIALIZING', reason: null, skewSeconds: null },
  )
  const [lastSyncSource, setLastSyncSource] = useState(null)

  const mountedRef = useRef(true)

  const refreshSecurity = useCallback(() => {
    const trusted = getTrustedNowMs()
    if (trusted == null) return null
    const sec = inspectTimeSecurity({ zonaWaktu, trustedNowMs: trusted })
    if (mountedRef.current) {
      setNowMs(trusted)
      setSecurity(sec)
    }
    return sec
  }, [zonaWaktu])

  const syncNow = useCallback(async ({ force = true } = {}) => {
    if (!mountedRef.current) return null
    setIsSyncing(true)
    try {
      const res = await syncServerTime({ force, zonaWaktu })
      if (!mountedRef.current) return res
      if (res.ok) {
        setIsSynced(true)
        setIsOffline(false)
        setLastSyncSource(res.source)
        setNowMs(res.serverEpochMs)
        const sec = inspectTimeSecurity({ zonaWaktu, trustedNowMs: res.serverEpochMs })
        setSecurity(sec)
        return { ...res, security: sec }
      }
      setIsOffline(true)
      setIsSynced(false)
      setSecurity({
        ok: false,
        isTampered: false,
        isSynced: false,
        code: res.code || 'OFFLINE',
        reason: res.error || 'Gagal menyinkronkan waktu dengan server.',
        skewSeconds: null,
      })
      return res
    } finally {
      if (mountedRef.current) setIsSyncing(false)
    }
  }, [zonaWaktu])

  const verifyNow = useCallback(async (extra = {}) => {
    setIsSyncing(true)
    try {
      const res = await verifyServerTimeStrict({ zonaWaktu, ...extra })
      if (!mountedRef.current) return res
      if (res.isOffline) {
        setIsOffline(true)
        setIsSynced(false)
        setSecurity({
          ok: false,
          isTampered: false,
          isSynced: false,
          code: res.code,
          reason: res.reason,
          skewSeconds: null,
        })
      } else {
        setIsOffline(false)
        setIsSynced(true)
        setLastSyncSource(res.source || null)
        if (res.serverNowMs != null) setNowMs(res.serverNowMs)
        setSecurity(res)
      }
      return res
    } finally {
      if (mountedRef.current) setIsSyncing(false)
    }
  }, [zonaWaktu])

  useEffect(() => {
    mountedRef.current = true
    if (!autoSync) return () => { mountedRef.current = false }

    syncNow({ force: true })

    const tickId = setInterval(() => {
      if (!mountedRef.current) return
      const trusted = getTrustedNowMs()
      if (trusted != null) {
        setNowMs(trusted)
        setSecurity(inspectTimeSecurity({ zonaWaktu, trustedNowMs: trusted }))
      } else {
        setNowMs(Date.now())
      }
    }, 1000)

    const resyncId = setInterval(() => {
      syncNow({ force: true })
    }, STALE_SYNC_THRESHOLD_MS)

    const handleResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      syncNow({ force: true })
    }
    const handleOnline = () => {
      setIsOffline(false)
      syncNow({ force: true })
    }
    const handleOffline = () => {
      setIsOffline(true)
      setIsSynced(false)
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleResume)
      window.addEventListener('online', handleOnline)
      window.addEventListener('offline', handleOffline)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleResume)
    }

    return () => {
      mountedRef.current = false
      clearInterval(tickId)
      clearInterval(resyncId)
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleResume)
        window.removeEventListener('online', handleOnline)
        window.removeEventListener('offline', handleOffline)
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleResume)
      }
    }
  }, [autoSync, syncNow, zonaWaktu])

  const zoned = extractZonedParts(nowMs, zonaWaktu)

  return {
    nowMs,
    now: new Date(nowMs),
    zoned,
    isSynced,
    isSyncing,
    isOffline,
    isTampered: Boolean(security?.isTampered),
    tamperReason: security?.reason || null,
    tamperCode: security?.code || null,
    skewSeconds: security?.skewSeconds ?? null,
    lastSyncSource,
    syncNow,
    verifyNow,
    refreshSecurity,
  }
}
