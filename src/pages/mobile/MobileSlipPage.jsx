import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import {
  useSimPres, selectSelfStaff, selectSelfPresensi, selectRiwayatPresensiSaya, selectSelfLeaves,
  selectUnitById,
} from '../../store/simPresStore.jsx'
import {
  bulanKey, namaBulanDariKey, rekapBulanan, rataKeterlambatan,
  tanggalPendekISO, hariPendekISO, jamPendek, BULAN_PENDEK,
} from '../../data/presensiMobile.js'
import { daftarJamKerja } from '../../data/jamKerja.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { EmptyState, ErrorState } from '../../components/mobile/Feedback.jsx'

function daftarBulan(jumlah = 6) {
  const hasil = []
  const dasar = new Date()
  for (let i = 0; i < jumlah; i++) {
    const d = new Date(dasar.getFullYear(), dasar.getMonth() - i, 1)
    hasil.push(bulanKey(d))
  }
  return hasil
}

function statusBaris(baris) {
  if (!baris.masuk) return { label: 'Alpha', kelas: 'bg-status-danger-soft text-status-danger-text' }
  if ((baris.lateMinutes || 0) > 0) return { label: `Terlambat ${baris.lateMinutes}′`, kelas: 'bg-status-warning-soft text-status-warning-bright' }
  return { label: 'Tepat Waktu', kelas: 'bg-status-success-soft text-status-success-text' }
}

