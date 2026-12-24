import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import Icon from '../../components/Icon.jsx'
import DocumentViewerModal from '../../components/DocumentViewerModal.jsx'
import { uploadLeaveAttachment, getAttachmentName } from '../../services/leaveAttachmentService.js'
import {
  useSimPresOptional, selectSelfStaff, selectSelfLeaves, selectUnitById, addActivityLog,
  selectCurrentUserRole, ROLE_SUPERADMIN, ROLE_KEPALA_SEKOLAH,
} from '../../store/simPresStore.jsx'
import { isoHariIni } from '../../data/presensiMobile.js'
import { getEmployeeGreeting } from '../../data/sapaanPegawai.js'
import {
  JENIS_FORM, jenisIzinCuti, kelompokIzinCuti, aturanLampiran, ikonJenis,
  warnaJenis, LABEL_STATUS_PANJANG, STATUS_PENGAJUAN,
  buildPengajuan, validasiFormPengajuan, formatPeriode, hitungDurasiHari,
  MAKS_LAMPIRAN, hitungSisaKuota, kuotaJenis,
  isLeavePending, isLeaveApproved, isLeaveRejected,
  JENIS_CUTI_DISPENSASI, isFormCutiEligible, isSakit, hitungTanggalMasukKembali,
} from '../../data/jenisIzinCuti.js'
import StaffAvatar from '../../components/mobile/StaffAvatar.jsx'
import { SectionTitle } from '../../components/mobile/AppShell.jsx'
import { EmptyState, ErrorState, LoadingState, Spinner } from '../../components/mobile/Feedback.jsx'
import { SwissFilterChip } from '../../components/mobile/KonstaBentoPrimitives.jsx'
import { AnimatedCollapse, AnimatedNumber, SP_EASE_OUT } from '../../components/ui/motion-primitives.jsx'

const FIELD =
  'sp-field px-3.5 py-2.5 bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] rounded-[12px] text-[13px] text-sp-ink dark:text-white outline-none focus:border-[var(--sp-min-navy)] transition-all'
const LABEL = 'text-[12px] leading-[16px] font-medium text-slate-500 dark:text-slate-400 mb-1.5 block'

const JENIS_TERGROUP = [
  { kelompok: 'Cuti', nama: 'Cuti' },
  { kelompok: 'Izin', nama: 'Izin' },
].map((g) => ({
  ...g,
  opsi: JENIS_FORM.filter((j) => kelompokIzinCuti(j) === g.kelompok),
}))

function ukuranBerkas(byte) {
  if (!Number.isFinite(byte) || byte <= 0) return ''
  if (byte < 1024) return `${byte} B`
  if (byte < 1024 * 1024) return `${Math.round(byte / 1024)} KB`
  return `${(byte / (1024 * 1024)).toFixed(1)} MB`
}

function BarisStatus({ status }) {
  const isApproved = isLeaveApproved(status)
  const isRejected = isLeaveRejected(status)
  const warna = isApproved
    ? 'bg-status-success-soft text-status-success-text'
    : isRejected
    ? 'bg-status-danger-soft text-status-danger-text'
    : 'bg-status-warning-soft text-status-warning-text'
  return (
    <span className={`px-2.5 py-1 rounded-full text-[11.5px] leading-[16px] font-medium ${warna}`}>
      {LABEL_STATUS_PANJANG[status] || status}
    </span>
  )
}

