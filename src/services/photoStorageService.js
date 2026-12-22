import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js'
import { createStorageSignedUrl, resolveReadableStorageUrl } from '../utils/safeUrl.js'

export const AVATAR_BUCKET = 'avatars'

/**
 * Konversi Data URL (base64) ke Blob objek.
 */
function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',')
  const mimeMatch = parts[0].match(/:(.*?);/)
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg'
  const binary = atob(parts[1])
  const array = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i)
  }
  return new Blob([array], { type: mime })
}

/**
 * Ekstrak path objek relatif di bucket `avatars` dari URL publik, signed URL
 * (termasuk query string `?token=...`), atau path relatif langsung.
 */
export function extractAvatarStoragePath(photoUrlOrPath) {
  if (!photoUrlOrPath || typeof photoUrlOrPath !== 'string') return ''
  const raw = photoUrlOrPath.trim()
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return ''

  // Hapus query string & hash terlebih dahulu agar ?token=... tidak ikut terpotong ke nama file.
  const withoutQuery = raw.split('?')[0].split('#')[0]

  // Jika sudah berupa path relatif (bukan URL http/https)
  if (!/^https?:\/\//i.test(withoutQuery)) {
    return withoutQuery.replace(/^\/+/, '').replace(/^avatars\//, '')
  }

  // Tangani /storage/v1/object/(public|sign|authenticated)/avatars/<path>
  const match = withoutQuery.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/avatars\/(.+)$/i)
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).replace(/^\/+/, '')
    } catch {
      return match[1].replace(/^\/+/, '')
    }
  }

  // Fallback jika URL memuat /avatars/<path>
  const altMatch = withoutQuery.match(/\/avatars\/(.+)$/i)
  if (altMatch?.[1]) {
    try {
      return decodeURIComponent(altMatch[1]).replace(/^\/+/, '')
    } catch {
      return altMatch[1].replace(/^\/+/, '')
    }
  }

  return ''
}

function buildAvatarStoragePath(staff, ext = 'jpg') {
  const safeUnit = String(staff?.unitId || staff?.unit_id || 'umum').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'umum'
  const safeStaff = String(staff?.id || staff?.staffId || staff?.niy || 'pegawai').replace(/[^a-zA-Z0-9_-]/g, '') || 'pegawai'
  const safeExt = String(ext || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  return `${safeUnit}/${safeStaff}/avatar-${Date.now()}.${safeExt}`
}

/**
 * Unggah foto profil pegawai ke Supabase Storage (bucket 'avatars').
 * Menggunakan fallback aman ke base64 Data URL jika Supabase gagal/offline.
 * Mengembalikan objek metadata { url, path, isRemote, error } sekaligus tetap
 * kompatibel bila pemanggil memakai helper `uploadStaffPhoto`.
 */
export async function uploadStaffPhotoDetailed(staff, fileOrDataUrl) {
  if (!fileOrDataUrl) return { url: '', path: '', isRemote: false, error: null }

  let blob = fileOrDataUrl
  let ext = 'jpg'
  let mimeType = 'image/jpeg'

  if (typeof fileOrDataUrl === 'string') {
    if (fileOrDataUrl.startsWith('data:')) {
      blob = dataUrlToBlob(fileOrDataUrl)
      mimeType = blob.type || 'image/jpeg'
      ext = mimeType.split('/')[1] || 'jpg'
      if (ext === 'jpeg') ext = 'jpg'
    } else if (/^https?:\/\//i.test(fileOrDataUrl)) {
      return {
        url: fileOrDataUrl,
        path: extractAvatarStoragePath(fileOrDataUrl),
        isRemote: true,
        error: null,
      }
    }
  } else if (typeof Blob !== 'undefined' && fileOrDataUrl instanceof Blob) {
    mimeType = fileOrDataUrl.type || 'image/jpeg'
    if (typeof fileOrDataUrl.name === 'string' && fileOrDataUrl.name.includes('.')) {
      ext = fileOrDataUrl.name.split('.').pop() || 'jpg'
    } else {
      ext = mimeType.split('/')[1] || 'jpg'
    }
    if (ext === 'jpeg') ext = 'jpg'
  }

  let remoteError = null

  if (isSupabaseConfigured && supabase) {
    try {
      const filePath = buildAvatarStoragePath(staff, ext)
      const { data, error } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(filePath, blob, {
          cacheControl: '3600',
          upsert: true,
          contentType: mimeType,
        })

      if (!error && data?.path) {
        const resolvedUrl = await createStorageSignedUrl(supabase, AVATAR_BUCKET, data.path)
        if (resolvedUrl) {
          return { url: resolvedUrl, path: data.path, isRemote: true, error: null }
        }
        remoteError = 'Gagal membuat tautan foto dari Supabase Storage.'
      } else if (error) {
        remoteError = error.message || 'Upload Supabase Storage gagal.'
        console.warn('[photoStorageService] Upload gagal, fallback lokal:', remoteError)
      }
    } catch (err) {
      remoteError = err?.message || 'Kesalahan saat upload ke Supabase Storage.'
      console.warn('[photoStorageService] Exception upload:', remoteError)
    }
  }

  if (typeof fileOrDataUrl === 'string') {
    return { url: fileOrDataUrl, path: '', isRemote: false, error: remoteError }
  }

  const dataUrl = await new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => resolve('')
    reader.readAsDataURL(blob)
  })
  return { url: dataUrl, path: '', isRemote: false, error: remoteError }
}

