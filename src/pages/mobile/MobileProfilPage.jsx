import { useState, useRef, useEffect } from 'react'
import { motion } from 'framer-motion'
import Icon from '../../components/Icon.jsx'
import { useNavigate } from 'react-router-dom'
import { ThemeToggle } from '../../components/ui/ThemeToggle.jsx'
import { AppearanceSettings } from '../../components/ui/AppearanceSettings.jsx'
import { AnimatedCollapse, AnimatedModalShell } from '../../components/ui/motion-primitives.jsx'
import {
  useSimPresOptional, selectSelfStaff, selectSelfPresensi, selectUnitById, selectEmployeeCard,
  selectCanChangeOwnPassword, performLogout, selectCurrentUserRole, normalisasiRole,
  ROLE_SUPERADMIN, ROLE_ADMIN_UNIT, ROLE_KEPALA_SEKOLAH, ROLE_PETUGAS_PRESENSI,
} from '../../store/simPresStore.jsx'
import { statusKepegawaianGroup } from '../../data/employeeCard.js'
import { daftarJamKerja } from '../../data/jamKerja.js'
import { getEmployeeGreeting, getEmployeeFormalName, getUnitShortName, getLeaderDisplayName } from '../../data/sapaanPegawai.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { FormEditProfil } from '../../components/mobile/FormEditProfil.jsx'
import { ErrorState, LoadingState } from '../../components/mobile/Feedback.jsx'
import { getRegisteredFaceData, getRegisteredFaceForVerification } from '../../services/faceRecognitionService.js'
import { bacaFoto, MAKS_FOTO_BYTES } from '../../data/profilGuru.js'
import { uploadStaffPhotoDetailed, deleteStaffPhotoDetailed } from '../../services/photoStorageService.js'
import { toast } from '@/components/ui/toast'

function Baris({ label, nilai }) {
  if (!nilai) return null
  return (
    <div className="sp-data-row">
      <span className="sp-data-row-label font-body-sm text-[12px] text-slate-500 dark:text-slate-400">{label}</span>
      <span className="sp-data-row-value font-body-md-medium text-[12.5px] font-medium text-sp-ink dark:text-white">{nilai}</span>
    </div>
  )
}

