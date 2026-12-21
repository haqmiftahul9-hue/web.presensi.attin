import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import Icon from '../../components/Icon.jsx'
import GeofenceCard from '../../components/mobile/GeofenceCard.jsx'
import DocumentPreviewPanel from '../../components/DocumentPreviewPanel.jsx'
import { useGeofence } from '../../hooks/useGeofence.js'
import { useTrustedClock } from '../../hooks/useTrustedClock.js'
import { extractZonedParts } from '../../services/antiFakeTimeService.js'
import {
  useSimPres,
  selectSelfStaff,
  selectCurrentUser,
  selectCurrentUserRole,
  selectUnitById,
  selectTeacherGateDutySchedules,
  selectScopedGateDutyLogs,
  selectScopedGateDutySchedules,
  selectScopedGateDutyAttendances,
  selectUnitGateDutySettings,
  selectEffectiveGateGeofenceTarget,
  selectCanManageGateDuty,
  selectTodaySelfGateDutyStatus,
  isVicePrincipalStaff,
  addActivityLog,
  ROLE_SUPERADMIN,
} from '../../store/simPresStore.jsx'
import {
  DAYS_OF_WEEK,
  GATE_LOG_TYPES,
  GATE_DUTY_LABEL,
  GATE_DUTY_DEFAULT_START_TIME,
  GATE_DUTY_CUTOFF_TIME,
  GATE_QUICK_LOG_PRESETS,
} from '../../data/academicStudentSeed.js'
import { newRecordId } from '../../services/schoolModulesService.js'
import {
  GATE_RECAP_PERIODS,
  validateGateDutyCheckInWindow,
  validateGateDutySameDaySubmission,
  buildPersonalGateDutyRecap,
  buildUnitGateDutyRecap,
  buildPersonalGateDutyWordHtml,
  buildPersonalGateDutyExcelSheets,
  buildUnitGateDutyWordHtml,
  buildUnitGateDutyExcelSheets,
  exportPersonalGateDutyPdf,
  exportPersonalGateDutyWord,
  exportPersonalGateDutyExcel,
  exportUnitGateDutyPdf,
  exportUnitGateDutyWord,
  exportUnitGateDutyExcel,
  formatTanggalShort,
  formatTanggalIndo,
} from '../../services/gateDutyRecapService.js'

