import { useEffect } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { useSimPres, selectUnitName } from '../store/simPresStore.jsx'
import { calculateAttendanceStatus } from '../data/jamKerja.js'
import { EMPLOYEE_COLUMNS, EMPLOYEE_GROUPS } from '../data/employeeSchema.js'
import { cardPhotoOf } from '../data/employeeCard.js'
import { SP_EASE_OUT, SP_SPRING_SNAPPY } from './ui/motion-primitives.jsx'

const FIELD_CLASS = 'text-xs font-semibold text-foreground mt-0.5 block break-words'
const LABEL_CLASS = 'text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block'

function Row({ label, value, mono = false }) {
  return (
    <div className="flex flex-col min-w-0">
      <span className={LABEL_CLASS}>{label}</span>
      <span className={`${FIELD_CLASS} ${mono ? 'font-mono' : ''}`}>{value}</span>
    </div>
  )
}

function PresenceRow({ label, value }) {
  return (
    <div className="flex flex-col min-w-0">
      <span className={LABEL_CLASS}>{label}</span>
      <span className={FIELD_CLASS}>{value}</span>
    </div>
  )
}

function DetailEmployeeModal({ staff, onClose }) {
  const { state } = useSimPres()
  const reduce = useReducedMotion()

  useEffect(() => {
    if (!staff || typeof window === 'undefined') return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [staff, onClose])

  if (!staff) return null

  const unitName = selectUnitName(state, staff.unitId)
  const isAktif = staff.status === 'Aktif'
  // Status kehadiran dihitung fungsi yang sama dengan seluruh halaman lain.
  const presensiHariIni = calculateAttendanceStatus(new Date(), staff.masuk || null, {
    unitId: staff.unitId,
    settings: state.settings,
  })
  const presence = staff.masuk
    ? `${staff.masuk} WIB — ${presensiHariIni.label} (batas ${presensiHariIni.jamMasuk})`
    : 'Belum presensi hari ini'

  const valueOf = (key) => {
    if (key === 'unitId') return unitName
    const value = staff[key]
    return value === undefined || value === null || value === '' ? '-' : String(value)
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: SP_EASE_OUT }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
      role="presentation"
    >
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.99, y: 4 }}
        transition={{ duration: reduce ? 0.12 : 0.22, ease: SP_EASE_OUT }}
        className="relative w-full max-w-3xl bg-card rounded-2xl shadow-xl border border-border overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modalTitle"
      >
        <div className="px-6 py-4 border-b border-border flex items-start justify-between bg-muted/30">
          <div className="flex items-center gap-3 min-w-0">
            <motion.div
              layoutId={`staff-detail-avatar-${staff.id}`}
              transition={SP_SPRING_SNAPPY}
              className="w-12 h-12 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold text-sm flex-shrink-0 overflow-hidden"
            >
              {cardPhotoOf(staff) ? (
                <img
                  src={cardPhotoOf(staff)}
                  alt={staff.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                (staff.name || '?').charAt(0).toUpperCase()
              )}
            </motion.div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-foreground leading-snug" id="modalTitle">
                Detail Pegawai
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5 truncate">
                {staff.name} &middot; {unitName}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                isAktif ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' : 'bg-destructive/10 text-destructive border-destructive/20'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isAktif ? 'bg-emerald-500' : 'bg-destructive'}`}></span>
              {isAktif ? 'Aktif' : 'Nonaktif'}
            </span>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              title="Tutup dialog"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto flex flex-col gap-5 text-xs">
          <div className="p-4 bg-muted/40 rounded-xl border border-border/60">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Row label="NIY" value={valueOf('niy')} mono />
            </div>
          </div>

          {EMPLOYEE_GROUPS.map((group) => {
            const columns = EMPLOYEE_COLUMNS.filter((c) => c.group === group && c.key !== 'niy')
            if (columns.length === 0) return null
            return (
              <div key={group} className="p-4 bg-muted/40 rounded-xl border border-border/60 space-y-3">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-primary border-b border-border/60 pb-1">
                  Data {group}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {columns.map((col) => (
                    <Row key={col.key} label={col.label} value={valueOf(col.key)} />
                  ))}
                </div>
              </div>
            )
          })}

          <div className="p-4 bg-muted/40 rounded-xl border border-border/60 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-primary border-b border-border/60 pb-1">
              Presensi Hari Ini
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <PresenceRow label="Jam Masuk" value={presence} />
              <PresenceRow label="Metode Presensi" value={staff.method || '-'} />
              <PresenceRow label="Hari Kerja" value={presensiHariIni.hari} />
              <PresenceRow label="Jam Kerja" value={`${presensiHariIni.jamMasuk} - ${presensiHariIni.jamPulang ?? 'bebas'}`} />
              <PresenceRow label="Keterlambatan" value={`${presensiHariIni.lateMinutes} menit`} />
              <PresenceRow
                label="Keterangan"
                value={staff.outsideRadius ? 'Di luar radius geofence' : staff.alpha ? 'Tanpa keterangan (alpha)' : '-'}
              />
            </div>
          </div>

          {staff.unitId && (
            <p className="text-[11px] text-muted-foreground">
              Data bersumber dari store Attin Smartschool System &middot; Unit: {unitName}.
            </p>
          )}
        </div>

        <div className="px-6 py-3.5 bg-muted/30 border-t border-border flex items-center justify-end">
          <button
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-card hover:bg-muted text-foreground border border-border text-xs font-semibold shadow-xs transition-[background-color,transform] duration-150 enabled:active:scale-[0.96] cursor-pointer"
            type="button"
          >
            Tutup
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

export default DetailEmployeeModal
