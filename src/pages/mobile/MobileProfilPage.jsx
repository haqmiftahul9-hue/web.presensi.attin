import { useState, useRef, useEffect } from 'react'
import Icon from '../../components/Icon.jsx'
import { useNavigate } from 'react-router-dom'
import { useTheme } from '../../context/ThemeContext.jsx'
import { useAppearanceOptional, COLOR_THEMES, FONT_THEMES } from '../../context/AppearanceContext.jsx'
import { AnimatedCollapse, AnimatedModalShell } from '../../components/ui/motion-primitives.jsx'
import {
  useSimPresOptional, selectSelfStaff, selectSelfPresensi, selectUnitById, selectEmployeeCard,
  selectCanChangeOwnPassword, performLogout, selectCurrentUserRole, normalisasiRole,
  ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI,
} from '../../store/simPresStore.jsx'
import { statusKepegawaianGroup, formatDateID } from '../../data/employeeCard.js'
import { daftarJamKerja } from '../../data/jamKerja.js'
import { getEmployeeGreeting, getEmployeeFormalName, getUnitShortName, getLeaderDisplayName } from '../../data/sapaanPegawai.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { FormEditProfil } from '../../components/mobile/FormEditProfil.jsx'
import { ErrorState, LoadingState } from '../../components/mobile/Feedback.jsx'
import { getRegisteredFaceData, getRegisteredFaceForVerification } from '../../services/faceRecognitionService.js'
import { bacaFoto, MAKS_FOTO_BYTES } from '../../data/profilGuru.js'
import { uploadStaffPhotoDetailed, deleteStaffPhotoDetailed } from '../../services/photoStorageService.js'
import { toast } from '@/components/ui/toast'

function PaletteIcon({ className = '' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`.trim()}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="13.5" cy="6.5" r=".75" fill="currentColor" />
      <circle cx="17.5" cy="10.5" r=".75" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r=".75" fill="currentColor" />
      <circle cx="6.5" cy="12.5" r=".75" fill="currentColor" />
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2Z" />
    </svg>
  )
}

function TextFieldsIcon({ className = '' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`.trim()}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 7V5h11v2" />
      <path d="M9.5 5v14" />
      <path d="M7 19h5" />
      <path d="M14 12v-1h7v1" />
      <path d="M17.5 11v8" />
      <path d="M15.75 19h3.5" />
    </svg>
  )
}

function SunMiniIcon({ className = '' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`.trim()}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  )
}

function MoonMiniIcon({ className = '' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`.trim()}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3a7.5 7.5 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  )
}

function Baris({ label, nilai, tabular = false }) {
  if (!nilai) return null
  return (
    <div className="sp-data-row">
      <span className="sp-data-row-label font-body-sm text-[13px] leading-[19px] text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <span
        className={`sp-data-row-value font-label-md text-[13px] leading-[18px] font-medium text-sp-ink dark:text-white ${
          tabular ? 'tabular-nums' : ''
        }`}
      >
        {nilai}
      </span>
    </div>
  )
}

function BarisMenu({
  ikon,
  judul,
  sub,
  tone = 'text-sp-ink dark:text-slate-100',
  judulTone = 'text-sp-ink dark:text-white',
  subTone = 'text-slate-500 dark:text-slate-400',
  chevronTone = 'text-slate-400 dark:text-slate-500',
  onClick,
}) {
  return (
    <div className="border-b border-surface-container last:border-b-0">
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center justify-between gap-3 py-3 text-left active:opacity-70 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        <span className="flex items-center gap-3 min-w-0 flex-1">
          <Icon name={ikon} className={`text-[20px] shrink-0 ${tone}`} />
          <span className="flex flex-col min-w-0 flex-1 gap-0.5">
            <span className={`text-[13px] leading-[18px] font-medium ${judulTone}`}>{judul}</span>
            {sub && (
              <span className={`text-[12.5px] leading-[18px] font-normal ${subTone}`}>{sub}</span>
            )}
          </span>
        </span>
        <Icon name="chevron_right" className={`text-[18px] shrink-0 ${chevronTone}`} />
      </button>
    </div>
  )
}

function MobileProfilPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null
  const navigate = useNavigate()
  const { isDark, toggleTheme } = useTheme()
  const { colorTheme, fontTheme, setColorTheme, setFontTheme } = useAppearanceOptional()
  const staff = state ? selectSelfStaff(state) : null
  const presensi = state ? selectSelfPresensi(state) : null
  const unit = staff ? selectUnitById(state, staff.unitId) : null
  const kartu = staff ? selectEmployeeCard(state, staff.id) : null
  const bolehGantiSandi = state ? selectCanChangeOwnPassword(state) : false

  const [bukaPribadi, setBukaPribadi] = useState(false)
  const [bukaEdit, setBukaEdit] = useState(false)
  const [bukaJadwal, setBukaJadwal] = useState(false)
  const [bukaTema, setBukaTema] = useState(false)
  const [pesan, setPesan] = useState('')
  const [konfirmasiKeluar, setKonfirmasiKeluar] = useState(false)
  const [sedangKeluar, setSedangKeluar] = useState(false)
  const [uploadingFoto, setUploadingFoto] = useState(false)
  const fileInputRef = useRef(null)
  const [registeredFace, setRegisteredFace] = useState(() => (staff ? getRegisteredFaceData(staff) : null))

  useEffect(() => {
    if (!staff) return undefined
    let aktif = true
    getRegisteredFaceForVerification(staff)
      .then((data) => {
        if (aktif) setRegisteredFace(data || getRegisteredFaceData(staff))
      })
      .catch(() => {
        if (aktif) setRegisteredFace(getRegisteredFaceData(staff))
      })
    return () => { aktif = false }
  }, [staff])

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Loading Profil" detail="Mengambil data pegawai Anda…" />
      </div>
    )
  }

  if (!staff || !presensi) {
    return (
      <div className="sp-page-container py-6">
        <ErrorState
          ikon="badge"
          judul="Data pegawai tidak ditemukan"
          detail="Profil hanya bisa dibuka untuk akun yang terhubung ke data pegawai."
          onCoba={() => window.location.reload()}
        />
      </div>
    )
  }

  const rules = presensi.rules
  const kelompok = statusKepegawaianGroup(staff.statusPegawai)

  async function handleQuickPhotoUpload(e) {
    const berkas = e.target.files?.[0]
    if (!berkas) return
    if (berkas.size > MAKS_FOTO_BYTES) {
      const msg = `Ukuran foto maksimal ${Math.round(MAKS_FOTO_BYTES / (1024 * 1024))} MB.`
      setPesan(msg)
      toast.add({
        title: 'Ukuran foto terlalu besar',
        description: msg,
        type: 'error',
      })
      return
    }
    const isAdding = !staff.foto
    setUploadingFoto(true)
    setPesan('Mengunggah foto profil ke Supabase...')
    try {
      const dataUrl = await bacaFoto(berkas)
      const uploaded = await uploadStaffPhotoDetailed(staff, dataUrl)
      const finalFoto = uploaded.url || dataUrl
      dispatch({
        type: 'UPDATE_STAFF_PROFILE',
        payload: { foto: finalFoto, fotoPath: uploaded.path || '' },
      })
      const successMsg = uploaded.isRemote
        ? (isAdding
            ? 'Foto profil berhasil ditambahkan dan tersimpan di server.'
            : 'Foto profil berhasil diperbarui dan tersimpan di server.')
        : 'Foto profil disimpan secara lokal (gagal terhubung ke Supabase Storage).'
      setPesan(successMsg)
      const id = toast.add({
        title: uploaded.isRemote
          ? (isAdding ? 'Foto profil berhasil ditambahkan' : 'Foto profil berhasil diperbarui')
          : 'Foto disimpan lokal (offline)',
        description: uploaded.error ? `${successMsg} Detail: ${uploaded.error}` : successMsg,
        type: uploaded.isRemote ? 'success' : 'warning',
        actionProps: {
          children: 'Tutup',
          onClick() {
            toast.close(id)
          },
        },
      })
    } catch (err) {
      const errMsg = err?.message || 'Gagal mengunggah foto profil.'
      setPesan(errMsg)
      toast.add({
        title: 'Gagal mengunggah foto profil',
        description: errMsg,
        type: 'error',
      })
    } finally {
      setUploadingFoto(false)
      if (e.target) e.target.value = ''
    }
  }

  async function executeQuickPhotoDelete() {
    setUploadingFoto(true)
    setPesan('Menghapus foto profil...')
    try {
      const targetFoto = staff.fotoPath || staff.foto
      let remoteErr = null
      if (targetFoto) {
        const delRes = await deleteStaffPhotoDetailed(staff, targetFoto)
        if (!delRes.ok) remoteErr = delRes.error
      }
      dispatch({
        type: 'UPDATE_STAFF_PROFILE',
        payload: { foto: '', fotoPath: '' },
      })
      setPesan(remoteErr ? `Foto dihapus dari profil, namun file server gagal dibersihkan: ${remoteErr}` : 'Foto profil berhasil dihapus.')
      const id = toast.add({
        title: remoteErr ? 'Foto dihapus (peringatan server)' : 'Foto profil berhasil dihapus',
        description: remoteErr ? `Gagal hapus file Storage: ${remoteErr}` : 'Foto profil Anda telah dihapus dari akun.',
        type: remoteErr ? 'warning' : 'success',
        actionProps: {
          children: 'Tutup',
          onClick() {
            toast.close(id)
          },
        },
      })
    } catch (err) {
      const errMsg = err?.message || 'Gagal menghapus foto profil.'
      setPesan(errMsg)
      toast.add({
        title: 'Gagal menghapus foto profil',
        description: errMsg,
        type: 'error',
      })
    } finally {
      setUploadingFoto(false)
    }
  }

  function handleQuickPhotoDelete() {
    const confirmId = 'confirm-delete-profile-photo'
    toast.add({
      id: confirmId,
      title: 'Hapus foto profil?',
      description: 'Apakah Anda yakin ingin menghapus foto profil ini?',
      type: 'warning',
      duration: Infinity,
      cancelProps: {
        children: 'Batal',
        onClick() {
          toast.close(confirmId)
        },
      },
      actionProps: {
        children: 'Ya, Hapus',
        onClick() {
          toast.close(confirmId)
          executeQuickPhotoDelete()
        },
      },
    })
  }

  function keluar() {
    if (sedangKeluar) return
    setSedangKeluar(true)
    setKonfirmasiKeluar(false)
    performLogout(dispatch)
    navigate('/login', { replace: true })
  }

  const currentRole = state ? normalisasiRole(selectCurrentUserRole(state)) : ''
  const isSuperadmin = currentRole === ROLE_SUPERADMIN
  const isAdminUnit = currentRole === ROLE_ADMIN_UNIT
  const isKepsek = currentRole === ROLE_KEPALA_SEKOLAH
  const isPetugas = currentRole === ROLE_PETUGAS_PRESENSI
  const isLeaderOrAdmin = isSuperadmin || isAdminUnit || isKepsek || isPetugas

  const roleSalutation = (() => {
    if (isKepsek) return getUnitShortName(unit) || ''
    if (isAdminUnit) return `Admin ${getUnitShortName(unit)}`
    return null
  })()

  const leaderDisplayName = getLeaderDisplayName(staff, state, unit, currentRole)
  const activeColorTheme = COLOR_THEMES.find((t) => t.id === colorTheme) || COLOR_THEMES[0]
  const activeFontTheme = FONT_THEMES.find((f) => f.id === fontTheme) || FONT_THEMES[0]
  const activeColorLabel = activeColorTheme.label.replace(/\s*\(Utama\)\s*/i, '').replace(' Attin Smartschool System', '')

  const kartuSub = kartu?.expired_date
    ? `Berlaku s.d. ${formatDateID(kartu.expired_date)}`
    : kartu
      ? `Nomor ${kartu.id}`
      : 'Data kartu belum dibuat'

  const faceWarningOld = (() => {
    if (!registeredFace?.registeredAt) return false
    const ms = Date.now() - new Date(registeredFace.registeredAt).getTime()
    return ms >= 6 * 30 * 24 * 60 * 60 * 1000
  })()

  return (
    <div className="sp-page pb-2">
      {/* Top Header */}
      <header className="sp-hero sp-page-container pt-4 pb-3">
        <div className="relative z-[1] flex items-center justify-between gap-2">
          <h1 className="font-display-lg-mobile text-[30px] leading-[36px] tracking-[-0.03em] font-bold text-sp-ink dark:text-white text-balance">
            Profil
          </h1>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-status-success-soft border border-status-success-border text-status-success-text text-[12px] leading-[16px] font-medium shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-status-success-text shrink-0" aria-hidden="true" />
            Terverifikasi
          </span>
        </div>
      </header>

      <div className="px-4 relative z-[2] flex flex-col gap-5 pb-2">
        {pesan && (
          <p
            role="status"
            className="rounded-xl bg-status-success-soft text-status-success-bright border border-status-success-border px-3.5 py-2.5 font-body-sm text-[12.5px] flex items-start gap-2"
          >
            <Icon name="check_circle" className="text-[16px] mt-0.5 shrink-0" />
            <span>{pesan}</span>
          </p>
        )}

        {/* Horizontal Profile Header Card */}
        <section
          aria-label="Ringkasan profil pegawai"
          className="sp-card sp-card-flush overflow-hidden !rounded-xl !shadow-none sp-rise"
        >
          <div className="flex items-center gap-3.5 p-4">
            <div className="relative shrink-0">
              <StaffAvatar
                staff={staff}
                size="w-14 h-14"
                textClass="text-[16px] font-semibold leading-[22px] tracking-[-0.015em]"
                ring="ring-1 ring-[var(--sp-min-line)]"
              />
              <span
                className={`absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full ring-2 ring-[var(--sp-surface)] dark:ring-card ${
                  staff.status === 'Aktif' ? 'bg-status-success' : 'bg-slate-400'
                }`}
                aria-label={`Status ${staff.status || 'tidak diketahui'}`}
                title={staff.status}
              />
            </div>

            <div className="flex flex-col gap-0.5 min-w-0">
              <h2 className="font-headline-sm text-[16px] leading-[22px] tracking-[-0.015em] font-semibold text-sp-ink dark:text-white truncate">
                {isKepsek || isAdminUnit ? leaderDisplayName : getEmployeeGreeting(staff, { unit })}
              </h2>
              <p className="font-body-sm text-[13px] leading-[19px] text-slate-500 dark:text-slate-400 truncate">
                {staff.role} · {unit?.nama || '-'}
              </p>
              <span className="font-mono text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                NIY {staff.niy}
              </span>
            </div>
          </div>

          <div
            className={`grid ${
              staff.foto ? 'grid-cols-2 divide-x divide-[var(--sp-min-line)]' : 'grid-cols-1'
            } border-t border-[var(--sp-min-line)]`}
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingFoto}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-sp-ink dark:text-slate-100 hover:bg-[var(--sp-min-muted)]/70 active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary transition-colors cursor-pointer disabled:opacity-60"
            >
              <Icon
                name={uploadingFoto ? 'hourglass_top' : 'photo_camera'}
                className={`text-[16px] shrink-0 ${uploadingFoto ? 'animate-spin' : ''}`}
              />
              <span className="text-[13px] leading-[18px] font-medium truncate">
                {uploadingFoto ? 'Menyimpan...' : staff.foto ? 'Ganti Foto' : 'Tambah Foto'}
              </span>
            </button>
            {Boolean(staff.foto) && (
              <button
                type="button"
                onClick={handleQuickPhotoDelete}
                disabled={uploadingFoto}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-status-danger-text hover:bg-status-danger-soft/50 active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-status-danger transition-colors cursor-pointer disabled:opacity-60"
              >
                <Icon name="delete" className="text-[16px] shrink-0" />
                <span className="text-[13px] leading-[18px] font-medium truncate">Hapus Foto</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleQuickPhotoUpload}
              className="sr-only"
            />
          </div>
        </section>

        {/* Metadata Strip (2x2 Ultra-Compact Horizontal Chips) */}
        <section aria-label="Status kepegawaian" className="grid grid-cols-2 gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0 rounded-lg border border-[var(--sp-min-line)] bg-[var(--sp-surface)] dark:bg-card px-2.5 py-2">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                staff.status === 'Aktif' ? 'bg-status-success' : 'bg-slate-400'
              }`}
              aria-hidden="true"
            />
            <span className="text-[11.5px] leading-[16px] font-medium text-sp-ink dark:text-slate-100 truncate">
              Akun: {staff.status}
            </span>
          </div>
          <div className="flex items-center gap-1.5 min-w-0 rounded-lg border border-[var(--sp-min-line)] bg-[var(--sp-surface)] dark:bg-card px-2.5 py-2">
            <Icon name="verified_user" className="text-[14px] text-primary shrink-0" />
            <span className="text-[11.5px] leading-[16px] font-medium text-sp-ink dark:text-slate-100 truncate">
              {staff.statusPegawai || 'Pegawai'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 min-w-0 rounded-lg border border-[var(--sp-min-line)] bg-[var(--sp-surface)] dark:bg-card px-2.5 py-2">
            <Icon name="today" className="text-[14px] text-primary shrink-0" />
            <span className="text-[11.5px] leading-[16px] font-medium text-sp-ink dark:text-slate-100 truncate">
              {rules.hari}
            </span>
          </div>
          <div className="flex items-center gap-1.5 min-w-0 rounded-lg border border-[var(--sp-min-line)] bg-[var(--sp-surface)] dark:bg-card px-2.5 py-2">
            <Icon name="schedule" className="text-[14px] text-primary shrink-0" />
            <span className="text-[11.5px] leading-[16px] font-medium text-sp-ink dark:text-slate-100 tabular-nums truncate">
              {rules.jamKerja}
            </span>
          </div>
        </section>

        {/* Informasi Kepegawaian (Inset Grouped List) */}
        <section aria-label="Informasi kepegawaian" className="flex flex-col gap-2">
          <div className="sp-card-head !pb-0 !border-b-0">
            <h2 className="font-headline-sm text-[16px] leading-[22px] tracking-[-0.015em] font-semibold text-sp-ink dark:text-white">
              Informasi Kepegawaian
            </h2>
            <button
              type="button"
              onClick={() => setBukaJadwal((v) => !v)}
              aria-expanded={bukaJadwal}
              className="inline-flex items-center gap-1 min-h-[44px] -my-2 px-1 text-[12px] leading-[16px] font-medium text-primary active:opacity-70 transition-opacity cursor-pointer"
            >
              <span>{bukaJadwal ? 'Tutup jadwal' : 'Detail jadwal'}</span>
              <Icon
                name={bukaJadwal ? 'expand_less' : 'chevron_right'}
                className="text-[14px] shrink-0"
              />
            </button>
          </div>

          <div className="sp-card sp-card-flush overflow-hidden !rounded-xl !shadow-none">
            <div className="px-4">
              <Baris label="Sapaan" nilai={roleSalutation || getEmployeeGreeting(staff, { unit })} />
              <Baris
                label="Nama lengkap"
                nilai={isKepsek || isAdminUnit ? leaderDisplayName : getEmployeeFormalName(staff)}
              />
              <Baris label="NIY" nilai={staff.niy} tabular />
              <Baris label="Unit sekolah" nilai={unit?.nama} />
            </div>
          </div>

          <AnimatedCollapse open={bukaJadwal}>
            <div className="sp-card sp-card-flush overflow-hidden !rounded-xl !shadow-none">
              <div className="border-b border-[var(--sp-min-line)]">
                <div className="px-4 pt-4 pb-3">
                  <span className="font-headline-sm text-[14px] leading-[20px] font-semibold text-sp-ink dark:text-white">
                    Detail Kepegawaian &amp; Jam Kerja Global
                  </span>
                </div>
              </div>
              <div className="px-4">
                <Baris label="Jabatan" nilai={staff.role} />
                <Baris label="Status kepegawaian" nilai={`${staff.statusPegawai || '-'} (${kelompok})`} />
                <Baris label="Hari kerja hari ini" nilai={`${rules.hari} — ${rules.jamKerja}`} />
                <Baris label="Batas presensi" nilai={rules.batasMasuk} tabular />
                {daftarJamKerja().map((h) => (
                  <Baris key={h.hari} label={h.hari} nilai={h.jamKerja} tabular />
                ))}
              </div>
              <p className="px-4 pb-3.5 pt-1 text-[11.5px] text-slate-500 dark:text-slate-400 leading-snug">
                Jumat tidak memiliki batas minimal jam pulang. Status Tepat Waktu / Terlambat ditentukan dari batas jam masuk hari tersebut.
              </p>
            </div>
          </AnimatedCollapse>
        </section>

        {/* Data & Layanan (Inset Grouped List) */}
        <section aria-label="Data dan layanan pegawai" className="flex flex-col gap-2">
          <h2 className="font-headline-sm text-[16px] leading-[22px] tracking-[-0.015em] font-semibold text-sp-ink dark:text-white">
            Data &amp; Layanan
          </h2>

          <div className="sp-card sp-card-flush overflow-hidden !rounded-xl !shadow-none">
            <div className="px-4">
              <BarisMenu
                ikon="edit_note"
                judul="Ubah data pribadi"
                sub="Foto, nama, HP, email, alamat, TTL"
                onClick={() => {
                  setBukaPribadi(false)
                  setBukaEdit((v) => !v)
                }}
              />

              <AnimatedCollapse open={bukaEdit}>
                <FormEditProfil
                  staff={staff}
                  unit={unit}
                  onBatal={() => setBukaEdit(false)}
                  onSimpan={async (isian, tambahan) => {
                    dispatch({ type: 'UPDATE_STAFF_PROFILE', payload: { ...isian, ...tambahan } })
                    const msg = 'Data pribadi berhasil diperbarui dan langsung masuk ke Data Guru/Pegawai.'
                    setPesan(msg)
                    const id = toast.add({
                      title: 'Profil berhasil diperbarui',
                      description: msg,
                      type: 'success',
                      actionProps: {
                        children: 'Tutup',
                        onClick() {
                          toast.close(id)
                        },
                      },
                    })
                    setBukaEdit(false)
                  }}
                />
              </AnimatedCollapse>

              <BarisMenu
                ikon="person"
                judul="Data pribadi"
                sub="Data diri, pendidikan asal, kontak"
                onClick={() => {
                  setBukaEdit(false)
                  setBukaPribadi((v) => !v)
                }}
              />

              <AnimatedCollapse open={bukaPribadi}>
                <div className="pb-3 pt-1">
                  <div className="rounded-xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] px-3.5 py-1">
                    <Baris
                      label="Tempat, tanggal lahir"
                      nilai={[staff.tempatLahir, staff.tanggalLahir].filter(Boolean).join(', ')}
                    />
                    <Baris label="Jenis kelamin" nilai={staff.jenisKelamin} />
                    <Baris label="Pendidikan asal" nilai={staff.pendidikanAsal} />
                    <Baris label="Alamat" nilai={staff.alamat} />
                    <Baris label="Telepon" nilai={staff.kontak} tabular />
                    <Baris label="Email dinas" nilai={staff.email} />
                    <Baris
                      label="Pendidikan"
                      nilai={[staff.pendTerakhir, staff.jurusan].filter(Boolean).join(' - ')}
                    />
                    <Baris label="Tanggal masuk" nilai={staff.tanggalMasuk} tabular />
                  </div>
                </div>
              </AnimatedCollapse>

              <BarisMenu
                ikon="badge"
                judul="Kartu ID Pegawai"
                sub={kartuSub}
                subTone="text-slate-500 dark:text-slate-400 tabular-nums"
                onClick={() => navigate('/mobile/kartu-id')}
              />

              <BarisMenu
                ikon="qr_code_scanner"
                judul="QR Presensi"
                sub="Kode unik scan & identifikasi"
                onClick={() => navigate('/mobile/qr')}
              />

              <BarisMenu
                ikon="face"
                judul="Pendaftaran Scan Wajah"
                sub={
                  registeredFace
                    ? 'Biometrik wajah terdaftar & aktif'
                    : 'Wajah belum terdaftar — klik untuk mendaftar'
                }
                tone="text-primary"
                subTone={
                  registeredFace
                    ? 'text-status-success-text'
                    : 'text-status-warning-text'
                }
                onClick={() => navigate('/mobile/presensi?mode=face&enroll=1')}
              />

              {faceWarningOld && (
                <div className="mb-3 p-3 rounded-xl bg-status-warning-soft border border-status-warning-border text-status-warning-bright text-xs leading-snug">
                  Biometrik wajah terdaftar lebih dari 6 bulan lalu. Disarankan mendaftar ulang untuk akurasi.
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Tampilan & Akun (Inset Grouped List) */}
        <section aria-label="Pengaturan tampilan dan akun" className="flex flex-col gap-2">
          <h2 className="font-headline-sm text-[16px] leading-[22px] tracking-[-0.015em] font-semibold text-sp-ink dark:text-white">
            Tampilan &amp; Akun
          </h2>

          <div className="sp-card sp-card-flush overflow-hidden !rounded-xl !shadow-none">
            <div className="px-4">
              {/* Tema Aplikasi (Warna Tema & Gaya Font) */}
              <div className="border-b border-surface-container last:border-b-0">
                <button
                  type="button"
                  onClick={() => setBukaTema((v) => !v)}
                  aria-expanded={bukaTema}
                  className="w-full flex items-center justify-between gap-3 py-3 text-left active:opacity-70 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                >
                  <span className="flex items-center gap-3 min-w-0 flex-1">
                    <PaletteIcon className="text-[20px] text-sp-ink dark:text-slate-100" />
                    <span className="flex flex-col min-w-0 flex-1 gap-0.5">
                      <span className="text-[13px] leading-[18px] font-medium text-sp-ink dark:text-white">
                        Tema Aplikasi
                      </span>
                      <span className="text-[12.5px] leading-[18px] font-normal text-slate-500 dark:text-slate-400 truncate">
                        {activeColorLabel} · {activeFontTheme.label}
                      </span>
                    </span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 dark:border-white/25 shrink-0"
                      style={{ backgroundColor: activeColorTheme.swatch }}
                      aria-hidden="true"
                    />
                    <Icon
                      name={bukaTema ? 'expand_less' : 'chevron_right'}
                      className="text-[18px] shrink-0 text-slate-400 dark:text-slate-500"
                    />
                  </span>
                </button>

                <AnimatedCollapse open={bukaTema}>
                  <div className="pb-3 pt-0.5">
                    <div className="rounded-xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] p-3.5 flex flex-col gap-3.5">
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] leading-[16px] font-medium text-slate-500 dark:text-slate-400">
                            Warna tema
                          </span>
                          <span className="text-[12px] leading-[16px] font-medium text-primary truncate">
                            {activeColorLabel}
                          </span>
                        </div>
                        <div className="grid grid-cols-6 gap-1">
                          {COLOR_THEMES.map((t) => {
                            const selected = colorTheme === t.id
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setColorTheme(t.id)}
                                title={t.label}
                                aria-label={t.label}
                                aria-pressed={selected}
                                className="min-h-[44px] w-full flex items-center justify-center rounded-lg cursor-pointer active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                              >
                                <span
                                  className={`w-8 h-8 rounded-full border-2 flex items-center justify-center transition-all ${
                                    selected
                                      ? 'border-white ring-2 ring-primary ring-offset-2 dark:ring-offset-slate-900'
                                      : 'border-black/10 dark:border-white/20'
                                  }`}
                                  style={{ backgroundColor: t.swatch }}
                                >
                                  {selected && (
                                    <Icon name="check" className="text-[14px] text-white" strokeWidth={2.5} />
                                  )}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5 pt-2.5 border-t border-[var(--sp-min-line)]">
                        <span className="text-[12px] leading-[16px] font-medium text-slate-500 dark:text-slate-400">
                          Gaya font
                        </span>
                        <div className="flex flex-col gap-1.5">
                          {FONT_THEMES.map((f) => {
                            const selected = fontTheme === f.id
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => setFontTheme(f.id)}
                                aria-pressed={selected}
                                className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] leading-[18px] border transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-[var(--sp-min-ice)] border-primary text-primary font-medium'
                                    : 'bg-[var(--sp-surface)] dark:bg-card border-[var(--sp-min-line)] text-sp-ink dark:text-slate-100 font-normal'
                                }`}
                                style={{ fontFamily: f.family }}
                              >
                                <span>{f.label}</span>
                                {selected && <Icon name="check" className="text-[15px] text-primary shrink-0" strokeWidth={2.2} />}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </AnimatedCollapse>
              </div>

              {/* Mode Gelap */}
              <div className="border-b border-surface-container last:border-b-0 flex items-center justify-between gap-3 py-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  {isDark ? (
                    <MoonMiniIcon className="text-[20px] text-sp-ink dark:text-slate-100" />
                  ) : (
                    <SunMiniIcon className="text-[20px] text-sp-ink dark:text-slate-100" />
                  )}
                  <div className="flex flex-col min-w-0 gap-0.5">
                    <span className="text-[13px] leading-[18px] font-medium text-sp-ink dark:text-white">
                      Mode Gelap
                    </span>
                    <span className="text-[12.5px] leading-[18px] font-normal text-slate-500 dark:text-slate-400">
                      {isDark ? 'Aktif — tampilan gelap' : 'Nonaktif — tampilan terang'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isDark}
                  aria-label="Ubah mode gelap"
                  onClick={toggleTheme}
                  className="group inline-flex items-center justify-end min-h-[44px] -my-2 px-0.5 shrink-0 cursor-pointer focus-visible:outline-none"
                >
                  <span
                    className={`relative inline-flex items-center w-11 h-6 rounded-full border p-0.5 transition-colors duration-150 ease-out group-focus-visible:ring-2 group-focus-visible:ring-primary group-focus-visible:ring-offset-2 dark:group-focus-visible:ring-offset-card ${
                      isDark
                        ? 'bg-[var(--primary)] border-[var(--primary)]'
                        : 'bg-[var(--sp-min-muted)] border-[var(--sp-min-line)]'
                    }`}
                  >
                    <span
                      className={`inline-flex items-center justify-center w-[18px] h-[18px] rounded-full border transition-transform duration-150 ease-out ${
                        isDark
                          ? 'translate-x-5 bg-[#091242] border-transparent text-white'
                          : 'translate-x-0 bg-[var(--sp-surface)] border-[var(--sp-min-line)] text-sp-ink'
                      }`}
                    >
                      {isDark ? (
                        <MoonMiniIcon className="w-2.5 h-2.5" />
                      ) : (
                        <SunMiniIcon className="w-2.5 h-2.5" />
                      )}
                    </span>
                  </span>
                </button>
              </div>

              {/* Ukuran font */}
              <div className="border-b border-surface-container last:border-b-0 flex items-center justify-between gap-3 py-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <TextFieldsIcon className="text-[20px] text-sp-ink dark:text-slate-100" />
                  <label
                    htmlFor="profile-font-size-select"
                    className="text-[13px] leading-[18px] font-medium text-sp-ink dark:text-white"
                  >
                    Ukuran font
                  </label>
                </div>

                <select
                  id="profile-font-size-select"
                  defaultValue={
                    (typeof localStorage !== 'undefined' && localStorage.getItem('simpres.fontScale')) || '1'
                  }
                  onChange={(e) => {
                    const v = e.target.value
                    try {
                      localStorage.setItem('simpres.fontScale', v)
                    } catch {
                      /* ignore */
                    }
                    document.documentElement.style.fontSize = `${Number(v) * 100}%`
                  }}
                  className="min-w-[104px] !min-h-[36px] rounded-lg border border-[var(--sp-min-line)] bg-[var(--sp-min-muted)] text-sp-ink dark:text-white !text-[13px] leading-[18px] font-medium py-1.5 pl-3 pr-8 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors cursor-pointer"
                >
                  <option value="0.9">Kecil</option>
                  <option value="1">Normal</option>
                  <option value="1.1">Besar</option>
                  <option value="1.25">Sangat besar</option>
                </select>
              </div>

              {bolehGantiSandi && (
                <BarisMenu
                  ikon="lock_reset"
                  judul="Ubah password"
                  sub="Ganti kata sandi akun"
                  onClick={() => dispatch({ type: 'REQUEST_PASSWORD_CHANGE' })}
                />
              )}

              {isLeaderOrAdmin && (
                <BarisMenu
                  ikon="desktop_windows"
                  judul="Buka Portal Desktop Penuh"
                  sub="Beralih ke tampilan dashboard web admin"
                  onClick={() => navigate('/dashboard')}
                />
              )}

              <BarisMenu
                ikon="logout"
                judul="Logout"
                sub="Keluar dari akun ini"
                tone="text-status-danger-text"
                judulTone="text-status-danger-text"
                subTone="text-status-danger-text/80"
                chevronTone="text-status-danger-text/80"
                onClick={() => setKonfirmasiKeluar(true)}
              />
            </div>
          </div>
        </section>

        <AnimatedModalShell
          open={konfirmasiKeluar}
          onClose={() => !sedangKeluar && setKonfirmasiKeluar(false)}
          backdropClassName="bg-[#0f172a]/55 backdrop-blur-sm"
          containerClassName="fixed inset-0 z-50 flex items-center justify-center p-4 pb-safe"
          panelClassName="w-full max-w-sm rounded-[20px] bg-[var(--sp-surface,#ffffff)] dark:bg-card p-5 shadow-2xl border border-[var(--sp-min-line)] flex flex-col gap-4"
        >
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-[12px] bg-status-danger-soft text-status-danger-text flex items-center justify-center shrink-0">
              <Icon name="logout" className="text-[20px]" />
            </span>
            <div className="flex flex-col min-w-0">
              <h3 className="font-headline-sm text-[16px] text-sp-ink dark:text-white font-bold">Konfirmasi Keluar</h3>
              <p className="font-body-sm text-[12.5px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                Apakah Anda yakin ingin keluar dari akun {staff.name}? Sesi di perangkat ini akan diakhiri.
              </p>
            </div>
          </div>
          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setKonfirmasiKeluar(false)}
              disabled={sedangKeluar}
              className="sp-btn flex-1 min-h-[44px] py-2.5 bg-[var(--sp-min-muted)] text-sp-ink dark:text-white border border-[var(--sp-min-line)] font-label-md text-[13px] font-semibold rounded-full disabled:opacity-60 enabled:active:scale-[0.96] transition-transform duration-150 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={keluar}
              disabled={sedangKeluar}
              className="sp-btn flex-1 min-h-[44px] py-2.5 bg-status-danger text-white font-label-md text-[13px] font-semibold rounded-full disabled:opacity-60 enabled:active:scale-[0.96] transition-transform duration-150 cursor-pointer"
            >
              {sedangKeluar ? 'Keluar...' : 'Ya, Keluar'}
            </button>
          </div>
        </AnimatedModalShell>

        {/* System Footer */}
        <footer className="pt-1 pb-2 text-center">
          <p className="font-mono text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400 tabular-nums">
            Attin Smartschool System · {unit?.kode || '-'} · versi 1.0.0
          </p>
        </footer>
      </div>
    </div>
  )
}

export default MobileProfilPage
