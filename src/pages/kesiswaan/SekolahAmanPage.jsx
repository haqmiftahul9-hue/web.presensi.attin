import { useEffect, useMemo, useState } from 'react'
import { todayWibISO } from '../../utils/dateWib.js'
import toast from 'react-hot-toast'
import * as XLSX from 'xlsx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  useSimPres,
  selectAuthorizedSafeSchoolReports,
  selectSafeSchoolSettings,
  selectCurrentUser,
  selectCurrentUserRole,
  selectActiveUnitId,
  ROLE_SUPERADMIN,
  ROLE_KEPALA_SEKOLAH,
  ALL_UNITS,
  addActivityLog,
} from '../../store/simPresStore.jsx'
import {
  DEFAULT_SAFE_SCHOOL_LOCATIONS,
  SAFE_SCHOOL_CATEGORIES,
  SAFE_SCHOOL_STATUSES,
} from '../../data/academicStudentSeed.js'
import { resolveEvidenceSignedUrl } from '../../services/safeSchoolService.js'
import { encodeQrMatrix, QR_QUIET_ZONE, qrRenderSize } from '../../utils/qrcode.js'
import QRCodeSvg from '../../components/cards/QRCodeSvg.jsx'
import AccessDeniedPage from '../AccessDeniedPage.jsx'

const STATUS_BADGE = {
  Masuk: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  Diverifikasi: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  Ditangani: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  Selesai: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  'Tidak Terbukti': 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
}

function renderQrToCanvasDataUrl(text, sizePx = 800) {
  const matrix = encodeQrMatrix(text)
  if (!matrix || typeof document === 'undefined') return null
  const total = qrRenderSize(matrix)
  const cell = Math.floor(sizePx / total)
  const actual = cell * total
  const canvas = document.createElement('canvas')
  canvas.width = actual
  canvas.height = actual
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, actual, actual)
  ctx.fillStyle = '#111827'
  for (let r = 0; r < matrix.size; r++) {
    for (let c = 0; c < matrix.size; c++) {
      if (matrix.modules[r][c] === 1) {
        ctx.fillRect((c + QR_QUIET_ZONE) * cell, (r + QR_QUIET_ZONE) * cell, cell, cell)
      }
    }
  }
  return canvas.toDataURL('image/png')
}

