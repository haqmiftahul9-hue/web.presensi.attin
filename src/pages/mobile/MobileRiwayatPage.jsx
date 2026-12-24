import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional, selectSelfStaff, selectSelfPresensi, selectUnitById,
  selectRiwayatPresensiSaya, selectSelfLeaves,
} from '../../store/simPresStore.jsx'
import { isLeaveApproved, isLeaveRejected, LABEL_STATUS_PANJANG } from '../../data/jenisIzinCuti.js'
import {
  BULAN_ID, isoHariIni, jamPendek, hariPendekISO, tanggalLengkapISO,
  isoKeTanggalID, tanggalIDKeISO, hitungRentangHari,
  izinPerTanggal, statusHari, metodePresensi, rekapRentang,
  filterRiwayatPeriode, rentangDariPeriode, labelPeriode, MODE_BULANAN, MODE_RENTANG,
} from '../../data/presensiMobile.js'
import { jamKerjaRules } from '../../data/jamKerja.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { SectionTitle } from '../../components/mobile/AppShell.jsx'
import { EmptyState, ErrorState, LoadingState } from '../../components/mobile/Feedback.jsx'
import { AnimatedCollapse, AnimatedNumber, SP_EASE_OUT, SP_SPRING_TAB } from '../../components/ui/motion-primitives.jsx'

const FILTER_BULAN = BULAN_ID.map((nama, i) => ({ nilai: i + 1, nama }))
const HARI_INI = isoHariIni()
const TAHUN_BERJALAN = new Date().getFullYear()

function ChipFilter({ label, aktif, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={aktif}
      className={`shrink-0 px-3.5 py-2 rounded-full text-[12px] leading-[16px] font-medium transition-all ${
        aktif
          ? 'bg-[var(--sp-min-navy)] text-white border border-transparent dark:border-primary/50'
          : 'bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-sp-ink dark:text-slate-200'
      }`}
    >
      {label}
    </button>
  )
}

