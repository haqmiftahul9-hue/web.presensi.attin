import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from '@/components/ui/toast'
import Icon from '../../components/Icon.jsx'
import {
  useSimPres, selectSelfStaff, selectSelfPresensi, selectRiwayatPresensiSaya, selectSelfLeaves,
  selectUnitById,
} from '../../store/simPresStore.jsx'
import {
  bulanKey, namaBulanDariKey, rekapBulanan, rataKeterlambatan,
  tanggalPendekISO, hariPendekISO, jamPendek, rentangPengajuan,
} from '../../data/presensiMobile.js'
import { daftarJamKerja } from '../../data/jamKerja.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { EmptyState, ErrorState } from '../../components/mobile/Feedback.jsx'
import { SwissFilterChip } from '../../components/mobile/KonstaBentoPrimitives.jsx'
import SlipPdfPreviewDialog from '../../components/mobile/SlipPdfPreviewDialog.jsx'
import {
  buildSlipKehadiranPreviewHtml,
  downloadSlipKehadiranPDF,
  getSlipKehadiranFileName,
  preloadSlipLogoDataUrl,
  resolveSlipSignatories,
} from '../../utils/generateSlipKehadiranPDF.js'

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
  const [previewOpen, setPreviewOpen] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [logoDataUrl, setLogoDataUrl] = useState(null)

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
    const [thn, bln] = String(bulan || '').split('-').map(Number)
    const lastDay = thn && bln ? new Date(thn, bln, 0).getDate() : 31
    const startIso = `${bulan}-01`
    const endIso = `${bulan}-${String(lastDay).padStart(2, '0')}`
    return izin.filter((l) => {
      if (l.status !== 'Disetujui') return false
      const r = rentangPengajuan(l)
      if (!r?.mulai) return false
      return (r.selesai || r.mulai) >= startIso && r.mulai <= endIso
    })
  }, [izin, bulan])

  const zonaWaktu = presensi?.rules?.zonaWaktu || 'WIB'
  const namaBulan = namaBulanDariKey(bulan)
  const ringkasanJamKerja = useMemo(
    () => daftarJamKerja().map((h) => `${h.hari} ${h.jamKerja}`).join(' • '),
    [],
  )

  useEffect(() => {
    let active = true
    const unitKey = String(staff?.unitId || '').toLowerCase()
    const logoSrc = state.settings?.logoPerUnit?.[unitKey] || state.settings?.logo || '/icons/logo-simpeg.png'
    preloadSlipLogoDataUrl(logoSrc).then((dataUrl) => {
      if (active && dataUrl) setLogoDataUrl(dataUrl)
    })
    return () => {
      active = false
    }
  }, [staff?.unitId, state.settings?.logo, state.settings?.logoPerUnit])

  const signatories = useMemo(
    () =>
      resolveSlipSignatories({
        staff: staff || {},
        unit,
        settings: state.settings || {},
        adminUsers: state.adminUsers || [],
      }),
    [staff, unit, state.settings, state.adminUsers],
  )

  const kotaCetak = state.settings?.kotaCetak || state.settings?.kota || 'Pariaman'

  const slipPayload = useMemo(
    () => ({
      staff: staff || {},
      unit,
      settings: state.settings || {},
      adminUsers: state.adminUsers || [],
      bulan,
      namaBulan,
      rekap,
      rataTelat,
      baris,
      disetujui,
      zonaWaktu,
      ringkasanJamKerja,
      logoDataUrl,
    }),
    [
      staff,
      unit,
      state.settings,
      state.adminUsers,
      bulan,
      namaBulan,
      rekap,
      rataTelat,
      baris,
      disetujui,
      zonaWaktu,
      ringkasanJamKerja,
      logoDataUrl,
    ],
  )

  const pdfFileName = useMemo(
    () => getSlipKehadiranFileName({ staff: staff || {}, bulan }),
    [staff, bulan],
  )

  const previewHtml = useMemo(() => {
    if (!previewOpen || !staff || !presensi) return ''
    return buildSlipKehadiranPreviewHtml(slipPayload)
  }, [previewOpen, staff, presensi, slipPayload])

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

  const handleDownloadPdf = () => {
    if (downloadingPdf) return
    setDownloadingPdf(true)
    try {
      const { fileName } = downloadSlipKehadiranPDF(slipPayload)
      toast.add({
        title: 'PDF slip kehadiran diunduh',
        description: fileName,
        type: 'success',
      })
    } catch (err) {
      console.error('Gagal membuat PDF slip kehadiran:', err)
      toast.add({
        title: 'Gagal mengunduh PDF',
        description: 'Silakan coba ulangi beberapa saat lagi.',
        type: 'error',
      })
    } finally {
      setDownloadingPdf(false)
    }
  }

  const handlePrintSlip = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print()
    }
  }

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
              <span className="sp-swiss-overline text-slate-500 dark:text-slate-400">Dokumen Kehadiran</span>
              <h1 className="font-headline-md text-[20px] text-sp-ink dark:text-white font-extrabold tracking-[-0.02em] truncate mt-0.5">Slip Kehadiran</h1>
            </div>
          </div>
          <span className="w-10 h-10 rounded-[12px] bg-[var(--sp-min-ice)] flex items-center justify-center text-primary shrink-0">
            <Icon name="receipt_long" className="text-[19px]" />
          </span>
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-4 pb-2">
        <div className="sp-hide-print sp-x-scroll no-scrollbar flex gap-2 pb-1">
          {bulanTersedia.map((key) => (
            <SwissFilterChip
              key={key}
              active={key === bulan}
              onClick={() => setBulan(key)}
            >
              {BULAN_PENDEK[Number(key.split('-')[1]) - 1]} {key.split('-')[0].slice(2)}
            </SwissFilterChip>
          ))}
        </div>

        {/* Dokumen slip */}
        <section className="sp-card p-4 sp-print-slip flex flex-col gap-4">
          <div className="sp-card-head">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-[11px] bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0">
                <Icon name="fingerprint" className="text-[18px]" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-headline-sm text-[12.5px] sm:text-[13.5px] text-sp-ink dark:text-white font-bold leading-[1.2] [text-wrap:balance]">{state.settings?.namaAplikasi || 'Attin Smartschool System'}</span>
                <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-[1.3] truncate">
                  {unit?.nama || '-'}
                </span>
              </div>
            </div>
            <span className="sp-swiss-overline text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
              {namaBulan} {bulan.split('-')[0]}
            </span>
          </div>

          <div className="sp-bento-ice flex items-center gap-3 p-3.5 rounded-[16px]">
            <StaffAvatar staff={staff} size="w-11 h-11" textClass="font-headline-sm text-headline-sm" ring="ring-2 ring-white/80" />
            <div className="flex flex-col min-w-0 flex-1">
              <span className="font-headline-sm text-[14px] text-sp-ink dark:text-white font-bold leading-[1.3] truncate">{staff.name}</span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="px-2 py-0.5 rounded-[7px] bg-[var(--sp-surface,#ffffff)] dark:bg-card text-primary font-mono text-[10.5px] leading-[1.2] font-bold tabular-nums shrink-0">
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
              { label: 'Izin', nilai: disetujui.length, tone: 'text-primary' },
            ].map((item) => (
              <div key={item.label} className="sp-subtle-tile flex flex-col justify-between gap-1 px-2.5 py-2.5">
                <span className="text-[9.5px] font-bold uppercase tracking-[0.04em] text-slate-500 dark:text-slate-400 leading-none truncate">{item.label}</span>
                <span className={`font-display-lg-mobile text-[20px] font-extrabold tracking-[-0.02em] leading-none tabular-nums mt-1 ${item.tone}`}>
                  {item.nilai}
                </span>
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
            Jam kerja global {zonaWaktu}: {ringkasanJamKerja} Slip ini dihasilkan langsung dari data presensi {state.settings?.namaAplikasi || 'Attin Smartschool System'}.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-center pt-2 border-t border-[var(--sp-min-line)]">
            <div className="flex flex-col items-center gap-1">
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">Mengetahui,</span>
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{signatories.kepalaSekolah.jabatan}</span>
              <span className="h-10" />
              <span className="font-body-sm-medium text-[12px] text-sp-ink dark:text-white underline font-semibold leading-snug break-words">
                {signatories.kepalaSekolah.displayNama}
              </span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">Diverifikasi oleh,</span>
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{signatories.petugasPresensi.jabatan}</span>
              <span className="h-10" />
              <span className="font-body-sm-medium text-[12px] text-sp-ink dark:text-white underline font-semibold leading-snug break-words">
                {signatories.petugasPresensi.displayNama}
              </span>
            </div>
            <div className="flex flex-col items-center gap-1 col-span-2 sm:col-span-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--sp-min-line)]/60">
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">{kotaCetak},</span>
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-snug">Pegawai yang bersangkutan</span>
              <span className="h-10" />
              <span className="font-body-sm-medium text-[12px] text-sp-ink dark:text-white underline font-semibold leading-snug break-words">{staff.name}</span>
            </div>
          </div>
        </section>

        <div className="sp-hide-print flex flex-col gap-2.5">
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="sp-btn flex-1 py-3.5 bg-[var(--sp-surface,#ffffff)] dark:bg-card text-sp-ink dark:text-white font-label-md text-[13px] font-semibold rounded-full flex items-center justify-center gap-2 active:scale-[0.98] transition-all border border-[var(--sp-min-line)] cursor-pointer"
            >
              <Icon name="visibility" className="text-[17px] shrink-0 text-primary" />
              <span>Pratinjau PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="sp-btn flex-1 py-3.5 bg-[var(--sp-min-navy)] text-white font-label-md text-[13px] font-semibold rounded-full flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
            >
              <Icon name="download" className="text-[17px] shrink-0" />
              <span>{downloadingPdf ? 'Menyiapkan...' : 'Unduh PDF'}</span>
            </button>
          </div>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={handlePrintSlip}
              className="sp-btn flex-1 py-3 bg-[var(--sp-surface,#ffffff)] dark:bg-card text-slate-600 dark:text-slate-300 font-label-md text-[12.5px] font-semibold rounded-full flex items-center justify-center gap-2 active:scale-[0.98] transition-all border border-[var(--sp-min-line)] cursor-pointer"
            >
              <Icon name="print" className="text-[16px] shrink-0" />
              <span>Cetak Langsung</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/mobile/riwayat')}
              className="sp-btn flex-1 py-3 bg-[var(--sp-surface,#ffffff)] dark:bg-card text-slate-600 dark:text-slate-300 font-label-md text-[12.5px] font-semibold rounded-full flex items-center justify-center gap-2 active:scale-[0.98] transition-all border border-[var(--sp-min-line)] cursor-pointer"
            >
              <Icon name="calendar_month" className="text-[16px] shrink-0" />
              <span>Riwayat</span>
            </button>
          </div>
        </div>
      </div>

      <SlipPdfPreviewDialog
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        onDownload={handleDownloadPdf}
        onPrintFallback={handlePrintSlip}
        previewHtml={previewHtml}
        fileName={pdfFileName}
        periodeLabel={`${namaBulan} ${bulan.split('-')[0]}`}
        downloading={downloadingPdf}
      />
    </div>
  )
}

export default MobileSlipPage
