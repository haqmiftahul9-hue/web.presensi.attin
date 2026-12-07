import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import * as XLSX from 'xlsx'
import DocumentPreviewPanel from '../../components/DocumentPreviewPanel.jsx'
import {
  exportStudentAttendanceLogPdf,
  exportStudentAttendanceLogWord,
  buildStudentAttendanceLogWordHtml,
  buildStudentAttendanceLogExcelSheets,
} from '../../services/studentAttendanceRecapService.js'
import {
  useSimPres,
  selectScopedStudentAttendances,
  selectScopedClasses,
  selectScopedStudents,
  selectScopedSubjects,
  selectActiveUnitLabel,
} from '../../store/simPresStore.jsx'

function KehadiranSiswaPage() {
  const { state } = useSimPres()
  const attendances = selectScopedStudentAttendances(state)
  const classes = selectScopedClasses(state)
  const students = selectScopedStudents(state)
  const subjects = selectScopedSubjects(state)
  const unitLabel = selectActiveUnitLabel(state)

  const [filterDate, setFilterDate] = useState('')
  const [filterClassId, setFilterClassId] = useState('all')
  const [filterMode, setFilterMode] = useState('all') // 'all' | 'homeroom_daily' | 'subject'
  const [filterStatus, setFilterStatus] = useState('all')
  const [previewFormat, setPreviewFormat] = useState(null) // null | 'excel' | 'word' | 'pdf'

  const studentMap = useMemo(() => new Map((state.students || []).map((s) => [s.id, s])), [state.students])
  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const subjectMap = useMemo(() => new Map((state.subjects || []).map((s) => [s.id, s])), [state.subjects])

  const filtered = useMemo(() => {
    return attendances
      .filter((a) => {
        if (filterDate && a.attendanceDate !== filterDate) return false
        if (filterClassId !== 'all' && a.classId !== filterClassId) return false
        if (filterMode !== 'all' && a.attendanceMode !== filterMode) return false
        if (filterStatus !== 'all' && a.status !== filterStatus) return false
        return true
      })
      .sort((a, b) => String(b.attendanceDate).localeCompare(String(a.attendanceDate)))
  }, [attendances, filterDate, filterClassId, filterMode, filterStatus])

  const summary = useMemo(() => {
    const count = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 }
    filtered.forEach((r) => {
      if (count[r.status] !== undefined) count[r.status] += 1
    })
    return count
  }, [filtered])

  const exportExcel = () => {
    const rows = filtered.map((r, i) => ({
      No: i + 1,
      Tanggal: r.attendanceDate,
      NIS: studentMap.get(r.studentId)?.nis || '-',
      'Nama Siswa': studentMap.get(r.studentId)?.fullName || '-',
      Kelas: classMap.get(r.classId)?.name || '-',
      Mode: r.attendanceMode === 'homeroom_daily' ? 'Harian Wali Kelas' : 'Per Mata Pelajaran',
      'Mata Pelajaran': r.subjectId ? (subjectMap.get(r.subjectId)?.name || '-') : 'Harian Kelas',
      Status: r.status,
      Catatan: r.notes || '-',
      'Dicatat Oleh': r.recordedByName || '-',
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Kehadiran Siswa')
    XLSX.writeFile(wb, `Rekap_Kehadiran_Siswa_${new Date().toISOString().slice(0, 10)}.xlsx`)
    toast.success('Rekap kehadiran siswa diekspor ke Excel.')
  }

  const resolveUnitExportCtx = () => {
    const unitId = state.selectedUnitId !== 'all' ? state.selectedUnitId : (state.currentUser?.unitId || 'all')
    const unitObj = unitId !== 'all' ? (state.units || []).find((u) => u.id === unitId) : null
    return { unitId, unitObj, settings: state.settings }
  }

  const exportWord = () => {
    exportStudentAttendanceLogWord({
      rows: filtered,
      unitLabel,
      ...resolveUnitExportCtx(),
      studentMap,
      classMap,
      subjectMap,
    })
    toast.success('Rekap kehadiran siswa diekspor ke Word (Portrait).')
  }

  const exportPdf = () => {
    exportStudentAttendanceLogPdf({
      rows: filtered,
      unitLabel,
      ...resolveUnitExportCtx(),
      studentMap,
      classMap,
      subjectMap,
    })
    toast.success('Rekap kehadiran siswa diekspor ke PDF (Portrait).')
  }

  const previewWordHtml = useMemo(() => {
    if (previewFormat !== 'word' && previewFormat !== 'pdf') return ''
    return buildStudentAttendanceLogWordHtml({
      rows: filtered,
      unitLabel,
      ...resolveUnitExportCtx(),
      studentMap,
      classMap,
      subjectMap,
    })
  }, [previewFormat, filtered, unitLabel, state.selectedUnitId, state.currentUser?.unitId, state.units, state.settings, studentMap, classMap, subjectMap])

  const previewExcelSheets = useMemo(() => {
    if (previewFormat !== 'excel') return []
    return buildStudentAttendanceLogExcelSheets({
      rows: filtered,
      studentMap,
      classMap,
      subjectMap,
    })
  }, [previewFormat, filtered, studentMap, classMap, subjectMap])

  const handleConfirmDownload = () => {
    if (previewFormat === 'excel') exportExcel()
    else if (previewFormat === 'word') exportWord()
    else if (previewFormat === 'pdf') exportPdf()
  }

  const statusBadge = (st) => {
    if (st === 'Hadir') return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
    if (st === 'Sakit') return 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
    if (st === 'Izin') return 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
    return 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
  }

  return (
    <div className="px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-6 w-full min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
        <div className="flex flex-col">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Kesiswaan</span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            <span className="text-foreground font-semibold">Kehadiran Siswa</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#323d8f]/10 border border-[#323d8f]/20 flex items-center justify-center text-[#323d8f] dark:text-primary shadow-xs">
              <span className="material-symbols-outlined text-[20px]">fact_check</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Pemantauan & Rekap Kehadiran Siswa
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Rekap absensi harian Wali Kelas dan absensi per mata pelajaran yang diinput oleh Guru
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewFormat((prev) => (prev === 'excel' ? null : 'excel'))}
            className={`h-9 px-3.5 rounded-xl border font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              previewFormat === 'excel'
                ? 'bg-[#323d8f] border-[#323d8f] text-white shadow-xs'
                : 'border-border bg-card hover:bg-accent text-foreground'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">table_view</span>
            <span>Ekspor Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewFormat((prev) => (prev === 'word' ? null : 'word'))}
            className={`h-9 px-3.5 rounded-xl border font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              previewFormat === 'word'
                ? 'bg-[#323d8f] border-[#323d8f] text-white shadow-xs'
                : 'border-border bg-card hover:bg-accent text-foreground'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">description</span>
            <span>Ekspor Word</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewFormat((prev) => (prev === 'pdf' ? null : 'pdf'))}
            className={`h-9 px-3.5 rounded-xl border font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              previewFormat === 'pdf'
                ? 'bg-[#323d8f] border-[#323d8f] text-white shadow-xs'
                : 'border-border bg-card hover:bg-accent text-foreground'
            }`}
          >
            <span className="material-symbols-outlined text-[17px]">picture_as_pdf</span>
            <span>Ekspor PDF</span>
          </button>
        </div>
      </div>

      {previewFormat && (
        <DocumentPreviewPanel
          format={previewFormat}
          orientation="portrait"
          previewHtml={previewWordHtml}
          excelSheets={previewExcelSheets}
          fileNameLabel={`Unit ${unitLabel} • ${filtered.length} Catatan`}
          onDownload={handleConfirmDownload}
          onClose={() => setPreviewFormat(null)}
        />
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-muted-foreground">Total Siswa Aktif</span>
          <div className="text-2xl font-bold text-foreground mt-1">{students.filter((s) => s.status === 'Aktif').length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-emerald-600">Hadir</span>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{summary.Hadir}</div>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-amber-600">Sakit</span>
          <div className="text-2xl font-bold text-amber-600 mt-1">{summary.Sakit}</div>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-blue-600">Izin</span>
          <div className="text-2xl font-bold text-blue-600 mt-1">{summary.Izin}</div>
        </div>
        <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs">
          <span className="text-[11px] font-semibold text-rose-600">Alpa</span>
          <div className="text-2xl font-bold text-rose-600 mt-1">{summary.Alpa}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-2xl p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          />
          <select
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Mode Input</option>
            <option value="homeroom_daily">Harian Kelas (Wali Kelas)</option>
            <option value="subject">Per Mata Pelajaran (Guru Mapel)</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground outline-none focus:border-[#323d8f]"
          >
            <option value="all">Semua Status</option>
            <option value="Hadir">Hadir</option>
            <option value="Sakit">Sakit</option>
            <option value="Izin">Izin</option>
            <option value="Alpa">Alpa</option>
          </select>
          {(filterDate || filterClassId !== 'all' || filterMode !== 'all' || filterStatus !== 'all') && (
            <button
              type="button"
              onClick={() => { setFilterDate(''); setFilterClassId('all'); setFilterMode('all'); setFilterStatus('all') }}
              className="h-9 px-3 rounded-xl text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Reset Filter
            </button>
          )}
        </div>
        <div className="text-xs text-muted-foreground">
          {filtered.length} catatan kehadiran
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <th className="py-3 px-4">Tanggal</th>
                <th className="py-3 px-4">Siswa</th>
                <th className="py-3 px-4">Kelas</th>
                <th className="py-3 px-4">Mode / Mata Pelajaran</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Catatan</th>
                <th className="py-3 px-4">Guru Pencatat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    Belum ada catatan kehadiran siswa pada filter ini.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const std = studentMap.get(r.studentId)
                  const cls = classMap.get(r.classId)
                  const sub = r.subjectId ? subjectMap.get(r.subjectId) : null
                  return (
                    <tr key={r.id} className="hover:bg-muted/25 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-foreground">{r.attendanceDate}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">{std?.fullName || 'Siswa'}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">NIS {std?.nis || '-'}</div>
                      </td>
                      <td className="py-3 px-4 font-medium text-foreground">{cls?.name || '-'}</td>
                      <td className="py-3 px-4">
                        {r.attendanceMode === 'homeroom_daily' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#323d8f]/10 text-[#323d8f] dark:text-primary font-semibold text-[11px]">
                            Harian Wali Kelas
                          </span>
                        ) : (
                          <div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold text-[11px]">
                              Mapel: {sub?.name || '-'}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${statusBadge(r.status)}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground max-w-xs">{r.notes || '-'}</td>
                      <td className="py-3 px-4 text-muted-foreground">{r.recordedByName || '-'}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

export default KehadiranSiswaPage
