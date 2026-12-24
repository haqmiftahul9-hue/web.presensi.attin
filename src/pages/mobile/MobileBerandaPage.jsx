import Icon from '../../components/Icon.jsx'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  useSimPresOptional, selectSelfStaff, selectSelfPresensi, selectUnitById, selectSelfLeaves,
  selectCurrentUserRole, hasPermission, canAccessPath, selectActionablePendingLeavesCount,
  ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI,
  selectTeacherSchedules, selectTeacherHomeroomClasses, selectTeacherGateDutySchedules,
  selectStaffJournalKind,
  selectTodaySelfGateDutyStatus, selectCanManageGateDuty,
  selectSafeSchoolUrgentCount, selectSafeSchoolOpenCount,
  selectSelfRevisionRppCount, selectUnitPendingRppCount,
  selectPendingManualApprovalsCount, selectActiveUnitId, ALL_UNITS,
} from '../../store/simPresStore.jsx'
import { attendanceApprovalService } from '../../services/attendanceApprovalService.js'
import { extractZonedParts } from '../../services/antiFakeTimeService.js'
import {
  tanggalPanjang, jamPendek,
  jamMenitDariDate, cekJendelaPresensi,
} from '../../data/presensiMobile.js'
import { useTrustedClock } from '../../hooks/useTrustedClock.js'
import { isLeavePending } from '../../data/jenisIzinCuti.js'
import {
  getLeaderDisplayName,
  getLeaderRoleGreeting,
  getSalamGreeting,
} from '../../data/sapaanPegawai.js'
import { loadAnnouncements, subscribeAnnouncements } from '../../services/announcementService.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { SectionTitle, ShortcutGrid } from '../../components/mobile/AppShell.jsx'
import { ErrorState, LoadingState } from '../../components/mobile/Feedback.jsx'
import { Button } from '@/components/ui/button'
import { AnimatedNumber, SP_EASE_OUT } from '../../components/ui/motion-primitives.jsx'
import { prewarmGeolocation } from '../../hooks/useGeofence.js'

const QUICK_MENU = [
  {
    to: '/mobile/presensi',
    judul: 'Presensi Sekarang',
    sub: 'Wajah / barcode',
    ikon: 'scan_face',
  },
  {
    to: '/mobile/riwayat',
    judul: 'Riwayat Presensi',
    sub: 'Rekap harian & bulanan',
    ikon: 'calendar_month',
  },
  {
    to: '/mobile/izin-cuti',
    judul: 'Pengajuan Izin/Cuti',
    sub: 'Ajukan & pantau status',
    ikon: 'event_available',
  },
  {
    to: '/mobile/slip',
    judul: 'Slip Kehadiran',
    sub: 'Cetak bukti hadir',
    ikon: 'receipt_long',
  },
  {
    to: '/mobile/kartu-id',
    judul: 'Kartu ID',
    sub: 'Pratinjau & unduh PVC',
    ikon: 'contact_page',
  },
  {
    to: '/mobile/qr',
    judul: 'QR Presensi',
    sub: 'Kode scan & identifikasi',
    ikon: 'qr_code_scanner',
  },
]

/**
 * Beranda mobile role Guru/Pegawai — Clean Minimalism.
 * Mengadaptasi hierarki visual referensi:
 * 1. Editorial greeting header (tanpa kotak berat).
 * 2. Deep Midnight Navy focal card (Presensi Hari Ini).
 * 3. Soft Ice-Blue Bento card (Ringkasan Presensi / Health Overview style).
 * 4. Menu Khusus Pimpinan/Admin (jika ada penugasan) & Quick Access Grid.
 */