function SekolahAmanPage({ compactMobile = false } = {}) {
  const { state, dispatch } = useSimPres()
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const activeUnitId = selectActiveUnitId(state)

  // Pertahanan lapis komponen: Admin Unit, Guru, dan Petugas Presensi ditolak total
  const isAuthorized = currentRole === ROLE_SUPERADMIN || currentRole === ROLE_KEPALA_SEKOLAH
  const reports = selectAuthorizedSafeSchoolReports(state)
  const settings = selectSafeSchoolSettings(state)

  const [tab, setTab] = useState('laporan') // 'laporan' | 'rekap' | 'setelan'

  // Filter Tab Laporan
  const [filterQuery, setFilterQuery] = useState('')
  const [filterCategory, setFilterCategory] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterLocation, setFilterLocation] = useState('all')
  const [filterUrgency, setFilterUrgency] = useState('all') // 'all' | 'urgent' | 'normal'
  const [filterStartDate, setFilterStartDate] = useState('')
  const [filterEndDate, setFilterEndDate] = useState('')

  // Detail & Tindak Lanjut Modal
  const [selectedReportId, setSelectedReportId] = useState(null)
  const [actionStatus, setActionStatus] = useState('Diverifikasi')
  const [actionInternalNote, setActionInternalNote] = useState('')
  const [actionPublicNote, setActionPublicNote] = useState('')
  const [evidenceUrls, setEvidenceUrls] = useState({})

  // Filter Tab Rekap
  const [recapStart, setRecapStart] = useState('')
  const [recapEnd, setRecapEnd] = useState('')
  const [recapStatus, setRecapStatus] = useState('all')

  // State Tab Setelan
  const [newLocation, setNewLocation] = useState('')
  const [welcomeMsg, setWelcomeMsg] = useState(() => settings?.welcomeMessage || '')

  const selectedReport = useMemo(
    () => reports.find((r) => r.id === selectedReportId) || null,
    [reports, selectedReportId]
  )

  useEffect(() => {
    if (!selectedReport) return
    setActionStatus(selectedReport.status || 'Masuk')
    setActionInternalNote(selectedReport.internalNotes || '')
    setActionPublicNote(selectedReport.publicNotes || '')

    let cancelled = false
    const loadUrls = async () => {
      const files = selectedReport.evidenceFiles || []
      const map = {}
      for (const ev of files) {
        try {
          const url = await resolveEvidenceSignedUrl(ev, currentRole)
          if (url) map[ev.id || ev.path] = url
        } catch {
          /* ignore */
        }
      }
      if (!cancelled) setEvidenceUrls(map)
    }
    loadUrls()
    return () => { cancelled = true }
  }, [selectedReport, currentRole])

  useEffect(() => {
    if (settings?.welcomeMessage !== undefined) {
      setWelcomeMsg(settings.welcomeMessage)
    }
  }, [settings?.welcomeMessage])

  const locationOptions = useMemo(() => {
    const fromSettings = settings?.locations || DEFAULT_SAFE_SCHOOL_LOCATIONS
    const fromReports = reports.map((r) => r.location).filter(Boolean)
    return Array.from(new Set([...fromSettings, ...fromReports]))
  }, [settings?.locations, reports])

  const filteredReports = useMemo(() => {
    const q = filterQuery.trim().toLowerCase()
    return reports
      .filter((r) => {
        if (filterCategory !== 'all' && r.category !== filterCategory) return false
        if (filterStatus !== 'all' && r.status !== filterStatus) return false
        if (filterLocation !== 'all' && r.location !== filterLocation) return false
        if (filterUrgency === 'urgent' && !r.isUrgent) return false
        if (filterUrgency === 'normal' && r.isUrgent) return false
        if (filterStartDate && r.incidentDate < filterStartDate) return false
        if (filterEndDate && r.incidentDate > filterEndDate) return false
        if (!q) return true
        return (
          String(r.ticketCode || '').toLowerCase().includes(q) ||
          String(r.chronology || '').toLowerCase().includes(q) ||
          String(r.category || '').toLowerCase().includes(q) ||
          String(r.location || '').toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        if (Boolean(b.isUrgent) !== Boolean(a.isUrgent)) return b.isUrgent ? 1 : -1
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      })
  }, [reports, filterQuery, filterCategory, filterStatus, filterLocation, filterUrgency, filterStartDate, filterEndDate])

  // Data untuk Tab Rekap & Ekspor
  const recapReports = useMemo(() => {
    return reports.filter((r) => {
      if (recapStart && r.incidentDate < recapStart) return false
      if (recapEnd && r.incidentDate > recapEnd) return false
      if (recapStatus !== 'all' && r.status !== recapStatus) return false
      return true
    })
  }, [reports, recapStart, recapEnd, recapStatus])

  const statsByCategory = useMemo(() => {
    return SAFE_SCHOOL_CATEGORIES.map((cat) => ({
      label: cat,
      count: recapReports.filter((r) => r.category === cat).length,
    }))
  }, [recapReports])

  const statsByStatus = useMemo(() => {
    return SAFE_SCHOOL_STATUSES.map((st) => ({
      label: st,
      count: recapReports.filter((r) => r.status === st).length,
    }))
  }, [recapReports])

  const statsByLocation = useMemo(() => {
    const map = new Map()
    recapReports.forEach((r) => {
      const k = r.location || 'Lainnya'
      map.set(k, (map.get(k) || 0) + 1)
    })
    return Array.from(map.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
  }, [recapReports])

  const statsByMonth = useMemo(() => {
    const map = new Map()
    recapReports.forEach((r) => {
      const ym = String(r.incidentDate || r.createdAt || '').slice(0, 7) || 'Lainnya'
      map.set(ym, (map.get(ym) || 0) + 1)
    })
    return Array.from(map.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [recapReports])

  // URL Publik Portal Sekolah Aman
  const publicPortalUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://attinsmart.attin.sch.id'
    const unitParam =
      currentRole === ROLE_KEPALA_SEKOLAH
        ? currentUser?.unitId
        : (activeUnitId !== ALL_UNITS ? activeUnitId : null)
    return unitParam ? `${origin}/lapor-sekolah-aman?unit=${encodeURIComponent(unitParam)}` : `${origin}/lapor-sekolah-aman`
  }, [currentRole, currentUser?.unitId, activeUnitId])

  if (!isAuthorized) {
    return <AccessDeniedPage />
  }

  const handleSaveFollowUp = (e) => {
    e.preventDefault()
    if (!selectedReport) return
    dispatch({
      type: 'UPDATE_SAFE_SCHOOL_REPORT',
      payload: {
        id: selectedReport.id,
        status: actionStatus,
        internalNote: actionInternalNote.trim(),
        publicNote: actionPublicNote.trim(),
        actorName: currentUser?.name || currentRole,
        actorRole: currentRole,
      },
    })
    addActivityLog(
      dispatch,
      state,
      'Ubah',
      `Sekolah Aman • ${selectedReport.ticketCode}`,
      `Memperbarui status laporan ${selectedReport.ticketCode} menjadi ${actionStatus}`,
      currentUser?.name,
      currentRole,
      selectedReport.unitId
    )
    toast.success(`Tindak lanjut laporan ${selectedReport.ticketCode} berhasil disimpan.`)
    setSelectedReportId(null)
  }

  const handleExportExcel = () => {
    const rows = recapReports.map((r, i) => ({
      No: i + 1,
      'Kode Tiket': r.ticketCode,
      'Tanggal Kejadian': r.incidentDate,
      'Waktu Kejadian': r.incidentTimePeriod,
      Kategori: r.category,
      Lokasi: r.location,
      'Detail Lokasi': r.locationDetail || '-',
      'Peran Pelapor': r.reporterRole,
      Identitas: r.isAnonymous ? 'Anonim' : `${r.reporterName || '-'} (${r.reporterRelationDetail || '-'})`,
      Urgensi: r.isUrgent ? 'Mendesak' : 'Reguler',
      Status: r.status,
      'Catatan Publik': r.publicNotes || '-',
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Sekolah Aman')
    XLSX.writeFile(wb, `Rekap_Sekolah_Aman_${todayWibISO()}.xlsx`)
    toast.success('Rekap laporan Sekolah Aman diekspor ke Excel.')
  }

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape' })
    doc.setFontSize(14)
    doc.text('REKAPITULASI LAPORAN SEKOLAH AMAN', 14, 15)
    doc.setFontSize(9.5)
    doc.text(`Dicetak oleh: ${currentUser?.name || currentRole} | Total Laporan: ${recapReports.length}`, 14, 21)
    autoTable(doc, {
      startY: 26,
      head: [['No', 'Kode Tiket', 'Tanggal', 'Kategori', 'Lokasi', 'Pelapor', 'Urgensi', 'Status']],
      body: recapReports.map((r, i) => [
        i + 1,
        r.ticketCode,
        r.incidentDate,
        r.category,
        r.location,
        r.isAnonymous ? 'Anonim' : (r.reporterName || '-'),
        r.isUrgent ? 'Mendesak' : 'Reguler',
        r.status,
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [50, 61, 143] },
    })
    doc.save(`Rekap_Sekolah_Aman_${todayWibISO()}.pdf`)
    toast.success('Rekap laporan Sekolah Aman diekspor ke PDF.')
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicPortalUrl)
      toast.success('Tautan Portal Sekolah Aman disalin ke clipboard.')
    } catch {
      toast.error('Gagal menyalin tautan otomatis.')
    }
  }

  const handleDownloadQrPng = () => {
    const dataUrl = renderQrToCanvasDataUrl(publicPortalUrl, 900)
    if (!dataUrl) {
      toast.error('Gagal membuat gambar QR.')
      return
    }
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = 'QR_Portal_Sekolah_Aman.png'
    a.click()
    toast.success('Kode QR PNG berhasil diunduh.')
  }

  const handlePrintQrPosterPdf = () => {
    const qrDataUrl = renderQrToCanvasDataUrl(publicPortalUrl, 800)
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    // Header biru #323d8f
    doc.setFillColor(50, 61, 143)
    doc.rect(0, 0, 210, 48, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFontSize(22)
    doc.setFont('helvetica', 'bold')
    doc.text('KANAL RESMI SEKOLAH AMAN', 105, 22, { align: 'center' })
    doc.setFontSize(11)
    doc.setFont('helvetica', 'normal')
    doc.text('Aman, Rahasia, dan Terlindungi • Anti Perundungan & Kekerasan', 105, 32, { align: 'center' })

    doc.setTextColor(30, 41, 59)
    doc.setFontSize(14)
    doc.setFont('helvetica', 'bold')
    doc.text('Mengalami atau Melihat Perundungan / Kekerasan?', 105, 66, { align: 'center' })
    doc.setFontSize(11)
    doc.setFont('helvetica', 'normal')
    doc.text('Pindai Kode QR di bawah ini untuk membuat laporan (bisa secara ANONIM)', 105, 75, { align: 'center' })
    doc.text('atau memantau status penanganan laporan Anda.', 105, 81, { align: 'center' })

    if (qrDataUrl) {
      doc.setDrawColor(50, 61, 143)
      doc.setLineWidth(0.8)
      doc.roundedRect(52, 92, 106, 106, 6, 6)
      doc.addImage(qrDataUrl, 'PNG', 57, 97, 96, 96)
    }

    doc.setFontSize(10)
    doc.setTextColor(71, 85, 105)
    doc.text('Atau buka tautan berikut di browser HP Anda:', 105, 214, { align: 'center' })
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(50, 61, 143)
    doc.text(publicPortalUrl, 105, 222, { align: 'center' })

    doc.setFillColor(241, 245, 249)
    doc.roundedRect(20, 236, 170, 38, 4, 4, 'F')
    doc.setTextColor(30, 41, 59)
    doc.setFontSize(10)
    doc.setFont('helvetica', 'bold')
    doc.text('Jaminan Kerahasiaan Sekolah:', 28, 246)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.text('• Identitas pelapor anonim tidak direkam dan dilindungi sepenuhnya.', 28, 254)
    doc.text('• Laporan hanya dapat diakses oleh Kepala Sekolah dan Superadmin Yayasan.', 28, 261)
    doc.text('• Simpan Kode Tiket unik setelah melapor untuk memantau tindak lanjut.', 28, 268)

    doc.save('Poster_QR_Sekolah_Aman.pdf')
    toast.success('Poster QR Sekolah Aman (PDF A4) siap dicetak.')
  }

  const handleToggleChannel = () => {
    const nextActive = !(settings?.isChannelActive !== false)
    dispatch({
      type: 'UPDATE_SAFE_SCHOOL_SETTINGS',
      payload: { isChannelActive: nextActive },
    })
    toast.success(nextActive ? 'Kanal pelaporan publik diaktifkan.' : 'Kanal pelaporan publik dinonaktifkan sementara.')
  }

  const handleAddLocation = () => {
    const clean = newLocation.trim()
    if (!clean) return
    const currentLocs = settings?.locations || DEFAULT_SAFE_SCHOOL_LOCATIONS
    if (currentLocs.some((l) => l.toLowerCase() === clean.toLowerCase())) {
      toast.error('Lokasi tersebut sudah ada.')
      return
    }
    dispatch({
      type: 'UPDATE_SAFE_SCHOOL_SETTINGS',
      payload: { locations: [...currentLocs, clean] },
    })
    setNewLocation('')
    toast.success(`Lokasi "${clean}" ditambahkan & tersinkron ke Portal Publik.`)
  }

  const handleRemoveLocation = (loc) => {
    const currentLocs = settings?.locations || DEFAULT_SAFE_SCHOOL_LOCATIONS
    if (currentLocs.length <= 1) {
      toast.error('Minimal harus tersisa 1 lokasi.')
      return
    }
    dispatch({
      type: 'UPDATE_SAFE_SCHOOL_SETTINGS',
      payload: { locations: currentLocs.filter((l) => l !== loc) },
    })
    toast.success(`Lokasi "${loc}" dihapus.`)
  }

  const handleSaveWelcomeMsg = () => {
    dispatch({
      type: 'UPDATE_SAFE_SCHOOL_SETTINGS',
      payload: { welcomeMessage: welcomeMsg.trim() },
    })
    toast.success('Pesan pembuka portal diperbarui.')
  }

  const urgentOpenCount = reports.filter((r) => r.isUrgent && !['Selesai', 'Tidak Terbukti'].includes(r.status)).length
  const incomingCount = reports.filter((r) => r.status === 'Masuk').length

  return (
    <div className={`${compactMobile ? 'px-4 py-3' : 'px-4 sm:px-6 lg:px-space-xl py-space-lg'} flex flex-col gap-5 w-full min-w-0`}>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
        <div className="flex flex-col">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Kesiswaan</span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            <span className="text-foreground font-semibold">Sekolah Aman (Rahasia)</span>
          </nav>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-9 h-9 rounded-xl bg-[#323d8f] text-white flex items-center justify-center shadow-xs">
              <span className="material-symbols-outlined text-[20px]">shield_with_heart</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Dashboard Sekolah Aman
            </h1>
            {urgentOpenCount > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-bold animate-pulse">
                {urgentOpenCount} Laporan Mendesak
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Akses eksklusif Superadmin & Kepala Sekolah • Penanganan laporan perundungan, kekerasan, & kanal QR publik
          </p>
        </div>

        {/* Sub-menu Tab */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-card border border-border self-start md:self-auto flex-wrap">
          {[
            { id: 'laporan', label: `Laporan (${reports.length})`, icon: 'inbox' },
            { id: 'rekap', label: 'Rekap & Ekspor', icon: 'bar_chart' },
            { id: 'setelan', label: 'Setelan & QR', icon: 'qr_code_2' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                tab === t.id ? 'bg-[#323d8f] text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: LAPORAN */}
      {tab === 'laporan' && (
        <div className="flex flex-col gap-4">
          {/* Quick Stat Pills */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-muted-foreground">Total Laporan</span>
              <div className="text-xl font-bold text-foreground mt-0.5">{reports.length}</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-red-500/5 border border-red-500/25">
              <span className="text-[11px] font-bold text-red-600">Mendesak (Aktif)</span>
              <div className="text-xl font-bold text-red-600 mt-0.5">{urgentOpenCount}</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-blue-500/5 border border-blue-500/25">
              <span className="text-[11px] font-semibold text-blue-600">Status Masuk</span>
              <div className="text-xl font-bold text-blue-600 mt-0.5">{incomingCount}</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/25">
              <span className="text-[11px] font-semibold text-emerald-600">Selesai</span>
              <div className="text-xl font-bold text-emerald-600 mt-0.5">
                {reports.filter((r) => r.status === 'Selesai').length}
              </div>
            </div>
          </div>

          {/* Filter Lengkap */}
          <div className="bg-card border border-border rounded-2xl p-3.5 flex flex-wrap items-center gap-2.5 text-xs">
            <input
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Cari kode tiket (SA-...) atau isi kronologi..."
              className="h-9 px-3 w-56 max-w-full rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
            />
            <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="h-9 px-2.5 rounded-xl border border-input bg-background">
              <option value="all">Semua Jenis Kejadian</option>
              {SAFE_SCHOOL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 px-2.5 rounded-xl border border-input bg-background">
              <option value="all">Semua Status</option>
              {SAFE_SCHOOL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={filterLocation} onChange={(e) => setFilterLocation(e.target.value)} className="h-9 px-2.5 rounded-xl border border-input bg-background">
              <option value="all">Semua Lokasi</option>
              {locationOptions.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <select value={filterUrgency} onChange={(e) => setFilterUrgency(e.target.value)} className="h-9 px-2.5 rounded-xl border border-input bg-background">
              <option value="all">Semua Urgensi</option>
              <option value="urgent">Mendesak Saja</option>
              <option value="normal">Reguler</option>
            </select>
            <input type="date" value={filterStartDate} onChange={(e) => setFilterStartDate(e.target.value)} title="Dari Tanggal" className="h-9 px-2.5 rounded-xl border border-input bg-background" />
            <input type="date" value={filterEndDate} onChange={(e) => setFilterEndDate(e.target.value)} title="Sampai Tanggal" className="h-9 px-2.5 rounded-xl border border-input bg-background" />
          </div>

          {/* Daftar Laporan */}
          <div className="flex flex-col gap-3">
            {filteredReports.length === 0 ? (
              <div className="bg-card border border-border rounded-2xl p-10 text-center text-xs text-muted-foreground">
                Tidak ada laporan Sekolah Aman yang sesuai filter.
              </div>
            ) : (
              filteredReports.map((r) => (
                <div
                  key={r.id}
                  onClick={() => setSelectedReportId(r.id)}
                  className={`bg-card rounded-2xl p-4 border transition-all cursor-pointer hover:shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    r.isUrgent
                      ? 'border-red-500/60 bg-red-500/[0.03] ring-1 ring-red-500/20'
                      : 'border-border'
                  }`}
                >
                  <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-xs text-[#323d8f] dark:text-primary bg-[#323d8f]/10 px-2 py-0.5 rounded-md">
                        {r.ticketCode}
                      </span>
                      {r.isUrgent && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[10.5px] font-bold">
                          <span className="material-symbols-outlined text-[13px]">priority_high</span>
                          MENDESAK
                        </span>
                      )}
                      <span className={`px-2.5 py-0.5 rounded-full border text-[10.5px] font-bold ${STATUS_BADGE[r.status] || STATUS_BADGE.Masuk}`}>
                        {r.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-muted text-[10.5px] font-semibold text-foreground">
                        {r.isAnonymous ? 'Pelapor: Anonim' : `Pelapor: ${r.reporterName}`}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-bold text-foreground">{r.category}</span>
                      <span className="text-muted-foreground">•</span>
                      <span className="text-muted-foreground">{r.location}{r.locationDetail ? ` (${r.locationDetail})` : ''}</span>
                      <span className="text-muted-foreground">•</span>
                      <span className="text-muted-foreground">{r.incidentDate} ({r.incidentTimePeriod})</span>
                    </div>

                    <p className="text-xs text-muted-foreground line-clamp-2">{r.chronology}</p>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setSelectedReportId(r.id) }}
                    className="shrink-0 h-9 px-3.5 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-center cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">visibility</span>
                    <span>Detail & Tindak Lanjut</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: REKAP DAN EKSPOR */}
      {tab === 'rekap' && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-2xl p-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <input type="date" value={recapStart} onChange={(e) => setRecapStart(e.target.value)} className="h-9 px-3 rounded-xl border border-input bg-background" />
              <span>s/d</span>
              <input type="date" value={recapEnd} onChange={(e) => setRecapEnd(e.target.value)} className="h-9 px-3 rounded-xl border border-input bg-background" />
              <select value={recapStatus} onChange={(e) => setRecapStatus(e.target.value)} className="h-9 px-3 rounded-xl border border-input bg-background">
                <option value="all">Semua Status</option>
                {SAFE_SCHOOL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleExportExcel} className="h-9 px-3.5 rounded-xl border border-border bg-background hover:bg-accent font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <span className="material-symbols-outlined text-[16px]">table_view</span>
                <span>Ekspor Excel</span>
              </button>
              <button type="button" onClick={handleExportPdf} className="h-9 px-3.5 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
                <span>Ekspor PDF</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Per Jenis Kejadian */}
            <div className="bg-card border border-border rounded-2xl p-5 flex flex-col gap-3">
              <h3 className="text-sm font-bold text-foreground">Laporan per Jenis Kejadian</h3>
              {statsByCategory.map((item) => {
                const max = Math.max(1, ...statsByCategory.map((x) => x.count))
                const pct = Math.round((item.count / max) * 100)
                return (
                  <div key={item.label} className="flex flex-col gap-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-foreground">{item.label}</span>
                      <span className="font-bold text-[#323d8f] dark:text-primary">{item.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full bg-[#323d8f]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Per Status & Tren Bulanan */}
            <div className="flex flex-col gap-4">
              <div className="bg-card border border-border rounded-2xl p-5 flex flex-col gap-3">
                <h3 className="text-sm font-bold text-foreground">Laporan per Status</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {statsByStatus.map((item) => (
                    <div key={item.label} className="p-3 rounded-xl bg-muted/40 border border-border">
                      <span className="text-[11px] text-muted-foreground font-medium">{item.label}</span>
                      <div className="text-lg font-bold text-foreground mt-0.5">{item.count}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-card border border-border rounded-2xl p-5 flex flex-col gap-3">
                <h3 className="text-sm font-bold text-foreground">Laporan per Lokasi & Tren Bulanan</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-bold text-muted-foreground uppercase">Berdasarkan Lokasi</span>
                    {statsByLocation.length === 0 ? <span className="text-muted-foreground">-</span> : statsByLocation.map((l) => (
                      <div key={l.label} className="flex justify-between py-1 border-b border-border/60">
                        <span>{l.label}</span>
                        <span className="font-bold">{l.count}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-bold text-muted-foreground uppercase">Tren Bulanan</span>
                    {statsByMonth.length === 0 ? <span className="text-muted-foreground">-</span> : statsByMonth.map((m) => (
                      <div key={m.label} className="flex justify-between py-1 border-b border-border/60">
                        <span className="font-mono">{m.label}</span>
                        <span className="font-bold text-[#323d8f] dark:text-primary">{m.count} laporan</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SETELAN & KANAL QR PUBLIK */}
      {tab === 'setelan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Kanal Publik & QR Code */}
          <div className="lg:col-span-6 bg-card border border-border rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-border">
              <div>
                <h2 className="text-sm font-bold text-foreground">Kanal Lapor Publik (Tanpa Login)</h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Tautan & Kode QR siap pasang di lingkungan sekolah
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleChannel}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                  settings?.isChannelActive !== false
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                }`}
              >
                {settings?.isChannelActive !== false ? 'Kanal AKTIF' : 'Kanal NONAKTIF'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="p-3 bg-white rounded-2xl border-2 border-[#323d8f]/20 shadow-sm shrink-0">
                <QRCodeSvg value={publicPortalUrl} className="w-40 h-40 text-[#111827]" title="QR Portal Sekolah Aman" />
              </div>
              <div className="flex flex-col gap-2.5 flex-1 min-w-0 w-full text-xs">
                <div>
                  <span className="text-[11px] font-semibold text-muted-foreground block mb-1">Tautan Portal Publik</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={publicPortalUrl}
                      className="flex-1 h-9 px-3 rounded-xl border border-input bg-muted/50 text-[11px] font-mono text-foreground"
                    />
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="h-9 px-3 rounded-xl bg-[#323d8f] text-white font-semibold shrink-0 cursor-pointer"
                    >
                      Salin Tautan
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadQrPng}
                    className="h-9 px-3.5 rounded-xl border border-border bg-background hover:bg-accent font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[17px]">download</span>
                    <span>Unduh QR (PNG)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintQrPosterPdf}
                    className="h-9 px-3.5 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[17px]">print</span>
                    <span>Cetak Poster QR</span>
                  </button>
                </div>

                <a
                  href="/lapor-sekolah-aman"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11.5px] font-semibold text-[#323d8f] dark:text-primary hover:underline inline-flex items-center gap-1 mt-1"
                >
                  <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                  <span>Buka Pratinjau Portal Publik di Tab Baru</span>
                </a>
              </div>
            </div>

            <div className="pt-3 border-t border-border flex flex-col gap-2 text-xs">
              <label className="font-semibold text-foreground">Pesan Sambutan Portal Publik</label>
              <textarea
                rows={2}
                value={welcomeMsg}
                onChange={(e) => setWelcomeMsg(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
              />
              <button
                type="button"
                onClick={handleSaveWelcomeMsg}
                className="self-end h-8 px-3.5 rounded-xl bg-[#323d8f] text-white font-semibold cursor-pointer"
              >
                Simpan Pesan
              </button>
            </div>
          </div>

          {/* Daftar Pilihan Lokasi Sekolah */}
          <div className="lg:col-span-6 bg-card border border-border rounded-2xl p-5 flex flex-col gap-4">
            <div className="pb-3 border-b border-border">
              <h2 className="text-sm font-bold text-foreground">Daftar Lokasi Sekolah (Tersinkron ke Portal Lapor)</h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Pilihan lokasi ini langsung muncul pada Langkah 3 formulir pelaporan publik.
              </p>
            </div>

            <div className="flex gap-2 text-xs">
              <input
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="Tambah lokasi baru (misal: Perpustakaan, Masjid)..."
                className="flex-1 h-9 px-3 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
              />
              <button
                type="button"
                onClick={handleAddLocation}
                className="h-9 px-4 rounded-xl bg-[#323d8f] text-white font-semibold cursor-pointer"
              >
                + Tambah
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {(settings?.locations || DEFAULT_SAFE_SCHOOL_LOCATIONS).map((loc) => (
                <div
                  key={loc}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-muted/50 border border-border text-xs font-medium text-foreground"
                >
                  <span>{loc}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveLocation(loc)}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                    title="Hapus lokasi"
                  >
                    <span className="material-symbols-outlined text-[15px]">close</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Laporan & Tindak Lanjut */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setSelectedReportId(null)}>
          <div className="w-full max-w-3xl max-h-[90vh] bg-card border border-border rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-sp-rise" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-[#323d8f] text-white shrink-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono font-bold text-sm">{selectedReport.ticketCode}</span>
                {selectedReport.isUrgent && (
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10.5px] font-bold">MENDESAK</span>
                )}
                <span className="px-2 py-0.5 rounded-full bg-white/15 text-white text-[10.5px] font-semibold">
                  {selectedReport.status}
                </span>
              </div>
              <button type="button" onClick={() => setSelectedReportId(null)} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-5 text-xs">
              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-muted/40 border border-border">
                <div>
                  <span className="text-[10.5px] font-bold text-muted-foreground uppercase">Jenis Kejadian</span>
                  <div className="font-bold text-foreground mt-0.5">{selectedReport.category}</div>
                </div>
                <div>
                  <span className="text-[10.5px] font-bold text-muted-foreground uppercase">Peran & Keterlibatan Pelapor</span>
                  <div className="font-semibold text-foreground mt-0.5">
                    {selectedReport.reporterRole} • {selectedReport.involvementType}
                  </div>
                </div>
                <div>
                  <span className="text-[10.5px] font-bold text-muted-foreground uppercase">Waktu Kejadian</span>
                  <div className="font-medium text-foreground mt-0.5">
                    {selectedReport.incidentDate} ({selectedReport.incidentTimePeriod})
                  </div>
                </div>
                <div>
                  <span className="text-[10.5px] font-bold text-muted-foreground uppercase">Lokasi Kejadian</span>
                  <div className="font-medium text-foreground mt-0.5">
                    {selectedReport.location}{selectedReport.locationDetail ? ` — ${selectedReport.locationDetail}` : ''}
                  </div>
                </div>
              </div>

              {/* Identitas Pelapor */}
              <div className="p-3.5 rounded-2xl border border-border bg-background">
                <span className="text-[10.5px] font-bold text-muted-foreground uppercase block mb-1">Identitas Pelapor</span>
                {selectedReport.isAnonymous ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800 text-white text-[11px] font-bold">
                    <span className="material-symbols-outlined text-[14px]">visibility_off</span>
                    Anonim (Identitas Dirahasiakan Pelapor)
                  </span>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div><span className="text-muted-foreground">Nama:</span> <strong className="text-foreground">{selectedReport.reporterName}</strong></div>
                    <div><span className="text-muted-foreground">No. HP/WA:</span> <strong className="text-foreground">{selectedReport.reporterPhone}</strong></div>
                    <div><span className="text-muted-foreground">Hubungan/Kelas:</span> <strong className="text-foreground">{selectedReport.reporterRelationDetail || '-'}</strong></div>
                  </div>
                )}
              </div>

              {/* Kronologi */}
              <div>
                <span className="text-[10.5px] font-bold text-muted-foreground uppercase block mb-1.5">Kronologi Kejadian</span>
                <div className="p-3.5 rounded-2xl border border-border bg-background whitespace-pre-wrap leading-relaxed text-foreground">
                  {selectedReport.chronology}
                </div>
              </div>

              {/* Pihak Terlibat */}
              {Array.isArray(selectedReport.involvedParties) && selectedReport.involvedParties.length > 0 && (
                <div>
                  <span className="text-[10.5px] font-bold text-muted-foreground uppercase block mb-1.5">Pihak yang Terlibat</span>
                  <div className="flex flex-col gap-1.5">
                    {selectedReport.involvedParties.map((p, idx) => (
                      <div key={idx} className="px-3 py-2 rounded-xl border border-border bg-muted/30 flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{p.nameOrTrait || '-'}</span>
                        <span className="text-muted-foreground">{[p.className, p.partyRole].filter(Boolean).join(' • ') || '-'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Lampiran Bukti Foto */}
              {Array.isArray(selectedReport.evidenceFiles) && selectedReport.evidenceFiles.length > 0 && (
                <div>
                  <span className="text-[10.5px] font-bold text-muted-foreground uppercase block mb-1.5">
                    Lampiran Bukti Foto ({selectedReport.evidenceFiles.length})
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {selectedReport.evidenceFiles.map((ev, idx) => {
                      const url = evidenceUrls[ev.id || ev.path] || ev.previewDataUrl
                      return (
                        <div key={idx} className="rounded-xl border border-border overflow-hidden bg-muted/30 p-1.5">
                          {url ? (
                            <a href={url} target="_blank" rel="noreferrer">
                              <img src={url} alt={ev.name || 'Bukti'} className="w-full h-28 object-cover rounded-lg" />
                            </a>
                          ) : (
                            <div className="h-28 flex items-center justify-center text-muted-foreground text-[11px]">
                              {ev.name || 'Lampiran terenkripsi'}
                            </div>
                          )}
                          <div className="text-[10px] text-muted-foreground truncate mt-1 px-1">{ev.name}</div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Form Tindak Lanjut */}
              <form onSubmit={handleSaveFollowUp} className="p-4 rounded-2xl border-2 border-[#323d8f]/25 bg-[#323d8f]/[0.03] flex flex-col gap-3">
                <h3 className="text-xs font-bold text-[#323d8f] dark:text-primary flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[17px]">gavel</span>
                  <span>Form Tindak Lanjut & Pembaruan Status</span>
                </h3>

                <div>
                  <label className="block font-semibold text-foreground mb-1">Ubah Status Laporan</label>
                  <select
                    value={actionStatus}
                    onChange={(e) => setActionStatus(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                  >
                    {SAFE_SCHOOL_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Catatan Internal <span className="font-normal text-muted-foreground">(Rahasia Sekolah — TIDAK terlihat oleh pelapor)</span>
                  </label>
                  <textarea
                    rows={2}
                    value={actionInternalNote}
                    onChange={(e) => setActionInternalNote(e.target.value)}
                    placeholder="Catat hasil investigasi, pihak yang dipanggil, atau langkah internal..."
                    className="w-full p-2.5 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Catatan Publik <span className="font-normal text-emerald-700 dark:text-emerald-400">(Tampil saat pelapor Cek Status)</span>
                  </label>
                  <textarea
                    rows={2}
                    value={actionPublicNote}
                    onChange={(e) => setActionPublicNote(e.target.value)}
                    placeholder="Pesan perkembangan yang aman dibaca pelapor saat mengecek Kode Tiket..."
                    className="w-full p-2.5 rounded-xl border border-input bg-background outline-none focus:border-[#323d8f]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setSelectedReportId(null)} className="h-9 px-4 rounded-xl border border-border bg-background font-semibold cursor-pointer">
                    Tutup
                  </button>
                  <button type="submit" className="h-9 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold cursor-pointer">
                    Simpan Tindak Lanjut
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default SekolahAmanPage
