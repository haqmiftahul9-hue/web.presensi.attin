import { useNavigate } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional, selectSelfStaff, selectSelfPresensi, selectUnitById,
} from '../../store/simPresStore.jsx'
import QRCodeSvg from '../../components/cards/QRCodeSvg.jsx'
import BarcodeSvg from '../../components/cards/BarcodeSvg.jsx'
import { employeeQrInfo, employeeQrPayload, cardBarcodeValue } from '../../data/employeeCard.js'
import { getEmployeeGreeting } from '../../data/sapaanPegawai.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { ErrorState, LoadingState } from '../../components/mobile/Feedback.jsx'
import { Interactive3DCard } from '../../components/ui/motion-primitives.jsx'
import { startSafeViewTransition } from '../../utils/viewTransition.js'

function MobileQrPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const navigate = useNavigate()

  const staff = state ? selectSelfStaff(state) : null
  const unit = staff ? selectUnitById(state, staff.unitId) : null
  const presensi = state ? selectSelfPresensi(state) : null
  const qr = staff ? employeeQrInfo(staff) : null
  const barcode = staff ? cardBarcodeValue(staff) : ''

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Loading QR Presensi" detail="Menyiapkan kode pegawai…" />
      </div>
    )
  }

  if (!staff) {
    return (
      <div className="sp-page-container py-6">
        <ErrorState
          ikon="badge"
          judul="Data pegawai tidak ditemukan"
          detail="QR hanya bisa dibuat untuk akun yang terhubung ke data pegawai."
          onCoba={() => window.location.reload()}
        />
      </div>
    )
  }

  return (
    <div className="sp-page pb-2">
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Kembali"
            className="sp-icon-btn w-10 h-10 rounded-full shrink-0 cursor-pointer"
          >
            <Icon name="arrow_back" className="text-[18px]" />
          </button>
          <StaffAvatar
            staff={staff}
            size="w-11 h-11"
            textClass="font-headline-sm text-headline-sm"
            ring="ring-1 ring-[var(--sp-min-line)]"
            style={{ viewTransitionName: 'sp-mobile-card-avatar' }}
          />
          <div className="flex flex-col min-w-0">
            <span className="sp-swiss-overline text-slate-500 dark:text-slate-400">QR Presensi</span>
            <h1 className="font-headline-sm text-[18px] text-sp-ink dark:text-white font-extrabold tracking-[-0.02em] truncate mt-0.5">
              {getEmployeeGreeting(staff, { unit })}
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">{unit?.nama}</span>
          </div>
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-4 pb-2">
        <section className="sp-card p-5 flex flex-col items-center gap-4">
          <Interactive3DCard maxTilt={5} className="w-full max-w-[268px]">
            <div className="w-full aspect-square rounded-[24px] bg-white sp-preserve-white border border-[var(--sp-min-line)] p-5 flex items-center justify-center shadow-sm">
              <QRCodeSvg value={employeeQrPayload(staff)} className="h-full w-full text-[#0f172a]" title="QR presensi pegawai" />
            </div>
          </Interactive3DCard>

          <div className="text-center flex flex-col gap-1">
            <span className="sp-swiss-overline text-slate-500 dark:text-slate-400">Kode pegawai ({qr.sumber})</span>
            <span className="font-mono text-[19px] text-sp-ink dark:text-white font-extrabold tracking-widest break-all tabular-nums">
              {qr.identitas}
            </span>
          </div>

          <div className="w-full rounded-[14px] bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] px-3.5 py-3 text-center">
            <span className="sp-swiss-overline text-slate-500 dark:text-slate-400 block mb-0.5">Payload QR</span>
            <span className="font-mono text-[12px] text-sp-ink dark:text-slate-200 font-semibold break-all tabular-nums">{qr.value}</span>
          </div>
        </section>

        <section className="sp-card p-4 flex flex-col gap-3.5">
          <div className="sp-card-head">
            <div className="flex flex-col gap-0.5">
              <span className="sp-swiss-overline text-slate-400 dark:text-slate-500">Panduan</span>
              <span className="font-headline-sm text-[15px] text-sp-ink dark:text-white font-extrabold tracking-[-0.015em]">Kegunaan Kode</span>
            </div>
          </div>
          <Penggunaan
            ikon="how_to_reg"
            judul="Scan Presensi"
            detail="Tunjukkan layar ini di kiosk atau perangkat pemindai unit untuk mencatat kehadiran."
          />
          <Penggunaan
            ikon="badge"
            judul="Identifikasi Pegawai"
            detail={`Memverifikasi bahwa yang memindai adalah ${staff.name}.`}
          />
          <Penggunaan
            ikon="credit_card"
            judul="Sama dengan Kartu ID"
            detail="Kode ini identik dengan QR pada Kartu ID PVC Anda — bukan kode terpisah."
          />
        </section>

        {barcode && (
          <section className="sp-card p-4 flex flex-col items-center gap-2.5">
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400">Barcode (cadangan pemindaian 1D)</span>
            <div className="w-full max-w-[240px] rounded-xl bg-white sp-preserve-white p-2.5 text-[#0f172a]">
              <BarcodeSvg value={barcode} className="h-[54px] w-full" />
            </div>
            <span className="font-mono text-[12px] text-sp-ink dark:text-slate-200 font-bold tracking-widest">{barcode}</span>
          </section>
        )}

        <button
          type="button"
          onClick={() => startSafeViewTransition(() => navigate('/mobile/kartu-id'), { types: ['backward'], useFlushSync: false })}
          className="sp-card sp-btn p-4 flex items-center gap-3 text-left active:scale-[0.98] transition-transform cursor-pointer"
        >
          <span className="w-10 h-10 rounded-[12px] bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0">
            <Icon name="contact_page" className="text-[20px]" />
          </span>
          <span className="flex flex-col min-w-0 flex-1 gap-0.5">
            <span className="font-body-md-medium text-[13.5px] text-sp-ink dark:text-white font-bold tracking-[-0.01em] leading-[1.3]">Lihat Kartu ID</span>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 leading-[1.35]">Pratinjau kartu PVC lengkap</span>
          </span>
          <Icon name="chevron_right" className="text-[19px] text-slate-400 shrink-0" />
        </button>

        {presensi && (
          <p className="text-center font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            Presensi hari ini {presensi.rules.hari}: {presensi.sudahMasuk ? presensi.statusMasuk : 'belum tercatat'}
            {presensi.sudahPulang ? ` • pulang ${presensi.pulang}` : ''}
          </p>
        )}
      </div>
    </div>
  )
}

function Penggunaan({ ikon, judul, detail }) {
  return (
    <div className="flex items-start gap-3">
      <span className="w-9 h-9 rounded-[11px] bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0">
        <Icon name={ikon} className="text-[17px]" />
      </span>
      <span className="flex flex-col min-w-0 gap-0.5">
        <span className="font-body-sm-medium text-[13px] text-sp-ink dark:text-white font-bold">{judul}</span>
        <span className="font-body-sm text-[12px] text-slate-500 dark:text-slate-400 leading-snug">{detail}</span>
      </span>
    </div>
  )
}

export default MobileQrPage
