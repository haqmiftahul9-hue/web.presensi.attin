import { useState } from 'react'
import { initialsForCard, shortUnitCode, resolveUnitLogo } from '../../data/employeeCard.js'

/**
 * Logo yayasan pada kartu.
 *
 * Sumbernya adalah data asli: `settings.logo` (diunggah lewat Pengaturan
 * Global). Bila belum ada logo, kartu menampilkan monogram inisial yayasan —
 * bukan gambar contoh — sehingga tampilan tetap terbaca dan tidak pernah
 * menampilkan aset dummy.
 */
export function YayasanLogo({ settings, className = '', inkClass = 'text-primary' }) {
  const logo = String(settings?.logo || '').trim()
  const name = settings?.namaYayasan || 'Yayasan'
  const [failed, setFailed] = useState(false)

  if (logo && !failed) {
    return (
      <img
        src={logo}
        alt={`Logo ${name}`}
        onError={() => setFailed(true)}
        className={`object-contain ${className}`}
      />
    )
  }
  return (
    <div
      className={`flex items-center justify-center bg-white ${inkClass} ${className}`}
      title={name}
      aria-label={`Logo ${name}`}
    >
      <span className="font-headline-sm font-bold leading-none text-[0.9em]">{initialsForCard(name)}</span>
    </div>
  )
}

/**
 * Logo unit sekolah pada kartu ID.
 *
 * Memakai resolusi terpusat `resolveUnitLogo(unit, settings)` (logo unit kustom
 * di Pengaturan Global → `unit.logo` → `settings.logo`). Jika gambar tidak ada
 * atau gagal dimuat, otomatis jatuh ke kode singkat unit ("TK", "SD", "SMP", "SMA").
 */
export function UnitLogo({ unit, settings, className = '', inkClass = 'text-[var(--card-primary)]' }) {
  const nama = unit?.nama || 'Unit'
  const logo = resolveUnitLogo(unit, settings)
  const [failed, setFailed] = useState(false)

  if (logo && !failed) {
    return (
      <img
        src={logo}
        alt={`Logo ${nama}`}
        onError={() => setFailed(true)}
        className={`object-contain ${className}`}
      />
    )
  }
  const short = shortUnitCode(unit)
  return (
    <div
      className={`flex items-center justify-center bg-white ${inkClass} ${className}`}
      title={nama}
      aria-label={`Logo unit ${nama}`}
    >
      <span className="font-bold leading-none tracking-tight text-[0.82em]">{short || 'U'}</span>
    </div>
  )
}