/**
 * Wrapper kompatibilitas lama yang mengembalikan string URL foto.
 */
export async function uploadStaffPhoto(staff, fileOrDataUrl) {
  const result = await uploadStaffPhotoDetailed(staff, fileOrDataUrl)
  return result.url
}

/**
 * Menyegarkan signed URL foto profil yang disimpan di bucket privat `avatars`.
 */
export async function resolveStaffPhotoUrl(photoUrlOrPath, expiresInSeconds = 3600) {
  const raw = String(photoUrlOrPath || '').trim()
  if (!raw) return ''
  if (raw.startsWith('data:') || raw.startsWith('blob:')) return raw
  const extractedPath = extractAvatarStoragePath(raw)
  if (extractedPath && isSupabaseConfigured && supabase) {
    try {
      const signed = await createStorageSignedUrl(supabase, AVATAR_BUCKET, extractedPath, expiresInSeconds)
      if (signed) return signed
    } catch {
      /* fallback ke resolveReadableStorageUrl */
    }
  }
  return (await resolveReadableStorageUrl(supabase, raw, expiresInSeconds)) || raw
}

/**
 * Hapus foto profil pegawai dari Supabase Storage secara akurat (mengupas `?token=...`).
 * Mengembalikan objek hasil { ok, skipped, removedPath, error }.
 */
export async function deleteStaffPhotoDetailed(staff, photoUrlOrPath) {
  const candidate = photoUrlOrPath || staff?.fotoPath || staff?.foto_path || staff?.foto || staff?.foto_url || ''
  if (!candidate) return { ok: true, skipped: true, removedPath: '', error: null }

  const storagePath = extractAvatarStoragePath(candidate)
  if (!storagePath) {
    // Data URL / lokal saja — tidak ada file remote untuk dihapus.
    return { ok: true, skipped: true, removedPath: '', error: null }
  }

  if (!isSupabaseConfigured || !supabase) {
    return { ok: true, skipped: true, removedPath: storagePath, error: null }
  }

  try {
    const { error } = await supabase.storage.from(AVATAR_BUCKET).remove([storagePath])
    if (error) {
      console.warn('[photoStorageService] Gagal menghapus file dari Supabase Storage:', error.message)
      return { ok: false, skipped: false, removedPath: storagePath, error: error.message }
    }
    return { ok: true, skipped: false, removedPath: storagePath, error: null }
  } catch (err) {
    console.warn('[photoStorageService] Exception saat hapus file:', err?.message || err)
    return { ok: false, skipped: false, removedPath: storagePath, error: err?.message || 'Gagal menghapus foto.' }
  }
}

/**
 * Wrapper kompatibilitas lama yang mengembalikan boolean keberhasilan.
 */
export async function deleteStaffPhoto(staff, photoUrl) {
  const result = await deleteStaffPhotoDetailed(staff, photoUrl)
  return result.ok
}