function KartuHari({ tanggal, masuk, pulang, lateMinutes, status, metode, titikLokasi, koordinatTeks, radius, catatanIzin, zonaWaktu, jamKerja }) {
  const [terbuka, setTerbuka] = useState(false)
  const detail = metodePresensi(metode)

  return (
    <li className="sp-list-card flex flex-col gap-3">
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-[var(--sp-min-ice)] flex flex-col items-center justify-center shrink-0">
              <span className="text-[11px] leading-[14px] text-slate-600 dark:text-slate-300 font-medium">{hariPendekISO(tanggal)}</span>
              <span className="font-headline-sm text-[15px] font-semibold text-primary dark:text-white leading-none tabular-nums">
                {tanggal.split('-')[2]}
              </span>
            </span>
            <div className="flex flex-col min-w-0">
              <span className="text-[13px] leading-[18px] font-medium text-sp-ink dark:text-white truncate">
                {tanggalLengkapISO(tanggal)}
              </span>
              <span className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 truncate">
                {catatanIzin ? `${catatanIzin.jenis} • ${catatanIzin.durasi}` : `Jam kerja ${jamKerja || '-'}`}
              </span>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-[11.5px] leading-[16px] font-medium flex items-center gap-1 shrink-0 ${status.kelas}`}>
            <Icon name={status.ikon} className="text-[12px] shrink-0" />
            {status.label}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="sp-subtle-tile px-3 py-2.5 flex flex-col gap-0.5 min-w-0">
            <span className="text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400 font-normal break-words">Masuk</span>
            <span className="text-[13px] leading-[18px] text-sp-ink dark:text-white font-medium tabular-nums">
              {masuk ? jamPendek(masuk) : '--:--'}
            </span>
          </div>
          <div className="sp-subtle-tile px-3 py-2.5 flex flex-col gap-0.5 min-w-0">
            <span className="text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400 font-normal break-words">Pulang</span>
            <span className="text-[13px] leading-[18px] text-sp-ink dark:text-white font-medium tabular-nums">
              {pulang ? jamPendek(pulang) : '--:--'}
            </span>
          </div>
          <div className="sp-subtle-tile px-3 py-2.5 flex flex-col gap-0.5 min-w-0">
            <span className="text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400 font-normal break-words">Terlambat</span>
            <span className={`text-[13px] leading-[18px] font-medium tabular-nums truncate ${lateMinutes > 0 ? 'text-status-warning-text' : 'text-sp-ink dark:text-white'}`}>
              {lateMinutes} menit
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2.5">
          <span className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 flex items-center gap-1 min-w-0">
            <Icon name={detail.ikon} className="text-[14px] shrink-0" />
            <span className="truncate">{detail.label} · {zonaWaktu}</span>
          </span>
          <button
            type="button"
            onClick={() => setTerbuka((v) => !v)}
            aria-expanded={terbuka}
            className="text-[12px] leading-[16px] text-primary font-medium flex items-center gap-1 shrink-0 px-3 py-2 -mr-1.5 rounded-full enabled:active:scale-[0.96] transition-transform duration-150 cursor-pointer"
          >
            Detail presensi
            <motion.span
              animate={{ rotate: terbuka ? 180 : 0 }}
              transition={{ duration: 0.18, ease: SP_EASE_OUT }}
              className="inline-flex"
            >
              <Icon name="expand_more" className="text-[14px]" />
            </motion.span>
          </button>
        </div>
      </div>

      <AnimatedCollapse open={terbuka}>
        <div className="pt-2.5 border-t border-[var(--sp-min-line)]">
          <div className="divide-y divide-[var(--sp-min-line)]">
            <BarisDetail label="Tanggal" nilai={tanggalLengkapISO(tanggal)} />
            <BarisDetail label="Status" nilai={status.label} />
            <BarisDetail label="Jam masuk" nilai={masuk ? `${jamPendek(masuk)} ${zonaWaktu}` : 'Tidak ada presensi'} />
            <BarisDetail label="Jam pulang" nilai={pulang ? `${jamPendek(pulang)} ${zonaWaktu}` : 'Belum absen pulang'} />
            <BarisDetail label="Keterlambatan" nilai={`${lateMinutes} menit`} />
            <BarisDetail label="Jam kerja hari itu" nilai={jamKerja || '-'} />
            <BarisDetail label="Metode" nilai={metode || 'Tidak tercatat'} />
            <BarisDetail label="Lokasi" nilai={titikLokasi} />
            <BarisDetail label="Koordinat" nilai={koordinatTeks} />
            <BarisDetail label="Radius geofence" nilai={`${radius} meter`} />
            {catatanIzin && (
              <>
                <BarisDetail label="Jenis pengajuan" nilai={catatanIzin.jenis} />
                <BarisDetail label="Periode" nilai={`${catatanIzin.periode} (${catatanIzin.durasi})`} />
                <BarisDetail label="Status pengajuan" nilai={catatanIzin.status} />
                {catatanIzin.keterangan && <BarisDetail label="Keterangan" nilai={catatanIzin.keterangan} />}
              </>
            )}
          </div>
        </div>
      </AnimatedCollapse>
    </li>
  )
}

function BarisDetail({ label, nilai }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <span className="text-[13px] leading-[19px] text-slate-500 dark:text-slate-400 shrink-0">{label}</span>
      <span className="text-[13px] leading-[18px] text-sp-ink dark:text-white font-medium text-right min-w-0 break-words">{nilai}</span>
    </div>
  )
}

function FilterPeriode({ mode, form, daftarTahun, tahunBerjalan, onUbahMode, onUbahForm, onTampilkan, rentangValid, pesanGalat }) {
  return (
    <section className="sp-card p-4 flex flex-col gap-3.5">
      <div className="sp-card-head">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[11.5px] leading-[16px] font-medium text-slate-500 dark:text-slate-400">Filter Waktu</span>
          <span className="font-headline-sm text-[16px] leading-[22px] text-sp-ink dark:text-white font-semibold tracking-[-0.015em] truncate">
            Periode Presensi
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--sp-min-ice)] dark:bg-slate-800/80 border border-[var(--sp-min-ice-border)]">
        {[
          { nilai: MODE_BULANAN, label: 'Bulanan', ikon: 'calendar_month' },
          { nilai: MODE_RENTANG, label: 'Rentang Tanggal', ikon: 'date_range' },
        ].map((opsi) => {
          const active = mode === opsi.nilai
          return (
            <button
              key={opsi.nilai}
              type="button"
              onClick={() => onUbahMode(opsi.nilai)}
              aria-pressed={active}
              className={`relative flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-full text-[12.5px] leading-[17px] transition-colors cursor-pointer ${
                active
                  ? 'text-[var(--primary-solid)] dark:text-white font-semibold'
                  : 'text-slate-600 dark:text-slate-300 font-medium hover:text-sp-ink dark:hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="riwayat-filter-mode-pill"
                  transition={SP_SPRING_TAB}
                  className="absolute inset-0 rounded-full bg-white dark:bg-card dark:border dark:border-[var(--sp-min-line)] shadow-[0_2px_8px_rgba(16,31,106,0.12)]"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 flex items-center justify-center gap-1.5 min-w-0">
                <Icon name={opsi.ikon} className="text-[15px] shrink-0" />
                <span className="truncate">{opsi.label}</span>
              </span>
            </button>
          )
        })}
      </div>

      {mode === MODE_BULANAN ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <span className="text-[12px] leading-[16px] font-medium text-slate-500 dark:text-slate-400">Bulan</span>
            <div className="sp-x-scroll flex gap-2 pb-1">
              {FILTER_BULAN.map((item) => (
                <ChipFilter
                  key={item.nilai}
                  label={item.nama}
                  aktif={item.nilai === form.bulan}
                  onClick={() => onUbahForm({ bulan: item.nilai })}
                />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-[12px] leading-[16px] font-medium text-slate-500 dark:text-slate-400">Tahun</span>
            <div className="sp-x-scroll flex gap-2 pb-1">
              {daftarTahun.map((t) => (
                <ChipFilter
                  key={t}
                  label={String(t)}
                  aktif={t === form.tahun}
                  onClick={() => onUbahForm({ tahun: t })}
                />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <InputTanggal
            label="Tanggal mulai"
            nilai={form.mulai}
            onUbah={(v) => onUbahForm({ mulai: v })}
          />
          <InputTanggal
            label="Tanggal akhir"
            nilai={form.sampai}
            onUbah={(v) => onUbahForm({ sampai: v })}
          />
        </div>
      )}

      {pesanGalat && (
        <p role="alert" className="text-[12.5px] leading-[18px] text-status-danger-text flex items-start gap-2">
          <Icon name="error" className="text-[15px] shrink-0 mt-0.5" />
          {pesanGalat}
        </p>
      )}

      <button
        type="button"
        onClick={onTampilkan}
        disabled={!rentangValid}
        className="sp-btn w-full py-3 bg-[var(--sp-min-navy)] text-white text-[13px] leading-[18px] font-semibold flex items-center justify-center gap-2 rounded-full transition-all active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
      >
        <Icon name="search" className="text-[17px] shrink-0" />
        Tampilkan
      </button>
      <p className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 text-center">
        {mode === MODE_BULANAN
          ? `Menampilkan presensi ${BULAN_ID[form.bulan - 1]} ${form.tahun}`
          : 'Menampilkan presensi pada rentang tanggal yang dipilih'}
        {mode === MODE_RENTANG && !rentangValid ? '' : ` · tahun berjalan ${tahunBerjalan}`}
      </p>
    </section>
  )
}

function InputTanggal({ label, nilai, onUbah }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[12px] leading-[16px] font-medium text-slate-500 dark:text-slate-400">{label}</label>
      <div className="relative flex items-center">
        <Icon name="event" className="absolute left-3.5 text-slate-400 text-[17px] pointer-events-none" />
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          value={nilai}
          onChange={(e) => onUbah(e.target.value)}
          className="w-full max-w-full min-h-[48px] box-border pl-11 pr-3.5 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-[13px] text-sp-ink dark:text-white tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-primary transition"
        />
      </div>
    </div>
  )
}

function MobileRiwayatPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const staff = state ? selectSelfStaff(state) : null
  const presensi = state ? selectSelfPresensi(state) : null
  const unit = staff ? selectUnitById(state, staff.unitId) : null

  const riwayat = useMemo(() => (state ? selectRiwayatPresensiSaya(state, 400) : []), [state])
  const izin = useMemo(() => (state ? selectSelfLeaves(state) : []), [state])
  const petaIzin = useMemo(() => izinPerTanggal(izin), [izin])

  const tahunBerjalan = TAHUN_BERJALAN
  const [mode, setMode] = useState(MODE_BULANAN)
  const [form, setForm] = useState(() => ({
    tahun: tahunBerjalan,
    bulan: new Date().getMonth() + 1,
    mulai: isoKeTanggalID(HARI_INI),
    sampai: isoKeTanggalID(HARI_INI),
  }))
  const [periode, setPeriode] = useState(() => ({
    mode: MODE_BULANAN,
    key: `${tahunBerjalan}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
    dari: HARI_INI,
    sampai: HARI_INI,
  }))

  const daftarTahun = useMemo(() => {
    const set = new Set(riwayat.map((r) => Number(String(r.date).slice(0, 4))))
    petaIzin.forEach((_, iso) => set.add(Number(String(iso).slice(0, 4))))
    set.add(tahunBerjalan)
    return [...set].filter(Boolean).sort((a, b) => b - a)
  }, [riwayat, petaIzin, tahunBerjalan])

  const isoMulai = mode === MODE_RENTANG ? tanggalIDKeISO(form.mulai) : null
  const isoSampai = mode === MODE_RENTANG ? tanggalIDKeISO(form.sampai) : null
  const rentangValid = mode === MODE_BULANAN || (Boolean(isoMulai) && Boolean(isoSampai) && isoMulai <= isoSampai)

  const pesanGalat = mode === MODE_BULANAN
    ? ''
    : !isoMulai || !isoSampai
      ? 'Isi tanggal mulai dan tanggal akhir dengan format dd/mm/yyyy.'
      : isoMulai > isoSampai
        ? 'Tanggal mulai tidak boleh melewati tanggal akhir.'
        : ''

  function ubahForm(perubahan) {
    setForm((v) => ({ ...v, ...perubahan }))
  }

  function ubahMode(modeBaru) {
    if (modeBaru === MODE_RENTANG) {
      const awal = `${form.tahun}-${String(form.bulan).padStart(2, '0')}-01`
      const akhir = `${form.tahun}-${String(form.bulan).padStart(2, '0')}-${new Date(form.tahun, form.bulan, 0).getDate()}`
      setForm((v) => ({ ...v, mulai: isoKeTanggalID(awal), sampai: isoKeTanggalID(akhir) }))
    }
    setMode(modeBaru)
  }

  function tampilkan() {
    if (mode === MODE_BULANAN) {
      setPeriode((v) => ({ ...v, mode: MODE_BULANAN, key: `${form.tahun}-${String(form.bulan).padStart(2, '0')}` }))
      return
    }
    if (!rentangValid) return
    setPeriode({ mode: MODE_RENTANG, key: null, dari: isoMulai, sampai: isoSampai })
  }

  const zonaWaktu = presensi?.rules?.zonaWaktu || 'WIB'
  const radius = presensi?.rules?.radius ?? unit?.radius ?? 0
  const titikLokasi = `Gerbang Utama — ${unit?.nama || 'Unit'}`

  const koordinatTeks = unit?.latitude
    ? `${Number(unit.latitude).toFixed(5)}, ${Number(unit.longitude).toFixed(5)}`
    : 'Koordinat belum diatur'

  const rentang = useMemo(() => rentangDariPeriode(periode), [periode])

  const baris = useMemo(
    () => filterRiwayatPeriode({ riwayat, izinTanggal: petaIzin, periode }),
    [riwayat, petaIzin, periode],
  )

  const rekap = useMemo(
    () => rekapRentang({
      riwayat,
      izinTanggal: petaIzin,
      dari: rentang.dari,
      sampai: rentang.sampai,
      totalHariKerja: hitungRentangHari(rentang.dari, rentang.sampai) || 1,
    }),
    [riwayat, petaIzin, rentang],
  )

  const labelPeriodeAktif = labelPeriode(periode)

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Loading Riwayat Presensi" detail="Mengambil data presensi Anda…" />
      </div>
    )
  }

  if (!staff || !presensi) {
    return (
      <div className="sp-page-container py-6">
        <ErrorState
          ikon="badge"
          judul="Data pegawai tidak ditemukan"
          detail="Riwayat hanya bisa dibaca untuk akun yang terhubung ke data pegawai."
          onCoba={() => window.location.reload()}
        />
      </div>
    )
  }

  return (
    <div className="sp-page pb-2">
      {/* Header & Ringkasan KPI Soft Ice-Blue Bento */}
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="sp-card sp-bento-ice p-4 flex flex-col gap-3.5">
          <div className="flex items-center gap-3">
            <StaffAvatar staff={staff} size="w-11 h-11" textClass="font-headline-sm text-headline-sm font-bold text-white" ring="ring-2 ring-white/70" />
            <div className="flex flex-col min-w-0">
              <span className="text-[12px] leading-[16px] font-medium text-slate-600 dark:text-slate-300">Riwayat Kehadiran</span>
              <h1 className="font-display-lg-mobile text-[22px] leading-[28px] text-sp-ink dark:text-white font-bold tracking-[-0.025em] truncate mt-0.5">{labelPeriodeAktif}</h1>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'Hadir', nilai: rekap.hadir, tone: 'text-sp-ink dark:text-white' },
              { label: 'Tepat', nilai: rekap.tepatWaktu, tone: 'text-status-success-text' },
              { label: 'Terlambat', nilai: rekap.terlambat, tone: 'text-status-warning-text' },
              { label: 'Izin/Cuti', nilai: rekap.izin + rekap.cuti, tone: 'text-primary' },
            ].map((item) => (
              <div key={item.label} className="sp-bento-tile p-2.5 flex flex-col justify-between gap-1 min-w-0">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-[14px] truncate">{item.label}</span>
                <AnimatedNumber
                  value={item.nilai}
                  className={`font-display-lg-mobile text-[22px] font-bold tracking-[-0.02em] leading-[1.15] tabular-nums mt-0.5 ${item.tone}`}
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-4 pb-2">
        <FilterPeriode
          mode={mode}
          form={form}
          daftarTahun={daftarTahun}
          tahunBerjalan={tahunBerjalan}
          onUbahMode={ubahMode}
          onUbahForm={ubahForm}
          onTampilkan={tampilkan}
          rentangValid={rentangValid}
          pesanGalat={pesanGalat}
        />

        <section className="sp-card p-4 flex flex-col gap-2.5">
          <div className="sp-card-head-plain">
            <span className="font-headline-sm text-[16px] leading-[22px] tracking-[-0.015em] font-semibold text-sp-ink dark:text-white">Periode aktif</span>
            <span className="text-[11.5px] leading-[16px] text-primary font-medium shrink-0">
              {periode.mode === MODE_BULANAN ? 'Bulanan' : 'Rentang tanggal'}
            </span>
          </div>

          <div className="h-2 w-full rounded-full bg-[var(--sp-min-ice)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--sp-min-navy)] dark:bg-primary transition-all duration-500"
              style={{ width: `${Math.min(100, rekap.persen)}%` }}
            />
          </div>
          <p className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 tabular-nums">
            {rekap.hadir} hari hadir · {rekap.izin + rekap.cuti} hari izin/cuti · {rekap.persen}% dari {rekap.totalHariKerja} hari kerja
          </p>
        </section>

        {/* Riwayat Pengajuan Cuti & Izin milik akun yang login */}
        <section className="sp-card p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline-sm text-[16px] leading-[22px] tracking-[-0.015em] font-semibold text-sp-ink dark:text-white flex items-center gap-1.5 min-w-0">
              <Icon name="event_available" className="text-[17px] text-primary shrink-0" />
              <span className="truncate">Riwayat Pengajuan Cuti &amp; Izin Saya</span>
            </span>
            <Link
              to="/mobile/izin-cuti"
              className="px-3 py-1 rounded-full bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] text-[11.5px] leading-[16px] font-medium text-primary shrink-0"
            >
              Kelola / Ajukan
            </Link>
          </div>
          {izin.length > 0 ? (
            <div className="flex flex-col gap-2">
              {izin.slice(0, 5).map((item) => {
                const stApproved = isLeaveApproved(item.status)
                const stRejected = isLeaveRejected(item.status)
                const stBadge = stApproved
                  ? 'bg-status-success-soft text-status-success-text'
                  : stRejected
                  ? 'bg-status-danger-soft text-status-danger-text'
                  : 'bg-status-warning-soft text-status-warning-text'
                return (
                  <div key={`riw-cuti-${item.id}`} className="p-3 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] leading-[18px] font-medium text-sp-ink dark:text-white truncate">
                        {item.jenis} • {item.durasi}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11.5px] leading-[16px] font-medium shrink-0 ${stBadge}`}>
                        {LABEL_STATUS_PANJANG[item.status] || item.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[12px] leading-[16px] text-slate-500 dark:text-slate-400">
                      <span>{item.periode}</span>
                      <span>
                        Kepsek: <strong className="font-medium text-sp-ink dark:text-slate-200">{item.approvalKepsek?.status || 'Menunggu'}</strong> • Superadmin: <strong className="font-medium text-sp-ink dark:text-slate-200">{item.approvalSuperadmin?.status || 'Menunggu'}</strong>
                      </span>
                    </div>
                    {stRejected && (item.approvalSuperadmin?.catatan || item.approvalKepsek?.catatan) && (
                      <p className="text-[11.5px] leading-[16px] text-status-danger-text italic">
                        Alasan: &ldquo;{item.approvalSuperadmin?.catatan || item.approvalKepsek?.catatan}&rdquo;
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-[12.5px] leading-[18px] text-slate-500 dark:text-slate-400">
              Belum ada pengajuan izin atau cuti pada akun Anda.
            </p>
          )}
        </section>

        <section className="flex flex-col gap-2.5">
          <SectionTitle
            ikon="list_alt"
            judul="Presensi Harian"
            aksi={<span className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">{baris.length} hari</span>}
          />

          {baris.length ? (
            <ul className="flex flex-col gap-2.5">
              {baris.map((item) => {
                const catatanIzin = item.izin || petaIzin.get(item.date)
                const hariIniRules = jamKerjaRules(item.date)
                return (
                  <KartuHari
                    key={`${item.date}-${item.id ?? 'izin'}`}
                    tanggal={item.date}
                    masuk={item.masuk}
                    pulang={item.pulang}
                    lateMinutes={item.lateMinutes || 0}
                    status={statusHari({
                      tanggal: item.date,
                      masuk: item.masuk,
                      lateMinutes: item.lateMinutes || 0,
                      izin: catatanIzin,
                    })}
                    jamKerja={hariIniRules.jamKerja}
                    metode={item.method}
                    titikLokasi={titikLokasi}
                    koordinatTeks={koordinatTeks}
                    radius={radius}
                    catatanIzin={catatanIzin}
                    zonaWaktu={zonaWaktu}
                  />
                )
              })}
            </ul>
          ) : (
            <EmptyState
              ikon="event_busy"
              judul="Belum ada data presensi"
              detail={
                periode.mode === MODE_BULANAN
                  ? `Tidak ada presensi tercatat pada ${labelPeriodeAktif}. Riwayat akan muncul setelah Anda melakukan presensi.`
                  : `Tidak ada presensi antara ${labelPeriodeAktif}. Coba perluas rentang tanggal atau pilih bulan lain.`
              }
              aksi={
                <button
                  type="button"
                  onClick={tampilkan}
                  className="sp-press sp-btn mt-1 px-5 py-2.5 bg-[var(--sp-min-navy)] text-white rounded-full text-[13px] leading-[18px] font-medium flex items-center justify-center gap-1.5"
                >
                  <Icon name="refresh" className="text-[16px] shrink-0" />
                  Tampilkan ulang
                </button>
              }
            />
          )}
        </section>

        {baris.some((item) => item.date === HARI_INI) && (
          <p className="text-center text-[12px] leading-[16px] text-slate-500 dark:text-slate-400">
            Hari ini sudah termasuk dalam daftar.
          </p>
        )}
      </div>
    </div>
  )
}

export default MobileRiwayatPage
