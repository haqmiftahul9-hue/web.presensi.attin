import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional, selectSelfStaff, selectSelfPresensi, selectUnitById, selectCardRows,
} from '../../store/simPresStore.jsx'
import { EmployeeIdCardPrint } from '../../components/cards/EmployeeIdCard.jsx'
import { employeeQrInfo, formatDateID } from '../../data/employeeCard.js'
import { exportCardsToPdf } from '../../utils/cardPrint.js'
import { useAppearanceOptional } from '../../context/AppearanceContext.jsx'
import { getEmployeeGreeting } from '../../data/sapaanPegawai.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { SectionTitle } from '../../components/mobile/AppShell.jsx'
import { ErrorState, LoadingState, Spinner } from '../../components/mobile/Feedback.jsx'
import { Interactive3DCard, SP_SPRING_TAB } from '../../components/ui/motion-primitives.jsx'
import { startSafeViewTransition } from '../../utils/viewTransition.js'

const VIEW_MODES = [
  { id: 'front', label: 'Depan', icon: 'badge' },
  { id: 'back', label: 'Belakang', icon: 'qr_code_scanner' },
  { id: 'both', label: '2 Sisi', icon: 'credit_card' },
]

function MobileKartuIdPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const navigate = useNavigate()
  const [status, setStatus] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [viewMode, setViewMode] = useState('front')

  const staff = state ? selectSelfStaff(state) : null
  const unit = staff ? selectUnitById(state, staff.unitId) : null
  const presensi = state ? selectSelfPresensi(state) : null
  const settings = state?.settings ?? null
  const { colorTheme } = useAppearanceOptional()

  const baris = staff && state ? selectCardRows(state, [staff])[0] : null
  const qr = staff ? employeeQrInfo(staff) : null

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Loading Kartu ID" detail="Mengambil data kartu Anda…" />
      </div>
    )
  }

  if (!staff || !baris) {
    return (
      <div className="sp-page-container py-6">
        <ErrorState
          ikon="badge"
          judul="Data pegawai tidak ditemukan"
          detail="Kartu ID hanya bisa dibuat untuk akun yang terhubung ke data pegawai."
          onCoba={() => window.location.reload()}
        />
      </div>
    )
  }

  async function unduhKartu() {
    if (sibuk) return
    setSibuk(true)
    setStatus('Menyiapkan PDF kartu…')
    try {
      const hasil = await exportCardsToPdf([baris], {
        settings,
        units: state.units,
        layout: 'cr80',
        themeId: colorTheme,
        fileName: `Kartu_ID_${(qr.identitas || 'pegawai').replace(/[^\w-]/g, '_')}.pdf`,
      })
      if (hasil.ok) setStatus(`Kartu ID berhasil diunduh (${hasil.fileName}).`)
      else setStatus('Kartu ID tidak dapat dibuat.')
    } catch (error) {
      setStatus(`Gagal membuat PDF: ${error?.message || 'terjadi kesalahan'}.`)
    } finally {
      setSibuk(false)
    }
  }

  const toggleFlip = () => {
    setViewMode((prev) => (prev === 'back' ? 'front' : 'back'))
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
            <span className="sp-swiss-overline text-slate-500 dark:text-slate-400">Kartu ID Pegawai</span>
            <h1 className="font-headline-sm text-[18px] text-sp-ink dark:text-white font-extrabold tracking-[-0.02em] truncate mt-0.5">
              {getEmployeeGreeting(staff, { unit })}
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">{unit?.nama}</span>
          </div>
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-4 pb-2">
        <section className="sp-card p-4 flex flex-col gap-3.5 sp-rise">
          <SectionTitle
            ikon="contact_page"
            judul="Pratinjau Kartu"
            aksi={<span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">CR80 53.98 × 85.6 mm</span>}
          />

          {/* Pemilih tampilan Depan / Belakang / 2 Sisi */}
          <div
            role="tablist"
            aria-label="Sisi kartu ID"
            className="grid grid-cols-3 gap-1 rounded-[14px] bg-[var(--sp-min-ice)] dark:bg-slate-800/80 p-1 border border-[var(--sp-min-line)] dark:border-slate-700/70"
          >
            {VIEW_MODES.map((mode) => {
              const active = viewMode === mode.id
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setViewMode(mode.id)}
                  className={`relative flex items-center justify-center gap-1.5 min-h-[38px] rounded-[10px] py-2 px-2 text-[12px] font-bold transition-colors cursor-pointer enabled:active:scale-[0.96] ${
                    active
                      ? 'text-[var(--primary-solid)] dark:text-white'
                      : 'text-slate-500 dark:text-slate-300 hover:text-sp-ink dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="kartu-id-viewmode-pill"
                      transition={SP_SPRING_TAB}
                      className="absolute inset-0 rounded-[10px] bg-white dark:bg-card dark:border dark:border-[var(--sp-min-line)] shadow-xs"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 flex items-center justify-center gap-1.5">
                    <Icon name={mode.icon} className="text-[15px]" />
                    <span>{mode.label}</span>
                  </span>
                </button>
              )
            })}
          </div>

          {viewMode === 'both' ? (
            <div className="flex w-full items-stretch gap-2.5">
              {['front', 'back'].map((side) => (
                <div key={side} className="min-w-0 flex-1 flex flex-col gap-1.5">
                  <Interactive3DCard maxTilt={5}>
                    <div
                      className="w-full overflow-hidden rounded-2xl shadow-[0_10px_24px_-12px_rgba(16,31,106,0.28)] ring-1 ring-[var(--sp-min-line)]"
                      style={{ aspectRatio: '53.98 / 85.6' }}
                    >
                      <EmployeeIdCardPrint
                        row={baris}
                        settings={settings}
                        units={state.units}
                        side={side}
                        width="100%"
                      />
                    </div>
                  </Interactive3DCard>
                  <span className="text-center font-label-sm text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {side === 'front' ? 'Tampak Depan' : 'Tampak Belakang'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5">
              <Interactive3DCard className="w-full mx-auto" maxTilt={6}>
                <div className="w-full mx-auto" style={{ maxWidth: '248px' }}>
                  <button
                    type="button"
                    onClick={toggleFlip}
                    aria-label={viewMode === 'back' ? 'Balik ke tampilan depan kartu' : 'Balik ke tampilan belakang kartu'}
                    className="sp-card-flip-scene block w-full p-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl"
                    style={{ aspectRatio: '53.98 / 85.6' }}
                  >
                    <div className={`sp-card-flip-inner ${viewMode === 'back' ? 'is-flipped' : ''}`}>
                      <div className="sp-card-flip-face overflow-hidden rounded-2xl shadow-[0_14px_30px_-14px_rgba(16,31,106,0.34)] ring-1 ring-[var(--sp-min-line)]">
                        <EmployeeIdCardPrint
                          row={baris}
                          settings={settings}
                          units={state.units}
                          side="front"
                          width="100%"
                        />
                      </div>
                      <div className="sp-card-flip-face is-back overflow-hidden rounded-2xl shadow-[0_14px_30px_-14px_rgba(16,31,106,0.34)] ring-1 ring-[var(--sp-min-line)]">
                        <EmployeeIdCardPrint
                          row={baris}
                          settings={settings}
                          units={state.units}
                          side="back"
                          width="100%"
                        />
                      </div>
                    </div>
                  </button>
                </div>
              </Interactive3DCard>
              <button
                type="button"
                onClick={toggleFlip}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] px-3 py-1.5 text-[11.5px] font-semibold text-primary active:scale-[0.96] transition-transform cursor-pointer"
              >
                <Icon name="cameraswitch" className="text-[15px]" />
                <span>{viewMode === 'back' ? 'Lihat Tampak Depan' : 'Balik ke QR & Barcode'}</span>
              </button>
            </div>
          )}

          <div className="flex flex-col pt-1">
            <Baris label="Nomor kartu" nilai={baris.card.id} mono />
            <Baris label="Terbit" nilai={formatDateID(baris.card.issued_date)} />
            <Baris label="Dicetak" nilai={`${baris.card.printed_count ?? 0} kali`} />
            <Baris label="Barcode" nilai={baris.barcode} mono />
            <Baris label="Payload QR" nilai={qr.value} mono />
          </div>
        </section>

        <button
          type="button"
          onClick={unduhKartu}
          disabled={sibuk}
          className="sp-btn w-full min-h-[54px] py-3.5 px-5 bg-[var(--sp-min-navy)] text-white shadow-[0_10px_24px_-8px_rgba(16,31,106,0.4)] font-headline-sm text-[14px] font-semibold flex items-center justify-between gap-2.5 rounded-full active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            {sibuk ? <Spinner /> : <Icon name="download" className="text-[20px] shrink-0" />}
            <span className="leading-[1.2]">{sibuk ? 'Menyiapkan…' : 'Download Kartu ID'}</span>
          </span>
          <span className="w-8 h-8 rounded-full bg-white sp-preserve-white text-[var(--primary-solid)] flex items-center justify-center shrink-0">
            <Icon name="chevron_right" className="text-[16px]" />
          </span>
        </button>

        <p className="text-center font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 leading-snug">
          Berkas PDF sized CR80 potrait (53.98 × 85.60 mm) — dua halaman: muka depan &amp; muka belakang.
        </p>

        {status && (
          <p
            role="status"
            className="rounded-2xl bg-[var(--sp-min-ice)] text-primary border border-[var(--sp-min-ice-border)] px-3.5 py-3 font-body-sm text-[12px] flex items-start gap-2 leading-snug"
          >
            <Icon name="info" className="text-[16px] mt-0.5 shrink-0" />
            <span>{status}</span>
          </p>
        )}

        <button
          type="button"
          onClick={() => startSafeViewTransition(() => navigate('/mobile/qr'), { types: ['forward'], useFlushSync: false })}
          className="sp-card sp-btn p-4 flex items-center gap-3 text-left active:scale-[0.99] transition-all cursor-pointer"
        >
          <span className="w-10 h-10 rounded-[12px] bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0">
            <Icon name="qr_code_scanner" className="text-[20px]" />
          </span>
          <span className="flex flex-col min-w-0 flex-1 gap-0.5">
            <span className="font-body-md-medium text-[13.5px] text-sp-ink dark:text-white font-bold tracking-[-0.01em]">QR Presensi</span>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 leading-snug">
              Kode yang sama dengan pada kartu ini
            </span>
          </span>
          <Icon name="chevron_right" className="text-[19px] text-slate-400 shrink-0" />
        </button>

        {presensi && (
          <p className="text-center font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            Unit {presensi.rules.jamKerja ? 'terdaftar' : ''} • QR berlaku selama data pegawai aktif
          </p>
        )}
      </div>
    </div>
  )
}

function Baris({ label, nilai, mono = false }) {
  return (
    <div className="sp-data-row">
      <span className="sp-data-row-label font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400">{label}</span>
      <span className={`sp-data-row-value font-body-sm text-[12px] text-sp-ink dark:text-slate-200 font-medium truncate ${mono ? 'font-mono text-[11.5px]' : ''}`}>
        {nilai || '-'}
      </span>
    </div>
  )
}

export default MobileKartuIdPage
