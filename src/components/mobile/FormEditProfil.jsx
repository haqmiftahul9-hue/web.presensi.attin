import { useEffect, useRef, useState } from 'react'
import Icon from '../../components/Icon.jsx'
import {
  FIELD_PROFIL, FIELD_TERKUNCI, FIELD_FOTO,
  isianAwalProfil, ambilPerubahanProfil, ringkasPerubahanProfil,
  validasiProfil, bacaFoto, MAKS_FOTO_BYTES,
} from '../../data/profilGuru.js'
import { getEmployeeGreeting } from '../../data/sapaanPegawai.js'
import { Spinner } from '../../components/mobile/Feedback.jsx'
import { uploadStaffPhotoDetailed, deleteStaffPhotoDetailed } from '../../services/photoStorageService.js'
import { useSimPresOptional } from '../../store/simPresStore.jsx'
import { toast } from '@/components/ui/toast'

const FIELD =
  'sp-field px-3.5 py-2.5 bg-[var(--sp-surface,#ffffff)] dark:bg-card border border-[var(--sp-min-line)] rounded-[12px] text-body-md text-sp-ink dark:text-white outline-none focus:border-[var(--sp-min-navy)] focus:ring-2 focus:ring-primary/20 transition-all'
const LABEL = 'sp-swiss-overline text-slate-500 dark:text-slate-400 mb-1.5 block'

