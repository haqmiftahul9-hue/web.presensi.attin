import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import DocumentPreviewPanel from '../components/DocumentPreviewPanel.jsx'
import {
  useSimPres,
  selectScopedGateDutySchedules,
  selectScopedGateDutyAttendances,
  selectScopedGateDutyLogs,
  selectVisibleUnits,
  selectActiveUnitId,
  selectCurrentUser,
  selectCurrentUserRole,
  selectSelfStaff,
  selectUnitGateDutySettings,
  selectCanManageGateDuty,
  hasPermission,
  addActivityLog,
  ALL_UNITS,
} from '../store/simPresStore.jsx'
import {
  DAYS_OF_WEEK,
  GATE_LOG_TYPES,
  GATE_DUTY_LABEL,
  GATE_DUTY_DEFAULT_START_TIME,
  GATE_DUTY_CUTOFF_TIME,
  GATE_QUICK_LOG_PRESETS,
} from '../data/academicStudentSeed.js'
import { newRecordId } from '../services/schoolModulesService.js'
import { extractZonedParts } from '../services/antiFakeTimeService.js'
import {
  GATE_RECAP_PERIODS,
  buildUnitGateDutyRecap,
  buildUnitGateDutyWordHtml,
  buildUnitGateDutyExcelSheets,
  exportUnitGateDutyPdf,
  exportUnitGateDutyWord,
  exportUnitGateDutyExcel,
  formatTanggalShort,
} from '../services/gateDutyRecapService.js'