export function FormPengajuan({
  jenis, mulai, selesai, alasan, lampiran, galat, mengirim, durasi, inputLampiran,
  tanggalMasukKembali, alamatCuti, telpCuti, subJenisDispensasi, anakKe,
  onUbahJenis, onUbahMulai, onUbahSelesai, onUbahAlasan, onUbahBerkas, onBatal, onKirim, onHapusLampiran,
  onUbahTanggalMasukKembali, onUbahAlamatCuti, onUbahTelpCuti, onUbahSubJenisDispensasi, onUbahAnakKe,
}) {
  const aturan = aturanLampiran(jenis)
  const isCuti = isFormCutiEligible(jenis)
  const isCutiDispensasi = String(jenis || '').toLowerCase().includes('dispensasi')

  return (
    <form onSubmit={onKirim} className="sp-card p-4 flex flex-col gap-4 animate-sp-rise" noValidate>
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--sp-min-line)]">
        <span className="font-headline-sm text-[16px] leading-[22px] tracking-[-0.015em] font-semibold text-sp-ink dark:text-white">Form Pengajuan</span>
        <button
          type="button"
          onClick={onBatal}
          className="sp-press flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--sp-min-muted)] text-slate-600 dark:text-slate-300"
        >
          <Icon name="close" className="text-[14px] shrink-0" />
          <span className="text-[12px] leading-[16px] font-medium">Batalkan</span>
        </button>
      </div>

      <div>
        <span className={LABEL}>Jenis Pengajuan</span>
        <div className="flex flex-col gap-3">
          {JENIS_TERGROUP.map((grup) => (
            <div key={grup.kelompok} className="flex flex-col gap-2">
              <span className="font-label-sm text-[11px] font-semibold text-slate-500 dark:text-slate-400">{grup.nama}</span>
              <div className="flex flex-wrap gap-2">
                {grup.opsi.map((item) => {
                  const aktif = item === jenis
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => onUbahJenis(item)}
                      aria-pressed={aktif}
                      className={`px-3.5 py-2.5 rounded-2xl border text-left transition-all active:scale-[0.98] ${
                        aktif
                          ? 'border-[var(--sp-min-navy)] dark:border-primary bg-[var(--sp-min-ice)] text-[var(--primary-solid)] dark:text-white font-semibold'
                          : 'border-[var(--sp-min-line)] bg-[var(--sp-min-muted)] text-sp-ink dark:text-slate-200'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-[12.5px] leading-[18px]">
                        <Icon name={ikonJenis(item)} className="text-[15px] shrink-0" />
                        {item}
                      </span>
                      {aturanLampiran(item) === 'wajib' && (
                        <span className="block text-[11.5px] leading-[16px] text-status-danger-text mt-1">
                          {isSakit(item) ? 'Surat dokter wajib' : 'Lampiran wajib'}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {isCutiDispensasi && (
        <div className="flex flex-col gap-2 p-3.5 bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] rounded-2xl">
          <span className="font-label-sm text-[11.5px] font-semibold text-sp-ink dark:text-white">Sub-Jenis Cuti Dispensasi Resmi</span>
          <div className="grid grid-cols-1 gap-1.5">
            {JENIS_CUTI_DISPENSASI.map((disp) => {
              const aktif = subJenisDispensasi === disp.label
              return (
                <button
                  key={disp.id}
                  type="button"
                  onClick={() => onUbahSubJenisDispensasi(disp.label)}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition-all border ${
                    aktif
                      ? 'bg-[var(--sp-min-ice)] text-[var(--primary-solid)] dark:text-white font-semibold border-[var(--sp-min-ice-border)]'
                      : 'bg-white dark:bg-card text-sp-ink dark:text-slate-200 border-[var(--sp-min-line)]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`w-4 h-4 rounded-full border flex items-center justify-center text-[10px] ${aktif ? 'border-[var(--sp-min-navy)] dark:border-primary bg-[var(--sp-min-navy)] text-white font-bold' : 'border-slate-300 dark:border-slate-500'}`}>
                      {aktif ? '✓' : ''}
                    </span>
                    <span>{disp.label}</span>
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">{disp.hari} hari</span>
                </button>
              )
            })}
          </div>
          {String(subJenisDispensasi || '').toLowerCase().includes('melahirkan') && (
            <div className="mt-2 pt-2 border-t border-[var(--sp-min-line)]">
              <label className={LABEL} htmlFor="izin-anak-ke">Melahirkan Anak ke- <span className="text-status-danger-text">*</span></label>
              <input
                id="izin-anak-ke"
                type="number"
                min="1"
                max="15"
                placeholder="Contoh: 1, 2, dst"
                value={anakKe}
                onChange={(e) => onUbahAnakKe(e.target.value)}
                className={FIELD}
              />
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={LABEL} htmlFor="izin-mulai">Tanggal mulai</label>
          <input id="izin-mulai" type="date" value={mulai} onChange={(e) => onUbahMulai(e.target.value)} className={FIELD} />
        </div>
        <div>
          <label className={LABEL} htmlFor="izin-selesai">Tanggal selesai</label>
          <input
            id="izin-selesai"
            type="date"
            value={selesai}
            min={mulai}
            onChange={(e) => onUbahSelesai(e.target.value)}
            className={FIELD}
          />
        </div>
      </div>
      <p className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 leading-snug">
        Durasi: <span className="font-semibold text-sp-ink dark:text-white">{durasi} hari kerja</span>
        <span className="text-[11px] ml-1">(hari Minggu tidak dihitung)</span>
        {mulai && selesai && ` • ${formatPeriode(mulai, selesai)}`}
      </p>

      {isCuti && (
        <div className="flex flex-col gap-3 pt-2 border-t border-[var(--sp-min-line)]">
          <div>
            <label className={LABEL} htmlFor="izin-masuk-kembali">Tanggal Masuk Kerja Kembali</label>
            <input
              id="izin-masuk-kembali"
              type="date"
              value={tanggalMasukKembali}
              min={selesai || mulai}
              onChange={(e) => onUbahTanggalMasukKembali(e.target.value)}
              className={FIELD}
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">Hari kerja pertama setelah cuti selesai (hari Minggu dilewati otomatis).</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={LABEL} htmlFor="izin-telp">No. Telp/HP Selama Cuti</label>
              <input
                id="izin-telp"
                type="tel"
                value={telpCuti}
                onChange={(e) => onUbahTelpCuti(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className={FIELD}
              />
            </div>
            <div>
              <label className={LABEL} htmlFor="izin-alamat">Alamat Selama Cuti</label>
              <textarea
                id="izin-alamat"
                rows={2}
                value={alamatCuti}
                onChange={(e) => onUbahAlamatCuti(e.target.value)}
                placeholder="Alamat domisili/tujuan selama cuti"
                className={`${FIELD} resize-none`}
              />
            </div>
          </div>

          <div className="p-3.5 bg-[var(--sp-min-ice)] rounded-2xl border border-[var(--sp-min-ice-border)] text-[12px] text-primary flex items-start gap-2.5 leading-relaxed">
            <Icon name="description" className="text-[17px] mt-0.5 shrink-0" />
            <div>
              <span className="font-semibold block">Format Cuti Otomatis (PDF)</span>
              Pengajuan cuti tidak memerlukan unggah berkas surat terpisah. Formulir permohonan cuti resmi Yayasan Islam At-Tin Indonesia akan terisi otomatis dan dapat diunduh dalam format PDF setelah dikirim.
            </div>
          </div>
        </div>
      )}

      {isSakit(jenis) && (
        <div className="text-[11.5px] text-status-success-bright bg-status-success-soft p-3 rounded-2xl border border-status-success-border flex items-start gap-2 leading-relaxed">
          <Icon name="info" className="text-[16px] shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold block">Izin Sakit Pribadi</span>
            Izin sakit adalah izin pribadi karena alasan kesehatan dan <strong>tidak memotong</strong> jatah Cuti Tahunan Anda. Wajib melampirkan Surat Keterangan Dokter pada isian lampiran di bawah.
          </div>
        </div>
      )}

      <div>
        <label className={LABEL} htmlFor="izin-alasan">
          {isCuti ? 'Keperluan Cuti / Alasan' : 'Alasan'} <span className="text-status-danger-text">*</span>
        </label>
        <textarea
          id="izin-alasan"
          rows={3}
          value={alasan}
          onChange={(e) => onUbahAlasan(e.target.value)}
          placeholder={isCuti ? 'Tuliskan keperluan cuti Anda...' : 'Contoh: perlu istirahat sesuai surat dokter, acara keluarga, surat tugas dinas…'}
          className={`${FIELD} resize-none`}
        />
      </div>

      {!isCuti && (
        <div>
          <label className={LABEL} htmlFor="izin-lampiran">
            {isSakit(jenis) ? 'Surat Keterangan Dokter' : 'Lampiran dokumen'}
            {aturan === 'wajib' && <span className="text-status-danger-text"> *</span>}
            {aturan === 'disarankan' && <span className="text-slate-400"> (disarankan)</span>}
          </label>
          <div className="flex flex-col gap-2">
            <input
              ref={inputLampiran}
              id="izin-lampiran"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              onChange={onUbahBerkas}
              className="w-full text-[12px] text-slate-600 dark:text-slate-300 file:mr-3 file:rounded-full file:border file:border-[var(--sp-min-line)] file:bg-[var(--sp-min-muted)] file:px-3.5 file:py-2 file:font-label-md file:text-[12px] file:font-semibold file:text-sp-ink dark:file:text-white"
            />
            {lampiran && (
              <p className="flex items-center gap-1.5 font-label-sm text-[11.5px] text-slate-600 dark:text-slate-300">
                <Icon name="attach_file" className="text-[15px] shrink-0" />
                <span className="truncate">{lampiran.name}</span>
                <span className="shrink-0">{ukuranBerkas(lampiran.size)}</span>
                <button type="button" onClick={onHapusLampiran} className="shrink-0 -mr-2 px-2 py-1.5 rounded-full text-status-danger-text font-label-sm text-[11.5px]">
                  Hapus
                </button>
              </p>
            )}
          </div>
        </div>
      )}

      {galat && (
        <p role="alert" className="rounded-2xl bg-status-danger-soft text-status-danger-bright border border-status-danger-border px-3.5 py-3 font-body-sm text-[12px] flex items-start gap-2 leading-snug">
          <Icon name="error" className="text-[16px] mt-0.5 shrink-0" />
          <span>{galat}</span>
        </p>
      )}

      <button
        type="submit"
        disabled={mengirim}
        className="sp-btn w-full py-3.5 bg-[var(--sp-min-navy)] text-white text-[13px] leading-[18px] font-semibold flex items-center justify-center gap-2 rounded-full active:scale-[0.98] transition-all disabled:opacity-60"
      >
        {mengirim && <Spinner />}
        {mengirim ? 'Mengirim...' : 'Kirim Pengajuan'}
      </button>
    </form>
  )
}

function MobileIzinCutiPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null
  const staff = state ? selectSelfStaff(state) : null
  const unit = staff ? selectUnitById(state, staff.unitId) : null
  const daftar = useMemo(() => (state ? selectSelfLeaves(state) : []), [state])

  const currentRole = state ? selectCurrentUserRole(state) : ''
  const isSuperadmin = currentRole === ROLE_SUPERADMIN
  const isKepsek = currentRole === ROLE_KEPALA_SEKOLAH

  const [formTerbuka, setFormTerbuka] = useState(false)
  const [jenis, setJenis] = useState('Cuti Tahunan')
  const [mulai, setMulai] = useState(() => isoHariIni())
  const [selesai, setSelesai] = useState(() => isoHariIni())
  const [alasan, setAlasan] = useState('')
  const [lampiran, setLampiran] = useState(null)
  const [tanggalMasukKembali, setTanggalMasukKembali] = useState(() => hitungTanggalMasukKembali(isoHariIni()))
  const [alamatCuti, setAlamatCuti] = useState('')
  const [telpCuti, setTelpCuti] = useState('')
  const [subJenisDispensasi, setSubJenisDispensasi] = useState('Pernikahan Karyawan')
  const [anakKe, setAnakKe] = useState('')
  const [pesan, setPesan] = useState('')
  const [galat, setGalat] = useState('')
  const [mengirim, setMengirim] = useState(false)
  const [viewerDocState, setViewerDocState] = useState({ leave: null, mode: 'auto' })
  const [pengajuanCutiBaru, setPengajuanCutiBaru] = useState(null)
  const [filterRiwayatStatus, setFilterRiwayatStatus] = useState('semua') // 'semua' | 'menunggu' | 'disetujui' | 'ditolak'
  const [filterRiwayatKelompok, setFilterRiwayatKelompok] = useState('semua') // 'semua' | 'Cuti' | 'Izin'
  const inputLampiran = useRef(null)

  const daftarRiwayatTersaring = useMemo(() => {
    return daftar.filter((item) => {
      if (filterRiwayatStatus === 'menunggu' && !isLeavePending(item.status)) return false
      if (filterRiwayatStatus === 'disetujui' && !isLeaveApproved(item.status)) return false
      if (filterRiwayatStatus === 'ditolak' && !isLeaveRejected(item.status)) return false
      if (filterRiwayatKelompok !== 'semua' && kelompokIzinCuti(item.jenis) !== filterRiwayatKelompok) return false
      return true
    })
  }, [daftar, filterRiwayatStatus, filterRiwayatKelompok])

  const durasi = hitungDurasiHari(mulai, selesai)

  useEffect(() => {
    if (staff) {
      if (!alamatCuti && staff.alamat) setAlamatCuti(staff.alamat)
      if (!telpCuti && (staff.kontak || staff.telepon)) setTelpCuti(staff.kontak || staff.telepon)
    }
  }, [staff])

  function resetForm() {
    setJenis('Cuti Tahunan')
    setMulai(isoHariIni())
    setSelesai(isoHariIni())
    setAlasan('')
    setLampiran(null)
    setTanggalMasukKembali(hitungTanggalMasukKembali(isoHariIni()))
    setSubJenisDispensasi('Pernikahan Karyawan')
    setAnakKe('')
    setGalat('')
  }

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Loading Pengajuan Izin/Cuti" detail="Mengambil data pengajuan Anda…" />
      </div>
    )
  }

  if (!staff) {
    if (isSuperadmin) {
      return (
        <div className="sp-page sp-page-container py-6 flex flex-col gap-4">
          <div className="sp-card p-6 flex flex-col items-center text-center gap-3.5">
            <div className="w-12 h-12 rounded-full bg-[var(--sp-min-ice)] flex items-center justify-center text-primary">
              <Icon name="verified_user" className="text-[26px]" />
            </div>
            <div>
              <h2 className="font-headline-sm text-[16px] font-bold text-sp-ink dark:text-white">Portal Persetujuan Superadmin</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-xs leading-relaxed">
                Sebagai Superadmin Yayasan, Anda memiliki wewenang meninjau dan menyetujui seluruh permohonan izin/cuti pegawai dari seluruh unit sekolah.
              </p>
            </div>
            <Link
              to="/mobile/persetujuan-izin"
              className="mt-2 w-full max-w-xs py-3 rounded-full bg-[var(--sp-min-navy)] text-white font-semibold text-xs flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <Icon name="task_alt" className="text-[17px]" />
              <span>Buka Persetujuan Izin Pegawai</span>
            </Link>
          </div>
        </div>
      )
    }

    return (
      <div className="sp-page-container py-6">
        <ErrorState
          ikon="badge"
          judul="Data pegawai tidak ditemukan"
          detail="Pengajuan hanya bisa dibuat untuk akun yang terhubung ke data pegawai."
          onCoba={() => window.location.reload()}
        />
      </div>
    )
  }

  const jumlah = (status) => {
    if (status === 'Menunggu') return daftar.filter((l) => isLeavePending(l.status)).length
    if (status === 'Disetujui') return daftar.filter((l) => isLeaveApproved(l.status)).length
    if (status === 'Ditolak') return daftar.filter((l) => isLeaveRejected(l.status)).length
    return daftar.filter((l) => l.status === status).length
  }

  function validasi() {
    return validasiFormPengajuan({ jenis, mulai, selesai, alasan, lampiran })
  }

  function pilihBerkas(event) {
    const berkas = event.target.files?.[0] || null
    setLampiran(berkas)
    setGalat(berkas && berkas.size > MAKS_LAMPIRAN ? 'Ukuran lampiran maksimal 5 MB.' : '')
  }

  async function kirim(event) {
    event.preventDefault()
    const pesanValidasi = validasi()
    if (pesanValidasi) {
      setGalat(pesanValidasi)
      return
    }

    const kuota = kuotaJenis(jenis)
    if (kuota !== null) {
      const sisa = hitungSisaKuota(staff.id, jenis, state.leaves)
      const durasiHari = hitungDurasiHari(mulai, selesai || mulai)
      if (sisa !== null && durasiHari > sisa) {
        setGalat(`Sisa kuota ${jenis} Anda tinggal ${sisa} hari. Durasi pengajuan (${durasiHari} hari kerja) melebihi sisa kuota yang tersedia.`)
        return
      }
    }

    setMengirim(true)
    setGalat('')

    let fileMeta = {
      lampiran: lampiran?.name || '',
      lampiranUrl: '',
      lampiranNama: lampiran?.name || '',
      lampiranUkuran: lampiran?.size ?? null,
      lampiranTipe: lampiran?.type || '',
    }

    if (lampiran && !isFormCutiEligible(jenis)) {
      const uploadRes = await uploadLeaveAttachment(lampiran, {
        staffId: staff.id,
        unitId: staff.unitId,
      })
      if (!uploadRes.success && uploadRes.error) {
        setGalat(uploadRes.error)
        setMengirim(false)
        return
      }
      fileMeta = {
        lampiran: uploadRes.fileName || lampiran.name,
        lampiranUrl: uploadRes.url || '',
        lampiranNama: uploadRes.fileName || lampiran.name,
        lampiranUkuran: uploadRes.fileSize || lampiran.size,
        lampiranTipe: uploadRes.fileType || lampiran.type,
      }
    }

    const idBaru = state.leaves.length ? Math.max(...state.leaves.map((l) => l.id)) + 1 : 1
    const basePengajuan = buildPengajuan({
      id: idBaru,
      staffId: staff.id,
      jenis,
      mulai,
      selesai,
      alasan,
      lampiran: fileMeta.lampiranNama || fileMeta.lampiran,
      lampiranUkuran: fileMeta.lampiranUkuran,
      tanggalMasukKembali,
      alamatCuti,
      telpCuti,
      subJenisDispensasi: isFormCutiEligible(jenis) && String(jenis).toLowerCase().includes('dispensasi') ? subJenisDispensasi : null,
      anakKe: anakKe || null,
    })

    const pengajuan = {
      ...basePengajuan,
      ...fileMeta,
      unitId: staff.unitId || state.currentUser?.unitId || null,
      unitName: unit?.nama || '',
      niy: staff.niy || '',
      staffName: staff.name || '',
      role: staff.role || '',
      lampiran_url: fileMeta.lampiranUrl,
      lampiran_nama: fileMeta.lampiranNama,
      lampiran_tipe: fileMeta.lampiranTipe,
      lampiran_ukuran: fileMeta.lampiranUkuran,
      ...(isKepsek
        ? {
            status: 'Menunggu Superadmin',
            tahapApproval: 2,
            approvalKepsek: {
              status: 'Disetujui',
              approverName: staff.name || 'Kepala Sekolah',
              approverRole: 'Kepala Sekolah',
              tanggal: new Date().toISOString(),
              catatan: 'Pengajuan pribadi Kepala Sekolah (diteruskan ke Superadmin)',
            },
          }
        : {}),
    }

    dispatch({ type: 'ADD_LEAVE', payload: pengajuan })
    addActivityLog(
      dispatch,
      state,
      'Pengajuan',
      `Cuti/Izin • ${staff.name}`,
      `${getEmployeeGreeting(staff, { unit })} mengajukan ${pengajuan.jenis} (${pengajuan.durasi}): ${pengajuan.keterangan}`,
      null,
      null,
      staff.unitId,
    )

    if (isFormCutiEligible(pengajuan.jenis)) {
      setPengajuanCutiBaru(pengajuan)
    }
    resetForm()
    if (inputLampiran.current) inputLampiran.current.value = ''
    setMengirim(false)
    setFormTerbuka(false)
    setPesan(
      isKepsek
        ? `Pengajuan ${pengajuan.jenis} terkirim dan diteruskan langsung ke Superadmin Yayasan.`
        : `Pengajuan ${pengajuan.jenis} terkirim dan menunggu persetujuan Kepala Sekolah unit Anda.`,
    )
  }

  function handleBatalkanPengajuan(item) {
    if (!item || !isLeavePending(item.status)) return
    if (!window.confirm(`Batalkan pengajuan ${item.jenis} (${item.periode})?`)) return
    dispatch({ type: 'DELETE_LEAVE', payload: { id: item.id } })
    addActivityLog(
      dispatch,
      state,
      'Cabut',
      `Cuti/Izin • ${staff.name}`,
      `${getEmployeeGreeting(staff, { unit })} membatalkan pengajuan ${item.jenis} (${item.periode})`,
      null,
      null,
      staff.unitId,
    )
    setPesan(`Pengajuan ${item.jenis} (${item.periode}) berhasil dibatalkan.`)
  }

  return (
    <div className="sp-page pb-2">
      {/* Header & Ringkasan Status Soft Ice-Blue Bento */}
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="sp-card sp-bento-ice p-4 flex flex-col gap-3.5">
          <div className="flex items-center gap-3">
            <StaffAvatar staff={staff} size="w-11 h-11" textClass="font-headline-sm text-headline-sm font-bold text-white" ring="ring-2 ring-white/70" />
            <div className="flex flex-col min-w-0">
              <span className="text-[12px] leading-[16px] font-medium text-slate-600 dark:text-slate-300">Pengajuan Saya</span>
              <h1 className="font-display-lg-mobile text-[22px] leading-[28px] text-sp-ink dark:text-white font-bold tracking-[-0.025em] mt-0.5">Izin &amp; Cuti</h1>
              <span className="text-[12px] leading-[16px] text-slate-600 dark:text-slate-300 truncate">{unit?.nama}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {STATUS_PENGAJUAN.map((status) => (
              <div key={status} className="sp-bento-tile p-3 flex flex-col items-center gap-0.5 min-w-0">
                <AnimatedNumber
                  value={jumlah(status)}
                  className={`font-display-lg-mobile text-[22px] font-bold leading-[1.15] tracking-[-0.02em] tabular-nums ${
                    status === 'Menunggu' ? 'text-status-warning-text' : status === 'Disetujui' ? 'text-status-success-text' : 'text-status-danger-text'
                  }`}
                />
                <span className="text-[11.5px] leading-[16px] text-slate-600 dark:text-slate-300 text-center font-medium mt-0.5">
                  {LABEL_STATUS_PANJANG[status]}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-4 pb-2">
        {(isSuperadmin || isKepsek) && (
          <Link
            to="/mobile/persetujuan-izin"
            className="sp-card p-3.5 flex items-center justify-between gap-2.5 transition-all"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[var(--sp-min-ice)] flex items-center justify-center text-primary shrink-0">
                <Icon name="task_alt" className="text-[18px]" />
              </div>
              <div className="min-w-0">
                <span className="font-medium text-[13px] leading-[18px] text-sp-ink dark:text-white block truncate">
                  Persetujuan Izin &amp; Cuti Pegawai
                </span>
                <span className="text-[12.5px] leading-[18px] text-slate-500 dark:text-slate-400 block truncate">
                  {isSuperadmin ? 'Verifikasi seluruh pengajuan unit sekolah' : 'Verifikasi pengajuan staf unit Anda'}
                </span>
              </div>
            </div>
            <Icon name="chevron_right" className="text-[18px] text-slate-400 shrink-0" />
          </Link>
        )}

        {!formTerbuka && (
          <button
            type="button"
            onClick={() => {
              setFormTerbuka(true)
              setPesan('')
              setGalat('')
            }}
            className="sp-btn w-full min-h-[60px] py-3.5 px-5 bg-[#323d8f] text-white border-[3px] border-[var(--sp-min-navy)] shadow-[0_10px_24px_-8px_rgba(16,31,106,0.36)] text-[13px] leading-[18px] flex items-center justify-between gap-2 rounded-full active:scale-[0.98] transition-all cursor-pointer"
            style={{ backgroundColor: 'var(--sp-min-navy)', borderColor: 'var(--sp-min-navy)' }}
          >
            <span className="flex items-center gap-2.5">
              <Icon name="add" className="text-[20px] shrink-0 text-white" />
              <span className="text-white font-semibold leading-[18px]">Buat Pengajuan</span>
            </span>
            <span className="w-8 h-8 rounded-full bg-white sp-preserve-white text-[var(--primary-solid)] flex items-center justify-center shrink-0">
              <Icon name="chevron_right" className="text-[17px]" />
            </span>
          </button>
        )}

        {pesan && (
          <p className="rounded-2xl bg-status-success-soft text-status-success-bright border border-status-success-border px-3.5 py-3 font-body-sm text-[12px] flex items-start gap-2 leading-snug">
            <Icon name="check_circle" className="text-[16px] mt-0.5 shrink-0" />
            <span>{pesan}</span>
          </p>
        )}

        {pengajuanCutiBaru && (
          <div className="sp-card p-4 bg-status-success-soft border-status-success-border flex flex-col gap-3 animate-sp-rise">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-status-success-bright font-bold text-sm">
                <Icon name="check_circle" className="text-[18px] text-status-success-text" />
                <span>Pengajuan Cuti Berhasil Dikirim</span>
              </div>
              <button
                type="button"
                onClick={() => setPengajuanCutiBaru(null)}
                className="text-status-success-text text-xs font-semibold px-2.5 py-1 rounded-full bg-white/70 dark:bg-card/80 cursor-pointer"
              >
                Tutup
              </button>
            </div>
            <p className="text-xs text-status-success-bright/85 leading-relaxed">
              Dokumen Formulir Permohonan Cuti resmi ({pengajuanCutiBaru.jenis}) telah otomatis terisi. Anda dapat meninjau pratinjau formulir di layar lalu mengunduhnya dalam format PDF.
            </p>
            <button
              type="button"
              onClick={() => setViewerDocState({ leave: pengajuanCutiBaru, mode: 'form-cuti' })}
              className="w-full py-3 bg-[var(--sp-min-navy)] text-white font-semibold text-xs rounded-full flex items-center justify-center gap-2 active:scale-98 transition-all cursor-pointer"
            >
              <Icon name="visibility" className="text-[16px]" />
              <span>Pratinjau &amp; Unduh Form Cuti (PDF)</span>
            </button>
          </div>
        )}

        <AnimatedCollapse open={formTerbuka}>
          <FormPengajuan
            jenis={jenis}
            mulai={mulai}
            selesai={selesai}
            alasan={alasan}
            lampiran={lampiran}
            galat={galat}
            mengirim={mengirim}
            durasi={durasi}
            inputLampiran={inputLampiran}
            tanggalMasukKembali={tanggalMasukKembali}
            alamatCuti={alamatCuti}
            telpCuti={telpCuti}
            subJenisDispensasi={subJenisDispensasi}
            anakKe={anakKe}
            onUbahJenis={setJenis}
            onUbahMulai={(v) => {
              setMulai(v)
              const tglAkhir = selesai < v ? v : selesai
              if (selesai < v) setSelesai(v)
              setTanggalMasukKembali(hitungTanggalMasukKembali(tglAkhir))
            }}
            onUbahSelesai={(v) => {
              setSelesai(v)
              setTanggalMasukKembali(hitungTanggalMasukKembali(v))
            }}
            onUbahAlasan={setAlasan}
            onUbahBerkas={pilihBerkas}
            onUbahTanggalMasukKembali={setTanggalMasukKembali}
            onUbahAlamatCuti={setAlamatCuti}
            onUbahTelpCuti={setTelpCuti}
            onUbahSubJenisDispensasi={setSubJenisDispensasi}
            onUbahAnakKe={setAnakKe}
            onHapusLampiran={() => {
              setLampiran(null)
              if (inputLampiran.current) inputLampiran.current.value = ''
            }}
            onBatal={() => {
              setFormTerbuka(false)
              setGalat('')
            }}
            onKirim={kirim}
          />
        </AnimatedCollapse>

        <section className="sp-card p-4 flex flex-col gap-3">
          <SectionTitle ikon="event_available" judul="Sisa Kuota Cuti" />
          <div className="grid grid-cols-3 gap-2">
            {['Cuti Tahunan', 'Cuti Menikah', 'Cuti Melahirkan'].map((j) => (
              <div key={j} className="sp-subtle-tile flex flex-col justify-between gap-1 p-3">
                <span className="text-[11.5px] leading-[16px] font-medium text-slate-600 dark:text-slate-300 truncate">{j.replace('Cuti ', '')}</span>
                <span className="font-display-lg-mobile text-[22px] font-bold tracking-[-0.02em] leading-[1.15] text-primary tabular-nums mt-0.5">
                  {hitungSisaKuota(staff?.id, j, daftar)}
                </span>
                <span className="text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400 tabular-nums">dari {kuotaJenis(j)} hari</span>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-2.5">
          <SectionTitle
            ikon="history"
            judul="Riwayat Pengajuan Saya"
            aksi={<span className="text-[12px] leading-[16px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">{daftarRiwayatTersaring.length} pengajuan</span>}
          />
          {daftar.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sp-x-scroll no-scrollbar">
                {[
                  { id: 'semua', label: 'Semua' },
                  { id: 'menunggu', label: 'Menunggu' },
                  { id: 'disetujui', label: 'Disetujui' },
                  { id: 'ditolak', label: 'Ditolak' },
                ].map((opt) => (
                  <SwissFilterChip
                    key={opt.id}
                    active={filterRiwayatStatus === opt.id}
                    onClick={() => setFilterRiwayatStatus(opt.id)}
                  >
                    {opt.label}
                  </SwissFilterChip>
                ))}
                <span className="text-slate-300 dark:text-slate-600 px-0.5">|</span>
                {[
                  { id: 'semua', label: 'Semua Jenis' },
                  { id: 'Cuti', label: 'Cuti' },
                  { id: 'Izin', label: 'Izin' },
                ].map((opt) => (
                  <SwissFilterChip
                    key={`grp-${opt.id}`}
                    active={filterRiwayatKelompok === opt.id}
                    onClick={() => setFilterRiwayatKelompok(opt.id)}
                  >
                    {opt.label}
                  </SwissFilterChip>
                ))}
              </div>
            </div>
          )}
          {daftarRiwayatTersaring.length ? (
            <ul className="flex flex-col gap-2.5">
              <AnimatePresence initial={false} mode="popLayout">
                {daftarRiwayatTersaring.map((item) => {
                  const detail = jenisIzinCuti(item.jenis)
                  const kepsekSt = item.approvalKepsek?.status || 'Menunggu'
                  const superSt = item.approvalSuperadmin?.status || 'Menunggu'
                  return (
                    <motion.li
                      key={item.id}
                      layout="position"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.18, ease: SP_EASE_OUT }}
                      className="sp-list-card flex flex-col gap-3"
                    >
                    <div className="flex items-center justify-between gap-2.5">
                      <span className={`px-2.5 py-1 rounded-full text-[11.5px] leading-[16px] font-medium flex items-center gap-1 min-w-0 ${warnaJenis(item.jenis)}`}>
                        <Icon name={ikonJenis(item.jenis)} className="text-[13px] shrink-0" />
                        <span className="truncate">{item.jenis}</span>
                      </span>
                      <BarisStatus status={item.status} />
                    </div>
                    {item.status === 'Menunggu Superadmin' && (
                      <p className="text-[11.5px] leading-[16px] font-medium text-primary bg-[var(--sp-min-ice)] px-3 py-1.5 rounded-xl border border-[var(--sp-min-ice-border)] flex items-center gap-1.5">
                        <Icon name="verified" className="text-[14px] shrink-0" />
                        <span>Disetujui Kepala Sekolah • Menunggu persetujuan Superadmin</span>
                      </p>
                    )}
                    {item.status === 'Menunggu Kepsek' && superSt === 'Disetujui' && (
                      <p className="text-[11.5px] leading-[16px] font-medium text-primary bg-[var(--sp-min-ice)] px-3 py-1.5 rounded-xl border border-[var(--sp-min-ice-border)] flex items-center gap-1.5">
                        <Icon name="verified" className="text-[14px] shrink-0" />
                        <span>Disetujui Superadmin • Menunggu persetujuan Kepala Sekolah</span>
                      </p>
                    )}
                    {(item.status === 'Menunggu' || (item.status === 'Menunggu Kepsek' && superSt !== 'Disetujui')) && (
                      <p className="text-[11.5px] leading-[16px] font-medium text-status-warning-bright bg-status-warning-soft px-3 py-1.5 rounded-xl border border-status-warning-border flex items-center gap-1.5">
                        <Icon name="hourglass_empty" className="text-[14px] text-status-warning-text shrink-0" />
                        <span>Menunggu peninjauan Kepala Sekolah &amp; Superadmin</span>
                      </p>
                    )}
                    {/* Rincian Persetujuan 2 Pihak (Kepala Sekolah & Superadmin) */}
                    <div className="p-2.5 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-[12px] leading-[16px] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <Icon name="school" className="text-[13px]" />
                          <span>Kepala Sekolah:</span>
                        </span>
                        <span className={`font-semibold ${
                          kepsekSt === 'Disetujui' ? 'text-status-success-text' : kepsekSt === 'Ditolak' ? 'text-status-danger-text' : 'text-status-warning-text'
                        }`}>
                          {kepsekSt}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--sp-min-line)]">
                        <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <Icon name="shield_person" className="text-[13px]" />
                          <span>Superadmin:</span>
                        </span>
                        <span className={`font-semibold ${
                          superSt === 'Disetujui' ? 'text-status-success-text' : superSt === 'Ditolak' ? 'text-status-danger-text' : 'text-primary'
                        }`}>
                          {superSt}
                        </span>
                      </div>
                      {(item.approvalKepsek?.catatan || item.approvalSuperadmin?.catatan) && (
                        <div className="pt-1 border-t border-[var(--sp-min-line)] space-y-0.5 text-[11.5px] leading-[16px] text-slate-600 dark:text-slate-300 italic">
                          {item.approvalKepsek?.catatan && (
                            <p>Kepsek: &ldquo;{item.approvalKepsek.catatan}&rdquo;</p>
                          )}
                          {item.approvalSuperadmin?.catatan && (
                            <p>Superadmin: &ldquo;{item.approvalSuperadmin.catatan}&rdquo;</p>
                          )}
                        </div>
                      )}
                    </div>
                    {isLeaveApproved(item.status) && (
                      <div className="text-[11px] font-medium text-status-success-text bg-status-success-soft px-3 py-2 rounded-xl border border-status-success-border">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Icon name="check_circle" className="text-[14px] shrink-0" />
                          <span>Disetujui Penuh (Kepala Sekolah &amp; Superadmin)</span>
                        </div>
                      </div>
                    )}
                    {isLeaveRejected(item.status) && (
                      <div className="text-[11px] font-medium text-status-danger-text bg-status-danger-soft px-3 py-2 rounded-xl border border-status-danger-border space-y-0.5">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Icon name="cancel" className="text-[14px] shrink-0" />
                          <span>
                            Ditolak {item.rejectedStage === 'superadmin' ? 'oleh Superadmin' : 'oleh Kepala Sekolah'}
                          </span>
                        </div>
                        {(item.approvalSuperadmin?.catatan || item.approvalKepsek?.catatan) && (
                          <p className="text-[11.5px] leading-[16px] opacity-90 italic">
                            Alasan: &ldquo;{item.approvalSuperadmin?.catatan || item.approvalKepsek?.catatan}&rdquo;
                          </p>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 flex-wrap">
                      <Icon name="event" className="text-[14px] shrink-0" />
                      <span className="text-[13px] leading-[18px] font-medium text-sp-ink dark:text-slate-200">{item.periode}</span>
                      <span className="text-[12px] leading-[16px]">• {item.durasi}</span>
                      {detail && (
                        <span className="text-[12px] leading-[16px]">• {detail.kelompok}</span>
                      )}
                    </div>
                    {(item.keterangan || item.alasan) && (
                      <p className="text-[12.5px] text-slate-500 dark:text-slate-400 leading-[18px]">{item.keterangan || item.alasan}</p>
                    )}
                    {isFormCutiEligible(item.jenis) && (
                      <button
                        type="button"
                        onClick={() => setViewerDocState({ leave: item, mode: 'form-cuti' })}
                        className="w-full text-left p-2.5 rounded-2xl bg-[var(--sp-min-ice)] hover:opacity-95 border border-[var(--sp-min-ice-border)] flex items-center justify-between gap-2 cursor-pointer transition-all"
                        title="Pratinjau & Unduh Formulir Cuti PDF"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Icon name="picture_as_pdf" className="text-[17px] text-primary shrink-0" />
                          <div className="min-w-0">
                            <span className="font-semibold text-sp-ink dark:text-white text-xs block truncate">
                              Formulir Permohonan Cuti (PDF)
                            </span>
                            <span className="text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400 block truncate">
                              Ketuk untuk pratinjau formulir &amp; unduh PDF
                            </span>
                          </div>
                        </div>
                        <span className="px-3 py-1.5 rounded-full bg-[var(--sp-min-navy)] text-white font-semibold text-[11.5px] flex items-center gap-1.5 shrink-0">
                          <Icon name="visibility" className="text-[14px]" />
                          <span>Pratinjau</span>
                        </span>
                      </button>
                    )}
                    {(item.lampiran || item.lampiranUrl || item.lampiran_url) && (
                      <button
                        type="button"
                        onClick={() => setViewerDocState({ leave: item, mode: 'lampiran' })}
                        className="w-full text-left p-3 rounded-2xl bg-[var(--sp-min-muted)] hover:opacity-95 border border-[var(--sp-min-line)] flex items-center justify-between gap-2 cursor-pointer transition-all"
                        title={`Lihat surat: ${getAttachmentName(item) || 'lampiran'}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon name="attach_file" className="text-[16px] text-sp-ink dark:text-slate-200 shrink-0" />
                          <div className="min-w-0">
                            <span className="font-semibold text-sp-ink dark:text-white text-xs block truncate">
                              {getAttachmentName(item) || (isSakit(item.jenis) ? 'Surat Keterangan Dokter' : 'Surat Pengajuan Izin')}
                            </span>
                            <span className="text-[11.5px] leading-[16px] text-slate-500 dark:text-slate-400 block">
                              {item.lampiranUkuran || item.lampiran_ukuran
                                ? ukuranBerkas(item.lampiranUkuran || item.lampiran_ukuran)
                                : isSakit(item.jenis)
                                ? 'Surat Keterangan Dokter'
                                : 'Surat Bukti Lampiran'}
                            </span>
                          </div>
                        </div>
                        <span className="px-3 py-1.5 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-sp-ink dark:text-white font-label-sm text-[11px] font-semibold flex items-center gap-1 shrink-0">
                          <Icon name="visibility" className="text-[13px]" />
                          <span>{isSakit(item.jenis) ? 'Lihat Surat Dokter' : 'Lihat Surat'}</span>
                        </span>
                      </button>
                    )}
                    {isLeavePending(item.status) && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleBatalkanPengajuan(item)}
                          className="sp-press px-3 py-1.5 rounded-full bg-status-danger-soft text-status-danger-text border border-status-danger-border font-label-sm text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Icon name="delete_outline" className="text-[14px]" />
                          <span>Batalkan Pengajuan</span>
                        </button>
                      </div>
                    )}
                    </motion.li>
                  )
                })}
              </AnimatePresence>
            </ul>
          ) : (
            <EmptyState
              ikon="event_available"
              judul="Belum ada pengajuan izin atau cuti"
              detail="Jika Anda berhalangan hadir, tekan Buat Pengajuan di atas untuk mengirim permohonan ke Kepala Unit."
            />
          )}
        </section>
      </div>

      <DocumentViewerModal
        isOpen={Boolean(viewerDocState.leave)}
        onClose={() => setViewerDocState({ leave: null, mode: 'auto' })}
        leave={viewerDocState.leave}
        mode={viewerDocState.mode}
      />
    </div>
  )
}

export default MobileIzinCutiPage
