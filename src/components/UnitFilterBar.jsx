import { useMemo } from 'react'
import { motion } from 'framer-motion'
import {
  useSimPres,
  selectCanSwitchUnit,
  selectActiveUnitId,
  selectActiveUnitLabel,
  selectUnitOptionsById,
  ALL_UNITS,
} from '../store/simPresStore.jsx'
import { SP_SPRING_TAB } from './ui/motion-primitives.jsx'
import { startSafeViewTransition } from '../utils/viewTransition.js'

/**
 * Bar Filter Unit terpadu:
 * - Superadmin: menampilkan tab/pill interaktif (Semua Unit + setiap unit terdaftar)
 *   lengkap dengan jumlah data per unit dan tersinkron ke selectedUnitId store.
 * - Kepala Sekolah / Admin Unit: menampilkan badge identitas unit yang terkunci
 *   agar jelas bahwa data dan pengelolaan terisolasi di unit masing-masing.
 */
function UnitFilterBar({
  items = [],
  unitAccessor = (item) => item?.unitId,
  countLabel = 'data',
  compact = false,
  onUnitChange = null,
}) {
  const { state, dispatch } = useSimPres()
  const canSwitch = selectCanSwitchUnit(state)
  const activeUnitId = selectActiveUnitId(state)
  const activeLabel = selectActiveUnitLabel(state)
  const units = selectUnitOptionsById(state)

  const counts = useMemo(() => {
    const map = new Map()
    ;(items || []).forEach((item) => {
      const uid = unitAccessor(item)
      if (!uid) return
      map.set(uid, (map.get(uid) || 0) + 1)
    })
    return map
  }, [items, unitAccessor])

  const handleSelectUnit = (unitId) => {
    if (!canSwitch || unitId === activeUnitId) return
    startSafeViewTransition(() => {
      dispatch({ type: 'SET_SELECTED_UNIT', payload: unitId })
      if (typeof onUnitChange === 'function') onUnitChange(unitId)
    })
  }

  if (!canSwitch) {
    return (
      <div
        className={`flex items-center justify-between gap-2.5 rounded-2xl border border-border bg-card/90 shadow-2xs ${
          compact ? 'px-3 py-2' : 'px-4 py-2.5'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#323d8f]/10 text-[#323d8f] dark:text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[16px]">domain</span>
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground leading-none">
              Cakupan Unit Terisolasi
            </p>
            <p className="text-xs font-bold text-foreground truncate mt-0.5">
              {activeLabel}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted text-muted-foreground text-[11px] font-semibold shrink-0">
          <span className="material-symbols-outlined text-[13px]">lock</span>
          <span>Khusus Unit Ini</span>
        </span>
      </div>
    )
  }

  const totalAll = items?.length || 0

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border bg-card shadow-2xs ${
        compact ? 'p-2.5' : 'px-4 py-3'
      }`}
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground shrink-0">
        <span className="material-symbols-outlined text-[17px] text-[#323d8f] dark:text-primary">
          filter_alt
        </span>
        <span>Filter Unit:</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 flex-1">
        <button
          type="button"
          onClick={() => handleSelectUnit(ALL_UNITS)}
          aria-pressed={activeUnitId === ALL_UNITS}
          className={`relative h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-[color,background-color,border-color,transform] duration-150 enabled:active:scale-[0.96] cursor-pointer ${
            activeUnitId === ALL_UNITS
              ? 'text-white'
              : 'bg-muted/60 text-foreground hover:bg-accent border border-border/60'
          }`}
        >
          {activeUnitId === ALL_UNITS && (
            <motion.span
              layoutId="superadmin-unit-filter-pill"
              transition={SP_SPRING_TAB}
              className="absolute inset-0 rounded-xl bg-[#323d8f] shadow-xs"
              aria-hidden="true"
            />
          )}
          <span className="relative z-10">Semua Unit</span>
          <span
            className={`relative z-10 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
              activeUnitId === ALL_UNITS ? 'bg-white/20 text-white' : 'bg-background text-muted-foreground'
            }`}
          >
            {totalAll}
          </span>
        </button>

        {units.map((u) => {
          const isSelected = activeUnitId === u.id
          const unitCount = counts.get(u.id) || 0
          const shortName = String(u.nama || u.id).replace(/\s+Attin.*$/i, '')
          return (
            <button
              key={u.id}
              type="button"
              onClick={() => handleSelectUnit(u.id)}
              aria-pressed={isSelected}
              title={`${u.nama} (${unitCount} ${countLabel})`}
              className={`relative h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-[color,background-color,border-color,transform] duration-150 enabled:active:scale-[0.96] cursor-pointer ${
                isSelected
                  ? 'text-white'
                  : 'bg-muted/60 text-foreground hover:bg-accent border border-border/60'
              }`}
            >
              {isSelected && (
                <motion.span
                  layoutId="superadmin-unit-filter-pill"
                  transition={SP_SPRING_TAB}
                  className="absolute inset-0 rounded-xl bg-[#323d8f] shadow-xs"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{shortName}</span>
              <span
                className={`relative z-10 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                  isSelected ? 'bg-white/20 text-white' : 'bg-background text-muted-foreground'
                }`}
              >
                {unitCount}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default UnitFilterBar