function PiketGerbangPage() {
  const { state, dispatch } = useSimPres()
  const schedules = selectScopedGateDutySchedules(state)
  const attendances = selectScopedGateDutyAttendances(state)
  const logs = selectScopedGateDutyLogs(state)
  const visibleUnits = selectVisibleUnits(state)
  const activeUnitId = selectActiveUnitId(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const selfStaff = selectSelfStaff(state)

  const canManageSchedule =
    selectCanManageGateDuty(state) ||
    hasPermission(state, currentRole, 'piketGerbang', 'edit') ||
    hasPermission(state, currentRole, 'piketGerbang', 'delete')

  const defaultUnitId = activeUnitId !== ALL_UNITS ? activeUnitId : (visibleUnits[0]?.id || 'sd')
  const unitObj = useMemo(
    () => (state.units || []).find((u) => u.id === defaultUnitId) || null,
    [state.units, defaultUnitId],
  )
  const unitSettings = selectUnitGateDutySettings(state, defaultUnitId)

  const zonedToday = useMemo(() => extractZonedParts(Date.now(), 'WIB'), [])
  const [tab, setTab] = useState('rekap') // 'rekap' | 'jadwal' | 'pencatatan'

  // Form Jadwal Piket (Multi-hari, batas maksimal 07:15 WIB tanpa toleransi)
  const [showScheduleModal, setShowScheduleModal] = useState(false)
  const [editingSchedule, setEditingSchedule] = useState(null)
  const [schForm, setSchForm] = useState({
    unitId: defaultUnitId,
    staffId: '',
    selectedDays: [1, 3, 5],
    notes: '',
  })

  // Form Log Kejadian Gerbang (Opsional)
  const [logForm, setLogForm] = useState({
    unitId: defaultUnitId,
    logDate: zonedToday.tanggalISO,
    logType: 'Siswa Terlambat',
    studentId: '',
    lateMinutes: 10,
    reason: '',
    followUp: '',
  })

  // Filter Rekap (Harian / Bulanan / Rentang Tanggal)
  const [periodType, setPeriodType] = useState('daily')
  const [filterDate, setFilterDate] = useState(zonedToday.tanggalISO)
  const [filterMonth, setFilterMonth] = useState(zonedToday.tanggalISO.slice(0, 7))
  const [filterStartDate, setFilterStartDate] = useState(`${zonedToday.tanggalISO.slice(0, 7)}-01`)
  const [filterEndDate, setFilterEndDate] = useState(zonedToday.tanggalISO)
  const [filterStaffId, setFilterStaffId] = useState('all')
  const [includeLogsPdf, setIncludeLogsPdf] = useState(true)
  const [previewFormat, setPreviewFormat] = useState(null) // null | 'excel' | 'word' | 'pdf'

  // Modal Pengaturan Pos Gerbang & Wakasek
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [cfgForm, setCfgForm] = useState({
    unitId: defaultUnitId,
    useCustomLocation: Boolean(unitSettings.useCustomLocation),
    gateLocationName: unitSettings.gateLocationName || 'Pos Gerbang Sekolah',
    customLatitude: unitSettings.customLatitude ?? unitObj?.latitude ?? '',
    customLongitude: unitSettings.customLongitude ?? unitObj?.longitude ?? '',
    customRadiusMeters: unitSettings.customRadiusMeters || unitObj?.radius || 75,
    vicePrincipalStaffIds: unitSettings.vicePrincipalStaffIds || [],
    vicePrincipalTitle: unitSettings.vicePrincipalTitle || 'Wakil Kepala Sekolah',
  })

  useEffect(() => {
    setCfgForm({
      unitId: defaultUnitId,
      useCustomLocation: Boolean(unitSettings.useCustomLocation),
      gateLocationName: unitSettings.gateLocationName || 'Pos Gerbang Sekolah',
      customLatitude: unitSettings.customLatitude ?? unitObj?.latitude ?? '',
      customLongitude: unitSettings.customLongitude ?? unitObj?.longitude ?? '',
      customRadiusMeters: unitSettings.customRadiusMeters || unitObj?.radius || 75,
      vicePrincipalStaffIds: unitSettings.vicePrincipalStaffIds || [],
      vicePrincipalTitle: unitSettings.vicePrincipalTitle || 'Wakil Kepala Sekolah',
    })
  }, [defaultUnitId, unitSettings, unitObj])

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])
  const unitStaffForSchedule = useMemo(
    () => (state.staff || []).filter((s) => s.status === 'Aktif' && (!schForm.unitId || s.unitId === schForm.unitId)),
    [state.staff, schForm.unitId],
  )
  const unitStaffForRecap = useMemo(
    () => (state.staff || []).filter((s) => s.status === 'Aktif' && (!defaultUnitId || activeUnitId === ALL_UNITS || s.unitId === defaultUnitId)),
    [state.staff, defaultUnitId, activeUnitId],
  )
  const unitStudentsForLog = useMemo(
    () => (state.students || []).filter((s) => s.status === 'Aktif' && (!logForm.unitId || s.unitId === logForm.unitId)),
    [state.students, logForm.unitId],
  )

  const recap = useMemo(
    () =>
      buildUnitGateDutyRecap({
        schedules: state.gateDutySchedules || [],
        attendances: state.gateDutyAttendances || [],
        logs: state.gateDutyLogs || [],
        leaves: state.leaves || [],
        holidays: state.holidays || [],
        staffList: state.staff || [],
        unitId: activeUnitId === ALL_UNITS ? 'all' : defaultUnitId,
        periodType,
        date: filterDate,
        month: filterMonth,
        startDate: filterStartDate,
        endDate: filterEndDate,
        staffFilter: filterStaffId,
      }),
    [state.gateDutySchedules, state.gateDutyAttendances, state.gateDutyLogs, state.leaves, state.holidays, state.staff, activeUnitId, defaultUnitId, periodType, filterDate, filterMonth, filterStartDate, filterEndDate, filterStaffId],
  )

  const weeklyStaffSummary = useMemo(() => {
    const map = new Map()
    schedules.forEach((g) => {
      if (g.isActive === false) return
      const key = String(g.staffId || g.staffNiy || g.staffName)
      if (!map.has(key)) {
        map.set(key, {
          staffId: g.staffId,
          staffName: g.staffName,
          staffNiy: g.staffNiy,
          unitId: g.unitId,
          items: [],
        })
      }
      map.get(key).items.push(g)
    })
    return Array.from(map.values())
      .map((entry) => ({
        ...entry,
        items: entry.items.sort((a, b) => a.dayOfWeek - b.dayOfWeek),
      }))
      .sort((a, b) => b.items.length - a.items.length || String(a.staffName).localeCompare(String(b.staffName), 'id'))
  }, [schedules])

  const openCreateSchedule = (prefillStaffId = '') => {
    setEditingSchedule(null)
    setSchForm({
      unitId: defaultUnitId,
      staffId: prefillStaffId ? String(prefillStaffId) : '',
      selectedDays: [1, 3, 5],
      notes: '',
    })
    setShowScheduleModal(true)
  }

  const openEditSchedule = (item) => {
    setEditingSchedule(item)
    setSchForm({
      unitId: item.unitId || defaultUnitId,
      staffId: String(item.staffId || ''),
      selectedDays: [Number(item.dayOfWeek) || 1],
      notes: item.notes || '',
    })
    setShowScheduleModal(true)
  }

  const toggleDaySelection = (dayVal) => {
    setSchForm((prev) => {
      const exists = prev.selectedDays.includes(dayVal)
      if (editingSchedule) {
        return { ...prev, selectedDays: [dayVal] }
      }
      const next = exists
        ? prev.selectedDays.filter((d) => d !== dayVal)
        : [...prev.selectedDays, dayVal].sort((a, b) => a - b)
      return { ...prev, selectedDays: next }
    })
  }

  const handleSaveSchedule = (e) => {
    e.preventDefault()
    if (!canManageSchedule) {
      toast.error('Hanya Kepala Sekolah, Wakil Kepala Sekolah, atau Admin yang dapat mengisi jadwal piket.')
      return
    }
    if (!schForm.staffId) {
      toast.error('Pilih guru/pegawai yang bertugas piket gerbang.')
      return
    }
    if (!schForm.selectedDays.length) {
      toast.error('Pilih minimal 1 hari piket.')
      return
    }

    const staffObj = (state.staff || []).find((s) => String(s.id) === String(schForm.staffId))

    if (editingSchedule) {
      const dayVal = Number(schForm.selectedDays[0])
      const dayObj = DAYS_OF_WEEK.find((d) => d.value === dayVal)
      const payload = {
        ...editingSchedule,
        unitId: schForm.unitId,
        staffId: staffObj ? staffObj.id : Number(schForm.staffId),
        staffNiy: staffObj?.niy || editingSchedule.staffNiy || '',
        staffName: staffObj?.name || editingSchedule.staffName || '-',
        dayOfWeek: dayVal,
        dayName: dayObj?.label || 'Senin',
        shiftName: GATE_DUTY_LABEL,
        startTime: GATE_DUTY_DEFAULT_START_TIME,
        endTime: GATE_DUTY_CUTOFF_TIME,
        notes: schForm.notes.trim(),
      }
      dispatch({ type: 'UPDATE_GATE_DUTY_SCHEDULE', payload })
      addActivityLog(dispatch, state, 'Ubah', `Piket Gerbang • ${payload.staffName}`, `Mengubah jadwal piket gerbang hari ${payload.dayName} (${GATE_DUTY_DEFAULT_START_TIME}–${GATE_DUTY_CUTOFF_TIME} WIB)`, currentUser?.name, currentRole, payload.unitId)
      toast.success(`Jadwal piket ${payload.staffName} (${payload.dayName}) diperbarui.`)
      setShowScheduleModal(false)
      return
    }

    const itemsToCreate = schForm.selectedDays.map((dayVal) => {
      const dayObj = DAYS_OF_WEEK.find((d) => d.value === Number(dayVal))
      return {
        id: newRecordId('gds'),
        unitId: schForm.unitId,
        staffId: staffObj ? staffObj.id : Number(schForm.staffId),
        staffNiy: staffObj?.niy || '',
        staffName: staffObj?.name || '-',
        dayOfWeek: Number(dayVal),
        dayName: dayObj?.label || 'Senin',
        shiftName: GATE_DUTY_LABEL,
        startTime: GATE_DUTY_DEFAULT_START_TIME,
        endTime: GATE_DUTY_CUTOFF_TIME,
        isActive: true,
        notes: schForm.notes.trim(),
      }
    })

    const existingSet = new Set(
      (state.gateDutySchedules || []).map(
        (g) => `${g.unitId}|${g.staffId}|${g.dayOfWeek}`,
      ),
    )
    const freshItems = itemsToCreate.filter(
      (it) => !existingSet.has(`${it.unitId}|${it.staffId}|${it.dayOfWeek}`),
    )

    if (freshItems.length === 0) {
      toast.error('Seluruh hari yang dipilih sudah ada untuk pegawai tersebut.')
      return
    }

    dispatch({ type: 'BULK_ADD_GATE_DUTY_SCHEDULES', payload: freshItems })
    const dayLabels = freshItems.map((i) => i.dayName).join(', ')
    addActivityLog(dispatch, state, 'Tambah', `Piket Gerbang • ${freshItems[0].staffName}`, `Menjadwalkan piket ${freshItems.length} hari (${dayLabels}) pukul ${GATE_DUTY_DEFAULT_START_TIME}–${GATE_DUTY_CUTOFF_TIME} WIB`, currentUser?.name, currentRole, schForm.unitId)
    toast.success(`${freshItems.length} jadwal piket (${dayLabels}) untuk ${freshItems[0].staffName} berhasil disimpan.`)
    setShowScheduleModal(false)
  }

  const handleSaveLog = (e) => {
    e.preventDefault()
    const isStudentRelated = logForm.logType !== 'Kejadian Harian'
    const std = isStudentRelated
      ? unitStudentsForLog.find((s) => s.id === logForm.studentId)
      : null
    if (isStudentRelated && !std) {
      toast.error('Pilih siswa terlebih dahulu untuk log keterlambatan/izin.')
      return
    }
    const cls = std ? classMap.get(std.classId) : null
    const payload = {
      id: newRecordId('gdl'),
      unitId: std?.unitId || logForm.unitId,
      dutyScheduleId: null,
      logDate: canManageSchedule ? logForm.logDate : zonedToday.tanggalISO,
      eventTime: new Date().toISOString(),
      logType: logForm.logType,
      studentId: std?.id || null,
      studentName: std?.fullName || '',
      classId: std?.classId || null,
      className: cls?.name || '',
      lateMinutes: logForm.logType === 'Siswa Terlambat' ? Math.max(0, Number(logForm.lateMinutes) || 0) : 0,
      reason: logForm.reason.trim() || `${logForm.logType} tercatat pada piket gerbang`,
      followUp: logForm.followUp.trim(),
      recordedByStaffId: selfStaff?.id || null,
      recordedByName: currentUser?.name || selfStaff?.name || 'Petugas Piket',
    }
    dispatch({ type: 'ADD_GATE_DUTY_LOG', payload })
    addActivityLog(dispatch, state, 'Tambah', `Piket Gerbang • ${payload.logType}`, `${payload.studentName ? payload.studentName + ' — ' : ''}${payload.reason}`, currentUser?.name, currentRole, payload.unitId)
    toast.success('Catatan kejadian gerbang (opsional) berhasil direkam.')
    setLogForm((prev) => ({ ...prev, studentId: '', reason: '', followUp: '' }))
  }

  const handleSaveSettings = (e) => {
    e.preventDefault()
    if (!canManageSchedule) return
    const vpNames = unitStaffForRecap
      .filter((s) => cfgForm.vicePrincipalStaffIds.includes(Number(s.id)))
      .map((s) => s.name)
      .join(', ')

    dispatch({
      type: 'UPDATE_GATE_DUTY_SETTINGS',
      payload: {
        unitId: cfgForm.unitId,
        useCustomLocation: cfgForm.useCustomLocation,
        gateLocationName: cfgForm.gateLocationName.trim() || 'Pos Gerbang Sekolah',
        customLatitude: cfgForm.useCustomLocation && cfgForm.customLatitude !== '' ? Number(cfgForm.customLatitude) : null,
        customLongitude: cfgForm.useCustomLocation && cfgForm.customLongitude !== '' ? Number(cfgForm.customLongitude) : null,
        customRadiusMeters: Math.max(10, Math.min(1000, Number(cfgForm.customRadiusMeters) || 75)),
        vicePrincipalStaffIds: cfgForm.vicePrincipalStaffIds,
        vicePrincipalName: vpNames,
        vicePrincipalTitle: cfgForm.vicePrincipalTitle.trim() || 'Wakil Kepala Sekolah',
        updatedByName: currentUser?.name || selfStaff?.name || '',
      },
    })
    toast.success('Pengaturan lokasi pos gerbang & Wakil Kepala Sekolah disimpan.')
    setShowSettingsModal(false)
  }

  const exportMeta = useMemo(() => {
    const vpStaff = unitStaffForRecap.find((s) => (unitSettings.vicePrincipalStaffIds || []).includes(Number(s.id)))
    return {
      unitId: defaultUnitId,
      unitObj,
      unitName: activeUnitId === ALL_UNITS ? 'Seluruh Unit Sekolah' : unitObj?.nama,
      settings: state.settings,
      gateSettings: unitSettings,
      vicePrincipalName: vpStaff?.name || unitSettings.vicePrincipalName,
      vicePrincipalTitle: unitSettings.vicePrincipalTitle || 'Wakil Kepala Sekolah',
      actorName: currentUser?.name || selfStaff?.name,
    }
  }, [unitStaffForRecap, unitSettings, defaultUnitId, unitObj, activeUnitId, state.settings, currentUser?.name, selfStaff?.name])

  const togglePreview = (fmt) => {
    setPreviewFormat((prev) => (prev === fmt ? null : fmt))
  }

  const previewHtml = useMemo(() => {
    if (previewFormat !== 'word' && previewFormat !== 'pdf') return ''
    return buildUnitGateDutyWordHtml({
      recap,
      meta: exportMeta,
      includeIncidentLogs: includeLogsPdf,
    })
  }, [previewFormat, recap, exportMeta, includeLogsPdf])

  const previewExcelSheets = useMemo(() => {
    if (previewFormat !== 'excel') return []
    return buildUnitGateDutyExcelSheets({ recap, includeIncidentLogs: includeLogsPdf })
  }, [previewFormat, recap, includeLogsPdf])

  const handleConfirmDownload = () => {
    if (previewFormat === 'excel') {
      exportUnitGateDutyExcel({
        recap,
        meta: {
          unitId: defaultUnitId,
          unitName: activeUnitId === ALL_UNITS ? 'Seluruh Unit' : unitObj?.nama,
        },
        includeIncidentLogs: includeLogsPdf,
      })
      toast.success('Rekap Excel Piket Gerbang berhasil diunduh.')
    } else if (previewFormat === 'word') {
      exportUnitGateDutyWord({ recap, meta: exportMeta, includeIncidentLogs: includeLogsPdf })
      toast.success('Rekap Word Piket Gerbang berhasil diunduh.')
    } else if (previewFormat === 'pdf') {
      exportUnitGateDutyPdf({ recap, meta: exportMeta, includeIncidentLogs: includeLogsPdf })
      toast.success('PDF Rekap Piket Gerbang resmi berhasil diunduh.')
    }
  }

  return (
    <div className="px-4 sm:px-6 lg:px-space-xl py-space-lg flex flex-col gap-6 w-full min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
        <div className="flex flex-col">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Operasional</span>
            <span className="material-symbols-outlined text-[13px]">chevron_right</span>
            <span className="text-foreground font-semibold">Piket Gerbang</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#323d8f]/10 border border-[#323d8f]/20 flex items-center justify-center text-[#323d8f] dark:text-primary shadow-xs">
              <span className="material-symbols-outlined text-[20px]">door_front</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Piket Gerbang Sekolah
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Jadwal piket mingguan menyambut siswa diatur oleh Kepala Sekolah dengan waktu piket <strong>{GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME} WIB</strong> (presensi ceklis dalam radius GPS, tanpa scan wajah/QR)
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-card border border-border self-start md:self-auto">
          {[
            { id: 'rekap', label: 'Rekap Kehadiran & PDF', icon: 'summarize' },
            { id: 'jadwal', label: 'Jadwal & Pengaturan', icon: 'calendar_month' },
            { id: 'pencatatan', label: 'Kejadian (Opsional)', icon: 'edit_note' },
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

      {/* TAB 1: REKAP KEHADIRAN PIKET & PDF RESMI */}
      {tab === 'rekap' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-2xl p-4 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex rounded-xl border border-border p-0.5 bg-background">
                {GATE_RECAP_PERIODS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPeriodType(p.value)}
                    className={`h-8 px-3 rounded-lg font-semibold cursor-pointer ${
                      periodType === p.value ? 'bg-[#323d8f] text-white' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {periodType === 'daily' && (
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background"
                />
              )}

              {periodType === 'monthly' && (
                <input
                  type="month"
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-input bg-background"
                />
              )}

              {periodType === 'range' && (
                <>
                  <input
                    type="date"
                    value={filterStartDate}
                    onChange={(e) => setFilterStartDate(e.target.value)}
                    className="h-9 px-3 rounded-xl border border-input bg-background"
                  />
                  <span className="text-muted-foreground">s/d</span>
                  <input
                    type="date"
                    value={filterEndDate}
                    onChange={(e) => setFilterEndDate(e.target.value)}
                    className="h-9 px-3 rounded-xl border border-input bg-background"
                  />
                </>
              )}

              <select
                value={filterStaffId}
                onChange={(e) => setFilterStaffId(e.target.value)}
                className="h-9 px-3 rounded-xl border border-input bg-background"
              >
                <option value="all">Semua Guru / Pegawai</option>
                {unitStaffForRecap.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground mr-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeLogsPdf}
                  onChange={(e) => setIncludeLogsPdf(e.target.checked)}
                  className="accent-[#323d8f]"
                />
                <span>Sertakan Kejadian Opsional di PDF</span>
              </label>
              <button
                type="button"
                onClick={() => togglePreview('excel')}
                className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  previewFormat === 'excel'
                    ? 'bg-[#323d8f] border-[#323d8f] text-white'
                    : 'border-border bg-background hover:bg-accent text-foreground'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">table_rows</span>
                <span>Pratinjau Excel</span>
              </button>
              <button
                type="button"
                onClick={() => togglePreview('word')}
                className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  previewFormat === 'word'
                    ? 'bg-[#323d8f] border-[#323d8f] text-white'
                    : 'border-border bg-background hover:bg-accent text-foreground'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">description</span>
                <span>Pratinjau Word</span>
              </button>
              <button
                type="button"
                onClick={() => togglePreview('pdf')}
                className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  previewFormat === 'pdf'
                    ? 'bg-[#273075] ring-2 ring-[#323d8f]/40 text-white'
                    : 'bg-[#323d8f] hover:bg-[#273075] text-white'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">picture_as_pdf</span>
                <span>Pratinjau PDF</span>
              </button>
            </div>
          </div>

          {previewFormat && (
            <DocumentPreviewPanel
              format={previewFormat}
              orientation="portrait"
              previewHtml={previewHtml}
              excelSheets={previewExcelSheets}
              fileNameLabel={`${activeUnitId === ALL_UNITS ? 'Seluruh Unit' : (unitObj?.nama || 'Unit')} • ${recap.period.label}`}
              onDownload={handleConfirmDownload}
              onClose={() => setPreviewFormat(null)}
            />
          )}

          {/* Kartu KPI Kepatuhan Piket */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-muted-foreground">Total Jadwal Wajib</span>
              <div className="text-2xl font-bold text-foreground mt-1">{recap.totals.totalRequired}</div>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-emerald-600">Hadir ({GATE_DUTY_DEFAULT_START_TIME}–{GATE_DUTY_CUTOFF_TIME})</span>
              <div className="text-2xl font-bold text-emerald-600 mt-1">{recap.totals.totalHadir}</div>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-blue-600">Izin / Cuti Resmi</span>
              <div className="text-2xl font-bold text-blue-600 mt-1">{recap.totals.totalIzin}</div>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-rose-600">Tidak Hadir</span>
              <div className="text-2xl font-bold text-rose-600 mt-1">{recap.totals.totalAbsent}</div>
            </div>
            <div className="p-4 rounded-2xl bg-card border border-border">
              <span className="text-[11px] font-semibold text-[#323d8f]">Kepatuhan Unit</span>
              <div className="text-2xl font-bold text-[#323d8f] dark:text-primary mt-1">{recap.totals.compliancePct}%</div>
            </div>
          </div>

          {/* Tabel Ringkasan per Pegawai (Bulanan / Rentang Tanggal) */}
          {periodType !== 'daily' && (
            <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">Rekapitulasi Kehadiran Piket per Guru / Pegawai</h2>
                <span className="text-xs text-muted-foreground">{recap.period.label}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                      <th className="py-3 px-4">No</th>
                      <th className="py-3 px-4">Guru / Pegawai</th>
                      <th className="py-3 px-4">Jadwal / Minggu</th>
                      <th className="py-3 px-4 text-center">Wajib</th>
                      <th className="py-3 px-4 text-center">Hadir</th>
                      <th className="py-3 px-4 text-center">Izin</th>
                      <th className="py-3 px-4 text-center">Tidak Hadir</th>
                      <th className="py-3 px-4 text-center">Kepatuhan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-xs">
                    {recap.staffSummaryRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-muted-foreground">Belum ada data jadwal piket pada filter ini.</td>
                      </tr>
                    ) : (
                      recap.staffSummaryRows.map((r) => (
                        <tr key={r.staffId} className="hover:bg-muted/25">
                          <td className="py-3 px-4">{r.no}</td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-foreground">{r.staffName}</div>
                            <div className="text-[11px] text-muted-foreground">NIY {r.staffNiy}</div>
                          </td>
                          <td className="py-3 px-4 text-muted-foreground">
                            <span className="font-semibold text-foreground">{r.weeklyFrequency}x</span> ({r.scheduledDaysLabel})
                          </td>
                          <td className="py-3 px-4 text-center font-semibold">{r.requiredCount}</td>
                          <td className="py-3 px-4 text-center font-bold text-emerald-600">{r.hadirCount}</td>
                          <td className="py-3 px-4 text-center font-semibold text-blue-600">{r.izinCount}</td>
                          <td className="py-3 px-4 text-center font-bold text-rose-600">{r.absentCount}</td>
                          <td className="py-3 px-4 text-center font-bold text-[#323d8f] dark:text-primary">{r.compliancePct}%</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tabel Rincian Pelaksanaan Piket Harian */}
          <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground">
                {periodType === 'daily' ? `Daftar Kehadiran Piket — ${recap.period.label}` : 'Rincian Pelaksanaan Piket Harian'}
              </h2>
              <span className="text-xs text-muted-foreground">{recap.dailyRows.length} jadwal</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Hari & Tanggal</th>
                    <th className="py-3 px-4">Petugas Piket</th>
                    <th className="py-3 px-4">Jadwal (WIB)</th>
                    <th className="py-3 px-4">Jam Hadir</th>
                    <th className="py-3 px-4">Validasi Lokasi</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {recap.dailyRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-muted-foreground">Tidak ada jadwal piket pada rentang tanggal ini.</td>
                    </tr>
                  ) : (
                    recap.dailyRows.map((r, idx) => (
                      <tr key={`${r.dutyDate}-${r.staffId}-${idx}`} className="hover:bg-muted/25">
                        <td className="py-3 px-4 font-mono">
                          <div className="font-semibold text-foreground">{r.dayName}</div>
                          <div className="text-[11px] text-muted-foreground">{formatTanggalShort(r.dutyDate)}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{r.staffName}</div>
                          <div className="text-[11px] text-muted-foreground">NIY {r.staffNiy}</div>
                        </td>
                        <td className="py-3 px-4 font-mono">{r.scheduledWindow}</td>
                        <td className="py-3 px-4 font-mono font-semibold">
                          {r.checkInTimeLabel !== '-' ? `${r.checkInTimeLabel} WIB` : '-'}
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {r.distanceMeters != null ? `${r.distanceMeters} m (${r.locationName})` : '-'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              r.status === 'Hadir'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : r.status === 'Izin/Cuti'
                                  ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                  : r.status === 'Menunggu Piket'
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground max-w-xs truncate">{r.notes || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: JADWAL PIKET & PENGATURAN POS GERBANG */}
      {tab === 'jadwal' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              Diatur oleh <strong>Kepala Sekolah</strong> (serta delegasi Wakasek/Admin). Waktu piket menyambut siswa: <strong>{GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME} WIB</strong> (ceklis dalam radius GPS).
            </p>
            {canManageSchedule && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  className="h-9 px-3.5 rounded-xl border border-border bg-card hover:bg-accent text-foreground font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">settings</span>
                  <span>Pengaturan Lokasi & Wakasek</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateSchedule()}
                  className="h-9 px-4 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">add</span>
                  <span>Tambah / Atur Jadwal Piket</span>
                </button>
              </div>
            )}
          </div>

          {weeklyStaffSummary.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {weeklyStaffSummary.map((entry) => (
                <div key={entry.staffId || entry.staffName} className="p-3.5 rounded-2xl bg-card border border-border shadow-2xs flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{entry.staffName}</p>
                      <p className="text-[11px] text-muted-foreground">NIY {entry.staffNiy || '-'}</p>
                    </div>
                    <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-[#323d8f]/10 text-[#323d8f] dark:text-primary text-[10.5px] font-bold">
                      {entry.items.length}x / minggu
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {entry.items.map((it) => (
                      <span key={it.id} className="px-2 py-0.5 rounded-md bg-muted text-[10.5px] font-semibold text-foreground">
                        {it.dayName} ({GATE_DUTY_DEFAULT_START_TIME}–{GATE_DUTY_CUTOFF_TIME})
                      </span>
                    ))}
                  </div>
                  {canManageSchedule && (
                    <button
                      type="button"
                      onClick={() => openCreateSchedule(entry.staffId)}
                      className="self-start text-[11px] font-semibold text-[#323d8f] dark:text-primary hover:underline cursor-pointer"
                    >
                      + Tambah Hari Piket
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="bg-card border border-border rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="py-3 px-4">Hari</th>
                    <th className="py-3 px-4">Waktu Piket (WIB)</th>
                    <th className="py-3 px-4">Petugas Piket</th>
                    <th className="py-3 px-4">Catatan</th>
                    {canManageSchedule && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs">
                  {schedules
                    .slice()
                    .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
                    .map((g) => (
                      <tr key={g.id} className="hover:bg-muted/25">
                        <td className="py-3 px-4 font-bold text-[#323d8f] dark:text-primary">{g.dayName}</td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-foreground">{GATE_DUTY_LABEL}</span>
                          <span className="ml-2 font-mono text-muted-foreground">
                            {GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{g.staffName}</div>
                          <div className="text-[11px] text-muted-foreground">NIY {g.staffNiy || '-'}</div>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">{g.notes || '-'}</td>
                        {canManageSchedule && (
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditSchedule(g)}
                                className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-accent text-foreground text-[11px] font-medium cursor-pointer"
                              >
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  dispatch({ type: 'DELETE_GATE_DUTY_SCHEDULE', payload: g.id })
                                  toast.success('Jadwal piket dihapus.')
                                }}
                                className="h-8 px-2.5 rounded-lg border border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/15 text-[11px] cursor-pointer"
                              >
                                Hapus
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: CATATAN KEJADIAN GERBANG (OPSIONAL) */}
      {tab === 'pencatatan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-card border border-border rounded-2xl p-5 shadow-xs flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#323d8f] text-[20px]">add_circle</span>
                <h2 className="text-sm font-bold text-foreground">Catat Kejadian Gerbang (Opsional)</h2>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 text-[10.5px] font-bold">
                Tidak Wajib
              </span>
            </div>

            <form onSubmit={handleSubmitLog} className="flex flex-col gap-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={canManageSchedule ? logForm.logDate : zonedToday.tanggalISO}
                    min={canManageSchedule ? undefined : zonedToday.tanggalISO}
                    max={canManageSchedule ? undefined : zonedToday.tanggalISO}
                    disabled={!canManageSchedule}
                    title={canManageSchedule ? undefined : 'Pencatatan hanya untuk hari ini'}
                    onChange={(e) => setLogForm({ ...logForm, logDate: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-foreground mb-1">Jenis Aktivitas</label>
                  <select
                    value={logForm.logType}
                    onChange={(e) => setLogForm({ ...logForm, logType: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                  >
                    {GATE_LOG_TYPES.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </div>
              </div>

              {visibleUnits.length > 1 && (
                <div>
                  <label className="block font-semibold text-foreground mb-1">Unit Sekolah</label>
                  <select
                    value={logForm.unitId}
                    onChange={(e) => setLogForm({ ...logForm, unitId: e.target.value, studentId: '' })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                  >
                    {visibleUnits.map((u) => (
                      <option key={u.id} value={u.id}>{u.nama}</option>
                    ))}
                  </select>
                </div>
              )}

              {logForm.logType !== 'Kejadian Harian' && (
                <>
                  <div>
                    <label className="block font-semibold text-foreground mb-1">Pilih Siswa *</label>
                    <select
                      value={logForm.studentId}
                      onChange={(e) => setLogForm({ ...logForm, studentId: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                    >
                      <option value="">-- Cari / Pilih Siswa --</option>
                      {unitStudentsForLog.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName} — {classMap.get(s.classId)?.name || 'Tanpa Kelas'} (NIS {s.nis})
                        </option>
                      ))}
                    </select>
                  </div>

                  {logForm.logType === 'Siswa Terlambat' && (
                    <div>
                      <label className="block font-semibold text-foreground mb-1">Durasi Keterlambatan (menit)</label>
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={logForm.lateMinutes}
                        onChange={(e) => setLogForm({ ...logForm, lateMinutes: e.target.value })}
                        className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                      />
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block font-semibold text-foreground mb-1">Keterangan (Opsional)</label>
                <div className="flex flex-wrap gap-1 mb-2">
                  {GATE_QUICK_LOG_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setLogForm((p) => ({ ...p, reason: preset }))}
                      className="px-2 py-0.5 rounded-full bg-muted hover:bg-accent text-[10.5px] cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  value={logForm.reason}
                  onChange={(e) => setLogForm({ ...logForm, reason: e.target.value })}
                  placeholder="Opsional: tuliskan alasan atau catatan gerbang..."
                  className="w-full p-2.5 rounded-xl border border-input bg-background"
                />
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">Tindak Lanjut (Opsional)</label>
                <input
                  type="text"
                  value={logForm.followUp}
                  onChange={(e) => setLogForm({ ...logForm, followUp: e.target.value })}
                  placeholder="Contoh: Diizinkan masuk kelas / dijemput orang tua"
                  className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                />
              </div>

              <button
                type="submit"
                className="h-10 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-bold cursor-pointer transition-colors"
              >
                Simpan Catatan Kejadian (Opsional)
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-card border border-border rounded-2xl p-5 shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h2 className="text-sm font-bold text-foreground">Log Kejadian Gerbang Terbaru</h2>
              <span className="text-xs text-muted-foreground">{logs.length} entri</span>
            </div>

            <div className="flex flex-col gap-2.5 max-h-[540px] overflow-y-auto pr-1">
              {logs.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">Belum ada catatan kejadian piket gerbang.</p>
              ) : (
                logs.map((l) => (
                  <div key={l.id} className="p-3.5 rounded-2xl border border-border bg-background/60 flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold">
                          {l.logType}
                        </span>
                        {l.lateMinutes > 0 && (
                          <span className="text-[11px] font-bold text-rose-600">+{l.lateMinutes} menit</span>
                        )}
                        <span className="text-[11px] font-mono text-muted-foreground">{l.logDate}</span>
                      </div>
                      {l.studentName && (
                        <p className="text-xs font-bold text-foreground">
                          {l.studentName} <span className="font-normal text-muted-foreground">({l.className || '-'})</span>
                        </p>
                      )}
                      <p className="text-xs text-foreground/90">{l.reason}</p>
                      {l.followUp && <p className="text-[11px] text-muted-foreground">Tindak lanjut: {l.followUp}</p>}
                      <p className="text-[10.5px] text-muted-foreground">Dicatat oleh: {l.recordedByName}</p>
                    </div>
                    {canManageSchedule && (
                      <button
                        type="button"
                        onClick={() => {
                          dispatch({ type: 'DELETE_GATE_DUTY_LOG', payload: l.id })
                          toast.success('Catatan piket gerbang dihapus.')
                        }}
                        className="shrink-0 h-7 px-2 rounded-lg border border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/15 text-[10.5px] font-semibold cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Pembagian Jadwal Piket Multi-Hari */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowScheduleModal(false)}>
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl overflow-hidden animate-sp-rise" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-[#323d8f] text-white">
              <h2 className="text-sm font-bold">
                {editingSchedule ? 'Ubah Jadwal Piket Gerbang' : 'Bagi Jadwal Piket Gerbang (Multi-Hari)'}
              </h2>
              <button type="button" onClick={() => setShowScheduleModal(false)} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <form onSubmit={handleSaveSchedule} className="p-5 flex flex-col gap-3.5 text-xs">
              {visibleUnits.length > 1 && (
                <div>
                  <label className="block font-semibold text-foreground mb-1">Unit</label>
                  <select
                    value={schForm.unitId}
                    onChange={(e) => setSchForm({ ...schForm, unitId: e.target.value, staffId: '' })}
                    className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                  >
                    {visibleUnits.map((u) => (
                      <option key={u.id} value={u.id}>{u.nama}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold text-foreground mb-1">Guru / Pegawai Bertugas *</label>
                <select
                  required
                  value={schForm.staffId}
                  onChange={(e) => setSchForm({ ...schForm, staffId: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                >
                  <option value="">-- Pilih Guru/Pegawai --</option>
                  {unitStaffForSchedule.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.niy}) — {s.role}</option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                  <label className="font-semibold text-foreground">
                    Pilih Hari Piket ({schForm.selectedDays.length} hari/minggu) *
                  </label>
                  {!editingSchedule && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSchForm((p) => ({ ...p, selectedDays: [1, 2, 3, 4, 5] }))}
                        className="px-2 py-0.5 rounded-md bg-muted hover:bg-accent text-[10.5px] font-semibold cursor-pointer"
                      >
                        Sen–Jum (5x)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSchForm((p) => ({ ...p, selectedDays: [1, 2, 3, 4, 5, 6] }))}
                        className="px-2 py-0.5 rounded-md bg-[#323d8f]/10 text-[#323d8f] dark:text-primary text-[10.5px] font-semibold cursor-pointer"
                      >
                        Sen–Sab (6x)
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {DAYS_OF_WEEK.map((d) => {
                    const selected = schForm.selectedDays.includes(d.value)
                    return (
                      <button
                        key={d.value}
                        type="button"
                        onClick={() => toggleDaySelection(d.value)}
                        className={`h-9 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#323d8f] border-[#323d8f] text-white shadow-xs'
                            : 'bg-background border-input text-foreground hover:bg-accent'
                        }`}
                      >
                        {d.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="rounded-xl bg-[#323d8f]/8 border border-[#323d8f]/20 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">{GATE_DUTY_LABEL} Gerbang (Menyambut Siswa)</span>
                <span className="font-mono font-bold text-[#323d8f] dark:text-primary">
                  {GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME} WIB
                </span>
              </div>
              <div>
                <label className="block font-semibold text-foreground mb-1">Catatan (Opsional)</label>
                <input type="text" value={schForm.notes} onChange={(e) => setSchForm({ ...schForm, notes: e.target.value })} placeholder="Pos gerbang utama" className="w-full h-9 px-3 rounded-xl border border-input bg-background" />
              </div>
              <div className="pt-2 border-t border-border flex justify-end gap-2">
                <button type="button" onClick={() => setShowScheduleModal(false)} className="h-9 px-4 rounded-xl border border-border font-semibold cursor-pointer">Batal</button>
                <button type="submit" className="h-9 px-4 rounded-xl bg-[#323d8f] text-white font-semibold cursor-pointer">
                  {editingSchedule ? 'Simpan Perubahan' : `Simpan (${schForm.selectedDays.length} Hari)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pengaturan Pos Gerbang & Wakil Kepala Sekolah */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs" onClick={() => setShowSettingsModal(false)}>
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl overflow-hidden animate-sp-rise" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-[#323d8f] text-white">
              <h2 className="text-sm font-bold">Pengaturan Lokasi Pos Gerbang & Wakasek</h2>
              <button type="button" onClick={() => setShowSettingsModal(false)} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <form onSubmit={handleSaveSettings} className="p-5 flex flex-col gap-3.5 text-xs">
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11.5px] text-foreground">
                Waktu presensi ceklis piket gerbang terkunci pada <strong>{GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME} WIB (tanpa toleransi)</strong>.
              </div>

              <label className="flex items-center gap-2 font-semibold text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgForm.useCustomLocation}
                  onChange={(e) => setCfgForm({ ...cfgForm, useCustomLocation: e.target.checked })}
                  className="accent-[#323d8f]"
                />
                <span>Gunakan titik koordinat khusus Pos Gerbang (jika berbeda dari titik unit)</span>
              </label>

              {cfgForm.useCustomLocation && (
                <div className="p-3 rounded-xl bg-muted/40 border border-border flex flex-col gap-2.5">
                  <div>
                    <label className="block font-semibold mb-1">Nama Titik Gerbang</label>
                    <input
                      type="text"
                      value={cfgForm.gateLocationName}
                      onChange={(e) => setCfgForm({ ...cfgForm, gateLocationName: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Latitude</label>
                      <input type="number" step="any" value={cfgForm.customLatitude} onChange={(e) => setCfgForm({ ...cfgForm, customLatitude: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border border-input bg-background" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Longitude</label>
                      <input type="number" step="any" value={cfgForm.customLongitude} onChange={(e) => setCfgForm({ ...cfgForm, customLongitude: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border border-input bg-background" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Radius (m)</label>
                      <input type="number" min={10} max={1000} value={cfgForm.customRadiusMeters} onChange={(e) => setCfgForm({ ...cfgForm, customRadiusMeters: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border border-input bg-background" />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-foreground mb-1">Jabatan Penandatangan Wakasek di PDF</label>
                <input
                  type="text"
                  value={cfgForm.vicePrincipalTitle}
                  onChange={(e) => setCfgForm({ ...cfgForm, vicePrincipalTitle: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-input bg-background"
                />
              </div>

              <div>
                <span className="block font-semibold text-foreground mb-1">Tunjuk Wakil Kepala Sekolah (Pengelola Jadwal & Rekap Unit)</span>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-input p-2.5 flex flex-col gap-1.5 bg-background">
                  {unitStaffForRecap.map((s) => {
                    const checked = cfgForm.vicePrincipalStaffIds.includes(Number(s.id))
                    return (
                      <label key={s.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCfgForm((prev) => ({
                              ...prev,
                              vicePrincipalStaffIds: checked
                                ? prev.vicePrincipalStaffIds.filter((id) => id !== Number(s.id))
                                : [...prev.vicePrincipalStaffIds, Number(s.id)],
                            }))
                          }
                          className="accent-[#323d8f]"
                        />
                        <span>{s.name} — <span className="text-muted-foreground">{s.role}</span></span>
                      </label>
                    )
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-border flex justify-end gap-2">
                <button type="button" onClick={() => setShowSettingsModal(false)} className="h-9 px-4 rounded-xl border border-border font-semibold cursor-pointer">Batal</button>
                <button type="submit" className="h-9 px-4 rounded-xl bg-[#323d8f] text-white font-semibold cursor-pointer">Simpan Pengaturan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default PiketGerbangPage
