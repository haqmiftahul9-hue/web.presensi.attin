import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Icon from '../../components/Icon.jsx'
import { AnimatedModalShell, SP_EASE_OUT } from '../../components/ui/motion-primitives.jsx'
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
  hitungSisaKuota,
} from '../../data/jenisIzinCuti.js'
import {
  useSimPresOptional, selectLeavesEnriched, selectSelfStaff,
  addActivityLog, hasPermission, selectCurrentUserRole, ROLE_SUPERADMIN,
  canRoleActOnLeave, buildLeaveApprovalPayload,
} from '../../store/simPresStore.jsx'
import { EmptyState, LoadingState } from '../../components/mobile/Feedback.jsx'
import { SwissFilterChip } from '../../components/mobile/KonstaBentoPrimitives.jsx'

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
  const [pesan, setPesan] = useState(null) // { type: 'success'|'error', text: string }
  const [viewerState, setViewerState] = useState({ leave: null, mode: 'auto' })
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    leave: null,
    action: 'approve', // 'approve' | 'reject'
    note: '',
  })
  const [activeTab, setActiveTab] = useState('semua')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedUnit, setSelectedUnit] = useState('all')

  const selfStaff = state ? selectSelfStaff(state) : null
  const userUnitId = state?.currentUser?.unitId || selfStaff?.unitId
  const currentRole = state ? selectCurrentUserRole(state) : ''
  const isSuperadmin = currentRole === ROLE_SUPERADMIN

  const canApprove = state
    ? ((isSuperadmin || currentRole === 'Kepala Sekolah') && hasPermission(state, currentRole, 'pengajuanIzinCuti', 'edit'))
    : false

  useEffect(() => {
    if (!confirmModal.isOpen || typeof window === 'undefined') return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setConfirmModal({ isOpen: false, leave: null, action: 'approve', note: '' })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmModal.isOpen])

  const openPreview = (leaveItem, mode = 'auto') => {
    if (!leaveItem) return
    setViewerState({ leave: leaveItem, mode })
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
      return isLeavePending(l.status) && l.approvalKepsek?.status !== 'Disetujui'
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
        return isLeavePending(l.status) && l.approvalKepsek?.status !== 'Disetujui'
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
        l.unitName?.toLowerCase().includes(q),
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

  const openApprovalConfirm = (leaveItem, action) => {
    if (!canApprove || !canRoleActOnLeave(state, leaveItem)) return
    setConfirmModal({
      isOpen: true,
      leave: leaveItem,
      action,
      note: action === 'approve'
        ? (isSuperadmin ? 'Disetujui penuh oleh Superadmin' : 'Disetujui oleh Kepala Sekolah')
        : '',
    })
  }

  const handleConfirmAction = () => {
    const { leave, action, note } = confirmModal
    if (!leave || !canApprove) return
    if (action === 'reject' && !note.trim()) return
    if (!canRoleActOnLeave(state, leave)) return

    const { updateAction, logMeta, feedbackMessage } = buildLeaveApprovalPayload(state, leave, { action, note })
    dispatch(updateAction)
    addActivityLog(
      dispatch,
      state,
      logMeta.actionLabel,
      logMeta.target,
      logMeta.desc,
      logMeta.approverName,
      logMeta.role,
      logMeta.unitId,
    )
    setConfirmModal({ isOpen: false, leave: null, action: 'approve', note: '' })
    setPesan({ type: action === 'approve' ? 'success' : 'error', text: feedbackMessage })
    setTimeout(() => setPesan(null), 4500)
  }

  const tabs = [
    { id: 'semua', label: 'Semua', count: counts.total },
    { id: 'menunggu', label: 'Menunggu', count: counts.pending },
    { id: 'disetujui', label: 'Disetujui', count: counts.approved },
    { id: 'ditolak', label: 'Ditolak', count: counts.rejected },
  ]

  return (
    <div className="sp-page pb-8">
      {/* Header & Pencarian */}
      <section className="sp-hero sp-page-container pt-3 pb-3">
        <div className="flex items-center gap-3 mb-3">
          <Link to="/mobile/home" className="sp-icon-btn shrink-0" aria-label="Kembali">
            <Icon name="arrow_back" className="text-[18px]" />
          </Link>
          <div className="flex flex-col min-w-0 flex-1">
            <span className="sp-swiss-overline text-slate-400 dark:text-slate-500">Verifikasi Unit</span>
            <h1 className="font-headline-md text-[20px] text-sp-ink dark:text-white font-extrabold tracking-[-0.02em] truncate mt-0.5">
              Persetujuan Izin &amp; Cuti
            </h1>
            <span className="font-label-sm text-[11.5px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {counts.total} pengajuan • {counts.pending} menunggu ({isSuperadmin ? 'Superadmin' : 'Kepala Sekolah'})
            </span>
          </div>
          {!isSuperadmin && (
            <Link
              to="/mobile/izin-cuti"
              className="px-3 py-1.5 rounded-full bg-[var(--sp-min-navy)] text-white text-[11px] font-bold flex items-center gap-1 shrink-0 active:scale-95 transition-all"
            >
              <Icon name="add" className="text-[14px]" />
              <span>Cuti Saya</span>
            </Link>
          )}
        </div>

        {isSuperadmin && (
          <div className="mb-2.5">
            <select
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              className="w-full min-h-[46px] px-4 rounded-[12px] bg-[var(--sp-surface,#ffffff)] dark:bg-card border border-[var(--sp-min-line)] text-xs font-semibold text-sp-ink dark:text-white outline-none focus:border-[var(--sp-min-navy)]"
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
          <Icon name="search" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-[17px]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama pegawai, NIY, jenis izin..."
            className="w-full h-11 pl-11 pr-9 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white placeholder:text-slate-400 outline-none focus:border-primary"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="w-8 h-8 rounded-full flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-sp-ink"
              aria-label="Hapus pencarian"
            >
              <Icon name="close" className="text-[14px]" />
            </button>
          )}
        </div>

        {/* Konsta Filter Chips */}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1 sp-x-scroll no-scrollbar">
          {tabs.map((tab) => (
            <SwissFilterChip
              key={tab.id}
              active={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              badge={tab.count}
            >
              {tab.label}
            </SwissFilterChip>
          ))}
        </div>
      </section>

      <div className="px-4 relative z-[2] flex flex-col gap-3 pb-2">
        {pesan && (
          <p className={`rounded-2xl border px-3.5 py-3 font-body-sm text-[12px] flex items-center gap-2 ${
            pesan.type === 'error'
              ? 'bg-status-danger-soft text-status-danger-text border-status-danger-border'
              : 'bg-status-success-soft text-status-success-bright border-status-success-border'
          }`}>
            <Icon name={pesan.type === 'error' ? 'cancel' : 'check_circle'} className="text-[16px] shrink-0" />
            <span>{pesan.text}</span>
          </p>
        )}

        {daftar.length ? (
          <ul className="flex flex-col gap-3">
            <AnimatePresence initial={false} mode="popLayout">
              {daftar.map((item) => {
                const pending = isLeavePending(item.status)
                const approved = isLeaveApproved(item.status)
                const rejected = isLeaveRejected(item.status)
                const isKepsekApproved = item.approvalKepsek?.status === 'Disetujui' || item.status === 'Menunggu Superadmin'
                const canAct = canApprove && canRoleActOnLeave(state, item)
                const initials = item.name ? item.name.split(/[\s,]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() : '?'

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
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-10 h-10 rounded-[12px] flex items-center justify-center font-bold text-xs shrink-0 ${warnaAvatarJenis(item.jenis)}`}>
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <span className="font-body-sm text-[13.5px] text-sp-ink dark:text-white font-bold tracking-[-0.01em] truncate block">{item.name}</span>
                        <span className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400 block tabular-nums">{item.niy} • {item.unitName}</span>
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
                      <span className="font-semibold text-primary">{item.durasi}</span>
                    </div>
                  </div>

                  {String(item.jenis || '').toLowerCase().includes('tahunan') && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Sisa kuota cuti tahunan: <strong className="text-sp-ink dark:text-white">{hitungSisaKuota(item.staffId, 'Cuti Tahunan', state.leaves)} hari</strong>
                    </div>
                  )}

                  {(item.keterangan || item.alasan) && (
                    <div className="p-3 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.keterangan || item.alasan}
                    </div>
                  )}

                  {/* Formulir Cuti Resmi: Ketuk kartu/tombol untuk Pratinjau di layar terlebih dahulu */}
                  {isFormCutiEligible(item.jenis) && (
                    <button
                      type="button"
                      onClick={() => openPreview(item, 'form-cuti')}
                      className="w-full text-left p-3 rounded-2xl bg-[var(--sp-min-ice)] hover:opacity-95 border border-[var(--sp-min-ice-border)] flex items-center justify-between gap-2.5 cursor-pointer active:scale-[0.99] transition-all"
                      title="Ketuk untuk pratinjau Formulir Permohonan Cuti di layar"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-white dark:bg-card flex items-center justify-center text-primary shrink-0">
                          <Icon name="picture_as_pdf" className="text-[17px]" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-sp-ink dark:text-white text-xs block truncate">
                            Formulir Cuti Resmi
                          </span>
                          <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block truncate">
                            Ketuk untuk pratinjau formulir &amp; unduh PDF
                          </span>
                        </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-full bg-[var(--sp-min-navy)] text-white font-label-sm text-[11px] font-semibold flex items-center gap-1.5 shrink-0">
                        <Icon name="visibility" className="text-[14px]" />
                        <span>Pratinjau</span>
                      </span>
                    </button>
                  )}

                  {/* Bukti Surat Izin / Lampiran: Ketuk kartu/tombol untuk Pratinjau Surat di layar */}
                  {adaLampiran(item) ? (
                    <button
                      type="button"
                      onClick={() => openPreview(item, 'lampiran')}
                      className="w-full text-left p-3 rounded-2xl bg-[var(--sp-min-muted)] hover:opacity-95 border border-[var(--sp-min-line)] flex items-center justify-between gap-2.5 cursor-pointer active:scale-[0.99] transition-all"
                      title={`Lihat bukti surat: ${namaLampiran(item)}`}
                    >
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
                              : 'Ketuk untuk pratinjau & unduh surat'}
                          </span>
                        </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-sp-ink dark:text-white font-label-sm text-[11px] font-semibold flex items-center gap-1.5 shrink-0">
                        <Icon name="visibility" className="text-[13px]" />
                        <span>Lihat Bukti</span>
                      </span>
                    </button>
                  ) : !isFormCutiEligible(item.jenis) ? (
                    <div className="p-3 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] flex items-center justify-center text-slate-400 shrink-0">
                          <Icon name="description" className="text-[16px]" />
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-sp-ink dark:text-white text-xs block truncate">
                            Tanpa berkas surat
                          </span>
                          <span className="text-[10.5px] text-slate-500 dark:text-slate-400 block">
                            Pemohon tidak melampirkan berkas
                          </span>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-slate-500 dark:text-slate-400 font-label-sm text-[10.5px] font-medium shrink-0">
                        Tanpa lampiran
                      </span>
                    </div>
                  ) : null}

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
                        approved || item.approvalSuperadmin?.status === 'Disetujui'
                          ? 'text-status-success-text'
                          : item.approvalSuperadmin?.status === 'Ditolak'
                          ? 'text-status-danger-text'
                          : rejected
                          ? 'text-slate-400'
                          : 'text-primary'
                      }`}>
                        {approved
                          ? 'Disetujui Penuh'
                          : item.approvalSuperadmin?.status === 'Disetujui'
                          ? 'Disetujui'
                          : item.approvalSuperadmin?.status === 'Ditolak'
                          ? 'Ditolak'
                          : rejected
                          ? 'Dibatalkan'
                          : 'Menunggu'}
                      </span>
                    </div>
                    {item.approvalKepsek?.catatan && (
                      <p className="text-[10.5px] text-slate-500 dark:text-slate-400 italic mt-0.5">
                        Kepsek: &ldquo;{item.approvalKepsek.catatan}&rdquo;
                      </p>
                    )}
                    {item.approvalSuperadmin?.catatan && (
                      <p className="text-[10.5px] text-slate-500 dark:text-slate-400 italic">
                        Superadmin: &ldquo;{item.approvalSuperadmin.catatan}&rdquo;
                      </p>
                    )}
                  </div>

                  {canAct ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openApprovalConfirm(item, 'approve')}
                        className="sp-btn flex-1 h-11 rounded-full bg-[var(--sp-min-navy)] text-white font-label-md text-[12px] px-4 py-2 active:scale-95 transition-all font-semibold cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Icon name="check" className="text-[16px]" />
                        <span>Setujui</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openApprovalConfirm(item, 'reject')}
                        className="sp-btn flex-1 h-11 rounded-full bg-status-danger-soft text-status-danger-text border border-status-danger-border font-label-md text-[12px] px-4 py-2 active:scale-95 transition-all font-semibold cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <Icon name="close" className="text-[16px]" />
                        <span>Tolak</span>
                      </button>
                    </div>
                  ) : isKepsekApproved && pending ? (
                    <div className="p-2.5 rounded-2xl bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] text-xs flex items-center justify-between gap-2">
                      <span className="text-primary text-[11px] font-semibold flex items-center gap-1.5">
                        <Icon name="check_circle" className="text-[14px] shrink-0" />
                        Disetujui Kepala Sekolah • Menunggu Superadmin
                      </span>
                      <span className="text-primary font-bold text-[10px] px-2 py-0.5 rounded-full bg-white dark:bg-card shrink-0">
                        Tahap 2
                      </span>
                    </div>
                  ) : item.approvalSuperadmin?.status === 'Disetujui' && pending ? (
                    <div className="p-2.5 rounded-2xl bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] text-xs flex items-center justify-between gap-2">
                      <span className="text-primary text-[11px] font-semibold flex items-center gap-1.5">
                        <Icon name="check_circle" className="text-[14px] shrink-0" />
                        Disetujui Superadmin • Menunggu Kepala Sekolah
                      </span>
                      <span className="text-primary font-bold text-[10px] px-2 py-0.5 rounded-full bg-white dark:bg-card shrink-0">
                        Tahap 1
                      </span>
                    </div>
                  ) : approved ? (
                    <div className="p-2.5 rounded-2xl bg-status-success-soft border border-status-success-border text-xs flex items-center justify-between">
                      <span className="text-status-success-text text-[11px] font-semibold flex items-center gap-1">
                        <Icon name="check_circle" className="text-[14px]" />
                        Disetujui Penuh oleh Yayasan
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 text-[10px]">Selesai</span>
                    </div>
                  ) : rejected ? (
                    <div className="p-2.5 rounded-2xl bg-status-danger-soft border border-status-danger-border text-xs flex items-center justify-between">
                      <span className="text-status-danger-text text-[11px] font-semibold flex items-center gap-1">
                        <Icon name="cancel" className="text-[14px]" />
                        Pengajuan Ditolak
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 text-[10px]">Selesai</span>
                    </div>
                  ) : (
                    <p className="font-label-sm text-[11px] text-slate-500 dark:text-slate-400">Menunggu persetujuan kepala sekolah / yayasan.</p>
                  )}
                  </motion.li>
                )
              })}
            </AnimatePresence>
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

      {/* Modal Konfirmasi Persetujuan / Penolakan Mobile (dengan alasan wajib saat tolak) */}
      <AnimatedModalShell
        open={Boolean(confirmModal.isOpen && confirmModal.leave)}
        onClose={() => setConfirmModal({ isOpen: false, leave: null, action: 'approve', note: '' })}
        backdropClassName="bg-black/60 backdrop-blur-xs overscroll-contain"
        containerClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3"
        panelClassName="w-full max-w-md bg-white dark:bg-card rounded-3xl border border-[var(--sp-min-line)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        ariaLabelledBy="mobile-approval-title"
      >
        {confirmModal.leave && (
          <>
            <div className={`px-5 py-4 border-b border-[var(--sp-min-line)] flex items-center justify-between ${
              confirmModal.action === 'approve'
                ? 'bg-emerald-500/10'
                : 'bg-red-500/10'
            }`}>
              <div className="min-w-0">
                <h2 id="mobile-approval-title" className="text-sm font-bold text-sp-ink dark:text-white">
                  {confirmModal.action === 'approve'
                    ? (isSuperadmin ? 'Konfirmasi Setujui (Final)' : 'Konfirmasi Setujui (Tahap 1)')
                    : 'Konfirmasi Penolakan'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {confirmModal.leave.name} • {confirmModal.leave.jenis} ({confirmModal.leave.durasi})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModal({ isOpen: false, leave: null, action: 'approve', note: '' })}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Tutup konfirmasi"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 overflow-y-auto text-xs">
              <div className="p-3 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Unit: <strong className="text-sp-ink dark:text-white">{confirmModal.leave.unitName}</strong></span>
                  <span>{confirmModal.leave.periode}</span>
                </div>
                <p className="text-xs text-sp-ink dark:text-slate-200 leading-relaxed pt-1">
                  {confirmModal.leave.keterangan || confirmModal.leave.alasan || '-'}
                </p>
              </div>

              {(isFormCutiEligible(confirmModal.leave.jenis) || adaLampiran(confirmModal.leave)) && (
                <div className="flex flex-wrap gap-2">
                  {isFormCutiEligible(confirmModal.leave.jenis) && (
                    <button
                      type="button"
                      onClick={() => openPreview(confirmModal.leave, 'form-cuti')}
                      className="flex-1 py-2 px-3 rounded-xl bg-[var(--sp-min-ice)] border border-[var(--sp-min-ice-border)] text-primary font-semibold text-[11.5px] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Icon name="picture_as_pdf" className="text-[15px]" />
                      <span>Pratinjau Formulir</span>
                    </button>
                  )}
                  {adaLampiran(confirmModal.leave) && (
                    <button
                      type="button"
                      onClick={() => openPreview(confirmModal.leave, 'lampiran')}
                      className="flex-1 py-2 px-3 rounded-xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-sp-ink dark:text-white font-semibold text-[11.5px] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Icon name="visibility" className="text-[15px]" />
                      <span>Pratinjau Surat</span>
                    </button>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="mobile-approval-note" className="text-xs font-semibold text-sp-ink dark:text-white block mb-1.5">
                  {confirmModal.action === 'approve'
                    ? 'Catatan Persetujuan (Opsional)'
                    : 'Alasan Penolakan (Wajib Diisi) *'}
                </label>
                <textarea
                  id="mobile-approval-note"
                  rows={3}
                  value={confirmModal.note}
                  onChange={(e) => setConfirmModal((prev) => ({ ...prev, note: e.target.value }))}
                  placeholder={confirmModal.action === 'approve'
                    ? 'Tambahkan catatan untuk pemohon atau Superadmin...'
                    : 'Tuliskan alasan penolakan yang jelas untuk pemohon...'}
                  className="w-full p-3 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] text-xs text-sp-ink dark:text-white outline-none focus:border-primary resize-none"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--sp-min-line)] flex items-center gap-2.5 bg-[var(--sp-min-muted)]/40">
              <button
                type="button"
                onClick={() => setConfirmModal({ isOpen: false, leave: null, action: 'approve', note: '' })}
                className="px-4 h-11 rounded-full bg-white dark:bg-card border border-[var(--sp-min-line)] text-xs font-semibold text-sp-ink dark:text-white enabled:active:scale-[0.96] transition-transform cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                disabled={confirmModal.action === 'reject' && !confirmModal.note.trim()}
                className={`flex-1 h-11 rounded-full text-xs font-bold text-white flex items-center justify-center gap-1.5 enabled:active:scale-[0.96] transition-transform cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  confirmModal.action === 'approve'
                    ? 'bg-[var(--sp-min-navy)]'
                    : 'bg-red-600'
                }`}
              >
                <Icon name={confirmModal.action === 'approve' ? 'check' : 'close'} className="text-[16px]" />
                <span>
                  {confirmModal.action === 'approve'
                    ? (isSuperadmin ? 'Konfirmasi Setujui (Final)' : 'Setujui & Teruskan')
                    : 'Konfirmasi Tolak'}
                </span>
              </button>
            </div>
          </>
        )}
      </AnimatedModalShell>

      <DocumentViewerModal
        isOpen={Boolean(viewerState.leave)}
        onClose={() => setViewerState({ leave: null, mode: 'auto' })}
        leave={viewerState.leave}
        mode={viewerState.mode}
      />
    </div>
  )
}

export default MobilePersetujuanIzinPage