function MobileBerandaPage() {
  const ctx = useSimPresOptional()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const state = ctx?.state ?? null
  const staff = state ? selectSelfStaff(state) : null
  const presensi = state ? selectSelfPresensi(state) : null
  const unit = staff ? selectUnitById(state, staff.unitId) : null
  const [announcements, setAnnouncements] = useState([])

  useEffect(() => {
    let mounted = true
    const reload = () => {
      loadAnnouncements({ unitId: staff?.unitId, niy: staff?.niy }).then((list) => {
        if (mounted) setAnnouncements(list)
      })
    }
    reload()
    const unsub = subscribeAnnouncements(reload)
    return () => { mounted = false; unsub() }
  }, [staff?.unitId, staff?.niy])

  const zonaWaktuBeranda = state?.settings?.zonaWaktu || 'WIB'
  const trustedClock = useTrustedClock({ zonaWaktu: zonaWaktuBeranda })
  const jam = trustedClock.now

  useEffect(() => {
    prewarmGeolocation()
  }, [])

  const izin = useMemo(() => (state ? selectSelfLeaves(state) : []), [state])
  const menungguIzin = izin.filter((l) => isLeavePending(l.status)).length

  // Gunakan satu sumber kebenaran yang sama dengan ProtectedRoute (selectCurrentUserRole)
  // agar kartu operasional yang tampil tidak pernah memantul kembali ke Beranda saat diklik.
  const currentRole = state ? selectCurrentUserRole(state) : ''
  const effectiveUnitId = staff?.unitId || state?.currentUser?.unitId || null
  const effectiveUnit = effectiveUnitId && state ? selectUnitById(state, effectiveUnitId) : unit
  const isSuperadmin = currentRole === ROLE_SUPERADMIN
  const isAdminUnit = currentRole === ROLE_ADMIN_UNIT
  const isKepsek = currentRole === ROLE_KEPALA_SEKOLAH
  const isPetugas = currentRole === ROLE_PETUGAS_PRESENSI
  const isLeaderOrAdmin = isSuperadmin || isAdminUnit || isKepsek || isPetugas

  const mySchedules = useMemo(() => (state ? selectTeacherSchedules(state) : []), [state])
  const myHomeroomClasses = useMemo(() => (state ? selectTeacherHomeroomClasses(state) : []), [state])
  const staffJournalKind = useMemo(() => (state ? selectStaffJournalKind(state) : 'teaching'), [state])
  const isNonTeaching = staffJournalKind === 'staff_daily'
  const myGateDuties = useMemo(() => (state ? selectTeacherGateDutySchedules(state) : []), [state])
  const todayGateDuty = useMemo(() => (state ? selectTodaySelfGateDutyStatus(state, jam) : null), [state, jam])
  const canManageGateDuty = useMemo(() => (state ? selectCanManageGateDuty(state) : false), [state])
  const canAccessSafeSchool = isSuperadmin || isKepsek
  const safeSchoolUrgentCount = canAccessSafeSchool && state ? selectSafeSchoolUrgentCount(state) : 0
  const safeSchoolOpenCount = canAccessSafeSchool && state ? selectSafeSchoolOpenCount(state) : 0
  const revisionRppCount = state ? selectSelfRevisionRppCount(state) : 0
  const pendingRppCount = (isSuperadmin || isKepsek) && state ? selectUnitPendingRppCount(state) : 0
  const pendingManualStoreCount = (isSuperadmin || isKepsek) && state ? selectPendingManualApprovalsCount(state) : 0
  const [pendingManualRemoteCount, setPendingManualRemoteCount] = useState(null)
  const pendingManualCount = pendingManualRemoteCount != null ? pendingManualRemoteCount : pendingManualStoreCount

  useEffect(() => {
    if (!state || !(isSuperadmin || isKepsek)) {
      setPendingManualRemoteCount(null)
      return undefined
    }
    let mounted = true
    const activeUnitId = selectActiveUnitId(state)
    const params = { status: 'pending', order: 'created_at.desc' }
    if (!isSuperadmin && activeUnitId && activeUnitId !== ALL_UNITS) {
      params.unit_id = activeUnitId
    }
    attendanceApprovalService.listApprovals(params)
      .then((rows) => {
        if (!mounted || !Array.isArray(rows)) return
        ctx?.dispatch?.({ type: 'SYNC_ATTENDANCE_APPROVALS', payload: rows })
        const scoped = isSuperadmin
          ? rows
          : rows.filter((r) => (r.unit_id || r.unitId) === activeUnitId)
        setPendingManualRemoteCount(scoped.length)
      })
      .catch(() => { /* fallback to store count */ })
    return () => { mounted = false }
  }, [isSuperadmin, isKepsek, effectiveUnitId, ctx?.dispatch])

  const canApproveLeaves = state
    ? ((isSuperadmin || isKepsek) && hasPermission(state, currentRole, 'pengajuanIzinCuti', 'edit'))
    : false

  const pendingLeavesCount = useMemo(() => {
    if (!state || !canApproveLeaves) return 0
    return selectActionablePendingLeavesCount(state)
  }, [state, canApproveLeaves])

  const roleBadgeStyle = useMemo(() => {
    if (isSuperadmin) return { label: 'Superadmin', ikon: 'shield_person' }
    if (isKepsek) return { label: 'Kepala Sekolah', ikon: 'person' }
    if (isAdminUnit) return { label: 'Admin Unit', ikon: 'admin_panel_settings' }
    if (isPetugas) return { label: 'Petugas Presensi', ikon: 'qr_code_scanner' }
    return { label: 'Guru / Pegawai', ikon: 'school' }
  }, [isSuperadmin, isKepsek, isAdminUnit, isPetugas])

  const roleSalutation = useMemo(() => {
    if (!isKepsek && !isAdminUnit) return null
    return getLeaderRoleGreeting(currentRole, unit) || null
  }, [isKepsek, isAdminUnit, currentRole, unit])

  const leaderDisplayName = useMemo(() => {
    return getLeaderDisplayName(staff, state, unit, currentRole)
  }, [staff, state, unit, currentRole])

  const adminQuickMenuItems = useMemo(() => {
    if (!isLeaderOrAdmin) return []
    const items = []

    const allowItem = (item) => !state || canAccessPath(state, currentRole, item.to)

    // Admin Unit: TEPAT 3 menu tambahan (Rekap Presensi Unit, Pengajuan Presensi Manual,
    // Manajemen Data Guru & Pegawai Unit) + tautan Portal Desktop.
    if (isAdminUnit) {
      return [
        {
          to: '/mobile/admin-rekap',
          judul: 'Rekap Presensi',
          sub: 'Laporan unit',
          ikon: 'summarize',
          warna: 'bg-[var(--sp-min-ice)] text-primary',
        },
        {
          to: '/mobile/admin-presensi-manual',
          judul: 'Presensi Manual',
          sub: 'Ajukan ke Kepsek',
          ikon: 'edit_calendar',
          warna: 'bg-[var(--sp-min-ice)] text-primary',
        },
        {
          to: '/mobile/admin-staff',
          judul: 'Data Pegawai',
          sub: 'Kelola unit ini',
          ikon: 'badge',
          warna: 'bg-[var(--sp-min-ice)] text-primary',
        },
        {
          to: '/dashboard',
          judul: 'Portal Desktop',
          sub: 'Buka dashboard web & tabel lengkap unit',
          ikon: 'desktop_windows',
          warna: 'bg-[var(--sp-min-muted)] text-primary border border-[var(--sp-min-line)]',
          fullWidth: true,
        },
      ].filter(allowItem)
    }

    if (canApproveLeaves) {
      items.push({
        to: '/mobile/persetujuan-izin',
        judul: 'Persetujuan Izin',
        sub: pendingLeavesCount > 0 ? `${pendingLeavesCount} pending` : 'Verifikasi',
        ikon: 'task_alt',
        warna: pendingLeavesCount > 0
          ? 'bg-status-warning-soft text-status-warning-text'
          : 'bg-status-success-soft text-status-success-text',
        badge: pendingLeavesCount,
      })
    }

    if (isKepsek || isSuperadmin) {
      items.push({
        to: '/mobile/persetujuan-presensi-manual',
        judul: 'Persetujuan Presensi',
        sub: pendingManualCount > 0 ? `${pendingManualCount} pending` : 'Presensi manual',
        ikon: 'fact_check',
        warna: pendingManualCount > 0
          ? 'bg-status-warning-soft text-status-warning-text'
          : 'bg-[var(--sp-min-ice)] text-primary',
        badge: pendingManualCount,
      })
    }

    items.push({
      to: '/mobile/admin-monitoring',
      judul: 'Monitoring Presensi',
      sub: 'Live kehadiran',
      ikon: 'query_stats',
      warna: 'bg-[var(--sp-min-ice)] text-primary',
    })

    if (canAccessSafeSchool) {
      items.push({
        to: '/mobile/sekolah-aman',
        judul: 'Sekolah Aman',
        sub: safeSchoolUrgentCount > 0 ? `${safeSchoolUrgentCount} mendesak` : (safeSchoolOpenCount > 0 ? `${safeSchoolOpenCount} baru` : 'Rahasia'),
        ikon: 'shield_with_heart',
        warna: safeSchoolUrgentCount > 0
          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
          : 'bg-[var(--sp-min-ice)] text-primary',
        badge: safeSchoolUrgentCount || safeSchoolOpenCount,
      })
    }

    if (isSuperadmin || isKepsek) {
      items.push({
        to: '/mobile/supervisi-jurnal',
        judul: 'Jurnal Guru & Pegawai',
        sub: 'Pantau & rekap jurnal',
        ikon: 'edit_note',
        warna: 'bg-[var(--sp-min-ice)] text-primary',
      })
      items.push({
        to: '/mobile/supervisi-rpp-rpm',
        judul: 'Verifikasi RPP/RPM',
        sub: pendingRppCount > 0 ? `${pendingRppCount} menunggu` : 'Cek & approve unit',
        ikon: 'rate_review',
        warna: pendingRppCount > 0
          ? 'bg-status-warning-soft text-status-warning-text'
          : 'bg-[var(--sp-min-ice)] text-primary',
        badge: pendingRppCount,
      })
    }

    if (isPetugas || isSuperadmin) {
      items.push({
        to: '/mobile/admin-scan',
        judul: 'Scan QR Pegawai',
        sub: 'Scanner pos',
        ikon: 'qr_code_scanner',
        warna: 'bg-[var(--sp-min-ice)] text-primary',
      })
      items.push({
        to: '/mobile/admin-presensi-manual',
        judul: 'Presensi Manual',
        sub: 'Input manual',
        ikon: 'edit_calendar',
        warna: 'bg-[var(--sp-min-ice)] text-primary',
      })
    }

    const useFullWidthPortalRow = items.length % 2 === 0

    items.push({
      to: '/dashboard',
      judul: 'Portal Desktop',
      sub: useFullWidthPortalRow ? 'Buka dashboard web & manajemen lengkap' : 'Dashboard web',
      ikon: 'desktop_windows',
      warna: 'bg-[var(--sp-min-muted)] text-primary border border-[var(--sp-min-line)]',
      fullWidth: useFullWidthPortalRow,
    })

    return items.filter(allowItem)
  }, [state, currentRole, isLeaderOrAdmin, canApproveLeaves, pendingLeavesCount, pendingManualCount, pendingRppCount, isSuperadmin, isKepsek, isAdminUnit, isPetugas, canAccessSafeSchool, safeSchoolUrgentCount, safeSchoolOpenCount])

  const academicQuickMenuItems = useMemo(() => {
    const journalCard = isNonTeaching
      ? {
          to: '/mobile/jurnal-harian',
          judul: 'Jurnal Harian',
          sub: 'Catatan kerja harian',
          ikon: 'assignment',
        }
      : {
          to: '/mobile/jurnal-mengajar',
          judul: 'Jurnal Mengajar',
          sub: myHomeroomClasses.length > 0 && mySchedules.length > 0
            ? 'Mapel & Wali Kelas'
            : myHomeroomClasses.length > 0
              ? 'Jurnal Wali Kelas'
              : 'Quick fill jadwal',
          ikon: 'edit_note',
        }

    const gateCard = {
      to: '/mobile/piket-gerbang',
      judul: 'Piket Gerbang',
      sub: todayGateDuty?.isScheduledToday
        ? (todayGateDuty.isAttended ? 'Hadir piket hari ini' : `Wajib s/d ${todayGateDuty.cutoff} WIB`)
        : canManageGateDuty
          ? 'Jadwal & rekap PDF'
          : myGateDuties.length > 0
            ? `${myGateDuties.length}x/minggu`
            : 'Presensi & rekap piket',
      ikon: 'door_front',
    }

    // Pegawai non-guru murni (bukan Kepsek/Admin/Superadmin): hanya tampilkan Jurnal Harian & Piket Gerbang
    if (isNonTeaching && !isKepsek && !isAdminUnit && !isSuperadmin) {
      return [journalCard, gateCard]
    }

    const items = [
      {
        to: '/mobile/akademik',
        judul: 'Jadwal & Kelas',
        sub: isKepsek || isAdminUnit || isSuperadmin
          ? 'Semua kelas & jadwal unit'
          : myHomeroomClasses.length > 0
            ? `Wali ${myHomeroomClasses[0].name}`
            : `${mySchedules.length} sesi ajar`,
        ikon: 'calendar_view_week',
      },
      journalCard,
      {
        to: '/mobile/kehadiran-siswa',
        judul: 'Absensi Siswa',
        sub: isKepsek
          ? 'Pantau seluruh kelas unit'
          : isAdminUnit || isSuperadmin
            ? 'Kelola & pantau unit'
            : myHomeroomClasses.length > 0 && mySchedules.length > 0
              ? 'Wali Kelas & Mapel'
              : myHomeroomClasses.length > 0
                ? 'Mode Wali Kelas'
                : 'Mode Guru Mapel',
        ikon: isKepsek ? 'user_round_check' : 'fact_check',
      },
      gateCard,
    ]
    if (!isAdminUnit && !isNonTeaching) {
      items.push({
        to: '/mobile/rpp-rpm',
        judul: 'Upload RPP / RPM',
        sub: revisionRppCount > 0
          ? `${revisionRppCount} file perlu perbaikan — buka catatan Kepala Sekolah`
          : 'Unggah perangkat ajar per semester & pantau status approval',
        ikon: 'upload_file',
        badge: revisionRppCount,
        fullWidth: true,
        warna: revisionRppCount > 0
          ? 'bg-status-warning-soft text-status-warning-text'
          : 'bg-[var(--sp-min-ice)] text-primary',
      })
    }
    return items
  }, [isNonTeaching, isKepsek, isAdminUnit, isSuperadmin, myHomeroomClasses, mySchedules.length, myGateDuties.length, todayGateDuty, canManageGateDuty, revisionRppCount])

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Loading Beranda" detail="Mengambil data pegawai Anda…" />
      </div>
    )
  }

  if (!staff || !presensi) {
    // Akun Admin Unit / Pimpinan tanpa relasi baris pegawai (mis. admintk, adminsmp, adminsma)
    // tetap harus dapat membuka seluruh menu operasional unitnya di mobile.
    if (isLeaderOrAdmin && adminQuickMenuItems.length > 0) {
      const displayName = state.currentUser?.name || roleBadgeStyle.label
      const displayNiy = state.currentUser?.niy || state.currentUser?.username || '-'
      return (
        <div className="sp-page pb-4">
          <section className="sp-page-container pt-3 pb-3 flex flex-col gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-full bg-[var(--sp-min-navy)] text-white flex items-center justify-center shrink-0">
                <Icon name={roleBadgeStyle.ikon} className="text-[22px]" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[12.5px] text-slate-500 dark:text-slate-400 font-normal leading-[18px]">
                  Selamat datang,
                </span>
                <h1 className="font-display-lg-mobile text-[22px] leading-[28px] text-sp-ink dark:text-white font-bold tracking-[-0.025em] truncate">
                  {displayName}
                </h1>
                <span className="text-[12.5px] text-slate-500 dark:text-slate-400 font-normal leading-[18px] truncate">
                  {roleBadgeStyle.label} • {effectiveUnit?.nama || 'Unit Sekolah'}
                </span>
              </div>
            </div>

            <div className="w-full rounded-2xl bg-white dark:bg-card border border-[var(--sp-min-line)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] leading-[16px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-sp-ink dark:text-slate-100 tabular-nums truncate">
                <Icon name="badge" className="text-[14px] text-primary shrink-0" />
                <span className="truncate">{displayNiy}</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] text-[11.5px] leading-[16px] font-medium text-primary shrink-0">
                <Icon name={roleBadgeStyle.ikon} className="text-[11px] shrink-0" />
                <span>{roleBadgeStyle.label}</span>
              </span>
            </div>
          </section>

          <div className="px-4 flex flex-col gap-4">
            <section className="sp-card p-4 flex flex-col gap-3.5">
              <div className="flex items-start gap-3 pb-3 border-b border-[var(--sp-min-line)]">
                <span className="w-10 h-10 rounded-full bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <Icon name={isKepsek ? 'school' : 'admin_panel_settings'} className="text-[19px]" />
                </span>
                <div className="flex flex-col min-w-0 flex-1 gap-1.5">
                  <span className="font-headline-sm text-[16px] font-semibold leading-[22px] tracking-[-0.015em] text-sp-ink dark:text-white">
                    {isKepsek ? 'Menu Manajemen Kepala Sekolah' : isAdminUnit ? 'Menu Operasional Admin Unit' : 'Fitur Khusus Pimpinan & Admin'}
                  </span>
                  <span className="text-[12.5px] leading-[18px] text-slate-500 dark:text-slate-400">
                    {effectiveUnit?.nama || 'Unit Sekolah'}
                  </span>
                </div>
              </div>
              <ShortcutGrid
                items={adminQuickMenuItems}
                columns={isAdminUnit ? 3 : 2}
                compact={isAdminUnit || adminQuickMenuItems.length > 2}
              />
            </section>

            <div className="rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] p-3.5 flex items-start gap-2.5 text-[12.5px] text-slate-600 dark:text-slate-300 leading-[18px]">
              <Icon name="info" className="text-[16px] text-primary shrink-0 mt-0.5" />
              <span>
                Akun ini belum tertaut ke baris biodata pegawai pribadi, sehingga kartu presensi mandiri disembunyikan. Seluruh menu operasional unit tetap berfungsi penuh.
              </span>
            </div>
          </div>
        </div>
      )
    }

    return (
      <div className="sp-page-container py-6">
        <ErrorState
          ikon="badge"
          judul="Data pegawai tidak ditemukan"
          detail="Akun ini belum terhubung ke data pegawai. Perbarui data di portal HRD, lalu muat ulang."
          onCoba={() => window.location.reload()}
        />
      </div>
    )
  }

  const rules = presensi.rules
  const zonaWaktu = rules.zonaWaktu
  const jamMasukTerpakai = jamPendek(presensi.masuk) || '--:--'
  const jamPulangTerpakai = jamPendek(presensi.pulang) || '--:--'
  const jendela = cekJendelaPresensi(jamMenitDariDate(jam, zonaWaktu), rules)
  const online = state.currentUser?.status === 'Aktif'
  const titikLokasi = unit?.nama ? unit.nama.replace(/\s+/g, ' ').split(' ').slice(0, 2).join(' ') : 'Unit'

  const badgeMasuk = !presensi.sudahMasuk
    ? { kelas: 'bg-white/15 text-white border border-white/20', ikon: 'hourglass_empty', label: jendela.dalamJendela ? 'Menunggu Presensi' : 'Belum Masuk' }
    : presensi.lateMinutes > 0
      ? { kelas: 'bg-status-warning-soft text-status-warning-bright border border-status-warning-border font-medium', ikon: 'schedule', label: `Terlambat ${presensi.lateMinutes} Menit` }
      : { kelas: 'bg-status-success-soft text-status-success-text border border-status-success-border font-medium', ikon: 'task_alt', label: 'Tepat Waktu' }
  const badgePulang = presensi.sudahPulang
    ? { kelas: 'bg-status-success-soft text-status-success-text border border-status-success-border', ikon: 'task_alt', label: 'Sudah Absen' }
    : { kelas: 'bg-[var(--sp-min-muted)] dark:bg-card text-slate-600 dark:text-slate-300 border border-[var(--sp-min-line)]', ikon: 'hourglass_empty', label: 'Belum Presensi' }

  return (
    <div className="sp-page pb-2">
      {/* 1. EDITORIAL GREETING HEADER — tipografi bersih + strip identitas seimbang */}
      <section className="sp-page-container pt-3 pb-3 flex flex-col gap-3">
        <div className="flex items-center gap-3.5">
          <div className="relative shrink-0">
            <StaffAvatar
              staff={staff}
              size="w-12 h-12"
              textClass="font-headline-sm text-headline-sm font-bold text-white"
              ring="ring-1 ring-[var(--sp-min-line)]"
            />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-[var(--sp-min-bg)] ${
                online ? 'bg-status-success' : 'bg-slate-400'
              }`}
              title={online ? 'Online' : 'Offline'}
            />
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            <span className="text-[12.5px] text-slate-500 dark:text-slate-400 font-normal leading-[18px]">
              {getSalamGreeting(staff, { unit })}
            </span>
            <h1
              className="font-display-lg-mobile text-[22px] text-sp-ink dark:text-white font-bold tracking-[-0.025em] leading-[28px] truncate mt-0.5"
              title={roleSalutation ? leaderDisplayName : staff.name}
            >
              {roleSalutation ? leaderDisplayName : staff.name}
            </h1>
            <span className="text-[12.5px] text-slate-500 dark:text-slate-400 font-normal leading-[18px] truncate mt-0.5">
              {roleSalutation || staff?.jabatanAsli || staff?.role || 'Pegawai'}
            </span>
          </div>
        </div>

        {/* Strip identitas penuh: NIY, Jabatan/Posisi & Unit Kerja sejajar presisi */}
        <div className="w-full rounded-2xl bg-white dark:bg-card border border-[var(--sp-min-line)] px-3.5 py-2.5 shadow-[0_2px_10px_-4px_rgba(16,31,106,0.06)]">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--sp-min-line)]">
            <span className="inline-flex items-center gap-1.5 font-mono text-[12px] leading-[16px] font-medium text-sp-ink dark:text-slate-100 tabular-nums min-w-0">
              <Icon name="badge" className="text-[14px] text-primary shrink-0" />
              <span className="truncate">NIY {staff.niy}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] text-[11.5px] leading-[16px] font-medium text-primary shrink-0">
              <Icon name={roleBadgeStyle.ikon} className="text-[11px] shrink-0" />
              <span>{roleBadgeStyle.label}</span>
            </span>
          </div>
          <div className="pt-2 flex items-center justify-between gap-2 text-[12px] leading-[16px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-sp-ink dark:text-slate-200 min-w-0">
              <Icon name="domain" className="text-[14px] text-primary shrink-0" />
              <span className="truncate">{unit?.nama || '-'}</span>
            </span>
            <span className="text-[11.5px] text-slate-500 dark:text-slate-400 font-normal shrink-0">
              Unit Kerja
            </span>
          </div>
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-4">
        {/* 2. KARTU UTAMA PRESENSI — Biru (#101F6A) + Putih (#FFFFFF) Focal Card */}
        <motion.section
          initial={reduce ? false : { opacity: 0, y: 10, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.24, ease: SP_EASE_OUT }}
          className="sp-hero-card"
        >
          <div className="relative z-[1] flex flex-col gap-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col min-w-0">
                <span className="text-[12px] text-white/80 font-medium leading-[16px]">
                  Presensi Hari Ini
                </span>
                <span className="text-[13px] text-white font-medium leading-[19px] truncate mt-0.5">
                  {tanggalPanjang(jam, zonaWaktu)}
                </span>
              </div>
              <span className="shrink-0 px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-[11.5px] text-white font-medium leading-[16px] flex items-center gap-1 tabular-nums">
                <Icon name="schedule" className="text-[13px]" />
                Jam Kerja {rules.jamKerja}
              </span>
            </div>

            {/* Jam berjalan besar presisi */}
            <div className="flex items-baseline justify-between gap-3 py-0.5">
              <span className="font-display-lg text-[40px] leading-[1.05] text-white font-bold tracking-[-0.03em] tabular-nums">
                {trustedClock.zoned.jamDetik}
              </span>
              <span className="text-[13px] font-medium text-white/85 leading-[18px] flex items-center gap-1">
                <span>{zonaWaktu}</span>
                {trustedClock.isSynced && !trustedClock.isTampered && !trustedClock.isOffline && (
                  <Icon name="verified" className="text-[14px] text-emerald-300" />
                )}
              </span>
            </div>

            {trustedClock.isTampered && (
              <div className="rounded-2xl bg-rose-500/25 border border-rose-300/40 px-3 py-2 flex items-center gap-2 text-[12px] text-white font-medium leading-[17px]">
                <Icon name="gpp_maybe" className="text-[16px] shrink-0 text-rose-200" />
                <span className="leading-snug">Jam/zona waktu perangkat tidak sinkron dengan server. Aktifkan waktu otomatis sebelum presensi.</span>
              </div>
            )}

            {/* Sub-baris status & info masuk/lokasi */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-white/12 border border-white/15">
              <span className="flex items-center gap-2 text-[12.5px] leading-[18px] text-white font-medium min-w-0">
                <Icon name="task_alt" className="text-[15px] shrink-0 text-emerald-300" />
                <span className="truncate">
                  {presensi.sudahMasuk ? presensi.statusMasuk : belumMasukLabel(jendela)}
                </span>
              </span>
              <span className={`shrink-0 px-2.5 py-1 rounded-full text-[11.5px] leading-[16px] font-medium flex items-center gap-1 ${badgeMasuk.kelas}`}>
                <Icon name={badgeMasuk.ikon} className="text-[12px]" />
                {badgeMasuk.label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-white/12 border border-white/15 px-3.5 py-2.5 flex flex-col gap-0.5">
                <span className="text-[11.5px] text-white/80 font-normal leading-[16px]">Batas masuk</span>
                <span className="font-headline-sm text-[15px] text-white font-semibold leading-[20px] tabular-nums">{presensi.batasMasuk}</span>
              </div>
              <div className="rounded-2xl bg-white/12 border border-white/15 px-3.5 py-2.5 flex flex-col gap-0.5">
                <span className="text-[11.5px] text-white/80 font-normal leading-[16px]">Lokasi</span>
                <span className="font-headline-sm text-[14px] text-white font-semibold leading-[20px] flex items-center gap-1 truncate">
                  <Icon name="my_location" className="text-[14px] shrink-0 text-white/85" />
                  <span className="truncate">{titikLokasi}</span>
                </span>
              </div>
            </div>

            {/* CTA Utama — Pil Putih (#FFFFFF) kontras tinggi dengan teks & panah Biru (#101F6A) */}
            <Link
              to="/mobile/presensi"
              className="group sp-btn sp-preserve-white w-full mt-0.5 py-2.5 pl-4 pr-2.5 bg-white hover:bg-white/95 text-[var(--primary-solid)] text-[13px] font-semibold flex items-center justify-between gap-2 rounded-full transition-[transform,background-color] duration-150 ease-[var(--sp-ease-out)] active:scale-[0.97]"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Icon name="face_retouch_natural" className="text-[18px] text-[var(--primary-solid)] shrink-0" />
                <span className="truncate leading-[1.2]">
                  {presensi.sudahMasuk
                    ? (presensi.sudahPulang ? 'Lihat Presensi Hari Ini' : 'Ambil Presensi Pulang')
                    : 'Ambil Presensi Sekarang'}
                </span>
              </span>
              <span className="w-8 h-8 rounded-full bg-[var(--sp-min-navy)] text-white flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:translate-x-0.5">
                <Icon name="chevron_right" className="text-[17px]" />
              </span>
            </Link>
          </div>
        </motion.section>

        {/* 2b. KARTU PENGINGAT PIKET GERBANG HARI INI (bila terjadwal wajib hari ini) */}
        {todayGateDuty?.isScheduledToday && (
          <Link
            to="/mobile/piket-gerbang"
            className={`sp-card p-3.5 flex items-center justify-between gap-3 border transition-all active:scale-[0.99] ${
              todayGateDuty.isAttended
                ? 'border-emerald-500/35 bg-emerald-500/8'
                : todayGateDuty.pastCutoff
                  ? 'border-rose-500/35 bg-rose-500/8'
                  : 'border-amber-500/40 bg-amber-500/10'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  todayGateDuty.isAttended
                    ? 'bg-emerald-600 text-white'
                    : todayGateDuty.pastCutoff
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-600 text-white'
                }`}
              >
                <Icon name="door_front" className="text-[20px]" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-sp-ink dark:text-white leading-[18px] truncate">
                  {todayGateDuty.isAttended
                    ? 'Piket Gerbang Hari Ini Terpenuhi'
                    : todayGateDuty.pastCutoff
                      ? 'Batas Piket Gerbang Berakhir'
                      : 'Wajib Piket Gerbang Hari Ini'}
                </p>
                <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate mt-0.5 leading-[16px]">
                  {todayGateDuty.isAttended
                    ? `Hadir pukul ${extractZonedParts(new Date(todayGateDuty.attendance.checkInTime).getTime(), 'WIB').jamPendek} WIB`
                    : todayGateDuty.beforeWindow
                      ? `Piket ${todayGateDuty.startTime || '06:40'}–${todayGateDuty.cutoff} WIB • Belum dibuka`
                      : todayGateDuty.pastCutoff
                        ? `Batas piket ${todayGateDuty.cutoff} WIB telah berakhir`
                        : `Piket ${todayGateDuty.startTime || '06:40'}–${todayGateDuty.cutoff} WIB • Ceklis dalam radius`}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-card border border-border text-[12px] font-medium text-[#323d8f] dark:text-primary shrink-0">
              {todayGateDuty.isAttended ? 'Detail' : 'Isi Hadir'}
            </span>
          </Link>
        )}

        {/* 3. RINGKASAN PRESENSI — Bento Soft Ice + Kartu Putih */}
        <motion.section
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: reduce ? 0 : 0.05, ease: SP_EASE_OUT }}
          className="sp-card sp-bento-ice p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline-sm text-[16px] text-sp-ink dark:text-white font-semibold tracking-[-0.015em] leading-[22px]">
              Ringkasan Presensi
            </span>
            <Link
              to="/mobile/riwayat"
              className="px-3 py-1 rounded-full bg-white dark:bg-card border border-[var(--sp-min-ice-border)] text-[12px] leading-[16px] text-primary font-medium flex items-center gap-0.5 shrink-0 transition-colors"
            >
              Riwayat
              <Icon name="chevron_right" className="text-[14px]" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="sp-bento-tile p-3.5 flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[12px] text-slate-500 dark:text-slate-400 font-medium leading-[16px]">Jam Masuk</span>
                <Icon name="login" className="text-[14px] text-status-success-text shrink-0" />
              </div>
              <AnimatedNumber
                value={jamMasukTerpakai}
                className="font-display-lg-mobile text-[22px] leading-[1.15] tracking-[-0.02em] font-bold text-sp-ink dark:text-white tabular-nums"
              />
              <span className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-[16px]">
                {presensi.sudahMasuk ? `${statusMasukRingkas(presensi)} ${zonaWaktu}` : `Batas ${presensi.batasMasuk} ${zonaWaktu}`}
              </span>
            </div>

            <div className="sp-bento-tile p-3.5 flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[12px] text-slate-500 dark:text-slate-400 font-medium leading-[16px]">Jam Pulang</span>
                <Icon name="logout" className="text-[14px] text-primary shrink-0" />
              </div>
              <AnimatedNumber
                value={jamPulangTerpakai}
                className="font-display-lg-mobile text-[22px] leading-[1.15] tracking-[-0.02em] font-bold text-sp-ink dark:text-white tabular-nums"
              />
              <span className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-[16px]">
                {presensi.sudahPulang
                  ? `Absen ${zonaWaktu}`
                  : rules.pulangBebas
                    ? `Jumat bebas ${zonaWaktu}`
                    : `Batas ${rules.jamPulang} ${zonaWaktu}`}
              </span>
            </div>
          </div>

          <div className="sp-bento-tile flex items-center justify-between gap-2.5 px-3.5 py-2.5">
            <span className="flex items-center gap-1.5 text-[12px] leading-[16px] text-slate-600 dark:text-slate-300 min-w-0 font-normal">
              <Icon name={badgePulang.ikon} className="text-[14px] shrink-0 text-primary" />
              <span className="truncate">
                {presensi.sudahPulang
                  ? 'Absen pulang tercatat'
                  : rules.pulangBebas
                    ? `Jumat tanpa batas jam pulang (${zonaWaktu})`
                    : `Pulang dibuka ${rules.jamPulang} ${zonaWaktu}`}
              </span>
            </span>
            <span className={`px-2.5 py-1 rounded-full text-[11.5px] leading-[16px] font-medium shrink-0 ${badgePulang.kelas}`}>
              {badgePulang.label}
            </span>
          </div>
        </motion.section>

        {/* 4. PENGUMUMAN DARI SUPERADMIN */}
        {announcements.length > 0 && (
          <section className="flex flex-col gap-2.5 sp-rise sp-rise-2">
            <SectionTitle ikon="campaign" judul="Pengumuman" />
            {announcements.slice(0, 3).map((a) => (
              <div key={a.id} className="sp-card p-4">
                <p className="text-[13px] font-medium leading-[18px] text-sp-ink dark:text-white">{a.title}</p>
                <p className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-1 whitespace-pre-wrap leading-[18px]">{a.body}</p>
                <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-2 leading-[16px] tabular-nums">{new Date(a.createdAt).toLocaleDateString('id-ID')} • {a.author}</p>
              </div>
            ))}
          </section>
        )}

        {/* 5. MENU KHUSUS KEPALA SEKOLAH / ADMIN UNIT */}
        {isLeaderOrAdmin && adminQuickMenuItems.length > 0 && (
          <section className="sp-card p-4 flex flex-col gap-3.5 sp-rise sp-rise-2">
            <div className="flex items-start gap-3 pb-3 border-b border-[var(--sp-min-line)]">
              <span className="w-10 h-10 rounded-full bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0 mt-0.5">
                <Icon name={isKepsek ? 'school' : 'admin_panel_settings'} className="text-[19px]" />
              </span>
              <div className="flex flex-col min-w-0 flex-1 gap-1.5">
                <span className="font-headline-sm text-[16px] font-semibold leading-[22px] tracking-[-0.015em] text-sp-ink dark:text-white">
                  {isKepsek ? 'Menu Manajemen Kepala Sekolah' : isAdminUnit ? 'Menu Operasional Admin Unit' : 'Fitur Khusus Pimpinan & Admin'}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {roleBadgeStyle && (
                    <span className="text-[11.5px] leading-[16px] px-2.5 py-0.5 rounded-full font-medium bg-[var(--sp-min-navy)] text-white shrink-0">
                      {roleBadgeStyle.label}
                    </span>
                  )}
                  <span className="text-[12px] text-slate-500 dark:text-slate-400 leading-[16px]">
                    {unit?.nama || 'Unit Sekolah'}
                  </span>
                </div>
              </div>
            </div>

            {pendingLeavesCount > 0 && (
              <div className="rounded-2xl bg-status-warning-soft border border-status-warning-border p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-amber-500/15 text-status-warning-text flex items-center justify-center shrink-0">
                    <Icon name="pending_actions" className="text-[17px]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-status-warning-bright leading-[18px]">
                      {pendingLeavesCount} permohonan izin/cuti menunggu
                    </p>
                    <p className="text-[12px] text-status-warning-text leading-[16px] mt-0.5">
                      Perlu verifikasi pimpinan unit
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => navigate('/mobile/persetujuan-izin')}
                  className="shrink-0 h-9 px-3.5 rounded-xl bg-[var(--sp-min-navy)] hover:opacity-95 text-white text-[12px] font-medium shadow-sm"
                >
                  <span>Tinjau</span>
                  <Icon name="chevron_right" className="text-[15px]" />
                </Button>
              </div>
            )}

            <ShortcutGrid
              items={adminQuickMenuItems}
              columns={isAdminUnit ? 3 : (adminQuickMenuItems.length === 1 ? 1 : adminQuickMenuItems.length === 3 ? 3 : 2)}
              compact={isAdminUnit || adminQuickMenuItems.length > 2}
            />
          </section>
        )}

        {/* 6. LAYANAN AKADEMIK, KESISWAAN & PIKET GERBANG (tidak untuk Petugas maupun Admin Unit) */}
        {!isPetugas && !isAdminUnit && (
          <section className="flex flex-col gap-3 sp-rise sp-rise-2">
            <SectionTitle
              ikon={isNonTeaching && !isKepsek && !isAdminUnit && !isSuperadmin ? 'assignment' : 'school'}
              judul={isNonTeaching && !isKepsek && !isAdminUnit && !isSuperadmin ? 'Tugas & Layanan Pegawai' : 'Akademik & Kesiswaan'}
              aksi={
                <span className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 font-normal shrink-0">
                  {isKepsek ? 'Monitoring Unit' : isNonTeaching && !isAdminUnit && !isSuperadmin ? 'Pegawai Non-Guru' : 'Sinkronisasi Guru'}
                </span>
              }
            />
            <ShortcutGrid
              items={academicQuickMenuItems}
              columns={2}
            />
          </section>
        )}

        {/* 7. MENU CEPAT PEGAWAI (Quick Access Minimalist Grid) */}
        <section className="flex flex-col gap-3 sp-rise sp-rise-3">
          <SectionTitle
            ikon="apps"
            judul="Menu Cepat Pegawai"
            aksi={<span className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 font-normal shrink-0">Layanan Mandiri</span>}
          />
          <ShortcutGrid
            items={QUICK_MENU.map((item) => ({
              to: item.to,
              ikon: item.ikon,
              judul: item.judul,
              sub: item.to === '/mobile/izin-cuti' && menungguIzin > 0
                ? `${menungguIzin} menunggu`
                : item.sub,
            }))}
          />
        </section>
      </div>
    </div>
  )
}

function belumMasukLabel(jendela) {
  if (jendela.terlaluAwal) return 'Belum masuk — presensi hari ini belum dibuka'
  if (jendela.lewatJamPulang) return 'Belum masuk — jam kerja sudah selesai'
  return 'Belum masuk — menunggu presensi'
}

function statusMasukRingkas(presensi) {
  return presensi.lateMinutes > 0 ? `Terlambat ${presensi.lateMinutes} mnt` : 'Tepat waktu'
}

export default MobileBerandaPage
