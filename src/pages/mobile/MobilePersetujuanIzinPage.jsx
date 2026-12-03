import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon.jsx'
import DocumentViewerModal from '../../components/DocumentViewerModal.jsx'
import { formatDocumentSize, hasAttachment, getAttachmentName } from '../../services/leaveAttachmentService.js'
import {
  isLeavePending,
  isLeaveApproved,
  isLeaveRejected,
  ikonJenis,
  warnaJenis,
  warnaAvatarJenis,
  isFormCutiEligible,
} from '../../data/jenisIzinCuti.js'
import { downloadFormCutiPDF } from '../../utils/generateFormCutiPDF.js'
import {
  useSimPresOptional, selectLeavesEnriched, selectSelfStaff,
  addActivityLog, hasPermission, selectCurrentUserRole, ROLE_SUPERADMIN,
} from '../../store/simPresStore.jsx'
import { EmptyState, LoadingState } from '../../components/mobile/Feedback.jsx'

const adaLampiran = (leave) => hasAttachment(leave)
const namaLampiran = (leave) => getAttachmentName(leave) || 'Surat Pengajuan Izin / Cuti'

function BarisStatus({ status }) {
  const isApproved = isLeaveApproved(status)
  const isRejected = isLeaveRejected(status)
  const warna = isApproved
    ? 'bg-status-success-soft text-status-success-text'
    : isRejected
    ? 'bg-status-danger-soft text-status-danger-text'
    : 'bg-status-warning-soft text-status-warning-text'
  const label = status === 'Menunggu Superadmin' ? 'Menunggu Superadmin (2/2)' : status === 'Menunggu Kepsek' ? 'Menunggu Kepsek (1/2)' : status
  return <span className={`px-2.5 py-1 rounded-full font-label-sm text-[11px] font-semibold ${warna}`}>{label}</span>
}