export function FormEditProfil({ staff, unit, onSimpan, onBatal }) {
  const ctx = useSimPresOptional()
  const dispatch = ctx?.dispatch
  const [isian, setIsian] = useState(() => isianAwalProfil(staff))
  const [foto, setFoto] = useState(staff?.[FIELD_FOTO.key] || '')
  const [, setFotoDiubah] = useState(false)
  const [galat, setGalat] = useState({})
  const [pesan, setPesan] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [uploadingFoto, setUploadingFoto] = useState(false)
  const inputFoto = useRef(null)

  useEffect(() => {
    if (staff?.foto !== undefined) {
      setFoto(staff.foto || '')
    }
  }, [staff?.foto])

  const ringkasan = ringkasPerubahanProfil(
    ambilPerubahanProfil(staff, { ...isian, foto }).perubahan,
  )

  function ubah(key, nilai) {
    setIsian((v) => ({ ...v, [key]: nilai }))
    setGalat((g) => (g[key] ? { ...g, [key]: '' } : g))
    setPesan('')
  }

  async function pilihFoto(event) {
    const berkas = event.target.files?.[0]
    if (!berkas) return
    if (berkas.size > MAKS_FOTO_BYTES) {
      const msg = `Ukuran foto maksimal ${Math.round(MAKS_FOTO_BYTES / (1024 * 1024))} MB.`
      setGalat((g) => ({
        ...g,
        foto: msg,
      }))
      toast.add({
        title: 'Ukuran foto terlalu besar',
        description: msg,
        type: 'error',
      })
      if (event.target) event.target.value = ''
      return
    }

    const isAdding = !foto && !staff?.foto
    setUploadingFoto(true)
    setPesan('Mengunggah foto profil ke Supabase...')
    setGalat((g) => ({ ...g, foto: '' }))

    try {
      const dataUrl = await bacaFoto(berkas)
      const uploaded = await uploadStaffPhotoDetailed(staff, dataUrl)
      const finalFoto = uploaded.url || dataUrl
      setFoto(finalFoto)
      setFotoDiubah(true)
      if (dispatch) {
        dispatch({
          type: 'UPDATE_STAFF_PROFILE',
          payload: { foto: finalFoto, fotoPath: uploaded.path || '' },
        })
      }
      const successMsg = uploaded.isRemote
        ? (isAdding
            ? 'Foto profil berhasil ditambahkan dan tersimpan di server.'
            : 'Foto profil berhasil diperbarui dan tersimpan di server.')
        : 'Foto profil disimpan secara lokal (gagal terhubung ke Supabase Storage).'
      setPesan(successMsg)
      setGalat((g) => ({ ...g, foto: '' }))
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
    } catch (error) {
      console.warn('Gagal membaca/mengunggah foto:', error)
      const errMsg = error?.message || 'Foto gagal dibaca.'
      setGalat((g) => ({ ...g, foto: errMsg }))
      toast.add({
        title: 'Gagal mengunggah foto profil',
        description: errMsg,
        type: 'error',
      })
    } finally {
      setUploadingFoto(false)
      if (event.target) event.target.value = ''
    }
  }

  async function executeDeletePhoto() {
    setUploadingFoto(true)
    setPesan('Menghapus foto profil...')
    setGalat((g) => ({ ...g, foto: '' }))

    try {
      const targetFoto = staff?.fotoPath || staff?.foto || foto
      let remoteErr = null
      if (targetFoto) {
        const delRes = await deleteStaffPhotoDetailed(staff, targetFoto)
        if (!delRes.ok) remoteErr = delRes.error
      }
      setFoto('')
      setFotoDiubah(true)
      if (dispatch) {
        dispatch({
          type: 'UPDATE_STAFF_PROFILE',
          payload: { foto: '', fotoPath: '' },
        })
      }
      setPesan(remoteErr ? `Foto dihapus dari profil, namun file server gagal dibersihkan: ${remoteErr}` : 'Foto profil berhasil dihapus.')
      setGalat((g) => ({ ...g, foto: '' }))
      const id = toast.add({
        title: remoteErr ? 'Foto dihapus (peringatan server)' : 'Foto profil berhasil dihapus',
        description: remoteErr ? `Tersinkron ke profil, gagal hapus file Storage: ${remoteErr}` : 'Foto profil Anda telah dihapus.',
        type: remoteErr ? 'warning' : 'success',
        actionProps: {
          children: 'Tutup',
          onClick() {
            toast.close(id)
          },
        },
      })
    } catch (error) {
      console.warn('Gagal menghapus foto profil:', error)
      const errMsg = error?.message || 'Gagal menghapus foto profil.'
      setGalat((g) => ({ ...g, foto: errMsg }))
      toast.add({
        title: 'Gagal menghapus foto profil',
        description: errMsg,
        type: 'error',
      })
    } finally {
      setUploadingFoto(false)
    }
  }

  function hapusFoto() {
    const confirmId = 'confirm-delete-form-photo'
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
          executeDeletePhoto()
        },
      },
    })
  }

  async function simpan(event) {
    event.preventDefault()
    const hasilValidasi = validasiProfil(isian)
    const galatFinal = { ...hasilValidasi, ...(galat.foto ? { foto: galat.foto } : {}) }
    if (Object.values(galatFinal).some(Boolean)) {
      setGalat(galatFinal)
      setPesan('Periksa kembali isian yang ditandai.')
      toast.add({
        title: 'Periksa kembali isian',
        description: 'Beberapa kolom yang wajib diisi masih belum valid.',
        type: 'error',
      })
      return
    }

    setSibuk(true)
    setPesan('')
    try {
      await onSimpan({ ...isian, foto }, { foto })
      setPesan('Data pribadi berhasil diperbarui dan langsung masuk ke Data Guru/Pegawai.')
    } catch (error) {
      const errMsg = error?.message || 'Data gagal disimpan.'
      setPesan(errMsg)
      toast.add({
        title: 'Data gagal disimpan',
        description: errMsg,
        type: 'error',
      })
    } finally {
      setSibuk(false)
    }
  }

  return (
    <form onSubmit={simpan} className="pb-4 -mt-1 animate-sp-rise" noValidate>
      <div className="rounded-[20px] bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] p-4 flex flex-col gap-4">
        <div className="flex flex-col items-center gap-3">
          {foto ? (
            <img
              src={foto}
              alt={`Foto ${staff?.name || ''}`}
              className="w-24 h-24 rounded-full object-cover border border-black/10 dark:border-white/10"
            />
          ) : (
            <div className="w-24 h-24 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] flex items-center justify-center">
              <Icon name="person" className="text-[36px] text-slate-400" />
            </div>
          )}
          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => inputFoto.current?.click()}
                disabled={uploadingFoto || sibuk}
                className="sp-press sp-btn px-4 py-2 bg-[var(--sp-min-navy)] text-white rounded-full font-label-md text-xs font-semibold flex items-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                <Icon
                  name={uploadingFoto ? 'hourglass_top' : 'photo_camera'}
                  className={`text-[16px] shrink-0 ${uploadingFoto ? 'animate-spin' : ''}`}
                />
                <span>{uploadingFoto ? 'Menyimpan...' : (foto ? 'Ganti foto' : 'Unggah foto')}</span>
              </button>
              {Boolean(foto) && (
                <button
                  type="button"
                  onClick={hapusFoto}
                  disabled={uploadingFoto || sibuk}
                  className="sp-press sp-btn px-4 py-2 bg-status-danger-soft text-status-danger-text border border-status-danger-border rounded-full font-label-md text-xs font-semibold flex items-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
                >
                  <Icon name="delete" className="text-[16px] shrink-0" />
                  <span>Hapus foto</span>
                </button>
              )}
            </div>
            <input
              ref={inputFoto}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/jpg"
              onChange={pilihFoto}
              className="sr-only"
            />
            <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 text-center">
              JPG/PNG/WebP, maksimal {Math.round(MAKS_FOTO_BYTES / (1024 * 1024))} MB
            </span>
            {galat.foto && <span className="font-label-sm text-[11px] text-status-danger-text">{galat.foto}</span>}
          </div>
        </div>

        {FIELD_PROFIL.map((field) => (
          <div key={field.key}>
            <label className={LABEL} htmlFor={`profil-${field.key}`}>
              {field.label}
              {field.key === 'nama' && <span className="text-status-danger-text"> *</span>}
            </label>
            {field.tipe === 'textarea' ? (
              <textarea
                id={`profil-${field.key}`}
                rows={2}
                maxLength={field.maks || undefined}
                value={isian[field.key] || ''}
                onChange={(e) => ubah(field.key, e.target.value)}
                placeholder={field.placeholder}
                className={`${FIELD} resize-none`}
              />
            ) : (
              <input
                id={`profil-${field.key}`}
                type={field.tipe}
                maxLength={field.maks || undefined}
                value={isian[field.key] || ''}
                onChange={(e) => ubah(field.key, e.target.value)}
                placeholder={field.placeholder}
                className={FIELD}
              />
            )}
            {galat[field.key] && (
              <span className="font-label-sm text-[11px] text-status-danger-text mt-1 block">{galat[field.key]}</span>
            )}
          </div>
        ))}

        <div className="flex flex-col gap-2.5 rounded-[16px] bg-[var(--sp-surface,#ffffff)] dark:bg-card border border-[var(--sp-min-line)] p-3.5">
          <span className="flex items-center gap-1.5 font-label-md text-xs font-bold text-slate-700 dark:text-slate-200">
            <Icon name="lock" className="text-[15px] shrink-0 text-primary" />
            Hanya Superadmin yang dapat mengubah
          </span>
          {FIELD_TERKUNCI.map((f) => (
            <div key={f.key} className="flex items-center justify-between gap-3 py-1 border-b border-[var(--sp-min-line)] last:border-b-0">
              <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">{f.label}</span>
              <span className="font-body-sm text-[12px] text-sp-ink dark:text-slate-200 font-semibold text-right min-w-0 truncate tabular-nums">
                {nilaiTerkunci(staff, unit, f.key)}
              </span>
            </div>
          ))}
        </div>

        <div className="rounded-[16px] bg-[var(--sp-surface,#ffffff)] dark:bg-card border border-[var(--sp-min-line)] p-3.5 flex flex-col gap-1">
          <span className="sp-swiss-overline text-slate-500 dark:text-slate-400">Yang akan berubah</span>
          <p className="font-body-sm text-[12px] text-sp-ink dark:text-slate-200 leading-snug">{ringkasan}</p>
        </div>

        {pesan && (
          <p
            role="status"
            className="rounded-2xl bg-white dark:bg-card border border-[var(--sp-min-line)] px-3.5 py-3 font-body-sm text-[12px] text-sp-ink dark:text-slate-200 flex items-start gap-2 leading-snug"
          >
            <Icon name="info" className="text-[15px] mt-0.5 shrink-0 text-primary" />
            <span>{pesan}</span>
          </p>
        )}

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={onBatal}
            className="sp-btn flex-1 py-3 bg-white dark:bg-card text-sp-ink dark:text-white font-label-md text-[13px] font-semibold rounded-full border border-[var(--sp-min-line)] active:scale-[0.98] transition-all"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={sibuk}
            className="sp-btn flex-1 py-3 bg-[var(--sp-min-navy)] text-white font-label-md text-[13px] font-semibold rounded-full flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60"
          >
            {sibuk ? <Spinner /> : <Icon name="save" className="text-[17px] shrink-0" />}
            {sibuk ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>

        <p className="text-center font-label-sm text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
          Perubahan untuk {getEmployeeGreeting(staff, { unit })} langsung terlihat di portal Superadmin.
        </p>
      </div>
    </form>
  )
}

function nilaiTerkunci(staff, unit, key) {
  if (key === 'unitId') return unit?.nama || staff?.unitId || '-'
  return staff?.[key] || '-'
}
