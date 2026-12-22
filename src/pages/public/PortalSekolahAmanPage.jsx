import { useEffect, useState } from 'react'
import { todayWibISO } from '../../utils/dateWib.js'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useSimPresOptional } from '../../store/simPresStore.jsx'
import {
  DEFAULT_SAFE_SCHOOL_LOCATIONS,
  SAFE_SCHOOL_CATEGORIES,
  SAFE_SCHOOL_INVOLVEMENT_TYPES,
  SAFE_SCHOOL_REPORTER_ROLES,
  SAFE_SCHOOL_TIME_PERIODS,
} from '../../data/academicStudentSeed.js'
import {
  checkPublicSafeSchoolStatus,
  compressEvidenceImage,
  getPublicSafeSchoolConfig,
  submitPublicSafeSchoolReport,
} from '../../services/safeSchoolService.js'

const WIZARD_STEPS = [
  { num: 1, title: 'Siapa kamu?' },
  { num: 2, title: 'Apa yang terjadi?' },
  { num: 3, title: 'Kapan & dimana?' },
  { num: 4, title: 'Ceritakan kejadiannya' },
  { num: 5, title: 'Periksa & Kirim' },
]

function PortalSekolahAmanPage() {
  const [searchParams] = useSearchParams()
  const unitParam = searchParams.get('unit') || null
  const storeCtx = useSimPresOptional()

  const [mode, setMode] = useState('home') // 'home' | 'lapor' | 'cek' | 'sukses'
  const [config, setConfig] = useState({
    isChannelActive: true,
    unitId: unitParam,
    unitName: 'Yayasan Islam Attin Indonesia',
    welcomeMessage: 'Laporkan kejadian secara aman dan rahasia. Identitas Anda dilindungi oleh sistem Sekolah Aman.',
    locations: [...DEFAULT_SAFE_SCHOOL_LOCATIONS],
  })

  // Wizard State (5 Langkah)
  const [step, setStep] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [compressing, setCompressing] = useState(false)
  const [submittedTicket, setSubmittedTicket] = useState(null)

  const [form, setForm] = useState({
    unitId: unitParam,
    reporterRole: 'Siswa',
    involvementType: 'Terjadi pada saya',
    category: '',
    incidentDate: todayWibISO(),
    location: '',
    incidentTimePeriod: 'Siang',
    locationDetail: '',
    chronology: '',
    involvedParties: [],
    evidenceItems: [],
    isAnonymous: true, // Default AKTIF (Anonim)
    reporterName: '',
    reporterPhone: '',
    reporterRelationDetail: '',
    isUrgent: false,
  })

  // Cek Status State
  const [ticketQuery, setTicketQuery] = useState('')
  const [checkingStatus, setCheckingStatus] = useState(false)
  const [statusResult, setStatusResult] = useState(null)

  useEffect(() => {
    getPublicSafeSchoolConfig(unitParam).then((cfg) => {
      setConfig(cfg)
      setForm((prev) => ({
        ...prev,
        unitId: unitParam || cfg.unitId || null,
        location: prev.location || cfg.locations?.[0] || 'Ruang Kelas',
      }))
    })
  }, [unitParam])

  const addInvolvedParty = () => {
    setForm((prev) => ({
      ...prev,
      involvedParties: [...prev.involvedParties, { nameOrTrait: '', className: '', partyRole: '' }],
    }))
  }

  const updateInvolvedParty = (index, field, value) => {
    setForm((prev) => ({
      ...prev,
      involvedParties: prev.involvedParties.map((p, i) => (i === index ? { ...p, [field]: value } : p)),
    }))
  }

  const removeInvolvedParty = (index) => {
    setForm((prev) => ({
      ...prev,
      involvedParties: prev.involvedParties.filter((_, i) => i !== index),
    }))
  }

  const handleEvidenceUpload = async (e) => {
    const files = Array.from(e.target.files || [])
    if (!files.length) return
    setCompressing(true)
    try {
      const processed = []
      for (const file of files) {
        const compressed = await compressEvidenceImage(file)
        processed.push(compressed)
      }
      setForm((prev) => ({
        ...prev,
        evidenceItems: [...prev.evidenceItems, ...processed],
      }))
      toast.success(`${processed.length} gambar dikompresi & siap dilampirkan.`)
    } catch (err) {
      toast.error(err.message || 'Gagal memproses gambar bukti.')
    } finally {
      setCompressing(false)
      e.target.value = ''
    }
  }

  const removeEvidence = (id) => {
    setForm((prev) => ({
      ...prev,
      evidenceItems: prev.evidenceItems.filter((item) => item.id !== id),
    }))
  }

  const canGoNext = () => {
    if (step === 1) return Boolean(form.reporterRole && form.involvementType)
    if (step === 2) return Boolean(form.category)
    if (step === 3) return Boolean(form.incidentDate && form.location && form.incidentTimePeriod)
    if (step === 4) return String(form.chronology || '').trim().length >= 10
    return true
  }

  const handleNext = () => {
    if (!canGoNext()) {
      if (step === 2) toast.error('Pilih jenis kejadian terlebih dahulu.')
      else if (step === 4) toast.error('Ceritakan kronologi kejadian minimal 10 karakter.')
      else toast.error('Lengkapi isian pada langkah ini.')
      return
    }
    setStep((s) => Math.min(5, s + 1))
  }

  const handleSubmitReport = async () => {
    if (!form.isAnonymous) {
      if (!form.reporterName.trim() || !form.reporterPhone.trim() || !form.reporterRelationDetail.trim()) {
        toast.error('Lengkapi Nama Lengkap, Nomor WhatsApp/HP, dan Kelas/Jabatan/Hubungan.')
        return
      }
    }
    setSubmitting(true)
    try {
      const res = await submitPublicSafeSchoolReport(form)
      if (res.reportRecord && storeCtx?.dispatch) {
        storeCtx.dispatch({ type: 'ADD_SAFE_SCHOOL_REPORT_PUBLIC', payload: res.reportRecord })
      }
      setSubmittedTicket(res)
      setMode('sukses')
      toast.success('Laporan berhasil dikirim ke Tim Sekolah Aman.')
    } catch (err) {
      toast.error(err.message || 'Gagal mengirim laporan.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCopyTicket = async () => {
    if (!submittedTicket?.ticketCode) return
    try {
      await navigator.clipboard.writeText(submittedTicket.ticketCode)
      toast.success('Kode laporan disalin!')
    } catch {
      toast.error('Salin kode laporan secara manual.')
    }
  }

  const handleCheckStatus = async (e) => {
    e.preventDefault()
    if (!ticketQuery.trim()) {
      toast.error('Masukkan Kode Laporan terlebih dahulu.')
      return
    }
    setCheckingStatus(true)
    try {
      const res = await checkPublicSafeSchoolStatus(ticketQuery)
      setStatusResult(res)
      if (!res.found) toast.error('Kode laporan tidak ditemukan.')
    } finally {
      setCheckingStatus(false)
    }
  }

  const resetWizard = () => {
    setStep(1)
    setSubmittedTicket(null)
    setForm({
      unitId: unitParam || config.unitId || null,
      reporterRole: 'Siswa',
      involvementType: 'Terjadi pada saya',
      category: '',
      incidentDate: todayWibISO(),
      location: config.locations?.[0] || 'Ruang Kelas',
      incidentTimePeriod: 'Siang',
      locationDetail: '',
      chronology: '',
      involvedParties: [],
      evidenceItems: [],
      isAnonymous: true,
      reporterName: '',
      reporterPhone: '',
      reporterRelationDetail: '',
      isUrgent: false,
    })
  }

  return (
    <div className="min-h-screen bg-[#f5f7fc] text-slate-800 flex flex-col">
      {/* Header Bersih & Menenangkan */}
      <header className="bg-[#323d8f] text-white shadow-sm">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMode('home')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px] text-white">shield_with_heart</span>
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight">Portal Sekolah Aman</h1>
              <p className="text-[11px] text-white/80">{config.unitName}</p>
            </div>
          </button>

          {mode !== 'home' && (
            <button
              type="button"
              onClick={() => setMode('home')}
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold cursor-pointer"
            >
              Beranda
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 flex flex-col gap-5">
        {!config.isChannelActive && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[20px]">info</span>
            <span>Kanal pembuatan laporan baru sedang dinonaktifkan sementara oleh pengelola. Anda tetap dapat mengecek status laporan yang sudah ada.</span>
          </div>
        )}

        {/* BERANDA PORTAL PUBLIK */}
        {mode === 'home' && (
          <div className="flex flex-col gap-5 animate-sp-rise">
            <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col gap-3">
              <span className="inline-flex self-start items-center gap-1.5 px-3 py-1 rounded-full bg-[#323d8f]/10 text-[#323d8f] text-[11px] font-bold">
                <span className="material-symbols-outlined text-[14px]">lock</span>
                Rahasia & Tanpa Perlu Login
              </span>
              <h2 className="text-xl font-bold text-slate-900 leading-snug">
                Kamu tidak sendirian. Ceritakan dengan aman.
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {config.welcomeMessage}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                disabled={!config.isChannelActive}
                onClick={() => { resetWizard(); setMode('lapor') }}
                className="p-5 rounded-3xl bg-[#323d8f] hover:bg-[#273075] disabled:opacity-50 text-white text-left shadow-md flex flex-col gap-3 transition-all active:scale-[0.99] cursor-pointer"
              >
                <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[24px]">edit_document</span>
                </div>
                <div>
                  <h3 className="text-base font-bold">Buat Laporan</h3>
                  <p className="text-xs text-white/80 mt-1 leading-relaxed">
                    Laporkan perundungan atau kekerasan dalam 5 langkah mudah. Default anonim.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => { setStatusResult(null); setMode('cek') }}
                className="p-5 rounded-3xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 text-left shadow-sm flex flex-col gap-3 transition-all active:scale-[0.99] cursor-pointer"
              >
                <div className="w-11 h-11 rounded-2xl bg-[#323d8f]/10 text-[#323d8f] flex items-center justify-center">
                  <span className="material-symbols-outlined text-[24px]">manage_search</span>
                </div>
                <div>
                  <h3 className="text-base font-bold">Cek Status Laporan</h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Masukkan Kode Tiket (contoh: SA-2026-XXXX) untuk memantau tindak lanjut sekolah.
                  </p>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* WIZARD 5 LANGKAH: BUAT LAPORAN */}
        {mode === 'lapor' && (
          <div className="flex flex-col gap-4 animate-sp-rise">
            {/* Progress Indicator */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-xs mb-2.5">
                <span className="font-bold text-[#323d8f]">
                  Langkah {step} dari 5: {WIZARD_STEPS[step - 1].title}
                </span>
                <span className="text-slate-500 font-semibold">{Math.round((step / 5) * 100)}%</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {WIZARD_STEPS.map((s) => (
                  <div
                    key={s.num}
                    className={`h-2 rounded-full transition-all ${
                      s.num <= step ? 'bg-[#323d8f]' : 'bg-slate-200'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Step Body */}
            <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-sm flex flex-col gap-5">
              {/* LANGKAH 1 */}
              {step === 1 && (
                <>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">1. Siapa kamu?</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Pilih peran Anda di lingkungan sekolah</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
                      {SAFE_SCHOOL_REPORTER_ROLES.map((r) => {
                        const active = form.reporterRole === r.value
                        return (
                          <button
                            key={r.value}
                            type="button"
                            onClick={() => setForm({ ...form, reporterRole: r.value })}
                            className={`p-3.5 rounded-2xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                              active
                                ? 'border-[#323d8f] bg-[#323d8f]/5 ring-1 ring-[#323d8f]'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <span className={`material-symbols-outlined text-[20px] mt-0.5 ${active ? 'text-[#323d8f]' : 'text-slate-400'}`}>
                              {r.icon}
                            </span>
                            <div>
                              <div className="text-xs font-bold text-slate-900">{r.label}</div>
                              <div className="text-[11px] text-slate-500">{r.desc}</div>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold text-slate-800 mb-2">Keterlibatan dalam kejadian</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {SAFE_SCHOOL_INVOLVEMENT_TYPES.map((inv) => {
                        const active = form.involvementType === inv.value
                        return (
                          <button
                            key={inv.value}
                            type="button"
                            onClick={() => setForm({ ...form, involvementType: inv.value })}
                            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                              active
                                ? 'border-[#323d8f] bg-[#323d8f]/5 ring-1 ring-[#323d8f]'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="text-xs font-bold text-slate-900">{inv.label}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{inv.desc}</div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* LANGKAH 2 */}
              {step === 2 && (
                <div>
                  <h2 className="text-base font-bold text-slate-900">2. Apa yang terjadi?</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Pilih satu kategori kejadian yang paling sesuai (wajib)</p>
                  <div className="flex flex-col gap-2.5 mt-3">
                    {SAFE_SCHOOL_CATEGORIES.map((cat) => {
                      const active = form.category === cat
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setForm({ ...form, category: cat })}
                          className={`p-3.5 rounded-2xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                            active
                              ? 'border-[#323d8f] bg-[#323d8f]/5 ring-1 ring-[#323d8f]'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <span className="text-xs font-bold text-slate-900">{cat}</span>
                          <span className={`w-5 h-5 rounded-full border flex items-center justify-center ${active ? 'bg-[#323d8f] border-[#323d8f] text-white' : 'border-slate-300'}`}>
                            {active && <span className="material-symbols-outlined text-[14px]">check</span>}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* LANGKAH 3 */}
              {step === 3 && (
                <div className="flex flex-col gap-4 text-xs">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">3. Kapan dan dimana?</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Informasi waktu dan lokasi membantu sekolah menindaklanjuti lebih cepat</p>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">Tanggal Kejadian *</label>
                    <input
                      type="date"
                      value={form.incidentDate}
                      onChange={(e) => setForm({ ...form, incidentDate: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white outline-none focus:border-[#323d8f]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1.5">Lokasi Kejadian *</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {(config.locations || DEFAULT_SAFE_SCHOOL_LOCATIONS).map((loc) => {
                        const active = form.location === loc
                        return (
                          <button
                            key={loc}
                            type="button"
                            onClick={() => setForm({ ...form, location: loc })}
                            className={`p-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                              active
                                ? 'border-[#323d8f] bg-[#323d8f] text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {loc}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1.5">Waktu Kejadian *</label>
                    <div className="flex flex-wrap gap-2">
                      {SAFE_SCHOOL_TIME_PERIODS.map((tp) => {
                        const active = form.incidentTimePeriod === tp
                        return (
                          <button
                            key={tp}
                            type="button"
                            onClick={() => setForm({ ...form, incidentTimePeriod: tp })}
                            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                              active
                                ? 'border-[#323d8f] bg-[#323d8f]/10 text-[#323d8f]'
                                : 'border-slate-200 text-slate-700'
                            }`}
                          >
                            {tp}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">Detail Lokasi (Opsional)</label>
                    <input
                      type="text"
                      value={form.locationDetail}
                      onChange={(e) => setForm({ ...form, locationDetail: e.target.value })}
                      placeholder="Misal: Lantai 2, Kelas A"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white outline-none focus:border-[#323d8f]"
                    />
                  </div>
                </div>
              )}

              {/* LANGKAH 4 */}
              {step === 4 && (
                <div className="flex flex-col gap-4 text-xs">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">4. Ceritakan kejadiannya</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Jelaskan kejadian secara rinci namun tenang</p>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">Kronologi Kejadian *</label>
                    <textarea
                      rows={5}
                      value={form.chronology}
                      onChange={(e) => setForm({ ...form, chronology: e.target.value })}
                      placeholder="Ceritakan apa yang terjadi, bagaimana urutannya, dan dampaknya..."
                      className="w-full p-3 rounded-2xl border border-slate-300 bg-white outline-none focus:border-[#323d8f]"
                    />
                    <span className="text-[11px] text-slate-400">Minimal 10 karakter</span>
                  </div>

                  {/* Pihak yang terlibat */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">Pihak yang Terlibat (Opsional)</span>
                      <button
                        type="button"
                        onClick={addInvolvedParty}
                        className="px-3 py-1 rounded-lg bg-[#323d8f] text-white font-semibold text-[11px] cursor-pointer"
                      >
                        + Tambah Pihak
                      </button>
                    </div>
                    {form.involvedParties.length === 0 ? (
                      <p className="text-[11px] text-slate-500">Klik "+ Tambah Pihak" jika ingin menyebut nama, ciri, kelas, atau peran pihak terkait.</p>
                    ) : (
                      form.involvedParties.map((p, idx) => (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-xl bg-white border border-slate-200">
                          <input
                            type="text"
                            value={p.nameOrTrait}
                            onChange={(e) => updateInvolvedParty(idx, 'nameOrTrait', e.target.value)}
                            placeholder="Nama atau ciri-ciri"
                            className="h-8 px-2.5 rounded-lg border border-slate-300"
                          />
                          <input
                            type="text"
                            value={p.className}
                            onChange={(e) => updateInvolvedParty(idx, 'className', e.target.value)}
                            placeholder="Kelas / Unit"
                            className="h-8 px-2.5 rounded-lg border border-slate-300"
                          />
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={p.partyRole}
                              onChange={(e) => updateInvolvedParty(idx, 'partyRole', e.target.value)}
                              placeholder="Peran (Pelaku/Saksi)"
                              className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 min-w-0"
                            />
                            <button
                              type="button"
                              onClick={() => removeInvolvedParty(idx)}
                              className="h-8 px-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[16px]">delete</span>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Bukti Foto */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-800 block">Bukti Foto / Tangkapan Layar (Opsional)</span>
                        <span className="text-[11px] text-slate-500">JPG, PNG, atau WebP • Otomatis dikompresi sebelum diunggah</span>
                      </div>
                      <label className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 font-semibold text-[#323d8f] cursor-pointer hover:bg-slate-100">
                        {compressing ? 'Mengompresi...' : 'Pilih Foto'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          multiple
                          onChange={handleEvidenceUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                    {form.evidenceItems.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {form.evidenceItems.map((ev) => (
                          <div key={ev.id} className="relative rounded-xl border border-slate-200 bg-white p-1.5">
                            <img src={ev.dataUrl} alt={ev.fileName} className="w-full h-24 object-cover rounded-lg" />
                            <button
                              type="button"
                              onClick={() => removeEvidence(ev.id)}
                              className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[14px]">close</span>
                            </button>
                            <div className="text-[10px] text-slate-500 truncate mt-1">
                              {Math.round(ev.compressedSize / 1024)} KB
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* LANGKAH 5 */}
              {step === 5 && (
                <div className="flex flex-col gap-4 text-xs">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">5. Periksa dan Kirim</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Tinjau ringkasan laporan Anda sebelum dikirim</p>
                  </div>

                  {/* Ringkasan 1-4 dengan tombol Ubah */}
                  <div className="flex flex-col gap-2.5">
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase">Langkah 1 • Pelapor</span>
                        <div className="font-bold text-slate-900 mt-0.5">{form.reporterRole} ({form.involvementType})</div>
                      </div>
                      <button type="button" onClick={() => setStep(1)} className="text-[#323d8f] font-bold hover:underline cursor-pointer">Ubah</button>
                    </div>

                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase">Langkah 2 • Jenis Kejadian</span>
                        <div className="font-bold text-slate-900 mt-0.5">{form.category}</div>
                      </div>
                      <button type="button" onClick={() => setStep(2)} className="text-[#323d8f] font-bold hover:underline cursor-pointer">Ubah</button>
                    </div>

                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase">Langkah 3 • Waktu & Lokasi</span>
                        <div className="font-bold text-slate-900 mt-0.5">
                          {form.incidentDate} ({form.incidentTimePeriod}) • {form.location}
                        </div>
                        {form.locationDetail && <div className="text-slate-600">{form.locationDetail}</div>}
                      </div>
                      <button type="button" onClick={() => setStep(3)} className="text-[#323d8f] font-bold hover:underline cursor-pointer">Ubah</button>
                    </div>

                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10.5px] font-bold text-slate-500 uppercase">Langkah 4 • Kronologi & Lampiran</span>
                        <p className="text-slate-800 mt-0.5 whitespace-pre-wrap">{form.chronology}</p>
                        <div className="text-[11px] text-slate-500 mt-1">
                          {form.involvedParties.length} pihak terlibat • {form.evidenceItems.length} lampiran foto
                        </div>
                      </div>
                      <button type="button" onClick={() => setStep(4)} className="text-[#323d8f] font-bold hover:underline shrink-0 cursor-pointer">Ubah</button>
                    </div>
                  </div>

                  {/* Toggle Anonim (Default AKTIF) */}
                  <div className="p-4 rounded-2xl border-2 border-[#323d8f]/20 bg-[#323d8f]/[0.03] flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-slate-900 text-xs">Kirim secara Anonim</div>
                        <p className="text-[11px] text-slate-600">
                          {form.isAnonymous
                            ? 'Identitas Anda TIDAK akan dicatat atau ditampilkan kepada siapa pun.'
                            : 'Identitas Anda hanya terlihat oleh Kepala Sekolah & Superadmin.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={form.isAnonymous}
                        onClick={() => setForm({ ...form, isAnonymous: !form.isAnonymous })}
                        className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 cursor-pointer ${
                          form.isAnonymous ? 'bg-[#323d8f]' : 'bg-slate-300'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            form.isAnonymous ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {!form.isAnonymous && (
                      <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-slate-200">
                        <input
                          type="text"
                          required
                          value={form.reporterName}
                          onChange={(e) => setForm({ ...form, reporterName: e.target.value })}
                          placeholder="Nama Lengkap Pelapor *"
                          className="h-9 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                        <input
                          type="tel"
                          required
                          value={form.reporterPhone}
                          onChange={(e) => setForm({ ...form, reporterPhone: e.target.value })}
                          placeholder="Nomor WhatsApp / HP Aktif *"
                          className="h-9 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                        <input
                          type="text"
                          required
                          value={form.reporterRelationDetail}
                          onChange={(e) => setForm({ ...form, reporterRelationDetail: e.target.value })}
                          placeholder="Kelas / Jabatan / Hubungan dengan Siswa *"
                          className="h-9 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                    )}
                  </div>

                  {/* Checkbox Mendesak */}
                  <label className="p-3.5 rounded-2xl border border-red-200 bg-red-50/60 flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isUrgent}
                      onChange={(e) => setForm({ ...form, isUrgent: e.target.checked })}
                      className="mt-0.5 rounded border-red-400 text-red-600 focus:ring-red-500"
                    />
                    <div>
                      <span className="font-bold text-red-700 block">Ini mendesak</span>
                      <span className="text-[11px] text-red-600/90">
                        Centang jika situasi berbahaya, darurat, atau membutuhkan penanganan segera oleh pimpinan sekolah.
                      </span>
                    </div>
                  </label>
                </div>
              )}

              {/* Navigation Footer */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => (step === 1 ? setMode('home') : setStep((s) => s - 1))}
                  className="h-10 px-4 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs cursor-pointer"
                >
                  {step === 1 ? 'Batal' : 'Sebelumnya'}
                </button>

                {step < 5 ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="h-10 px-5 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-bold text-xs cursor-pointer"
                  >
                    Lanjutkan
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitReport}
                    className="h-10 px-6 rounded-xl bg-[#323d8f] hover:bg-[#273075] disabled:opacity-60 text-white font-bold text-xs cursor-pointer"
                  >
                    {submitting ? 'Mengirim...' : 'Kirim Laporan'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* KONFIRMASI SETELAH TERKIRIM */}
        {mode === 'sukses' && submittedTicket && (
          <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm text-center flex flex-col items-center gap-4 animate-sp-rise">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <span className="material-symbols-outlined text-[32px]">check_circle</span>
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Laporan Berhasil Dikirim</h2>
              <p className="text-xs text-slate-600 mt-1">
                Laporan Anda telah masuk dengan status <strong>Masuk</strong> dan langsung diteruskan ke Kepala Sekolah & Superadmin.
              </p>
            </div>

            <div className="w-full max-w-sm p-4 rounded-2xl bg-[#323d8f]/5 border-2 border-dashed border-[#323d8f]/40 flex flex-col items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Kode Tiket / Kode Laporan Anda</span>
              <span className="text-2xl font-mono font-extrabold text-[#323d8f] tracking-wider">
                {submittedTicket.ticketCode}
              </span>
              <button
                type="button"
                onClick={handleCopyTicket}
                className="h-8 px-4 rounded-xl bg-[#323d8f] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">content_copy</span>
                <span>Salin Kode Laporan</span>
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs text-left leading-relaxed">
              <strong>Penting:</strong> Simpan atau catat Kode Laporan di atas. Anda membutuhkan kode tersebut di menu <strong>Cek Status</strong> untuk melihat perkembangan penanganan dari sekolah.
            </div>

            <div className="flex flex-wrap gap-2 justify-center pt-2">
              <button
                type="button"
                onClick={() => { setTicketQuery(submittedTicket.ticketCode); setMode('cek') }}
                className="h-10 px-4 rounded-xl bg-[#323d8f] text-white text-xs font-semibold cursor-pointer"
              >
                Cek Status Sekarang
              </button>
              <button
                type="button"
                onClick={() => setMode('home')}
                className="h-10 px-4 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Kembali ke Beranda
              </button>
            </div>
          </div>
        )}

        {/* CEK STATUS LAPORAN */}
        {mode === 'cek' && (
          <div className="flex flex-col gap-4 animate-sp-rise">
            <form onSubmit={handleCheckStatus} className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm flex flex-col gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Cek Status Laporan</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Masukkan Kode Laporan unik yang Anda peroleh saat mengirim laporan
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={ticketQuery}
                  onChange={(e) => setTicketQuery(e.target.value.toUpperCase())}
                  placeholder="Contoh: SA-2026-8421"
                  className="flex-1 h-10 px-3.5 rounded-xl border border-slate-300 font-mono text-sm uppercase outline-none focus:border-[#323d8f]"
                />
                <button
                  type="submit"
                  disabled={checkingStatus}
                  className="h-10 px-5 rounded-xl bg-[#323d8f] hover:bg-[#273075] text-white font-bold text-xs cursor-pointer"
                >
                  {checkingStatus ? 'Mencari...' : 'Periksa Status'}
                </button>
              </div>
            </form>

            {statusResult && !statusResult.found && (
              <div className="bg-white rounded-2xl p-6 border border-slate-200 text-center text-xs text-slate-600">
                Kode laporan tidak ditemukan. Pastikan penulisan kode sudah benar (contoh: <span className="font-mono font-bold">SA-2026-XXXX</span>).
              </div>
            )}

            {statusResult && statusResult.found && (
              <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col gap-4 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-slate-200">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Kode Laporan</span>
                    <span className="text-base font-mono font-extrabold text-[#323d8f]">{statusResult.ticketCode}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {statusResult.isUrgent && (
                      <span className="px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-bold">Mendesak</span>
                    )}
                    <span className="px-3 py-1 rounded-full bg-[#323d8f]/10 text-[#323d8f] font-bold text-xs">
                      Status: {statusResult.status}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200">
                  <div>
                    <span className="text-slate-500 block text-[10.5px]">Kategori</span>
                    <strong className="text-slate-900">{statusResult.category}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10.5px]">Lokasi</span>
                    <strong className="text-slate-900">{statusResult.location}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10.5px]">Tanggal Kejadian</span>
                    <strong className="text-slate-900">{statusResult.incidentDate}</strong>
                  </div>
                </div>

                {statusResult.publicNotes && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                    <span className="text-[10.5px] font-bold uppercase block mb-1">Catatan Tindak Lanjut Terbaru</span>
                    <p className="leading-relaxed">{statusResult.publicNotes}</p>
                  </div>
                )}

                <div>
                  <span className="text-[11px] font-bold text-slate-700 uppercase block mb-2.5">Riwayat Pembaruan Status</span>
                  <div className="flex flex-col gap-3 border-l-2 border-[#323d8f]/25 pl-4 ml-1">
                    {(statusResult.timeline || []).map((t, idx) => (
                      <div key={idx} className="relative">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#323d8f] absolute -left-[21px] top-1" />
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900">{t.status}</span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {t.createdAt ? new Date(t.createdAt).toLocaleString('id-ID') : '-'}
                          </span>
                        </div>
                        {t.publicNote && <p className="text-slate-600 mt-0.5">{t.publicNote}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="py-4 text-center text-[11px] text-slate-500">
        Sistem Pelaporan Sekolah Aman • Attin Smartschool System {config.unitName}
      </footer>
    </div>
  )
}

export default PortalSekolahAmanPage