function MobileSlipPage() {
  const { state } = useSimPres()
  const navigate = useNavigate()
  const staff = selectSelfStaff(state)
  const presensi = selectSelfPresensi(state)
  const unit = staff ? selectUnitById(state, staff.unitId) : null
  const [bulan, setBulan] = useState(() => bulanKey())

  const bulanTersedia = useMemo(() => daftarBulan(), [])
  const riwayat = useMemo(() => selectRiwayatPresensiSaya(state, 200), [state])
  const izin = useMemo(() => selectSelfLeaves(state), [state])

  const rekap = useMemo(() => rekapBulanan(riwayat, bulan), [riwayat, bulan])
  const rataTelat = useMemo(() => rataKeterlambatan(riwayat, bulan), [riwayat, bulan])
  const baris = useMemo(
    () =>
      riwayat
        .filter((r) => String(r.date).startsWith(bulan))
        .slice()
        .sort((a, b) => (a.date > b.date ? 1 : -1)),
    [riwayat, bulan],
  )
  const disetujui = useMemo(() => {
    const penanda = `${BULAN_PENDEK[Number(bulan.split('-')[1]) - 1]} ${bulan.split('-')[0]}`
    return izin.filter((l) => l.status === 'Disetujui' && String(l.periode || '').includes(penanda))
  }, [izin, bulan])

  if (!staff || !presensi) {
    return (
      <div className="sp-page-container py-6">
        <ErrorState
          ikon="badge"
          judul="Data pegawai tidak ditemukan"
          detail="Slip kehadiran hanya bisa dibuat untuk akun yang terhubung ke data pegawai."
          onCoba={() => window.location.reload()}
        />
      </div>
    )
  }

  const zonaWaktu = presensi.rules.zonaWaktu
  const namaBulan = namaBulanDariKey(bulan)
  const ringkasanJamKerja = daftarJamKerja()
    .map((h) => `${h.hari} ${h.jamKerja}`)
    .join(' • ')

  return (
    <div className="sp-page pb-2">
      {/* Header Minimalis */}
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label="Kembali"
              className="sp-icon-btn w-10 h-10 rounded-full shrink-0 cursor-pointer"
            >
              <Icon name="arrow_back" className="text-[18px]" />
            </button>
            <div className="flex flex-col min-w-0">
              <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400">Dokumen Kehadiran</span>
              <h1 className="font-headline-md text-[19px] text-sp-ink dark:text-white font-bold tracking-tight truncate">Slip Kehadiran</h1>
            </div>
          </div>
          <span className="w-10 h-10 rounded-full bg-[var(--sp-min-ice)] flex items-center justify-center text-[var(--sp-min-navy)] dark:text-blue-200 shrink-0">
            <Icon name="receipt_long" className="text-[19px]" />
          </span>
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-4 pb-2">
        <div className="sp-hide-print sp-x-scroll flex gap-2 pb-1">
          {bulanTersedia.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setBulan(key)}
              aria-pressed={key === bulan}
              className={`shrink-0 px-4 py-2 rounded-full font-label-md text-[12px] transition-all cursor-pointer ${
                key === bulan
                  ? 'bg-[var(--sp-min-navy)] text-white font-semibold'
                  : 'bg-white dark:bg-card border border-[var(--sp-min-line)] text-sp-ink dark:text-slate-200'
              }`}
            >
              {BULAN_PENDEK[Number(key.split('-')[1]) - 1]} {key.split('-')[0].slice(2)}
            </button>
          ))}
        </div>

        {/* Dokumen slip */}
        <section className="sp-card p-4 sp-print-slip flex flex-col gap-4">
          <div className="sp-card-head">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-full bg-[var(--sp-min-ice)] text-[var(--sp-min-navy)] dark:text-blue-200 flex items-center justify-center shrink-0">
                <Icon name="fingerprint" className="text-[18px]" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-headline-sm text-[14.5px] text-sp-ink dark:text-white font-bold leading-[1.3] truncate">SIMPEG Kepegawaian</span>
                <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-[1.3] truncate">
                  {unit?.nama || '-'}
                </span>
              </div>
            </div>
            <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 shrink-0 font-semibold">
              {namaBulan} {bulan.split('-')[0]}
            </span>
          </div>

          <div className="sp-bento-ice flex items-center gap-3 p-3.5 rounded-[20px]">
            <StaffAvatar staff={staff} size="w-11 h-11" textClass="font-headline-sm text-headline-sm" ring="ring-2 ring-white/80" />
            <div className="flex flex-col min-w-0 flex-1">
              <span className="font-headline-sm text-[14px] text-sp-ink dark:text-white font-bold leading-[1.3] truncate">{staff.name}</span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="px-2 py-0.5 rounded-full bg-white dark:bg-card text-[var(--sp-min-navy)] dark:text-blue-200 font-label-sm text-[10.5px] leading-[1.2] font-semibold tabular-nums shrink-0">
                  NIY {staff.niy}
                </span>
                <span className="font-label-sm text-[11px] text-slate-600 dark:text-slate-300 font-medium leading-[1.3] truncate">
                  {staff.role} • {unit?.nama}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'Hadir', nilai: rekap.hadir, tone: 'text-status-success-text' },
              { label: 'Tepat', nilai: rekap.tepatWaktu, tone: 'text-sp-ink dark:text-white' },
              { label: 'Telat', nilai: rekap.terlambat, tone: 'text-status-warning-text' },
              { label: 'Izin', nilai: disetujui.length, tone: 'text-[var(--sp-min-navy)] dark:text-blue-300' },
            ].map((item) => (
              <div key={item.label} className="sp-subtle-tile flex flex-col items-center gap-0.5 px-1 py-2.5">
                <span className={`font-display-lg-mobile text-[18px] font-bold leading-[1.1] tabular-nums ${item.tone}`}>
                  {item.nilai}
                </span>
                <span className="font-label-sm text-[10.5px] text-slate-500 dark:text-slate-400 font-medium leading-[1.25] mt-0.5">{item.label}</span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 font-semibold">Rincian kehadiran harian</span>
            <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {rataTelat ? `Rata-rata telat ${rataTelat}′` : 'Tanpa keterlambatan'}
            </span>
          </div>

          {baris.length ? (
            <ul className="divide-y divide-[var(--sp-min-line)] border-t border-[var(--sp-min-line)] pt-1">
              {baris.map((h) => {
                const status = statusBaris(h)
                return (
                  <li key={`${h.date}-${h.id}`} className="flex items-center gap-2 py-2.5">
                    <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 w-8 shrink-0">
                      {hariPendekISO(h.date)}
                    </span>
                    <span className="font-body-sm-medium text-[12px] text-sp-ink dark:text-white font-semibold w-12 shrink-0 tabular-nums">
                      {tanggalPendekISO(h.date)}
                    </span>
                    <span className="font-body-sm text-[12px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {jamPendek(h.masuk) || '--:--'}
                    </span>
                    <span className="font-body-sm text-[12px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {jamPendek(h.pulang) || '--:--'}
                    </span>
                    <span className={`ml-auto px-2.5 py-0.5 rounded-full font-label-sm text-[10.5px] font-semibold shrink-0 ${status.kelas}`}>
                      {status.label}
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : (
            <EmptyState
              ikon="receipt_long"
              judul="Belum ada data kehadiran"
              detail="Slip ini akan terisi otomatis setelah ada presensi pada bulan yang dipilih."
            />
          )}

          <p className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Jam kerja global {zonaWaktu}: {ringkasanJamKerja} Slip ini dihasilkan langsung dari data presensi SIMPEG.
          </p>

          <div className="grid grid-cols-2 gap-4 text-center pt-2 border-t border-[var(--sp-min-line)]">
            <div className="flex flex-col items-center gap-1.5">
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">Mengetahui,</span>
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">Kepala Unit</span>
              <span className="h-10" />
              <span className="font-body-sm-medium text-[12px] text-sp-ink dark:text-white underline font-semibold">
                {state.adminUsers?.find((u) => u.unitId === staff.unitId)?.name || 'Kepala Unit'}
              </span>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">{unit?.nama || 'Cilegon'},</span>
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">Pegawai yang bersangkutan</span>
              <span className="h-10" />
              <span className="font-body-sm-medium text-[12px] text-sp-ink dark:text-white underline font-semibold">{staff.name}</span>
            </div>
          </div>
        </section>

        <div className="sp-hide-print flex gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="sp-btn flex-1 py-3.5 bg-[var(--sp-min-navy)] text-white font-label-md text-[13px] font-semibold rounded-full flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Icon name="print" className="text-[17px] shrink-0" />
            Cetak Slip
          </button>
          <button
            type="button"
            onClick={() => navigate('/mobile/riwayat')}
            className="sp-btn flex-1 py-3.5 bg-white dark:bg-card text-sp-ink dark:text-white font-label-md text-[13px] font-semibold rounded-full flex items-center justify-center gap-2 active:scale-[0.98] transition-all border border-[var(--sp-min-line)] cursor-pointer"
          >
            <Icon name="calendar_month" className="text-[17px] shrink-0" />
            Riwayat
          </button>
        </div>
      </div>
    </div>
  )
}

export default MobileSlipPage
