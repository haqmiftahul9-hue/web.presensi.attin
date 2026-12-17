import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { STUDENT_ATTENDANCE_STATUSES } from '../../data/academicStudentSeed.js'
import { countsFromDraft } from '../../services/attendanceSyncService.js'

const ACTIVE_STYLE = {
  Hadir: 'bg-emerald-600 text-white border-emerald-600',
  Sakit: 'bg-amber-500 text-white border-amber-500',
  Izin: 'bg-blue-600 text-white border-blue-600',
  Alpa: 'bg-rose-600 text-white border-rose-600',
}

/**
 * Panel kehadiran siswa di dalam form Jurnal: terisi otomatis dari presensi hari itu
 * dan tetap bisa diedit per siswa. Perubahan disimpan ke presensi siswa saat jurnal disimpan.
 */
function JournalAttendanceEditor({ students, draft, onChange, sourceKind, disabled = false, hasExistingRecords = false }) {
  const [open, setOpen] = useState(false)
  const counts = countsFromDraft(students, draft)

  const setStatus = (id, status) => onChange({ ...draft, [id]: { ...(draft[id] || {}), status } })
  const markAll = () => {
    const next = {}
    students.forEach((s) => {
      next[s.id] = { ...(draft[s.id] || {}), status: 'Hadir' }
    })
    onChange(next)
  }

  const badge =
    sourceKind === 'exact'
      ? { label: 'Otomatis dari Presensi • Dapat Diedit', variant: 'success' }
      : sourceKind === 'fallback'
        ? { label: 'Mengikuti Presensi Hari Ini • Dapat Diedit', variant: 'success' }
        : { label: 'Belum Ada Presensi (Default Hadir)', variant: 'warning' }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant={badge.variant}>{badge.label}</Badge>
        <span className="text-[11px] text-muted-foreground tabular-nums">{students.length} siswa aktif</span>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        {[
          { k: 'hadir', label: 'Hadir', cls: 'text-emerald-700' },
          { k: 'sakit', label: 'Sakit', cls: 'text-amber-700' },
          { k: 'izin', label: 'Izin', cls: 'text-blue-700' },
          { k: 'alpa', label: 'Alpa', cls: 'text-red-700' },
        ].map((c) => (
          <div key={c.k} className="rounded-xl bg-background border border-border p-2">
            <p className="text-[10px] text-muted-foreground">{c.label}</p>
            <p className={`text-sm font-bold tabular-nums ${c.cls}`}>{counts[c.k]}</p>
          </div>
        ))}
      </div>

      {!disabled && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="w-full min-h-[44px] px-3 rounded-xl border border-border bg-background text-xs font-semibold text-foreground cursor-pointer"
        >
          {open ? 'Tutup Daftar Siswa' : 'Ubah Kehadiran Siswa'}
        </button>
      )}

      {open && !disabled && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={markAll}
            className="min-h-[44px] px-3 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
          >
            Semua Hadir
          </button>
          <ul className="max-h-[42dvh] overflow-y-auto overscroll-contain space-y-2 pr-0.5">
            {students.map((std, idx) => {
              const status = draft[std.id]?.status || 'Hadir'
              return (
                <li key={std.id} className="rounded-xl border border-border bg-background p-2.5 space-y-2">
                  <p className="text-xs font-semibold text-foreground leading-snug">
                    {idx + 1}. {std.fullName}
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {STUDENT_ATTENDANCE_STATUSES.map((st) => (
                      <button
                        key={st.value}
                        type="button"
                        onClick={() => setStatus(std.id, st.value)}
                        aria-pressed={status === st.value}
                        aria-label={`${std.fullName} ${st.label}`}
                        className={`min-h-[44px] rounded-xl border text-[11px] font-bold cursor-pointer active:scale-[0.98] ${
                          status === st.value
                            ? ACTIVE_STYLE[st.value]
                            : 'bg-background border-border text-muted-foreground'
                        }`}
                      >
                        {st.short}
                      </button>
                    ))}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {!hasExistingRecords && sourceKind === 'none' && (
        <p className="text-[10.5px] text-amber-700 dark:text-amber-300 leading-relaxed">
          Saat jurnal disimpan, kehadiran ini juga tercatat di menu Kehadiran Siswa.
        </p>
      )}
    </div>
  )
}

export default JournalAttendanceEditor
