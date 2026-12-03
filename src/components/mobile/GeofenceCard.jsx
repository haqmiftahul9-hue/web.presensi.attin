import Icon from '../Icon.jsx'

const SUDUT_RADAR = (135 * Math.PI) / 180

/**
 * Kartu status geofencing presisi & anti-fake GPS — Clean Minimalism.
 */
function GeofenceCard({ geofence, namaTitik, koordinatTeks }) {
  const {
    dalamRadius, formatJarak, radius, sumber, akurasi, accuracyQuality,
    isFakeGps, fakeReason, errorGps, membaca, lokasiAktif, bebasRadius, refresh,
  } = geofence

  const aktif = bebasRadius || (lokasiAktif && dalamRadius && !isFakeGps)
  const jarak = geofence.jarak || 0
  const persen = Math.min(100, Math.round((jarak / Math.max(1, radius)) * 100))
  const warna = isFakeGps ? '#be123c' : aktif ? '#15803d' : '#be123c'

  const skala = Math.min(1, jarak / Math.max(1, radius))
  const dx = Math.cos(SUDUT_RADAR) * 44 * skala
  const dy = Math.sin(SUDUT_RADAR) * 44 * skala

  return (
    <section className="sp-card p-4 flex flex-col gap-3.5">
      {/* 1. Baris Badge Status & Indikator Sinyal */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border min-w-0 ${
            isFakeGps
              ? 'bg-status-danger-soft text-status-danger-bright border-status-danger-border font-semibold'
              : aktif
                ? 'bg-status-success-soft text-status-success-text border-status-success-border font-semibold'
                : 'bg-status-danger-soft text-status-danger-text border-status-danger-border font-semibold'
          }`}
        >
          <span className={`inline-flex rounded-full h-2 w-2 shrink-0 ${isFakeGps ? 'bg-status-danger' : aktif ? 'bg-status-success' : 'bg-status-danger'}`} />
          <span className="font-label-sm text-[11px] leading-snug">
            {isFakeGps
              ? 'Fake GPS Terdeteksi'
              : bebasRadius
                ? 'Bebas radius'
                : aktif
                  ? 'Dalam radius presensi'
                  : 'Di luar radius presensi'}
          </span>
        </div>

        <button
          type="button"
          onClick={refresh}
          title="Perbarui koordinat GPS sekarang"
          className="px-2.5 py-1.5 rounded-full bg-[var(--sp-min-muted)] font-label-sm text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1 shrink-0 transition-colors cursor-pointer active:scale-95"
        >
          <Icon
            name={membaca ? 'sync' : isFakeGps ? 'gpp_bad' : sumber === 'gps' ? 'verified_user' : 'gps_off'}
            className={`text-[13px] ${membaca ? 'animate-spin' : isFakeGps ? 'text-status-danger-text' : aktif ? 'text-status-success-text' : 'text-status-danger-text'}`}
          />
          <span>
            {isFakeGps
              ? 'Sinyal Ditolak'
              : sumber === 'gps'
                ? `GPS ±${akurasi ?? '-'}m (${accuracyQuality === 'sangat_baik' ? 'Presisi' : accuracyQuality === 'baik' ? 'Bagus' : 'Sedang'})`
                : 'GPS Nonaktif'}
          </span>
        </button>
      </div>

      {/* 2. Radar Visual Minimalis & Jarak */}
      <div className="flex items-center gap-3.5">
        <svg viewBox="0 0 100 100" className="w-[84px] h-[84px] shrink-0" role="img" aria-label="Radar lokasi">
          <circle cx="50" cy="50" r="46" fill="var(--sp-min-ice)" />
          <circle cx="50" cy="50" r="28" fill="none" stroke={warna} strokeOpacity="0.16" strokeWidth="1" />
          <circle cx="50" cy="50" r="44" fill="none" stroke={warna} strokeOpacity="0.35" strokeWidth="1.2" strokeDasharray="3 3" />
          <line x1="50" y1="50" x2={50 + dx} y2={50 + dy} stroke={warna} strokeOpacity="0.5" strokeWidth="1" strokeDasharray="2 2" />
          <circle cx="50" cy="50" r="3.5" fill={warna} />
          <circle cx={50 + dx} cy={50 + dy} r="4.5" fill="#ffffff" stroke={warna} strokeWidth="2.2" />
        </svg>

        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <p className="font-display-lg-mobile text-[24px] leading-[1.1] font-bold text-sp-ink dark:text-white tabular-nums">
            {formatJarak !== '-' ? formatJarak : 'Belum terbaca'}
            <span className="font-body-sm text-[12px] font-normal text-slate-500 dark:text-slate-400 ml-1.5">dari titik</span>
          </p>
          <div className="h-1.5 w-full rounded-full bg-[var(--sp-min-muted)] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${isFakeGps ? 'bg-status-danger' : aktif ? 'bg-status-success' : 'bg-status-danger'}`}
              style={{ width: `${persen}%` }}
            />
          </div>
          <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <Icon name="location_on" className="text-[14px] text-[var(--sp-min-navy)] dark:text-blue-300 shrink-0" />
            <span className="font-body-sm text-[12px] text-sp-ink dark:text-slate-200 font-medium leading-[1.35] truncate">{namaTitik}</span>
          </div>
        </div>
      </div>

      {/* 3. Batas radius + koordinat */}
      <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--sp-min-line)]">
        <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">
          Batas radius: <span className="font-semibold text-sp-ink dark:text-slate-200 tabular-nums">{radius} m</span>
        </span>
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums" title={koordinatTeks}>
          {koordinatTeks}
        </span>
      </div>

      {/* 4. Peringatan Keamanan Fake GPS */}
      {isFakeGps && (
        <div className="p-3 rounded-2xl bg-status-danger-soft border border-status-danger-border text-status-danger-bright flex items-start gap-2 text-xs leading-snug">
          <Icon name="shield" className="text-[16px] shrink-0 mt-0.5" />
          <div className="flex flex-col min-w-0">
            <span className="font-bold">Keamanan Lokasi Aktif</span>
            <span>{fakeReason || 'Aplikasi pemalsu lokasi terdeteksi. Matikan Fake GPS untuk melakukan presensi.'}</span>
          </div>
        </div>
      )}

      {/* 5. Informasi GPS Mati / Error */}
      {errorGps && !isFakeGps && (
        <p className="font-label-sm text-[11.5px] text-status-warning-text flex items-start gap-2 leading-snug">
          <Icon name="gps_off" className="text-[14px] shrink-0 mt-0.5" />
          <span>{errorGps}. Pastikan GPS dan izin lokasi browser aktif.</span>
        </p>
      )}
    </section>
  )
}

export default GeofenceCard