function MobilePersetujuanIzinPage() {
  const ctx = useSimPresOptional()
  const state = ctx?.state ?? null
  const dispatch = ctx?.dispatch ?? null
  const [pesan, setPesan] = useState('')
  const [selectedDocument, setSelectedDocument] = useState(null)
  const [activeTab, setActiveTab] = useState('semua')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedUnit, setSelectedUnit] = useState('all')

  const selfStaff = state ? selectSelfStaff(state) : null
  const userUnitId = selfStaff?.unitId || state?.currentUser?.unitId
  const currentRole = state ? selectCurrentUserRole(state) : ''
  const isSuperadmin = currentRole === ROLE_SUPERADMIN

  const canApprove = state ? (isSuperadmin || hasPermission(state, currentRole, 'pengajuanIzinCuti', 'edit')) : false

  const handleDownloadFormCuti = async (leaveItem) => {
    if (!leaveItem) return
    try {
      const staff = state?.staff?.find((s) => s.id === leaveItem.staffId) || {
        id: leaveItem.staffId,
        name: leaveItem.name || leaveItem.staffName || 'Pegawai',
        role: leaveItem.role || leaveItem.jabatan || 'Guru',
        unitId: leaveItem.unitId,
        kontak: leaveItem.telpCuti,
        alamat: leaveItem.alamatCuti,
      }
      const unit = state?.units?.find((u) => u.id === (staff.unitId || leaveItem.unitId))
      await downloadFormCutiPDF({
        leave: leaveItem,
        staff,
        unit,
        settings: state?.settings || {},
        allStaff: state?.staff || [],
      })
    } catch (err) {
      console.error('Gagal unduh form cuti:', err)
      alert('Gagal mengunduh dokumen formulir cuti: ' + (err?.message || err))
    }
  }

  const baseList = useMemo(() => {
    if (!state) return []
    let list = selectLeavesEnriched(state)
    if (!isSuperadmin) {
      if (userUnitId) {
        list = list.filter((l) => l.unitId === userUnitId)
      }
    } else if (selectedUnit !== 'all') {
      list = list.filter((l) => l.unitId === selectedUnit)
    }
    return list
  }, [state, isSuperadmin, userUnitId, selectedUnit])

  const counts = useMemo(() => {
    const total = baseList.length
    const pending = baseList.filter((l) => {
      if (isSuperadmin) return isLeavePending(l.status)
      return isLeavePending(l.status) && l.approvalKepsek?.status !== 'Disetujui' && l.status !== 'Menunggu Superadmin'
    }).length
    const approved = baseList.filter((l) => {
      if (isSuperadmin) return isLeaveApproved(l.status)
      return l.approvalKepsek?.status === 'Disetujui' || isLeaveApproved(l.status)
    }).length
    const rejected = baseList.filter((l) => isLeaveRejected(l.status)).length
    return { total, pending, approved, rejected }
  }, [baseList, isSuperadmin])

  const daftar = useMemo(() => {
    let list = baseList
    if (activeTab === 'menunggu') {
      list = list.filter((l) => {
        if (isSuperadmin) return isLeavePending(l.status)
        return isLeavePending(l.status) && l.approvalKepsek?.status !== 'Disetujui' && l.status !== 'Menunggu Superadmin'
      })
    } else if (activeTab === 'disetujui') {
      list = list.filter((l) => {
        if (isSuperadmin) return isLeaveApproved(l.status)
        return l.approvalKepsek?.status === 'Disetujui' || isLeaveApproved(l.status)
      })
    } else if (activeTab === 'ditolak') {
      list = list.filter((l) => isLeaveRejected(l.status))
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter((l) =>
        l.name?.toLowerCase().includes(q) ||
        l.niy?.toLowerCase().includes(q) ||
        l.jenis?.toLowerCase().includes(q) ||
        l.alasan?.toLowerCase().includes(q) ||
        l.keterangan?.toLowerCase().includes(q) ||
        l.unitName?.toLowerCase().includes(q)
      )
    }
    return list
  }, [baseList, activeTab, searchQuery, isSuperadmin])

  if (!state) {
    return (
      <div className="sp-page sp-page-container py-6">
        <LoadingState judul="Loading Persetujuan" detail="Mengambil data pengajuan…" />
      </div>
    )
  }

  const handleApprove = (id) => {
    const leave = state.leaves.find((l) => l.id === id)
    const staff = leave ? state.staff.find((s) => s.id === leave.staffId) : null
    const approverName = state.currentUser?.name || selfStaff?.name || (isSuperadmin ? 'Superadmin' : 'Kepala Sekolah')

    if (!isSuperadmin) {
      dispatch({
        type: 'UPDATE_LEAVE_STATUS',
        id,
        status: 'Menunggu Superadmin',
        tahapApproval: 2,
        approvalKepsek: {
          status: 'Disetujui',
          approverName,
          approverRole: 'Kepala Sekolah',
          tanggal: new Date().toISOString(),
          catatan: 'Disetujui oleh Kepala Sekolah',
        },
      })
      if (leave && staff) {
        addActivityLog(dispatch, state, 'Persetujuan Tahap 1', `Cuti/Izin • ${staff.name}`, `Kepala Sekolah (${approverName}) menyetujui pengajuan ${leave.jenis} (${leave.durasi}) untuk ${staff.name}. Menunggu persetujuan Superadmin.`, approverName, currentRole, staff.unitId)
      }
      setPesan('Pengajuan disetujui Kepala Sekolah. Menunggu persetujuan akhir dari Superadmin.')
    } else {
      dispatch({
        type: 'UPDATE_LEAVE_STATUS',
        id,
        status: 'Disetujui',
        tahapApproval: 3,
        approvalSuperadmin: {
          status: 'Disetujui',
          approverName,
          approverRole: 'Superadmin',
          tanggal: new Date().toISOString(),
          catatan: 'Disetujui penuh oleh Superadmin',
        },
      })
      if (leave && staff) {
        addActivityLog(dispatch, state, 'Persetujuan Final', `Cuti/Izin • ${staff.name}`, `Superadmin (${approverName}) menyetujui pengajuan ${leave.jenis} (${leave.durasi}) untuk ${staff.name}. Status pengajuan: Disetujui Penuh.`, approverName, currentRole, staff.unitId)
      }
      setPesan('Pengajuan disetujui penuh oleh Superadmin.')
    }
    setTimeout(() => setPesan(''), 4000)
  }

  const handleReject = (id) => {
    const leave = state.leaves.find((l) => l.id === id)
    const staff = leave ? state.staff.find((s) => s.id === leave.staffId) : null
    const approverName = state.currentUser?.name || selfStaff?.name || (isSuperadmin ? 'Superadmin' : 'Kepala Sekolah')

    dispatch({
      type: 'UPDATE_LEAVE_STATUS',
      id,
      status: 'Ditolak',
      tahapApproval: 3,
      rejectedStage: isSuperadmin ? 'superadmin' : 'kepsek',
      ...(isSuperadmin
        ? {
            approvalSuperadmin: {
              status: 'Ditolak',
              approverName,
              approverRole: 'Superadmin',
              tanggal: new Date().toISOString(),
              catatan: 'Ditolak oleh Superadmin',
            },
          }
        : {
            approvalKepsek: {
              status: 'Ditolak',
              approverName,
              approverRole: 'Kepala Sekolah',
              tanggal: new Date().toISOString(),
              catatan: 'Ditolak oleh Kepala Sekolah',
            },
          }),
    })
    if (leave && staff) {
      addActivityLog(dispatch, state, 'Penolakan', `Cuti/Izin • ${staff.name}`, `${isSuperadmin ? 'Superadmin' : 'Kepala Sekolah'} (${approverName}) menolak pengajuan ${leave.jenis} (${leave.durasi}) untuk ${staff.name}`, approverName, currentRole, staff.unitId)
    }
    setPesan('Pengajuan ditolak.')
    setTimeout(() => setPesan(''), 3000)
  }

  const tabs = [
    { id: 'semua', label: 'Semua', count: counts.total },
    { id: 'menunggu', label: 'Menunggu', count: counts.pending },
    { id: 'disetujui', label: 'Disetujui', count: counts.approved },
    { id: 'ditolak', label: 'Ditolak', count: counts.rejected },
  ]

  return (
    <div className="sp-page pb-8">
      {/* Header & Pencarian Bergaya Layar 2 Referensi */}
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3 mb-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <h1 className="font-headline-md text-[19px] text-sp-ink dark:text-white font-bold tracking-tight truncate">
              Persetujuan Izin &amp; Cuti
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
              {counts.total} pengajuan • {counts.pending} menunggu ({isSuperadmin ? 'Superadmin' : 'Kepala Sekolah'})
            </span>
          </div>
        </div>

        {isSuperadmin && (
          <div className="mb-2.5">
            <select
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              className="w-full h-11 px-4 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-xs font-semibold text-sp-ink dark:text-white outline-none"
            >
              <option value="all">Semua Unit ({state.units.length} Unit Sekolah)</option>
              {state.units.map((u) => (
                <option key={u.id} value={u.id}>{u.nama}</option>
              ))}
            </select>
          </div>
        )}

        {/* Search Pill */}
        <div className="relative">
          <Icon name="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-[17px]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama pegawai, NIY, jenis izin..."
            className="w-full h-11 pl-11 pr-9 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white placeholder:text-slate-400 outline-none focus:border-[var(--sp-min-navy)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="w-7 h-7 rounded-full flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-sp-ink"
              aria-label="Hapus pencarian"
            >
              <Icon name="close" className="text-[14px]" />
            </button>
          )}
        </div>

        {/* Tab Status Filter Pill */}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1 sp-x-scroll">
          {tabs.map((tab) => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all ${
                  active
                    ? 'bg-[var(--sp-min-navy)] text-white'
                    : 'bg-white dark:bg-card text-slate-600 dark:text-slate-300 border border-[var(--sp-min-line)]'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                  active ? 'bg-white/15 text-white' : 'bg-[var(--sp-min-muted)] text-slate-500'
                }`}>
                  {tab.count}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-3 pb-2">
        {pesan && (
          <p className="rounded-2xl bg-status-success-soft text-status-success-bright border border-status-success-border px-3.5 py-3 font-body-sm text-[12px]">
            {pesan}
          </p>
        )}

        {daftar.length ? (
          <ul className="flex flex-col gap-3">
            {daftar.map((item) => {
              const pending = isLeavePending(item.status)
              const approved = isLeaveApproved(item.status)
              const rejected = isLeaveRejected(item.status)
              const isKepsekApproved = item.approvalKepsek?.status === 'Disetujui' || item.status === 'Menunggu Superadmin'
              const canAct = isSuperadmin ? pending : (pending && !isKepsekApproved)
              const initials = item.name ? item.name.split(/[\s,]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() : '?'

              return (
                <li key={item.id} className="sp-list-card flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${warnaAvatarJenis(item.jenis)}`}>
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <span className="font-body-sm text-[13.5px] text-sp-ink dark:text-white font-semibold truncate block">{item.name}</span>
                        <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 block">{item.niy} • {item.unitName}</span>
                      </div>
                    </div>
                    <BarisStatus status={item.status} />
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2.5 py-1 rounded-full font-label-sm text-[11px] flex items-center gap-1.5 ${warnaJenis(item.jenis)}`}>
                      <Icon name={ikonJenis(item.jenis)} className="text-[13px] shrink-0" />
                      <span className="font-semibold">{item.jenis}</span>
                    </span>
                    <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400 text-xs">
                      <Icon name="calendar_month" className="text-[14px] shrink-0" />
                      <span className="font-medium text-sp-ink dark:text-slate-200">{item.periode}</span>
                      <span>•</span>
                      <span className="font-semibold text-[var(--sp-min-navy)] dark:text-blue-300">{item.durasi}</span>
                    </div>
                  </div>

                  {(item.keterangan || item.alasan) && (
                    <div className="p-3 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.keterangan || item.alasan}
                    </div>
                  )}

                  {isFormCutiEligible(item.jenis) && (
                    <div className="p-3 rounded-2xl bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-white dark:bg-card flex items-center justify-center text-[var(--sp-min-navy)] dark:text-blue-200 shrink-0">
                          <Icon name="picture_as_pdf" className="text-[17px]" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-sp-ink dark:text-white text-xs block truncate">
                            Formulir Cuti Resmi (PDF)
                          </span>
                          <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block truncate">
                            Format resmi Yayasan At-Tin Indonesia
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadFormCuti(item)}
                        className="px-3 py-1.5 rounded-full bg-[var(--sp-min-navy)] text-white font-label-sm text-[11px] font-semibold flex items-center gap-1.5 active:scale-95 transition-all shrink-0 cursor-pointer"
                        title="Unduh Formulir Permohonan Cuti PDF"
                      >
                        <Icon name="download" className="text-[14px]" />
                        <span>Unduh PDF</span>
                      </button>
                    </div>
                  )}

                  <div className="p-3 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] flex items-center justify-center text-sp-ink dark:text-slate-200 shrink-0">
                        <Icon name="description" className="text-[16px]" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-semibold text-sp-ink dark:text-white text-xs block truncate">
                          {namaLampiran(item)}
                        </span>
                        <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block">
                          {item.lampiranUkuran || item.lampiran_ukuran
                            ? formatDocumentSize(item.lampiranUkuran || item.lampiran_ukuran)
                            : adaLampiran(item)
                              ? 'Berkas bukti diunggah pemohon'
                              : 'Pemohon tidak melampirkan berkas'}
                        </span>
                      </div>
                    </div>
                    {adaLampiran(item) ? (
                      <button
                        type="button"
                        onClick={() => setSelectedDocument(item)}
                        className="px-3 py-1.5 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-sp-ink dark:text-white font-label-sm text-[11px] font-semibold flex items-center gap-1.5 active:scale-95 transition-all shrink-0 cursor-pointer"
                        title={`Lihat bukti surat: ${namaLampiran(item)}`}
                      >
                        <Icon name="visibility" className="text-[13px]" />
                        <span>Lihat Bukti</span>
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-slate-500 font-label-sm text-[10.5px] font-medium shrink-0">
                        Tanpa lampiran
                      </span>
                    )}
                  </div>

                  <div className="p-3 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-xs flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400 text-[11px] flex items-center gap-1">
                        <Icon name="school" className="text-[13px]" />
                        Tahap 1 (Kepala Sekolah):
                      </span>
                      <span className={`font-semibold text-[11px] ${
                        item.approvalKepsek?.status === 'Disetujui' ? 'text-status-success-text' : item.approvalKepsek?.status === 'Ditolak' ? 'text-status-danger-text' : 'text-status-warning-text'
                      }`}>
                        {item.approvalKepsek?.status || (item.status === 'Menunggu Superadmin' ? 'Disetujui' : 'Menunggu')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-[var(--sp-min-line)]">
                      <span className="text-slate-500 dark:text-slate-400 text-[11px] flex items-center gap-1">
                        <Icon name="shield_person" className="text-[13px]" />
                        Tahap 2 (Superadmin):
                      </span>
                      <span className={`font-semibold text-[11px] ${
                        approved ? 'text-status-success-text' : rejected ? 'text-status-danger-text' : 'text-[var(--sp-min-navy)] dark:text-blue-300'
                      }`}>
                        {approved ? 'Disetujui Penuh' : rejected ? 'Ditolak' : 'Menunggu'}
                      </span>
                    </div>
                    {item.approvalKepsek?.catatan && (
                      <p className="text-[10.5px] text-slate-500 italic mt-0.5">
                        &ldquo;{item.approvalKepsek.catatan}&rdquo;
                      </p>
                    )}
                  </div>

                  {canAct && canApprove ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApprove(item.id)}
                        className="sp-btn flex-1 h-11 rounded-full bg-[var(--sp-min-navy)] text-white font-label-md text-[12px] px-4 py-2 active:scale-95 transition-all font-semibold"
                      >
                        {isSuperadmin ? 'Setujui (Final)' : 'Setujui (Tahap 1)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReject(item.id)}
                        className="sp-btn flex-1 h-11 rounded-full bg-status-danger-soft text-status-danger-text border border-status-danger-border font-label-md text-[12px] px-4 py-2 active:scale-95 transition-all font-semibold"
                      >
                        Tolak
                      </button>
                    </div>
                  ) : isKepsekApproved && pending ? (
                    <div className="p-2.5 rounded-2xl bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] text-xs flex items-center justify-between gap-2">
                      <span className="text-[var(--sp-min-navy)] dark:text-blue-200 text-[11px] font-semibold flex items-center gap-1.5">
                        <Icon name="check_circle" className="text-[14px] shrink-0" />
                        Disetujui Kepala Sekolah • Menunggu Superadmin
                      </span>
                      <span className="text-[var(--sp-min-navy)] dark:text-blue-200 font-bold text-[10px] px-2 py-0.5 rounded-full bg-white dark:bg-card shrink-0">
                        Tahap 2
                      </span>
                    </div>
                  ) : approved ? (
                    <div className="p-2.5 rounded-2xl bg-status-success-soft border border-status-success-border text-xs flex items-center justify-between">
                      <span className="text-status-success-text text-[11px] font-semibold flex items-center gap-1">
                        <Icon name="check_circle" className="text-[14px]" />
                        Disetujui Penuh oleh Yayasan
                      </span>
                      <span className="text-slate-500 text-[10px]">Selesai</span>
                    </div>
                  ) : rejected ? (
                    <div className="p-2.5 rounded-2xl bg-status-danger-soft border border-status-danger-border text-xs flex items-center justify-between">
                      <span className="text-status-danger-text text-[11px] font-semibold flex items-center gap-1">
                        <Icon name="cancel" className="text-[14px]" />
                        Pengajuan Ditolak
                      </span>
                      <span className="text-slate-500 text-[10px]">Selesai</span>
                    </div>
                  ) : (
                    <p className="font-label-sm text-[11px] text-slate-500">Menunggu persetujuan kepala sekolah / admin.</p>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState
            ikon="task_alt"
            judul="Tidak ada pengajuan"
            detail={
              activeTab === 'semua'
                ? 'Belum ada pengajuan izin/cuti yang tercatat.'
                : `Tidak ada pengajuan dengan status "${activeTab}".`
            }
          />
        )}
      </div>

      <DocumentViewerModal
        isOpen={Boolean(selectedDocument)}
        onClose={() => setSelectedDocument(null)}
        leave={selectedDocument}
      />
    </div>
  )
}

export default MobilePersetujuanIzinPage
