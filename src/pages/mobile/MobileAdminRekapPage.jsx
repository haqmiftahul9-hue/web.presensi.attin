import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import Icon from '../../components/Icon.jsx'
import {
  useSimPresOptional,
  selectActiveUnitId,
  selectUnitById,
  selectRekapReportData,
} from '../../store/simPresStore.jsx'
import { getPeriodeInfo } from '../../utils/periodFormatter.js'
import { downloadBlob } from '../../utils/download.js'
import { todayWibISO } from '../../utils/dateWib.js'
import { EmptyState, LoadingState } from '../../components/mobile/Feedback.jsx'
import { AnimatedNumber } from '../../components/ui/motion-primitives.jsx'

const PERIODS = ['Harian', 'Mingguan', 'Bulanan', 'Tahunan']

export default function MobileAdminRekapPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const activeUnitId = state ? selectActiveUnitId(state) : null
  const unit = state && activeUnitId ? selectUnitById(state, activeUnitId) : null

  const [period, setPeriod] = useState('Bulanan')
  const [search, setSearch] = useState('')
  const [tanggalHarian, setTanggalHarian] = useState(() => todayWibISO())
  const [bulan, setBulan] = useState(() => todayWibISO().slice(0, 7))
  const [tahun, setTahun] = useState(() => todayWibISO().slice(0, 4))

  const periodeOpsi = useMemo(() => {
    if (period === 'Harian') return { tanggal: tanggalHarian }
    if (period === 'Bulanan') return { bulan }
    if (period === 'Tahunan') return { tahun }
    return {}
  }, [period, tanggalHarian, bulan, tahun])

  const periodeInfo = useMemo(
    () => getPeriodeInfo({ jenis: period, ...periodeOpsi }),
    [period, periodeOpsi],
  )

  const reportRows = useMemo(() => {
    if (!state || !activeUnitId) return []
    const baseDate = period === 'Harian' && tanggalHarian
      ? new Date(`${tanggalHarian}T08:00:00`)
      : new Date()
    return selectRekapReportData(state, activeUnitId, period, baseDate, periodeOpsi)
  }, [state, activeUnitId, period, tanggalHarian, periodeOpsi])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return reportRows
    return reportRows.filter(
      (r) =>
        String(r.name || '').toLowerCase().includes(q) ||
        String(r.niy || '').toLowerCase().includes(q),
    )
  }, [reportRows, search])

  const summary = useMemo(() => {
    const total = filtered.length
    const hadir = filtered.reduce((acc, r) => acc + Number(r.hadir || 0), 0)
    const terlambat = filtered.reduce((acc, r) => acc + Number(r.terlambat || 0), 0)
    const alpha = filtered.reduce((acc, r) => acc + Number(r.alpha || 0), 0)
    const avgPct = total > 0
      ? (filtered.reduce((acc, r) => acc + Number(r.persentaseKehadiran || 0), 0) / total).toFixed(1)
      : '0.0'
    return { total, hadir, terlambat, alpha, avgPct }
  }, [filtered])

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Memuat Rekap Presensi" detail="Mengambil data presensi unit Anda…" />
      </div>
    )
  }

  const handleExportExcel = () => {
    if (!filtered.length) return
    const unitName = unit?.nama || activeUnitId || 'Unit'
    const header = ['No', 'Nama Pegawai', 'NIY', 'Unit', 'Periode', 'Hari Kerja', 'Hadir', 'Tepat Waktu', 'Terlambat', 'Izin/Sakit', 'Alpha', '% Kehadiran']
    const body = filtered.map((r, i) => [
      i + 1, r.name, r.niy, r.unit, r.periode, r.totalHariKerja, r.hadir, r.tepatWaktu, r.terlambat, r.izinSakit, r.alpha, `${r.persentaseKehadiran}%`,
    ])
    const ws = XLSX.utils.aoa_to_sheet([
      [`REKAP PRESENSI - ${unitName.toUpperCase()}`],
      [periodeInfo.header],
      [],
      header,
      ...body,
    ])
    ws['!cols'] = [
      { wch: 5 }, { wch: 28 }, { wch: 14 }, { wch: 20 }, { wch: 16 }, { wch: 10 },
      { wch: 8 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 12 },
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Presensi')
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
    const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    downloadBlob(blob, `rekap_presensi_${activeUnitId}_${periodeInfo.slug}.xlsx`)
  }

  const handleExportPdf = () => {
    if (!filtered.length) return
    const unitName = unit?.nama || activeUnitId || 'Unit'
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
    doc.setFontSize(13)
    doc.text(`REKAP PRESENSI - ${unitName.toUpperCase()}`, 14, 15)
    doc.setFontSize(9.5)
    doc.text(periodeInfo.header, 14, 21)
    autoTable(doc, {
      startY: 26,
      head: [['No', 'Nama Pegawai', 'NIY', 'Hari Kerja', 'Hadir', 'Tepat', 'Telat', 'Izin/Sakit', 'Alpha', '% Hadir']],
      body: filtered.map((r, i) => [
        i + 1, r.name, r.niy, r.totalHariKerja, r.hadir, r.tepatWaktu, r.terlambat, r.izinSakit, r.alpha, `${r.persentaseKehadiran}%`,
      ]),
      styles: { fontSize: 8 },
    })
    doc.save(`rekap_presensi_${activeUnitId}_${periodeInfo.slug}.pdf`)
  }

  return (
    <div className="sp-page pb-10">
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <h1 className="font-headline-md text-[19px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
              Rekap Presensi Unit
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
              {unit?.nama || 'Unit Sekolah'} • {periodeInfo.ringkas}
            </span>
          </div>
        </div>
      </section>

      <div className="px-4 flex flex-col gap-3.5">
        {/* Ringkasan KPI */}
        <section className="sp-card sp-bento-ice p-3.5">
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'Pegawai', nilai: summary.total, tone: 'text-sp-ink dark:text-white' },
              { label: 'Hadir', nilai: summary.hadir, tone: 'text-status-success-text' },
              { label: 'Telat', nilai: summary.terlambat, tone: 'text-status-warning-text' },
              { label: 'Rata²', nilai: `${summary.avgPct}%`, tone: 'text-primary' },
            ].map((item) => (
              <div key={item.label} className="sp-bento-tile p-2.5 flex flex-col items-center justify-center">
                <AnimatedNumber
                  value={item.nilai}
                  className={`text-[16px] font-bold leading-tight tabular-nums ${item.tone}`}
                />
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Filter Periode */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sp-x-scroll">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3.5 py-2 rounded-full text-[11.5px] font-semibold whitespace-nowrap border cursor-pointer ${
                period === p
                  ? 'bg-[var(--sp-min-navy)] text-white border-[var(--sp-min-navy)]'
                  : 'bg-white dark:bg-card text-slate-600 dark:text-slate-300 border-[var(--sp-min-line)]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        {/* Pemilih tanggal / bulan / tahun + Ekspor */}
        <div className="flex flex-wrap items-center gap-2">
          {period === 'Harian' && (
            <input
              type="date"
              value={tanggalHarian}
              onChange={(e) => setTanggalHarian(e.target.value)}
              className="flex-1 min-w-[140px] h-10 px-3 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white"
            />
          )}
          {period === 'Bulanan' && (
            <input
              type="month"
              value={bulan}
              onChange={(e) => setBulan(e.target.value)}
              className="flex-1 min-w-[140px] h-10 px-3 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white"
            />
          )}
          {period === 'Tahunan' && (
            <input
              type="number"
              min="2020"
              max="2100"
              value={tahun}
              onChange={(e) => setTahun(e.target.value)}
              className="flex-1 min-w-[120px] h-10 px-3 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white"
            />
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={!filtered.length}
            className="h-10 px-3.5 rounded-full bg-status-success-soft text-status-success-text border border-status-success-border text-[11.5px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
          >
            <Icon name="table_view" className="text-[15px]" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!filtered.length}
            className="h-10 px-3.5 rounded-full bg-status-danger-soft text-status-danger-text border border-status-danger-border text-[11.5px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
          >
            <Icon name="picture_as_pdf" className="text-[15px]" />
            <span>PDF</span>
          </button>
        </div>

        {/* Search */}
        <div className="relative">
          <Icon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-[17px]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama guru / NIY…"
            className="w-full h-11 pl-11 pr-4 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-[14px] text-sp-ink dark:text-white"
          />
        </div>

        <div className="flex justify-end px-0.5">
          <Link to="/rekap-dan-laporan" className="text-[11.5px] font-semibold text-primary inline-flex items-center gap-1">
            <span>Buka Tabel Lengkap (Desktop)</span>
            <Icon name="open_in_new" className="text-[13px]" />
          </Link>
        </div>

        {/* Daftar Pegawai */}
        <div className="flex flex-col gap-2.5">
          {filtered.length === 0 ? (
            <EmptyState
              ikon="summarize"
              judul="Belum ada data rekap"
              detail="Tidak ada pegawai yang cocok dengan filter atau unit ini."
            />
          ) : (
            filtered.map((r) => (
              <article key={r.id} className="sp-card p-3.5 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-sp-ink dark:text-white truncate">{r.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">NIY {r.niy}</p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--sp-min-ice)] text-primary border border-[var(--sp-min-ice-border)] text-[11px] font-bold tabular-nums shrink-0">
                    {r.persentaseKehadiran}%
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center pt-1.5 border-t border-[var(--sp-min-line)] text-[10.5px]">
                  <div>
                    <span className="block text-slate-500 dark:text-slate-400">Hadir</span>
                    <strong className="text-status-success-text tabular-nums">{r.hadir}</strong>
                  </div>
                  <div>
                    <span className="block text-slate-500 dark:text-slate-400">Telat</span>
                    <strong className="text-status-warning-text tabular-nums">{r.terlambat}</strong>
                  </div>
                  <div>
                    <span className="block text-slate-500 dark:text-slate-400">Izin</span>
                    <strong className="text-primary tabular-nums">{r.izinSakit}</strong>
                  </div>
                  <div>
                    <span className="block text-slate-500 dark:text-slate-400">Alpha</span>
                    <strong className="text-status-danger-text tabular-nums">{r.alpha}</strong>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