function MobilePiketGerbangPage() {
  const { state, dispatch } = useSimPres()
  const staff = selectSelfStaff(state)
  const currentUser = selectCurrentUser(state)
  const currentRole = selectCurrentUserRole(state)
  const activeUnitId = currentUser?.unitId || staff?.unitId || 'sd'
  const unit = selectUnitById(state, activeUnitId)

  const unitSettings = selectUnitGateDutySettings(state, activeUnitId)
  const canManage = selectCanManageGateDuty(state)
  const isVicePrincipal = isVicePrincipalStaff(staff, unitSettings)

  const trustedClock = useTrustedClock({ zonaWaktu: state?.settings?.zonaWaktu || 'WIB' })
  const nowDate = trustedClock.now
  const zonedNow = useMemo(() => extractZonedParts(nowDate instanceof Date ? nowDate.getTime() : Number(nowDate), 'WIB'), [nowDate])

  const geofenceTarget = useMemo(
    () => selectEffectiveGateGeofenceTarget(state, activeUnitId),
    [state, activeUnitId],
  )
  const geofence = useGeofence({
    unit: geofenceTarget,
    radius: geofenceTarget?.radius,
    staffId: staff?.id,
  })

  const mySchedules = selectTeacherGateDutySchedules(state)
  const unitSchedules = selectScopedGateDutySchedules(state)
  const unitAttendances = selectScopedGateDutyAttendances(state)
  const logs = selectScopedGateDutyLogs(state)
  const todayStatus = useMemo(
    () => selectTodaySelfGateDutyStatus(state, nowDate),
    [state, nowDate],
  )

  const [tab, setTab] = useState(() => (canManage && !todayStatus.isScheduledToday ? 'rekap' : 'presensi'))
  const [dutyChecked, setDutyChecked] = useState(false)
  const [dutyConditionNote, setDutyConditionNote] = useState('')
  const [submittingPresence, setSubmittingPresence] = useState(false)

  // State Catatan Kejadian (Opsional)
  const [logType, setLogType] = useState('Siswa Terlambat')
  const [studentQuery, setStudentQuery] = useState('')
  const [studentId, setStudentId] = useState('')
  const [lateMinutes, setLateMinutes] = useState(10)
  const [reason, setReason] = useState('')
  const [followUp, setFollowUp] = useState('')

  // State Rekap & PDF
  const [recapScope, setRecapScope] = useState(() => (canManage ? 'unit' : 'saya'))
  const [periodType, setPeriodType] = useState('daily')
  const [filterDate, setFilterDate] = useState(() => zonedNow.tanggalISO)
  const [filterMonth, setFilterMonth] = useState(() => zonedNow.tanggalISO.slice(0, 7))
  const [filterStartDate, setFilterStartDate] = useState(() => `${zonedNow.tanggalISO.slice(0, 7)}-01`)
  const [filterEndDate, setFilterEndDate] = useState(() => zonedNow.tanggalISO)
  const [filterStaffId, setFilterStaffId] = useState('all')
  const [includeIncidentLogsPdf, setIncludeIncidentLogsPdf] = useState(true)
  const [previewFormat, setPreviewFormat] = useState(null) // null | 'excel' | 'word' | 'pdf'

  // State Pembagian Jadwal Multi-Hari (Kepala Sekolah / Wakasek / Admin)
  const [showScheduleForm, setShowScheduleForm] = useState(false)
  const [schStaffId, setSchStaffId] = useState('')
  const [schDays, setSchDays] = useState([1, 3, 5])
  const [schNotes, setSchNotes] = useState('')

  // State Pengaturan Pos Gerbang & Wakasek
  const [showSettingsForm, setShowSettingsForm] = useState(false)
  const [cfgUseCustomLoc, setCfgUseCustomLoc] = useState(Boolean(unitSettings.useCustomLocation))
  const [cfgLocName, setCfgLocName] = useState(unitSettings.gateLocationName || 'Pos Gerbang Sekolah')
  const [cfgLat, setCfgLat] = useState(unitSettings.customLatitude ?? unit?.latitude ?? '')
  const [cfgLng, setCfgLng] = useState(unitSettings.customLongitude ?? unit?.longitude ?? '')
  const [cfgRadius, setCfgRadius] = useState(unitSettings.customRadiusMeters || unit?.radius || 75)
  const [cfgVpIds, setCfgVpIds] = useState(unitSettings.vicePrincipalStaffIds || [])
  const [cfgVpTitle, setCfgVpTitle] = useState(unitSettings.vicePrincipalTitle || 'Wakil Kepala Sekolah')

  useEffect(() => {
    setCfgUseCustomLoc(Boolean(unitSettings.useCustomLocation))
    setCfgLocName(unitSettings.gateLocationName || 'Pos Gerbang Sekolah')
    setCfgLat(unitSettings.customLatitude ?? unit?.latitude ?? '')
    setCfgLng(unitSettings.customLongitude ?? unit?.longitude ?? '')
    setCfgRadius(unitSettings.customRadiusMeters || unit?.radius || 75)
    setCfgVpIds(unitSettings.vicePrincipalStaffIds || [])
    setCfgVpTitle(unitSettings.vicePrincipalTitle || 'Wakil Kepala Sekolah')
  }, [unitSettings, unit])

  const classMap = useMemo(() => new Map((state.classes || []).map((c) => [c.id, c])), [state.classes])

  const unitStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase()
    return (state.students || []).filter((s) => {
      if (s.status !== 'Aktif') return false
      if (activeUnitId && s.unitId !== activeUnitId) return false
      if (!q) return true
      const clsName = classMap.get(s.classId)?.name || ''
      return (
        String(s.fullName || '').toLowerCase().includes(q) ||
        String(s.nis || '').toLowerCase().includes(q) ||
        clsName.toLowerCase().includes(q)
      )
    })
  }, [state.students, activeUnitId, studentQuery, classMap])

  const unitStaff = useMemo(
    () => (state.staff || []).filter((s) => s.status === 'Aktif' && (currentRole === ROLE_SUPERADMIN || s.unitId === activeUnitId)),
    [state.staff, currentRole, activeUnitId],
  )

  const checkInWindow = useMemo(
    () =>
      validateGateDutyCheckInWindow({
        schedules: mySchedules,
        nowDate,
        startTime: GATE_DUTY_DEFAULT_START_TIME,
        cutoffTime: GATE_DUTY_CUTOFF_TIME,
        zonaWaktu: state?.settings?.zonaWaktu || 'WIB',
      }),
    [mySchedules, nowDate, state?.settings?.zonaWaktu],
  )

  // Kehadiran piket dikunci ke hari ini (jam server). Tanpa pemilih tanggal; offline/jam palsu ditolak.
  const isGateDateLocked = trustedClock.isOffline || trustedClock.isTampered

  const todayPeers = useMemo(() => {
    const dow = checkInWindow.dayOfWeek
    return unitSchedules
      .filter((g) => g.isActive !== false && Number(g.dayOfWeek) === dow)
      .map((g) => {
        const att = unitAttendances.find(
          (a) =>
            String(a.staffId) === String(g.staffId) &&
            String(a.dutyDate).slice(0, 10) === zonedNow.tanggalISO,
        )
        return { ...g, attendance: att || null }
      })
  }, [unitSchedules, unitAttendances, checkInWindow.dayOfWeek, zonedNow.tanggalISO])

  const weeklyStaffSummary = useMemo(() => {
    const map = new Map()
    unitSchedules.forEach((g) => {
      if (g.isActive === false) return
      const key = String(g.staffId || g.staffNiy || g.staffName)
      if (!map.has(key)) {
        map.set(key, {
          staffId: g.staffId,
          staffName: g.staffName,
          staffNiy: g.staffNiy,
          items: [],
        })
      }
      map.get(key).items.push(g)
    })
    return Array.from(map.values())
      .map((e) => ({ ...e, items: e.items.sort((a, b) => a.dayOfWeek - b.dayOfWeek) }))
      .sort((a, b) => b.items.length - a.items.length || String(a.staffName).localeCompare(String(b.staffName), 'id'))
  }, [unitSchedules])

  const personalRecap = useMemo(
    () =>
      buildPersonalGateDutyRecap({
        schedules: state.gateDutySchedules || [],
        attendances: state.gateDutyAttendances || [],
        logs: state.gateDutyLogs || [],
        leaves: state.leaves || [],
        holidays: state.holidays || [],
        staff,
        periodType,
        date: filterDate,
        month: filterMonth,
        startDate: filterStartDate,
        endDate: filterEndDate,
        nowDate,
      }),
    [state.gateDutySchedules, state.gateDutyAttendances, state.gateDutyLogs, state.leaves, state.holidays, staff, periodType, filterDate, filterMonth, filterStartDate, filterEndDate, nowDate],
  )

  const unitRecap = useMemo(() => {
    if (!canManage) return null
    return buildUnitGateDutyRecap({
      schedules: state.gateDutySchedules || [],
      attendances: state.gateDutyAttendances || [],
      logs: state.gateDutyLogs || [],
      leaves: state.leaves || [],
      holidays: state.holidays || [],
      staffList: state.staff || [],
      unitId: activeUnitId,
      periodType,
      date: filterDate,
      month: filterMonth,
      startDate: filterStartDate,
      endDate: filterEndDate,
      staffFilter: filterStaffId,
      nowDate,
    })
  }, [canManage, state.gateDutySchedules, state.gateDutyAttendances, state.gateDutyLogs, state.leaves, state.holidays, state.staff, activeUnitId, periodType, filterDate, filterMonth, filterStartDate, filterEndDate, filterStaffId, nowDate])

  const handleGateCheckIn = async () => {
    if (!staff || submittingPresence) return
    if (!dutyChecked) {
      toast.error('Centang konfirmasi kehadiran piket gerbang terlebih dahulu.')
      return
    }
    if (trustedClock.isTampered) {
      toast.error('Jam/zona waktu perangkat tidak sinkron dengan server. Aktifkan waktu otomatis.')
      return
    }
    setSubmittingPresence(true)
    // Verifikasi jam server tepat saat menekan tombol: kehadiran hanya sah untuk HARI INI.
    const timeVerify = await trustedClock.verifyNow({ gpsPosition: geofence.posisi })
    if (!timeVerify?.ok || !timeVerify.serverNowMs) {
      setSubmittingPresence(false)
      toast.error(timeVerify?.reason || 'Waktu server belum terverifikasi. Pastikan internet aktif.')
      return
    }
    const serverNow = new Date(timeVerify.serverNowMs)
    const liveWindow = validateGateDutyCheckInWindow({
      schedules: mySchedules,
      nowDate: serverNow,
      startTime: GATE_DUTY_DEFAULT_START_TIME,
      cutoffTime: GATE_DUTY_CUTOFF_TIME,
      zonaWaktu: state?.settings?.zonaWaktu || 'WIB',
    })
    if (!liveWindow.allowed || !liveWindow.schedule) {
      setSubmittingPresence(false)
      toast.error(liveWindow.message)
      return
    }
    if (isGateDateLocked) {
      setSubmittingPresence(false)
      return
    }
    if (geofence.isFakeGps) {
      toast.error(geofence.fakeReason || 'Fake GPS terdeteksi. Matikan aplikasi lokasi palsu.')
      return
    }
    if (!geofence.bebasRadius && (!geofence.lokasiAktif || geofence.sumber !== 'gps')) {
      toast.error('Lokasi GPS belum terbaca. Aktifkan izin lokasi di perangkat Anda.')
      return
    }
    if (!geofence.dalamRadius) {
      toast.error(`Anda berada di luar radius pos gerbang (${geofence.formatJarak} / maks ${geofence.radius} m).`)
      return
    }

    const sch = liveWindow.schedule
    const payload = {
      id: newRecordId('gda'),
      unitId: sch.unitId || activeUnitId,
      dutyScheduleId: sch.id,
      dutyDate: liveWindow.todayIso,
      dayOfWeek: liveWindow.dayOfWeek,
      shiftName: GATE_DUTY_LABEL,
      scheduledStart: GATE_DUTY_DEFAULT_START_TIME,
      scheduledEnd: GATE_DUTY_CUTOFF_TIME,
      staffId: staff.id,
      staffNiy: staff.niy || '',
      staffName: staff.name || currentUser?.name || 'Petugas Piket',
      checkInTime: serverNow.toISOString(),
      attendanceStatus: 'Hadir',
      latitude: geofence.latitude ?? geofenceTarget?.latitude ?? 0,
      longitude: geofence.longitude ?? geofenceTarget?.longitude ?? 0,
      distanceMeters: geofence.jarak != null ? Math.round(geofence.jarak) : 0,
      radiusMeters: geofence.radius || 75,
      accuracyMeters: geofence.akurasi ?? null,
      locationName: geofenceTarget?.nama || unit?.nama || 'Pos Gerbang',
      notes: dutyConditionNote.trim(),
    }

    const sameDay = validateGateDutySameDaySubmission({
      dutyDate: payload.dutyDate,
      checkInTime: payload.checkInTime,
      dayOfWeek: payload.dayOfWeek,
      nowMs: timeVerify.serverNowMs,
      zonaWaktu: state?.settings?.zonaWaktu || 'WIB',
    })
    if (!sameDay.ok) {
      setSubmittingPresence(false)
      toast.error(sameDay.message)
      return
    }
    dispatch({ type: 'RECORD_GATE_DUTY_ATTENDANCE', payload })
    addActivityLog(
      dispatch,
      state,
      'Presensi Piket',
      `Piket Gerbang • ${payload.staffName}`,
      `Hadir piket gerbang pukul ${liveWindow.nowTime} WIB (jarak ${payload.distanceMeters} m dari ${payload.locationName})`,
      staff.name,
      currentRole,
      payload.unitId,
    )
    toast.success(`Kehadiran piket tercatat (${liveWindow.nowTime} WIB).`)
    setDutyChecked(false)
    setDutyConditionNote('')
    setSubmittingPresence(false)
  }

  const handleSubmitLog = (e) => {
    e.preventDefault()
    if (!canManage && mySchedules.length === 0) {
      toast.error('Anda tidak memiliki penugasan piket gerbang.')
      return
    }
    const isStudent = logType !== 'Kejadian Harian'
    const std = isStudent ? (state.students || []).find((s) => s.id === studentId) : null
    if (isStudent && !std) {
      toast.error('Pilih siswa terlebih dahulu.')
      return
    }
    const effectiveReason = reason.trim() || `${logType} tercatat saat piket gerbang`
    const cls = std ? classMap.get(std.classId) : null
    const nowIso = nowDate.toISOString()
    const payload = {
      id: newRecordId('gdl'),
      unitId: std?.unitId || activeUnitId,
      dutyScheduleId: checkInWindow.schedule?.id || mySchedules[0]?.id || null,
      logDate: zonedNow.tanggalISO,
      eventTime: nowIso,
      logType,
      studentId: std?.id || null,
      studentName: std?.fullName || '',
      classId: std?.classId || null,
      className: cls?.name || '',
      lateMinutes: logType === 'Siswa Terlambat' ? Math.max(0, Number(lateMinutes) || 0) : 0,
      reason: effectiveReason,
      followUp: followUp.trim(),
      recordedByStaffId: staff?.id || null,
      recordedByName: currentUser?.name || staff?.name || 'Petugas Piket',
    }
    dispatch({ type: 'ADD_GATE_DUTY_LOG', payload })
    toast.success('Catatan kejadian gerbang (opsional) tersimpan.')
    setStudentId('')
    setReason('')
    setFollowUp('')
  }

  const toggleDay = (dayVal) => {
    setSchDays((prev) =>
      prev.includes(dayVal) ? prev.filter((d) => d !== dayVal) : [...prev, dayVal].sort((a, b) => a - b),
    )
  }

  const handleSaveSchedules = (e) => {
    e.preventDefault()
    if (!canManage) return
    if (!schStaffId) {
      toast.error('Pilih guru/pegawai yang bertugas piket.')
      return
    }
    if (!schDays.length) {
      toast.error('Pilih minimal 1 hari piket.')
      return
    }

    const targetStaff = unitStaff.find((s) => String(s.id) === String(schStaffId))
    const unitIdForSch = targetStaff?.unitId || activeUnitId
    const existingSet = new Set(
      (state.gateDutySchedules || []).map(
        (g) => `${g.unitId}|${g.staffId}|${g.dayOfWeek}`,
      ),
    )

    const items = schDays
      .map((dayVal) => {
        const dayObj = DAYS_OF_WEEK.find((d) => d.value === Number(dayVal))
        return {
          id: newRecordId('gds'),
          unitId: unitIdForSch,
          staffId: targetStaff ? targetStaff.id : Number(schStaffId),
          staffNiy: targetStaff?.niy || '',
          staffName: targetStaff?.name || '-',
          dayOfWeek: Number(dayVal),
          dayName: dayObj?.label || 'Senin',
          shiftName: GATE_DUTY_LABEL,
          startTime: GATE_DUTY_DEFAULT_START_TIME,
          endTime: GATE_DUTY_CUTOFF_TIME,
          isActive: true,
          notes: schNotes.trim(),
        }
      })
      .filter((it) => !existingSet.has(`${it.unitId}|${it.staffId}|${it.dayOfWeek}`))

    if (items.length === 0) {
      toast.error('Seluruh hari yang dipilih sudah terdaftar untuk pegawai tersebut.')
      return
    }

    dispatch({ type: 'BULK_ADD_GATE_DUTY_SCHEDULES', payload: items })
    addActivityLog(
      dispatch,
      state,
      'Tambah',
      `Jadwal Piket • ${items[0].staffName}`,
      `Membagi jadwal piket ${items.length} hari (${items.map((i) => i.dayName).join(', ')}) pukul ${GATE_DUTY_DEFAULT_START_TIME}–${GATE_DUTY_CUTOFF_TIME} WIB`,
      currentUser?.name || staff?.name,
      isVicePrincipal ? 'Wakil Kepala Sekolah' : currentRole,
      unitIdForSch,
    )
    toast.success(`${items.length} jadwal piket (${items.map((i) => i.dayName).join(', ')}) disimpan.`)
    setShowScheduleForm(false)
    setSchNotes('')
  }

  const handleSaveSettings = (e) => {
    e.preventDefault()
    if (!canManage) return
    const appointedNames = unitStaff
      .filter((s) => cfgVpIds.includes(Number(s.id)))
      .map((s) => s.name)
      .join(', ')

    dispatch({
      type: 'UPDATE_GATE_DUTY_SETTINGS',
      payload: {
        unitId: activeUnitId,
        useCustomLocation: cfgUseCustomLoc,
        gateLocationName: cfgLocName.trim() || 'Pos Gerbang Sekolah',
        customLatitude: cfgUseCustomLoc && cfgLat !== '' ? Number(cfgLat) : null,
        customLongitude: cfgUseCustomLoc && cfgLng !== '' ? Number(cfgLng) : null,
        customRadiusMeters: Math.max(10, Math.min(1000, Number(cfgRadius) || 75)),
        vicePrincipalStaffIds: cfgVpIds,
        vicePrincipalName: appointedNames || unitSettings.vicePrincipalName || '',
        vicePrincipalTitle: cfgVpTitle.trim() || 'Wakil Kepala Sekolah',
        updatedByName: currentUser?.name || staff?.name || '',
      },
    })
    toast.success('Pengaturan lokasi & pengelola piket gerbang disimpan.')
    setShowSettingsForm(false)
  }

  const handleUseCurrentGpsForGate = () => {
    if (!geofence.latitude || !geofence.longitude) {
      geofence.refresh()
      toast.error('Koordinat GPS belum terbaca. Coba ulangi beberapa detik lagi.')
      return
    }
    setCfgUseCustomLoc(true)
    setCfgLat(Number(geofence.latitude.toFixed(6)))
    setCfgLng(Number(geofence.longitude.toFixed(6)))
    toast.success('Koordinat GPS saat ini disalin sebagai titik Pos Gerbang.')
  }

  const unitExportMeta = useMemo(() => {
    const vpStaff = unitStaff.find((s) => (unitSettings.vicePrincipalStaffIds || []).includes(Number(s.id)))
    return {
      unitId: activeUnitId,
      unitObj: unit,
      unitName: unit?.nama,
      settings: state.settings,
      gateSettings: unitSettings,
      vicePrincipalName: isVicePrincipal ? staff?.name : (vpStaff?.name || unitSettings.vicePrincipalName),
      vicePrincipalTitle: unitSettings.vicePrincipalTitle || 'Wakil Kepala Sekolah',
      actorName: currentUser?.name || staff?.name,
    }
  }, [unitStaff, unitSettings, activeUnitId, unit, state.settings, isVicePrincipal, staff?.name, currentUser?.name])

  const isUnitRecapView = canManage && recapScope === 'unit'

  const togglePreview = (fmt) => {
    if (isUnitRecapView && !unitRecap) return
    setPreviewFormat((prev) => (prev === fmt ? null : fmt))
  }

  const previewHtml = useMemo(() => {
    if (previewFormat !== 'word' && previewFormat !== 'pdf') return ''
    if (isUnitRecapView) {
      return buildUnitGateDutyWordHtml({
        recap: unitRecap,
        meta: unitExportMeta,
        includeIncidentLogs: includeIncidentLogsPdf,
      })
    }
    return buildPersonalGateDutyWordHtml({
      recap: personalRecap,
      staff: staff || { name: currentUser?.name, niy: currentUser?.niy, unitId: activeUnitId },
      unitObj: unit,
      settings: state.settings,
      gateSettings: unitSettings,
    })
  }, [
    previewFormat, isUnitRecapView, unitRecap, unitExportMeta, includeIncidentLogsPdf,
    personalRecap, staff, currentUser?.name, currentUser?.niy, activeUnitId, unit, state.settings, unitSettings,
  ])

  const previewExcelSheets = useMemo(() => {
    if (previewFormat !== 'excel') return []
    if (isUnitRecapView) {
      return buildUnitGateDutyExcelSheets({ recap: unitRecap, includeIncidentLogs: includeIncidentLogsPdf })
    }
    return buildPersonalGateDutyExcelSheets({ recap: personalRecap })
  }, [previewFormat, isUnitRecapView, unitRecap, includeIncidentLogsPdf, personalRecap])

  const handleConfirmDownload = () => {
    if (isUnitRecapView) {
      if (!unitRecap) return
      if (previewFormat === 'excel') {
        exportUnitGateDutyExcel({ recap: unitRecap, meta: unitExportMeta, includeIncidentLogs: includeIncidentLogsPdf })
        toast.success('Rekap Excel Piket Gerbang berhasil diunduh.')
      } else if (previewFormat === 'word') {
        exportUnitGateDutyWord({ recap: unitRecap, meta: unitExportMeta, includeIncidentLogs: includeIncidentLogsPdf })
        toast.success('Rekap Word Piket Gerbang berhasil diunduh.')
      } else if (previewFormat === 'pdf') {
        exportUnitGateDutyPdf({ recap: unitRecap, meta: unitExportMeta, includeIncidentLogs: includeIncidentLogsPdf })
        toast.success('PDF Rekap Piket Unit berhasil diunduh.')
      }
      return
    }
    const targetStaff = staff || { name: currentUser?.name, niy: currentUser?.niy, unitId: activeUnitId }
    if (previewFormat === 'excel') {
      exportPersonalGateDutyExcel({ recap: personalRecap, staff: targetStaff })
      toast.success('Excel Rekap Piket Pribadi berhasil diunduh.')
    } else if (previewFormat === 'word') {
      exportPersonalGateDutyWord({ recap: personalRecap, staff: targetStaff, unitObj: unit, settings: state.settings, gateSettings: unitSettings })
      toast.success('Word Rekap Piket Pribadi berhasil diunduh.')
    } else if (previewFormat === 'pdf') {
      exportPersonalGateDutyPdf({ recap: personalRecap, staff: targetStaff, unitObj: unit, settings: state.settings, gateSettings: unitSettings })
      toast.success('PDF Rekap Piket Pribadi berhasil diunduh.')
    }
  }

  const tabs = [
    { id: 'presensi', label: 'Presensi', icon: 'where_to_vote' },
    { id: 'kejadian', label: 'Kejadian', icon: 'edit_note' },
    { id: 'rekap', label: 'Rekap PDF', icon: 'picture_as_pdf' },
    { id: 'jadwal', label: 'Jadwal', icon: 'calendar_month' },
  ]

  const isGeoReady =
    !geofence.isFakeGps &&
    !trustedClock.isTampered &&
    (geofence.bebasRadius || (geofence.lokasiAktif && geofence.sumber === 'gps' && geofence.dalamRadius))

  return (
    <div className="sp-page pb-6">
      <div className="px-4 pt-3 flex flex-col gap-3.5">
        {/* Header Ringkas */}
        <section className="rounded-3xl bg-[var(--primary-solid)] dark:border dark:border-white/15 text-white p-4 shadow-md flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-white/80 font-medium">Piket Gerbang Sekolah</span>
              {isVicePrincipal && (
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-bold">
                  Wakil Kepala Sekolah
                </span>
              )}
            </div>
            <h1 className="text-lg font-bold leading-snug mt-0.5">
              {canManage ? 'Presensi & Rekap Piket' : 'Presensi Piket Gerbang'}
            </h1>
            <p className="text-[11.5px] text-white/85 mt-0.5 leading-snug">
              {mySchedules.length > 0
                ? `Jadwal Anda (${mySchedules.length}x/minggu): ${mySchedules.map((s) => s.dayName).join(', ')} • ${GATE_DUTY_DEFAULT_START_TIME}–${GATE_DUTY_CUTOFF_TIME} WIB`
                : canManage
                  ? `Kelola pembagian jadwal & rekap piket unit ${unit?.nama || ''}`
                  : 'Belum ada jadwal piket yang ditetapkan untuk Anda'}
            </p>
          </div>
          <span className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <Icon name="door_front" className="text-[22px]" />
          </span>
        </section>

        {/* Sub-navigasi 4 Tab */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-card border border-border">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[42px] py-1.5 px-1.5 rounded-xl text-[11px] font-semibold flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                tab === t.id ? 'bg-[var(--sp-min-navy)] text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon name={t.icon} className="text-[16px]" />
              <span className="truncate max-w-full">{t.label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1: PRESENSI PIKET WAJIB (TANPA SCAN WAJAH/QR, WAJIB LOKASI, BATAS 07:15 WIB) */}
        {tab === 'presensi' && (
          <div className="flex flex-col gap-3.5">
            {/* Kartu Status Jadwal & Jam Server WIB */}
            <section className="sp-card p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    {formatTanggalIndo(zonedNow.tanggalISO)}
                  </span>
                  <h2 className="text-sm font-bold text-foreground mt-0.5">
                    {todayStatus.isScheduledToday
                      ? 'Anda Terjadwal Piket Hari Ini'
                      : 'Tidak Ada Jadwal Piket Hari Ini'}
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-primary/10 dark:bg-primary/15 text-primary font-mono text-[11.5px] font-bold shrink-0 tabular-nums">
                  {zonedNow.jamPendek} WIB
                </span>
              </div>

              <div className="p-2.5 rounded-2xl bg-primary/8 border border-primary/20 text-[11px] text-foreground flex items-start gap-2">
                <Icon name="lock" className="text-[15px] shrink-0 mt-0.5 text-primary" />
                <span>
                  Terkunci untuk hari ini ({formatTanggalIndo(zonedNow.tanggalISO)}). Tidak dapat mengisi hari sebelumnya atau setelahnya.
                </span>
              </div>

              {todayStatus.isScheduledToday ? (
                <div className="p-3 rounded-2xl bg-muted/50 border border-border flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground">
                      {GATE_DUTY_LABEL} • {GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME} WIB
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Menyambut siswa di gerbang • Isi <strong>ceklis kehadiran</strong> dalam radius GPS (tanpa scan wajah/QR)
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold shrink-0">
                    Wajib
                  </span>
                </div>
              ) : (
                <div className="p-3 rounded-2xl bg-muted/40 border border-border text-xs text-muted-foreground leading-relaxed">
                  {mySchedules.length > 0 ? (
                    <>
                      Hari ini bukan jadwal piket Anda. Jadwal mingguan dari Kepala Sekolah:{' '}
                      <strong className="text-foreground">
                        {mySchedules.map((s) => s.dayName).join(', ')} ({GATE_DUTY_DEFAULT_START_TIME}–{GATE_DUTY_CUTOFF_TIME} WIB)
                      </strong>.
                    </>
                  ) : (
                    'Anda belum memiliki jadwal piket gerbang. Pengisian jadwal diatur oleh Kepala Sekolah.'
                  )}
                </div>
              )}

              {/* Jika sudah hadir piket hari ini */}
              {todayStatus.isAttended && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                      <Icon name="task_alt" className="text-[18px]" />
                      Kehadiran Piket Gerbang Tercatat
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10.5px] font-bold">
                      Hadir
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11.5px] text-foreground/90">
                    <div>
                      <span className="text-muted-foreground block text-[10.5px]">Jam Presensi</span>
                      <strong className="tabular-nums">
                        {extractZonedParts(new Date(todayStatus.attendance.checkInTime).getTime(), 'WIB').jamPendek} WIB
                      </strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[10.5px]">Validasi Lokasi</span>
                      <strong className="tabular-nums">
                        {todayStatus.attendance.distanceMeters ?? 0} m ({todayStatus.attendance.locationName || geofenceTarget?.nama})
                      </strong>
                    </div>
                  </div>
                  {todayStatus.attendance.notes && (
                    <p className="text-[11px] text-muted-foreground border-t border-emerald-500/20 pt-1.5">
                      Catatan: {todayStatus.attendance.notes}
                    </p>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setTab('kejadian')}
                      className="flex-1 min-h-[40px] px-3 rounded-xl border border-emerald-600/30 bg-white/80 dark:bg-card text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                    >
                      + Catat Kejadian (Opsional)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('rekap')}
                      className="min-h-[40px] px-3 rounded-xl bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Unduh PDF
                    </button>
                  </div>
                </div>
              )}

              {/* Jika belum hadir namun jadwal hari ini ada */}
              {todayStatus.isScheduledToday && !todayStatus.isAttended && (
                <>
                  {checkInWindow.code === 'BEFORE_WINDOW' ? (
                    <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-blue-800 dark:text-blue-200 flex items-start gap-2.5 text-xs">
                      <Icon name="schedule" className="text-[18px] shrink-0 mt-0.5 text-blue-600 dark:text-blue-300" />
                      <div>
                        <p className="font-bold">Presensi Piket Belum Dibuka</p>
                        <p className="text-[11px] mt-0.5 opacity-90">
                          Ceklis kehadiran piket gerbang dibuka pukul <strong>{GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME} WIB</strong> saat Anda sudah berada di dalam radius gerbang.
                        </p>
                      </div>
                    </div>
                  ) : checkInWindow.code === 'PAST_CUTOFF' ? (
                    <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-start gap-2.5 text-xs">
                      <Icon name="schedule_send" className="text-[18px] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">Batas Piket Pukul {checkInWindow.cutoff} WIB Telah Berakhir</p>
                        <p className="text-[11px] mt-0.5 opacity-90">
                          Sistem tidak menerapkan toleransi waktu piket. Pengisian kehadiran otomatis ditutup setelah pukul {checkInWindow.cutoff} WIB.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {trustedClock.isOffline && (
                        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs">
                          Perangkat offline — sambungkan internet agar jam server dapat diverifikasi.
                        </div>
                      )}
                      {trustedClock.isTampered && (
                        <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
                          <strong>Jam perangkat tidak valid:</strong> Aktifkan sinkronisasi waktu otomatis di pengaturan HP Anda.
                        </div>
                      )}

                      {/* Kartu Ceklis Kehadiran Piket (Tanpa Scan Wajah/QR, Wajib dalam Radius GPS) */}
                      <label
                        className={`min-h-[54px] p-3.5 rounded-2xl border flex items-start gap-3 transition-colors ${
                          isGeoReady && !isGateDateLocked
                            ? dutyChecked
                              ? 'border-emerald-500/50 bg-emerald-500/10 cursor-pointer'
                              : 'border-primary/40 bg-primary/5 cursor-pointer hover:bg-primary/10'
                            : 'border-border bg-muted/40 opacity-70 cursor-not-allowed'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={dutyChecked}
                          disabled={!isGeoReady || isGateDateLocked || submittingPresence}
                          onChange={(e) => setDutyChecked(e.target.checked)}
                          className="mt-0.5 w-5 h-5 accent-emerald-600 rounded shrink-0"
                        />
                        <div className="min-w-0 text-xs leading-relaxed">
                          <span className="font-bold text-foreground block">
                            Ceklis Hadir Piket Gerbang
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            Saya menyatakan hadir melaksanakan piket gerbang menyambut siswa hari ini ({GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME} WIB).
                          </span>
                        </div>
                      </label>

                      <div>
                        <label htmlFor="piket-note" className="block text-xs font-semibold text-foreground mb-1">
                          Catatan Situasi Gerbang <span className="font-normal text-muted-foreground">(Opsional — boleh dikosongkan)</span>
                        </label>
                        <input
                          id="piket-note"
                          type="text"
                          value={dutyConditionNote}
                          onChange={(e) => setDutyConditionNote(e.target.value)}
                          placeholder="Contoh: Situasi gerbang pagi kondusif & tertib"
                          className="w-full min-h-[44px] px-3 rounded-xl border border-input bg-background text-base sm:text-xs"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={!isGeoReady || !dutyChecked || submittingPresence || isGateDateLocked}
                        onClick={handleGateCheckIn}
                        className={`min-h-[48px] w-full rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                          isGeoReady && dutyChecked && !submittingPresence && !isGateDateLocked
                            ? 'bg-[var(--sp-min-navy)] hover:bg-primary-hover text-white shadow-md cursor-pointer active:scale-[0.99]'
                            : 'bg-muted text-muted-foreground border border-border cursor-not-allowed'
                        }`}
                      >
                        <Icon name="check_circle" className="text-[19px]" />
                        <span>
                          {submittingPresence
                            ? 'Menyimpan Kehadiran…'
                            : !isGeoReady
                              ? 'Wajib Berada di Radius Gerbang'
                              : !dutyChecked
                                ? 'Centang Ceklis Hadir Terlebih Dahulu'
                                : 'Simpan Kehadiran Piket'}
                        </span>
                      </button>
                      <p className="text-[11px] text-center text-muted-foreground">
                        Metode: <strong>Ceklis dalam radius GPS</strong> — Tanpa scan wajah / kamera / QR ({GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME} WIB).
                      </p>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* Kartu Validasi Lokasi Pos Gerbang (Geofence GPS) */}
            <GeofenceCard
              geofence={geofence}
              namaTitik={geofenceTarget?.nama || 'Pos Gerbang Sekolah'}
              koordinatTeks={
                geofenceTarget?.latitude && geofenceTarget?.longitude
                  ? `${Number(geofenceTarget.latitude).toFixed(5)}, ${Number(geofenceTarget.longitude).toFixed(5)}`
                  : 'Koordinat belum diatur'
              }
            />

            {/* Pantauan Cepat Hari Ini untuk Kepala Sekolah / Wakil Kepala Sekolah / Petugas */}
            {canManage && (
              <section className="sp-card p-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-foreground">
                    Pantauan Kehadiran Piket Hari Ini ({todayPeers.length})
                  </h3>
                  <span className="text-[11px] font-semibold text-primary">
                    Batas {GATE_DUTY_CUTOFF_TIME} WIB
                  </span>
                </div>
                {todayPeers.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2">Tidak ada petugas terjadwal pada hari ini.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {todayPeers.map((p) => (
                      <div key={p.id} className="p-2.5 rounded-xl bg-muted/40 border border-border flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-foreground truncate">{p.staffName}</p>
                          <p className="text-[10.5px] text-muted-foreground">
                            {GATE_DUTY_LABEL} • {GATE_DUTY_DEFAULT_START_TIME}–{GATE_DUTY_CUTOFF_TIME} WIB
                          </p>
                        </div>
                        {p.attendance ? (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold shrink-0 tabular-nums">
                            Hadir {extractZonedParts(new Date(p.attendance.checkInTime).getTime(), 'WIB').jamPendek}
                          </span>
                        ) : checkInWindow.nowTime > GATE_DUTY_CUTOFF_TIME ? (
                          <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10.5px] font-bold shrink-0">
                            Tidak Hadir
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold shrink-0">
                            Menunggu
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* TAB 2: KEJADIAN / AKTIVITAS GERBANG (100% OPSIONAL) */}
        {tab === 'kejadian' && (
          <div className="flex flex-col gap-3.5">
            <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2">
              <Icon name="info" className="text-[17px] shrink-0 mt-0.5 text-blue-600 dark:text-blue-300" />
              <div>
                <p className="font-bold">Pengisian Kejadian Bersifat Opsional (Tidak Wajib)</p>
                <p className="text-[11px] opacity-90 mt-0.5">
                  Jika situasi gerbang lancar tanpa siswa terlambat atau kejadian khusus, Anda cukup mengisi kehadiran di tab <strong>Presensi</strong>.
                </p>
              </div>
            </div>

            {!canManage && mySchedules.length === 0 ? (
              <div className="sp-card p-6 text-center text-xs text-muted-foreground">
                Anda belum terjadwal sebagai petugas piket gerbang.
              </div>
            ) : (
              <form onSubmit={handleSubmitLog} className="sp-card p-4 flex flex-col gap-3 text-xs">
                <div>
                  <label htmlFor="log-type" className="block font-semibold text-foreground mb-1">Kategori Kejadian (Opsional)</label>
                  <select
                    id="log-type"
                    value={logType}
                    onChange={(e) => setLogType(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-input bg-background text-base sm:text-xs"
                  >
                    {GATE_LOG_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                {logType !== 'Kejadian Harian' && (
                  <>
                    <div>
                      <label htmlFor="student-search" className="block font-semibold text-foreground mb-1">Cari & Pilih Siswa *</label>
                      <input
                        id="student-search"
                        type="search"
                        value={studentQuery}
                        onChange={(e) => setStudentQuery(e.target.value)}
                        placeholder="Ketik nama, NIS, atau kelas..."
                        className="w-full min-h-[42px] px-3 rounded-xl border border-input bg-background mb-2 text-base sm:text-xs"
                      />
                      <select
                        value={studentId}
                        onChange={(e) => setStudentId(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-input bg-background text-base sm:text-xs"
                      >
                        <option value="">-- Pilih Siswa ({unitStudents.length}) --</option>
                        {unitStudents.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.fullName} — {classMap.get(s.classId)?.name || '-'}
                          </option>
                        ))}
                      </select>
                    </div>

                    {logType === 'Siswa Terlambat' && (
                      <div>
                        <label htmlFor="late-minutes" className="block font-semibold text-foreground mb-1">Keterlambatan Siswa (menit)</label>
                        <input
                          id="late-minutes"
                          type="number"
                          min={1}
                          max={240}
                          value={lateMinutes}
                          onChange={(e) => setLateMinutes(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-input bg-background text-base sm:text-xs"
                        />
                      </div>
                    )}
                  </>
                )}

                <div>
                  <label htmlFor="log-reason" className="block font-semibold text-foreground mb-1">
                    Keterangan Kejadian <span className="font-normal text-muted-foreground">(Opsional)</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {GATE_QUICK_LOG_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setReason(preset)}
                        className="px-2.5 py-1 rounded-full bg-muted hover:bg-accent text-[10.5px] font-medium text-foreground cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <textarea
                    id="log-reason"
                    rows={2}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Opsional: tuliskan rincian singkat kejadian..."
                    className="w-full p-2.5 rounded-xl border border-input bg-background text-base sm:text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="log-followup" className="block font-semibold text-foreground mb-1">Tindak Lanjut (Opsional)</label>
                  <input
                    id="log-followup"
                    type="text"
                    value={followUp}
                    onChange={(e) => setFollowUp(e.target.value)}
                    placeholder="Contoh: Diarahkan masuk kelas / konfirmasi wali kelas"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-input bg-background text-base sm:text-xs"
                  />
                </div>

                <button type="submit" className="min-h-[46px] rounded-xl bg-[var(--sp-min-navy)] text-white font-bold cursor-pointer">
                  Simpan Catatan Kejadian (Opsional)
                </button>
              </form>
            )}

            {/* Daftar log kejadian terbaru */}
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-bold text-foreground px-1">Riwayat Kejadian Gerbang ({logs.length})</h3>
              {logs.length === 0 ? (
                <div className="sp-card p-5 text-center text-xs text-muted-foreground">Belum ada catatan kejadian gerbang.</div>
              ) : (
                logs.slice(0, 20).map((l) => (
                  <div key={l.id} className="sp-card p-3.5 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold">
                        {l.logType} {l.lateMinutes > 0 ? `(+${l.lateMinutes} mnt)` : ''}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10.5px] font-mono text-muted-foreground">{formatTanggalShort(l.logDate)}</span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => {
                              dispatch({ type: 'DELETE_GATE_DUTY_LOG', payload: l.id })
                              toast.success('Catatan kejadian dihapus.')
                            }}
                            className="w-7 h-7 rounded-lg border border-destructive/30 text-destructive flex items-center justify-center cursor-pointer"
                            title="Hapus log"
                          >
                            <Icon name="delete" className="text-[14px]" />
                          </button>
                        )}
                      </div>
                    </div>
                    {l.studentName && <p className="text-xs font-bold text-foreground">{l.studentName} ({l.className || '-'})</p>}
                    <p className="text-xs text-muted-foreground">{l.reason}</p>
                    <p className="text-[10.5px] text-muted-foreground">Petugas: {l.recordedByName}</p>
                  </div>
                ))
              )}
            </section>
          </div>
        )}

        {/* TAB 3: REKAP & DOWNLOAD PDF RESMI (PRIBADI GURU & UNIT KEPSEK/WAKASEK) */}
        {tab === 'rekap' && (
          <div className="flex flex-col gap-3.5">
            {canManage && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-card border border-border">
                <button
                  type="button"
                  onClick={() => setRecapScope('unit')}
                  className={`min-h-[40px] rounded-xl text-xs font-bold cursor-pointer ${
                    recapScope === 'unit' ? 'bg-[var(--sp-min-navy)] text-white' : 'text-muted-foreground'
                  }`}
                >
                  Rekap Unit (Kepsek/Wakasek)
                </button>
                <button
                  type="button"
                  onClick={() => setRecapScope('saya')}
                  className={`min-h-[40px] rounded-xl text-xs font-bold cursor-pointer ${
                    recapScope === 'saya' ? 'bg-[var(--sp-min-navy)] text-white' : 'text-muted-foreground'
                  }`}
                >
                  Rekap Piket Saya
                </button>
              </div>
            )}

            {/* Filter Periode: Harian / Bulanan / Rentang Tanggal */}
            <section className="sp-card p-3.5 flex flex-col gap-3 text-xs">
              <div className="grid grid-cols-3 gap-1.5">
                {GATE_RECAP_PERIODS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPeriodType(p.value)}
                    className={`min-h-[38px] rounded-xl border text-[11px] font-bold cursor-pointer ${
                      periodType === p.value
                        ? 'bg-[var(--sp-min-navy)] border-[var(--sp-min-navy)] dark:border-primary/60 text-white'
                        : 'bg-background border-input text-foreground'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {periodType === 'daily' && (
                <div>
                  <label htmlFor="recap-date" className="block font-semibold text-foreground mb-1">Tanggal Rekap</label>
                  <input
                    id="recap-date"
                    type="date"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-input bg-background"
                  />
                </div>
              )}

              {periodType === 'monthly' && (
                <div>
                  <label htmlFor="recap-month" className="block font-semibold text-foreground mb-1">Pilih Bulan</label>
                  <input
                    id="recap-month"
                    type="month"
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-input bg-background"
                  />
                </div>
              )}

              {periodType === 'range' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="recap-start" className="block font-semibold text-foreground mb-1">Dari Tanggal</label>
                    <input
                      id="recap-start"
                      type="date"
                      value={filterStartDate}
                      onChange={(e) => setFilterStartDate(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-input bg-background"
                    />
                  </div>
                  <div>
                    <label htmlFor="recap-end" className="block font-semibold text-foreground mb-1">Sampai Tanggal</label>
                    <input
                      id="recap-end"
                      type="date"
                      value={filterEndDate}
                      onChange={(e) => setFilterEndDate(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-input bg-background"
                    />
                  </div>
                </div>
              )}

              {canManage && recapScope === 'unit' && (
                <>
                  <div>
                    <label htmlFor="recap-staff" className="block font-semibold text-foreground mb-1">Filter Guru / Pegawai</label>
                    <select
                      id="recap-staff"
                      value={filterStaffId}
                      onChange={(e) => setFilterStaffId(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-input bg-background"
                    >
                      <option value="all">Semua Guru / Pegawai Terjadwal</option>
                      {unitStaff.map((s) => (
                        <option key={s.id} value={s.id}>{s.name} ({s.niy})</option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-[11.5px] text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeIncidentLogsPdf}
                      onChange={(e) => setIncludeIncidentLogsPdf(e.target.checked)}
                      className="w-4 h-4 accent-primary"
                    />
                    <span>Sertakan lampiran catatan kejadian gerbang (opsional) di PDF</span>
                  </label>
                </>
              )}
            </section>

            {/* Tampilan Rekap Pribadi atau Unit */}
            {(!canManage || recapScope === 'saya') ? (
              <>
                <div className="grid grid-cols-4 gap-2">
                  <div className="sp-card p-2.5 text-center">
                    <span className="text-[10px] text-muted-foreground block">Wajib</span>
                    <strong className="text-base font-bold text-foreground tabular-nums">{personalRecap.totals.totalRequired}</strong>
                  </div>
                  <div className="sp-card p-2.5 text-center">
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block">Hadir</span>
                    <strong className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{personalRecap.totals.totalHadir}</strong>
                  </div>
                  <div className="sp-card p-2.5 text-center">
                    <span className="text-[10px] text-rose-600 dark:text-rose-400 block">Tdk Hadir</span>
                    <strong className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">{personalRecap.totals.totalAbsent}</strong>
                  </div>
                  <div className="sp-card p-2.5 text-center">
                    <span className="text-[10px] text-primary block">Capaian</span>
                    <strong className="text-base font-bold text-primary tabular-nums">{personalRecap.totals.compliancePct}%</strong>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => togglePreview('excel')}
                    className={`min-h-[44px] rounded-2xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      previewFormat === 'excel'
                        ? 'bg-[var(--sp-min-navy)] border-[var(--sp-min-navy)] text-white'
                        : 'border-border bg-card text-foreground'
                    }`}
                  >
                    <Icon name="table_rows" className="text-[16px]" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePreview('word')}
                    className={`min-h-[44px] rounded-2xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      previewFormat === 'word'
                        ? 'bg-[var(--sp-min-navy)] border-[var(--sp-min-navy)] text-white'
                        : 'border-border bg-card text-foreground'
                    }`}
                  >
                    <Icon name="description" className="text-[16px]" />
                    <span>Word</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePreview('pdf')}
                    className={`min-h-[44px] rounded-2xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      previewFormat === 'pdf'
                        ? 'bg-[var(--sp-min-navy)] border-[var(--sp-min-navy)] text-white'
                        : 'border-border bg-card text-foreground'
                    }`}
                  >
                    <Icon name="picture_as_pdf" className="text-[16px]" />
                    <span>PDF</span>
                  </button>
                </div>

                {previewFormat && (
                  <DocumentPreviewPanel
                    format={previewFormat}
                    orientation="portrait"
                    previewHtml={previewHtml}
                    excelSheets={previewExcelSheets}
                    fileNameLabel={`Pribadi • ${personalRecap.period.label}`}
                    onDownload={handleConfirmDownload}
                    onClose={() => setPreviewFormat(null)}
                  />
                )}

                <div className="flex flex-col gap-2">
                  {personalRecap.dailyRows.length === 0 ? (
                    <div className="sp-card p-6 text-center text-xs text-muted-foreground">
                      Tidak ada jadwal piket Anda pada periode ini.
                    </div>
                  ) : (
                    personalRecap.dailyRows.map((r, idx) => (
                      <div key={`${r.dutyDate}-${idx}`} className="sp-card p-3 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-foreground">{r.dayName}, {formatTanggalShort(r.dutyDate)}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {r.scheduledWindow} WIB {r.checkInTimeLabel !== '-' ? `• Hadir ${r.checkInTimeLabel} WIB` : ''}
                            {r.distanceMeters != null ? ` (${r.distanceMeters} m)` : ''}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold shrink-0 ${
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
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              unitRecap && (
                <>
                  <div className="grid grid-cols-4 gap-2">
                    <div className="sp-card p-2.5 text-center">
                      <span className="text-[10px] text-muted-foreground block">Wajib</span>
                      <strong className="text-base font-bold text-foreground tabular-nums">{unitRecap.totals.totalRequired}</strong>
                    </div>
                    <div className="sp-card p-2.5 text-center">
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block">Hadir</span>
                      <strong className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{unitRecap.totals.totalHadir}</strong>
                    </div>
                    <div className="sp-card p-2.5 text-center">
                      <span className="text-[10px] text-rose-600 dark:text-rose-400 block">Tdk Hadir</span>
                      <strong className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">{unitRecap.totals.totalAbsent}</strong>
                    </div>
                    <div className="sp-card p-2.5 text-center">
                      <span className="text-[10px] text-primary block">Kepatuhan</span>
                      <strong className="text-base font-bold text-primary tabular-nums">{unitRecap.totals.compliancePct}%</strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => togglePreview('excel')}
                      className={`min-h-[44px] rounded-2xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        previewFormat === 'excel'
                          ? 'bg-[var(--sp-min-navy)] border-[var(--sp-min-navy)] text-white'
                          : 'border-border bg-card text-foreground'
                      }`}
                    >
                      <Icon name="table_rows" className="text-[16px]" />
                      <span>Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePreview('word')}
                      className={`min-h-[44px] rounded-2xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        previewFormat === 'word'
                          ? 'bg-[var(--sp-min-navy)] border-[var(--sp-min-navy)] text-white'
                          : 'border-border bg-card text-foreground'
                      }`}
                    >
                      <Icon name="description" className="text-[16px]" />
                      <span>Word</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePreview('pdf')}
                      className={`min-h-[44px] rounded-2xl border font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        previewFormat === 'pdf'
                          ? 'bg-[var(--sp-min-navy)] border-[var(--sp-min-navy)] text-white'
                          : 'border-border bg-card text-foreground'
                      }`}
                    >
                      <Icon name="picture_as_pdf" className="text-[16px]" />
                      <span>PDF</span>
                    </button>
                  </div>

                  {previewFormat && (
                    <DocumentPreviewPanel
                      format={previewFormat}
                      orientation="portrait"
                      previewHtml={previewHtml}
                      excelSheets={previewExcelSheets}
                      fileNameLabel={`${unit?.nama || 'Unit'} • ${unitRecap.period.label}`}
                      onDownload={handleConfirmDownload}
                      onClose={() => setPreviewFormat(null)}
                    />
                  )}

                  {/* Ringkasan per Guru/Pegawai atau Detail Harian */}
                  {periodType === 'daily' ? (
                    <div className="flex flex-col gap-2">
                      {unitRecap.dailyRows.length === 0 ? (
                        <div className="sp-card p-6 text-center text-xs text-muted-foreground">
                          Tidak ada guru/pegawai terjadwal pada tanggal ini.
                        </div>
                      ) : (
                        unitRecap.dailyRows.map((r, idx) => (
                          <div key={`${r.staffId}-${idx}`} className="sp-card p-3 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <p className="font-bold text-foreground truncate">{r.staffName}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {r.scheduledWindow} WIB {r.checkInTimeLabel !== '-' ? `• Hadir ${r.checkInTimeLabel} WIB` : ''}
                                {r.distanceMeters != null ? ` (${r.distanceMeters} m)` : ''}
                              </p>
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold shrink-0 ${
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
                          </div>
                        ))
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {unitRecap.staffSummaryRows.length === 0 ? (
                        <div className="sp-card p-6 text-center text-xs text-muted-foreground">
                          Belum ada jadwal piket unit untuk direkap.
                        </div>
                      ) : (
                        unitRecap.staffSummaryRows.map((r) => (
                          <div key={r.staffId} className="sp-card p-3.5 flex flex-col gap-1.5 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-bold text-foreground truncate">{r.staffName}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  NIY {r.staffNiy} • {r.weeklyFrequency}x/minggu ({r.scheduledDaysLabel})
                                </p>
                              </div>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#323d8f]/10 text-[#323d8f] dark:text-primary font-bold text-[11px] shrink-0">
                                {r.compliancePct}%
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-[11px] text-muted-foreground pt-1 border-t border-border">
                              <span>Wajib: <strong className="text-foreground">{r.requiredCount}</strong></span>
                              <span>Hadir: <strong className="text-emerald-600">{r.hadirCount}</strong></span>
                              <span>Izin: <strong className="text-blue-600">{r.izinCount}</strong></span>
                              <span>Tidak Hadir: <strong className="text-rose-600">{r.absentCount}</strong></span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </>
              )
            )}
          </div>
        )}

        {/* TAB 4: JADWAL & PENGATURAN POS GERBANG */}
        {tab === 'jadwal' && (
          <div className="flex flex-col gap-3">
            {canManage && (
              <>
                {/* Panel Pembagian Jadwal Multi-Hari */}
                <div className="sp-card p-3.5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-xs font-bold text-foreground">Pembagian Jadwal Piket Unit</h2>
                      <p className="text-[11px] text-muted-foreground">
                        Atur jadwal piket mingguan tiap guru/pegawai ({GATE_DUTY_DEFAULT_START_TIME}–{GATE_DUTY_CUTOFF_TIME} WIB)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowScheduleForm((v) => !v)}
                      className="min-h-[38px] px-3 rounded-xl bg-[var(--sp-min-navy)] text-white text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      {showScheduleForm ? 'Tutup' : '+ Bagi Jadwal'}
                    </button>
                  </div>

                  {showScheduleForm && (
                    <form onSubmit={handleSaveSchedules} className="pt-3 border-t border-border flex flex-col gap-3 text-xs">
                      <div>
                        <label htmlFor="sch-staff" className="block font-semibold text-foreground mb-1">Guru / Pegawai Bertugas *</label>
                        <select
                          id="sch-staff"
                          required
                          value={schStaffId}
                          onChange={(e) => setSchStaffId(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-input bg-background"
                        >
                          <option value="">-- Pilih Guru / Pegawai --</option>
                          {unitStaff.map((s) => (
                            <option key={s.id} value={s.id}>{s.name} ({s.niy})</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label className="font-semibold text-foreground">Pilih Hari ({schDays.length} hari/minggu)</label>
                          <div className="flex gap-1">
                            <button type="button" onClick={() => setSchDays([1, 2, 3, 4, 5])} className="px-2 py-0.5 rounded bg-muted text-[10px] font-semibold cursor-pointer">Sen–Jum</button>
                            <button type="button" onClick={() => setSchDays([1, 2, 3, 4, 5, 6])} className="px-2 py-0.5 rounded bg-primary/10 dark:bg-primary/15 text-primary text-[10px] font-semibold cursor-pointer">Sen–Sab</button>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {DAYS_OF_WEEK.map((d) => {
                            const active = schDays.includes(d.value)
                            return (
                              <button
                                key={d.value}
                                type="button"
                                onClick={() => toggleDay(d.value)}
                                className={`min-h-[38px] rounded-xl border text-[11px] font-semibold cursor-pointer ${
                                  active ? 'bg-[var(--sp-min-navy)] border-[var(--sp-min-navy)] dark:border-primary/60 text-white' : 'bg-background border-input text-foreground'
                                }`}
                              >
                                {d.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      <div className="rounded-xl bg-primary/8 border border-primary/20 px-3 py-2 flex items-center justify-between text-[11.5px]">
                        <span className="font-semibold text-foreground">{GATE_DUTY_LABEL} Gerbang</span>
                        <span className="font-mono font-bold text-primary">
                          {GATE_DUTY_DEFAULT_START_TIME} – {GATE_DUTY_CUTOFF_TIME} WIB
                        </span>
                      </div>

                      <input
                        type="text"
                        value={schNotes}
                        onChange={(e) => setSchNotes(e.target.value)}
                        placeholder="Catatan pos gerbang (opsional)"
                        className="w-full min-h-[40px] px-3 rounded-xl border border-input bg-background"
                      />

                      <button type="submit" className="min-h-[44px] rounded-xl bg-[var(--sp-min-navy)] text-white font-bold cursor-pointer">
                        Simpan Jadwal ({schDays.length} Hari/Minggu)
                      </button>
                    </form>
                  )}
                </div>

                {/* Panel Pengaturan Lokasi Pos Gerbang & Wakil Kepala Sekolah */}
                <div className="sp-card p-3.5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-xs font-bold text-foreground">Pengaturan Lokasi & Wakasek</h2>
                      <p className="text-[11px] text-muted-foreground">
                        Titik GPS pos gerbang ({geofenceTarget?.radius || 75} m) & delegasi Wakil Kepala Sekolah
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSettingsForm((v) => !v)}
                      className="min-h-[38px] px-3 rounded-xl border border-border bg-background text-foreground text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      {showSettingsForm ? 'Tutup' : 'Atur'}
                    </button>
                  </div>

                  {showSettingsForm && (
                    <form onSubmit={handleSaveSettings} className="pt-3 border-t border-border flex flex-col gap-3 text-xs">
                      <label className="flex items-center gap-2 font-semibold text-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cfgUseCustomLoc}
                          onChange={(e) => setCfgUseCustomLoc(e.target.checked)}
                          className="w-4 h-4 accent-primary"
                        />
                        <span>Gunakan titik koordinat khusus Pos Gerbang</span>
                      </label>

                      {cfgUseCustomLoc && (
                        <div className="p-3 rounded-xl bg-muted/40 border border-border flex flex-col gap-2.5">
                          <div>
                            <label htmlFor="cfg-loc-name" className="block font-semibold mb-1">Nama Titik Gerbang</label>
                            <input
                              id="cfg-loc-name"
                              type="text"
                              value={cfgLocName}
                              onChange={(e) => setCfgLocName(e.target.value)}
                              className="w-full min-h-[40px] px-3 rounded-xl border border-input bg-background"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label htmlFor="cfg-lat" className="block font-semibold mb-1">Latitude</label>
                              <input id="cfg-lat" type="number" step="any" value={cfgLat} onChange={(e) => setCfgLat(e.target.value)} className="w-full min-h-[40px] px-2.5 rounded-xl border border-input bg-background" />
                            </div>
                            <div>
                              <label htmlFor="cfg-lng" className="block font-semibold mb-1">Longitude</label>
                              <input id="cfg-lng" type="number" step="any" value={cfgLng} onChange={(e) => setCfgLng(e.target.value)} className="w-full min-h-[40px] px-2.5 rounded-xl border border-input bg-background" />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2 items-end">
                            <div>
                              <label htmlFor="cfg-rad" className="block font-semibold mb-1">Radius Gerbang (meter)</label>
                              <input id="cfg-rad" type="number" min={10} max={1000} value={cfgRadius} onChange={(e) => setCfgRadius(e.target.value)} className="w-full min-h-[40px] px-2.5 rounded-xl border border-input bg-background" />
                            </div>
                            <button
                              type="button"
                              onClick={handleUseCurrentGpsForGate}
                              className="min-h-[40px] px-2.5 rounded-xl bg-primary/10 dark:bg-primary/15 text-primary font-bold text-[11px] cursor-pointer"
                            >
                              Ambil GPS Saat Ini
                            </button>
                          </div>
                        </div>
                      )}

                      <div>
                        <label htmlFor="cfg-vp-title" className="block font-semibold text-foreground mb-1">Jabatan Penandatangan Wakasek di PDF</label>
                        <input
                          id="cfg-vp-title"
                          type="text"
                          value={cfgVpTitle}
                          onChange={(e) => setCfgVpTitle(e.target.value)}
                          placeholder="Wakil Kepala Sekolah"
                          className="w-full min-h-[40px] px-3 rounded-xl border border-input bg-background"
                        />
                      </div>

                      <div>
                        <span className="block font-semibold text-foreground mb-1">Tunjuk Wakil Kepala Sekolah (Pengelola Jadwal & Rekap Piket)</span>
                        <div className="max-h-36 overflow-y-auto rounded-xl border border-input p-2 flex flex-col gap-1.5 bg-background">
                          {unitStaff.map((s) => {
                            const checked = cfgVpIds.includes(Number(s.id))
                            return (
                              <label key={s.id} className="flex items-center gap-2 text-[11.5px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setCfgVpIds((prev) =>
                                      checked ? prev.filter((id) => id !== Number(s.id)) : [...prev, Number(s.id)],
                                    )
                                  }
                                  className="w-4 h-4 accent-primary"
                                />
                                <span className="truncate">{s.name} — <span className="text-muted-foreground">{s.role}</span></span>
                              </label>
                            )
                          })}
                        </div>
                      </div>

                      <button type="submit" className="min-h-[44px] rounded-xl bg-[var(--sp-min-navy)] text-white font-bold cursor-pointer">
                        Simpan Pengaturan Piket
                      </button>
                    </form>
                  )}
                </div>
              </>
            )}

            {/* Ringkasan Frekuensi Piket per Guru/Pegawai */}
            {(canManage ? weeklyStaffSummary : []).length > 0 && (
              <div className="sp-card p-3.5 flex flex-col gap-2">
                <h3 className="text-xs font-bold text-foreground">Pembagian Piket Mingguan Unit</h3>
                <div className="flex flex-col gap-2">
                  {weeklyStaffSummary.map((entry) => (
                    <div key={entry.staffId || entry.staffName} className="p-2.5 rounded-xl bg-muted/40 border border-border flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{entry.staffName}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {entry.items.map((i) => i.dayName).join(', ')}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-primary/10 dark:bg-primary/15 text-primary text-[10.5px] font-bold shrink-0">
                        {entry.items.length}x / mgg
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Daftar Jadwal */}
            {(canManage ? unitSchedules : mySchedules).length === 0 ? (
              <div className="sp-card p-6 text-center text-xs text-muted-foreground">Belum ada jadwal piket gerbang.</div>
            ) : (
              (canManage ? unitSchedules : mySchedules)
                .slice()
                .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
                .map((g) => (
                  <div key={g.id} className="sp-card p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground">{g.dayName} • {GATE_DUTY_LABEL}</p>
                      {canManage && (
                        <p className="text-[11px] font-semibold text-primary truncate">{g.staffName}</p>
                      )}
                      <p className="text-[11px] text-muted-foreground">{g.notes || 'Menyambut siswa di gerbang sekolah'}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2.5 py-1 rounded-xl bg-primary/10 dark:bg-primary/15 text-primary font-mono text-[11px] font-bold">
                        {GATE_DUTY_DEFAULT_START_TIME}–{GATE_DUTY_CUTOFF_TIME}
                      </span>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => {
                            dispatch({ type: 'DELETE_GATE_DUTY_SCHEDULE', payload: g.id })
                            toast.success('Jadwal piket dihapus.')
                          }}
                          className="w-8 h-8 rounded-xl border border-destructive/30 text-destructive flex items-center justify-center cursor-pointer"
                          title="Hapus"
                        >
                          <Icon name="delete" className="text-[16px]" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default MobilePiketGerbangPage
