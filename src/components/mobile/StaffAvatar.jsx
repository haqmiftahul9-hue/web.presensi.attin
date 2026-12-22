import { useState, useEffect } from 'react'
import { cardPhotoOf } from '../../data/employeeCard.js'
import { initialsOf } from '../../store/simPresStore.jsx'
import { resolveStaffPhotoUrl } from '../../services/photoStorageService.js'

/**
 * Avatar pegawai: foto dari data pegawai (field `foto`, sama dengan yang dipakai
 * Cetak Kartu ID), otomatis menyegarkan signed URL Supabase yang kedaluwarsa,
 * dan jatuh ke inisial bila foto kosong atau gagal dimuat.
 */
function StaffAvatar({
  staff,
  size = 'w-12 h-12',
  textClass = 'font-headline-sm text-headline-sm',
  ring = 'ring-2 ring-white/25',
  className = '',
  style,
}) {
  const [gagalMuat, setGagalMuat] = useState(false)
  const rawFoto = cardPhotoOf(staff)
  const fotoPath = staff?.fotoPath || staff?.foto_path || ''
  const [resolvedFoto, setResolvedFoto] = useState(rawFoto)
  const nama = staff?.name || 'Pegawai'

  useEffect(() => {
    setGagalMuat(false)
    setResolvedFoto(rawFoto)
    let active = true
    const src = fotoPath || rawFoto
    if (src && !String(src).startsWith('data:') && !String(src).startsWith('blob:')) {
      resolveStaffPhotoUrl(src).then((freshUrl) => {
        if (active && freshUrl) setResolvedFoto(freshUrl)
      })
    }
    return () => { active = false }
  }, [rawFoto, fotoPath])

  const safeSize = size || 'w-12 h-12'

  if (resolvedFoto && !gagalMuat) {
    return (
      <img
        src={resolvedFoto}
        alt={nama}
        onError={() => {
          // Bila URL lama kedaluwarsa & punya fotoPath, coba refresh satu kali sebelum jatuh ke inisial.
          if (fotoPath && resolvedFoto === rawFoto) {
            resolveStaffPhotoUrl(fotoPath).then((fresh) => {
              if (fresh && fresh !== resolvedFoto) setResolvedFoto(fresh)
              else setGagalMuat(true)
            })
            return
          }
          setGagalMuat(true)
        }}
        style={style}
        className={`${safeSize} ${ring} rounded-full object-cover bg-surface-container shrink-0 aspect-square max-w-full ${className}`}
      />
    )
  }

  return (
    <div
      style={style}
      className={`${size} ${ring} rounded-full bg-[var(--sp-min-navy)] flex items-center justify-center text-white shrink-0 ${textClass} ${className}`}
      title={nama}
    >
      {initialsOf(nama)}
    </div>
  )
}

export default StaffAvatar