function BarisMenu({ ikon, judul, sub, tone = 'text-primary', iconBg = 'bg-[var(--sp-min-ice)]', onClick }) {
  return (
    <div className="border-b border-surface-container last:border-b-0">
      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center gap-3 py-3.5 text-left active:opacity-75 transition-opacity cursor-pointer"
      >
        <span className={`w-9 h-9 rounded-full ${iconBg} flex items-center justify-center shrink-0`}>
          <Icon name={ikon} className={`text-[17px] ${tone}`} />
        </span>
        <span className="flex flex-col min-w-0 flex-1 gap-0.5">
          <span className="font-body-md-medium text-[13.5px] leading-[1.3] text-sp-ink dark:text-white font-semibold">{judul}</span>
          {sub && <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 leading-[1.35]">{sub}</span>}
        </span>
        <Icon name="chevron_right" className="text-slate-400 text-[18px] shrink-0" />
      </button>
    </div>
  )
}

function MobileProfilPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null
  const navigate = useNavigate()
  const staff = state ? selectSelfStaff(state) : null
  const presensi = state ? selectSelfPresensi(state) : null
  const unit = staff ? selectUnitById(state, staff.unitId) : null
  const kartu = staff ? selectEmployeeCard(state, staff.id) : null
  const bolehGantiSandi = state ? selectCanChangeOwnPassword(state) : false

  const [bukaPribadi, setBukaPribadi] = useState(false)
  const [bukaEdit, setBukaEdit] = useState(false)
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

  const roleBadgeStyle = (() => {
    if (isSuperadmin) return { label: 'Superadmin', ikon: 'shield_person', kelas: 'bg-[var(--sp-role-badge,var(--sp-min-ice))] text-[var(--sp-role-badge-text,var(--sp-min-navy))] border-[var(--sp-role-badge-border,var(--sp-min-ice-border))]' }
    if (isKepsek) return { label: 'Kepala Sekolah', ikon: 'person', kelas: 'bg-[var(--sp-role-badge,var(--sp-min-ice))] text-[var(--sp-role-badge-text,var(--sp-min-navy))] border-[var(--sp-role-badge-border,var(--sp-min-ice-border))]' }
    if (isAdminUnit) return { label: 'Admin Unit', ikon: 'admin_panel_settings', kelas: 'bg-[var(--sp-role-badge,var(--sp-min-ice))] text-[var(--sp-role-badge-text,var(--sp-min-navy))] border-[var(--sp-role-badge-border,var(--sp-min-ice-border))]' }
    if (isPetugas) return { label: 'Petugas Presensi', ikon: 'qr_code_scanner', kelas: 'bg-[var(--sp-role-badge,var(--sp-min-ice))] text-[var(--sp-role-badge-text,var(--sp-min-navy))] border-[var(--sp-role-badge-border,var(--sp-min-ice-border))]' }
    return { label: staff?.jabatanAsli || staff?.role || 'Guru / Pegawai', ikon: 'school', kelas: 'bg-[var(--sp-min-muted)] text-slate-600 dark:text-slate-300 border-[var(--sp-min-line)]' }
  })()

  const roleSalutation = (() => {
    if (isKepsek) return getUnitShortName(unit) || ''
    if (isAdminUnit) return `Admin ${getUnitShortName(unit)}`
    return null
  })()

  const leaderDisplayName = getLeaderDisplayName(staff, state, unit, currentRole)

  return (
    <div className="sp-page pb-2">
      {/* 1. HEADER MINIMALIS */}
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="relative z-[1] flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <h1 className="font-headline-md text-[20px] text-sp-ink dark:text-white font-bold tracking-tight">Profil Pegawai</h1>
            <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 truncate">Attin Smartschool System</span>
          </div>
          <span className="px-3 py-1 rounded-full bg-status-success-soft border border-status-success-border font-label-sm text-[11px] text-status-success-text font-semibold flex items-center gap-1">
            <Icon name="verified_user" className="text-[13px]" />
            Terverifikasi
          </span>
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-4 pb-2">
        {pesan && (
          <p
            role="status"
            className="rounded-2xl bg-status-success-soft text-status-success-bright border border-status-success-border px-3.5 py-2.5 font-body-sm text-[12px] flex items-start gap-2"
          >
            <Icon name="check_circle" className="text-[16px] mt-0.5 shrink-0" />
            <span>{pesan}</span>
          </p>
        )}

        {/* IDENTITAS UTAMA */}
        <section className="sp-card p-5 flex flex-col items-center gap-3 text-center sp-rise">
          <div className="relative group shrink-0">
            <StaffAvatar
              staff={staff}
              size="w-20 h-20"
              textClass="font-headline-sm text-headline-sm"
              ring="ring-2 ring-[var(--sp-min-line)]"
            />
            <span
              className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full ring-2 ring-white dark:ring-card z-10 ${
                staff.status === 'Aktif' ? 'bg-status-success' : 'bg-slate-400'
              }`}
              title={staff.status}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingFoto}
              aria-label="Ubah foto profil"
              title="Ubah foto profil"
              className="absolute -top-1 -right-1 w-8 h-8 rounded-full bg-[var(--sp-min-navy)] text-white flex items-center justify-center border-2 border-white dark:border-card active:scale-90 transition-all z-20 cursor-pointer"
            >
              <Icon name={uploadingFoto ? 'hourglass_top' : 'photo_camera'} className={`text-[14px] ${uploadingFoto ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex flex-col items-center min-w-0 max-w-full gap-1">
            <span className="font-headline-sm text-[18px] text-sp-ink dark:text-white font-extrabold tracking-[-0.02em] truncate max-w-full">
              {isKepsek || isAdminUnit ? leaderDisplayName : getEmployeeGreeting(staff, { unit })}
            </span>
            {roleSalutation && (
              <span className="font-label-sm text-[11.5px] text-primary font-semibold leading-[1.3]">
                {roleSalutation}
              </span>
            )}
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[8px] text-[10.5px] leading-[1.2] font-bold border ${roleBadgeStyle.kelas}`}>
                <Icon name={roleBadgeStyle.ikon} className="text-[12px]" />
                <span>{roleBadgeStyle.label}</span>
              </span>
            </div>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 font-medium truncate max-w-full flex items-center justify-center gap-1 mt-0.5 leading-[1.35]">
              <Icon name="domain" className="text-[13px] text-primary shrink-0" />
              <span className="truncate">{staff.role} • {unit?.nama || '-'}</span>
            </span>
            <span className="font-mono text-[11.5px] text-slate-600 dark:text-slate-300 font-semibold truncate max-w-full flex items-center justify-center gap-1 leading-[1.35] tabular-nums">
              <Icon name="badge" className="text-[13px] text-primary shrink-0" />
              <span className="truncate">NIY {staff.niy}</span>
            </span>
          </div>

          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingFoto}
              className="px-4 py-1.5 rounded-full bg-[var(--sp-min-navy)] text-white font-label-md text-[12px] font-semibold flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
            >
              <Icon name={uploadingFoto ? 'hourglass_top' : 'photo_camera'} className={`text-[14px] ${uploadingFoto ? 'animate-spin' : ''}`} />
              <span>{uploadingFoto ? 'Menyimpan...' : (staff.foto ? 'Ganti Foto' : 'Tambah Foto')}</span>
            </button>
            {Boolean(staff.foto) && (
              <button
                type="button"
                onClick={handleQuickPhotoDelete}
                disabled={uploadingFoto}
                className="px-4 py-1.5 rounded-full bg-status-danger-soft text-status-danger-text border border-status-danger-border font-label-md text-[12px] font-semibold flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
              >
                <Icon name="delete" className="text-[14px]" />
                <span>Hapus Foto</span>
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

        {/* Metadata kelompok — Soft Ice-Blue Bento */}
        <section className="sp-card sp-bento-ice p-4 flex flex-col gap-3">
          <div className="sp-card-head-plain">
            <span className="font-headline-sm text-[15px] text-sp-ink dark:text-white font-extrabold tracking-[-0.015em]">Metadata Pegawai</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="sp-bento-tile flex items-center gap-2.5 p-3 min-w-0">
              <span className="w-8 h-8 rounded-[10px] bg-status-success-soft text-status-success-text flex items-center justify-center shrink-0">
                <span className={`w-2 h-2 rounded-full bg-status-success ${staff.status === 'Aktif' ? 'animate-pulse' : ''}`} />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-[0.04em] text-slate-500 dark:text-slate-400">Status Akun</span>
                <span className="font-label-sm text-[12px] font-bold text-status-success-bright truncate">{staff.status}</span>
              </div>
            </div>
            <div className="sp-bento-tile flex items-center gap-2.5 p-3 min-w-0">
              <span className="w-8 h-8 rounded-[10px] bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0">
                <Icon name="assignment_ind" className="text-[15px]" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-[0.04em] text-slate-500 dark:text-slate-400 leading-[1.2]">Kepegawaian</span>
                <span className="font-label-sm text-[12px] font-bold text-sp-ink dark:text-white leading-[1.3] truncate">{staff.statusPegawai || 'Pegawai'}</span>
              </div>
            </div>
            <div className="sp-bento-tile flex items-center gap-2.5 p-3 min-w-0">
              <span className="w-8 h-8 rounded-[10px] bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0">
                <Icon name="today" className="text-[15px]" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-[0.04em] text-slate-500 dark:text-slate-400 leading-[1.2]">Hari Kerja</span>
                <span className="font-label-sm text-[12px] font-bold text-sp-ink dark:text-white leading-[1.3] truncate">{rules.hari}</span>
              </div>
            </div>
            <div className="sp-bento-tile flex items-center gap-2.5 p-3 min-w-0">
              <span className="w-8 h-8 rounded-[10px] bg-[var(--sp-min-ice)] text-primary flex items-center justify-center shrink-0">
                <Icon name="schedule" className="text-[15px]" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-[0.04em] text-slate-500 dark:text-slate-400 leading-[1.2]">Jam Kerja</span>
                <span className="font-label-sm text-[12px] font-bold text-sp-ink dark:text-white leading-[1.3] truncate tabular-nums">{rules.jamKerja}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Informasi Kepegawaian */}
        <section className="sp-card p-4 flex flex-col gap-3">
          <div className="sp-card-head">
            <span className="font-headline-sm text-[15px] text-sp-ink dark:text-white font-extrabold tracking-[-0.015em] truncate">Informasi Kepegawaian</span>
          </div>
          <div>
            <Baris label="Sapaan" nilai={roleSalutation || getEmployeeGreeting(staff, { unit })} />
            <Baris label="Nama lengkap" nilai={(isKepsek || isAdminUnit) ? leaderDisplayName : getEmployeeFormalName(staff)} />
            <Baris label="NIY" nilai={staff.niy} />
            <Baris label="Jabatan" nilai={staff.role} />
            <Baris label="Unit sekolah" nilai={unit?.nama} />
            <Baris label="Status kepegawaian" nilai={`${staff.statusPegawai || '-'} (${kelompok})`} />
            <Baris label="Hari kerja hari ini" nilai={`${rules.hari} — ${rules.jamKerja}`} />
            <Baris label="Batas presensi" nilai={rules.batasMasuk} />
          </div>
        </section>

        {/* Jadwal jam kerja global */}
        <section className="sp-card p-4 flex flex-col gap-3">
          <div className="sp-card-head">
            <span className="font-headline-sm text-[15px] text-sp-ink dark:text-white font-extrabold tracking-[-0.015em] truncate">Jam Kerja Global</span>
          </div>
          <div>
            {daftarJamKerja().map((h) => (
              <Baris key={h.hari} label={h.hari} nilai={h.jamKerja} />
            ))}
          </div>
          <p className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            Jumat tidak memiliki batas minimal jam pulang. Status Tepat Waktu / Terlambat ditentukan dari batas jam masuk hari tersebut.
          </p>
        </section>

        {/* Menu */}
        <section className="sp-card sp-card-flush overflow-hidden">
          <div className="px-4 pt-4 pb-3">
            <span className="font-headline-sm text-[15px] text-sp-ink dark:text-white font-bold">Menu</span>
          </div>

          <div className="px-4">
            <BarisMenu
              ikon="edit_note"
              judul="Ubah data pribadi"
              sub="Foto, nama, HP, email, alamat, tempat & tanggal lahir"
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
              sub="Data diri, pendidikan asal, dan kontak"
              onClick={() => {
                setBukaEdit(false)
                setBukaPribadi((v) => !v)
              }}
            />

            <AnimatedCollapse open={bukaPribadi}>
              <div className="pb-4 -mt-1">
                <div className="rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] p-4">
                  <Baris label="Tempat, tanggal lahir" nilai={[staff.tempatLahir, staff.tanggalLahir].filter(Boolean).join(', ')} />
                  <Baris label="Jenis kelamin" nilai={staff.jenisKelamin} />
                  <Baris label="Pendidikan asal" nilai={staff.pendidikanAsal} />
                  <Baris label="Alamat" nilai={staff.alamat} />
                  <Baris label="Telepon" nilai={staff.kontak} />
                  <Baris label="Email dinas" nilai={staff.email} />
                  <Baris label="Pendidikan" nilai={[staff.pendTerakhir, staff.jurusan].filter(Boolean).join(' - ')} />
                  <Baris label="Tanggal masuk" nilai={staff.tanggalMasuk} />
                </div>
              </div>
            </AnimatedCollapse>

            <BarisMenu
              ikon="contact_page"
              judul="Kartu ID Pegawai"
              sub={kartu ? `Nomor ${kartu.id}` : 'Data kartu belum dibuat'}
              onClick={() => navigate('/mobile/kartu-id')}
            />

            <BarisMenu
              ikon="qr_code_scanner"
              judul="QR Presensi"
              sub="Kode unik untuk scan presensi & identifikasi"
              onClick={() => navigate('/mobile/qr')}
            />

            <BarisMenu
              ikon="scan_face"
              judul="Pendaftaran Scan Wajah"
              sub={registeredFace ? 'Biometrik wajah terdaftar & aktif' : 'Wajah belum terdaftar — klik untuk mendaftar'}
              onClick={() => navigate('/mobile/presensi?mode=face&enroll=1')}
            />
            {registeredFace?.registeredAt && (() => {
              const ms = Date.now() - new Date(registeredFace.registeredAt).getTime()
              const sixMonths = 6 * 30 * 24 * 60 * 60 * 1000
              if (ms < sixMonths) return null
              return (
                <div className="mt-2 p-3 rounded-2xl bg-status-warning-soft border border-status-warning-border text-status-warning-bright text-xs">
                  Biometrik wajah terdaftar lebih dari 6 bulan lalu. Disarankan mendaftar ulang untuk akurasi.
                </div>
              )
            })()}

            <div className="mt-2 pt-3 pb-2 border-t border-[var(--sp-min-line)] transition-colors">
              <p className="font-label-sm text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">Tampilan</p>

              <div className="flex items-center justify-between gap-3 py-1.5 mb-2">
                <div className="flex flex-col">
                  <span className="text-[12.5px] font-semibold text-sp-ink dark:text-white">Tema Aplikasi</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Pilih mode terang atau gelap</span>
                </div>
                <div className="flex items-center gap-2">
                  <ThemeToggle size="sm" />
                  <AppearanceSettings size="sm" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 mt-2">
                <span className="text-[12.5px] font-medium text-sp-ink dark:text-white">Ukuran font</span>
                <select
                  defaultValue={(typeof localStorage !== 'undefined' && localStorage.getItem('simpres.fontScale')) || '1'}
                  onChange={(e) => {
                    const v = e.target.value
                    try { localStorage.setItem('simpres.fontScale', v) } catch { /* ignore */ }
                    document.documentElement.style.fontSize = `${Number(v) * 100}%`
                  }}
                  className="h-9 text-xs bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-sp-ink dark:text-white rounded-full px-3 transition-colors"
                >
                  <option value="0.9">Kecil</option>
                  <option value="1">Normal</option>
                  <option value="1.1">Besar</option>
                  <option value="1.25">Sangat besar</option>
                </select>
              </div>
            </div>

            {bolehGantiSandi && (
              <BarisMenu
                ikon="password"
                judul="Ubah password"
                sub="Ganti kata sandi akun ini"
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
              iconBg="bg-status-danger-soft"
              onClick={() => setKonfirmasiKeluar(true)}
            />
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

        <p className="text-center font-label-sm text-[10.5px] sm:text-[11px] text-slate-400 leading-snug">
          Attin Smartschool System • {unit?.kode || '-'} • versi 1.0.0
        </p>
      </div>
    </div>
  )
}

export default MobileProfilPage
