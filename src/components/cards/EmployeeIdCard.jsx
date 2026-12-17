import { useState } from 'react'
import { motion } from 'framer-motion'
import QRCodeSvg from './QRCodeSvg.jsx'
import BarcodeSvg from './BarcodeSvg.jsx'
import { UnitLogo } from './CardLogos.jsx'
import {
  cardPhotoOf, formatDateID, CARD_QR_PREFIX_LABEL,
} from '../../data/employeeCard.js'
import { cardPalette, paletteToCssVars } from '../../data/cardPalette.js'
import { useAppearanceOptional } from '../../context/AppearanceContext.jsx'
import { SP_EASE_OUT } from '../ui/motion-primitives.jsx'

/**
 * Kartu ID Pegawai PVC CR80 dalam orientasi POTRAIT (53.98 x 85.60 mm).
 *
 * Kartu berdua muka mengikuti referensi desain modern:
 *   - Muka depan    : slot lanyard tengah atas, header Logo Unit + Yayasan,
 *                     pola watermark opasitas logo Yayasan, foto berwarna
 *                     asli tepat di tengah, nama lengkap, pil aksen, jabatan,
 *                     NIY/NIP minimalis, serta satu nama sekolah di footer.
 *   - Muka belakang : latar soft-tinted + aksen geometris sudut + pola
 *                     watermark opasitas logo Yayasan, Logo Unit, QR Code
 *                     22.2 mm, pil "Attin Smartschool System · SCAN KIOS", Scan Batang / Barcode
 *                     Code-128 di panel putih bersih, serta gelombang berlapis
 *                     modern dengan wordmark di bagian bawah.
 *
 * Seluruh ukuran memakai satuan `em` yang skalanya berasal dari lebar kartu
 * (lihat .sp-idcard di index.css + CARD_GEOMETRY di data/employeeCard.js).
 */

const WATERMARK_ROWS = [0, 1, 2, 3, 4, 5]
const WATERMARK_COLS = [0, 1, 2, 3]

/**
 * Pola watermark berulang logo Yayasan beropasitas halus hanya pada muka
 * belakang, tersusun lurus dan sejajar dalam kisi rapi.
 */
function YayasanWatermark({ logoUrl }) {
  const src = String(logoUrl || '/icons/logo-simpeg.png').trim()
  const [failed, setFailed] = useState(false)

  if (!src || failed) {
    return (
      <div
        className="sp-card-watermark pointer-events-none absolute inset-0 overflow-hidden select-none"
        aria-hidden="true"
      >
        <div className="grid h-full w-full grid-cols-4 grid-rows-6 place-items-center p-[0.65em]">
          {WATERMARK_ROWS.flatMap((r) =>
            WATERMARK_COLS.map((c) => (
              <svg
                key={`${r}-${c}`}
                viewBox="0 0 24 24"
                className="h-[2.3em] w-[2.3em]"
                style={{
                  color: 'var(--card-primary)',
                  opacity: 0.06,
                }}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <polygon points="12,2 15,9 22,9 17,14 19,21 12,17 5,21 7,14 2,9 9,9" />
              </svg>
            )),
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      className="sp-card-watermark pointer-events-none absolute inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      <div
        className="grid h-full w-full grid-cols-4 grid-rows-6 place-items-center p-[0.65em]"
        style={{
          opacity: 0.065,
          mixBlendMode: 'multiply',
        }}
      >
        {WATERMARK_ROWS.flatMap((r) =>
          WATERMARK_COLS.map((c) => (
            <img
              key={`${r}-${c}`}
              src={src}
              alt=""
              onError={() => setFailed(true)}
              className="h-[2.8em] w-[2.8em] object-contain"
              style={{
                filter: 'grayscale(100%) contrast(120%)',
              }}
            />
          )),
        )}
      </div>
    </div>
  )
}

/** Dekorasi geometris modern pada muka depan (faset diagonal + halo tengah, tanpa watermark). */
function FrontDecor() {
  return (
    <>
      {/* Halo aksen lembut tepat di belakang foto tengah & sorotan bawah */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(85% 44% at 50% 38%, var(--card-accent-soft) 0%, transparent 72%), radial-gradient(95% 50% at 12% 100%, rgba(255,255,255,0.10) 0%, transparent 60%)',
        }}
        aria-hidden="true"
      />
      {/* Tekstur titik mikro halus di bagian atas */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.18) 0.55px, transparent 0)',
          backgroundSize: '1.05em 1.05em',
          opacity: 0.42,
          maskImage: 'linear-gradient(170deg, #000 0%, transparent 44%)',
          WebkitMaskImage: 'linear-gradient(170deg, #000 0%, transparent 44%)',
        }}
        aria-hidden="true"
      />
      {/* Faset geometris modern: sudut kanan-atas & lengkung aksen */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 100 160"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {/* Faset gelap kanan-atas */}
        <polygon points="56,0 100,0 100,48" fill="var(--card-primary-strong)" opacity="0.45" />
        <polygon points="74,0 100,0 100,26" fill="var(--card-light)" opacity="0.08" />
        {/* Lengkung aksen terang menyapu di belakang foto tengah */}
        <path
          d="M 100,34 C 76,40 72,74 100,82 Z"
          fill="var(--card-accent)"
          opacity="0.28"
        />
        {/* Faset miring gelap di bawah untuk kontras teks putih */}
        <polygon points="0,118 100,96 100,160 0,160" fill="var(--card-primary-strong)" opacity="0.34" />
        <polyline
          points="56,0 100,48"
          fill="none"
          stroke="var(--card-accent)"
          strokeWidth="0.65"
          opacity="0.48"
        />
      </svg>
    </>
  )
}

/** Dekorasi geometris lembut pada bagian atas muka belakang (selaras dengan muka depan). */
function BackDecor({ logoUrl }) {
  return (
    <>
      <YayasanWatermark logoUrl={logoUrl} />
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 100 160"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {/* Faset sudut kiri-atas & kanan-atas yang ringan */}
        <polygon points="0,0 28,0 0,20" fill="var(--card-accent)" opacity="0.16" />
        <polygon points="62,0 100,0 100,32" fill="var(--card-primary)" opacity="0.08" />
        <polyline
          points="62,0 100,32"
          fill="none"
          stroke="var(--card-accent)"
          strokeWidth="0.65"
          opacity="0.45"
        />
      </svg>
    </>
  )
}

/** Gelombang berlapis 3 tingkat di kaki muka belakang (gaya modern referensi). */
function BackWave() {
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 bottom-0 w-full"
      style={{ height: 'var(--sp-wave)' }}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {/* Lapisan 1: pita aksen terang di puncak gelombang */}
      <path
        d="M0,26 C26,48 56,16 100,4 L100,100 L0,100 Z"
        fill="var(--card-accent)"
        opacity="0.88"
      />
      {/* Lapisan 2: gelombang tengah warna tema utama */}
      <path
        d="M0,36 C28,54 62,28 100,14 L100,100 L0,100 Z"
        fill="var(--card-wave)"
      />
      {/* Lapisan 3: dasar gelombang gelap untuk keterbacaan wordmark */}
      <path
        d="M0,48 C30,62 66,38 100,26 L100,100 L0,100 Z"
        fill="var(--card-primary-deep)"
      />
    </svg>
  )
}

/** Muka depan: Logo Unit, Foto Full Color di tengah, Nama, Jabatan, NIY/NIP, dan satu Unit di footer. */
function CardFront({ row, settings, unit, palette }) {
  const { staff } = row
  const photo = cardPhotoOf(staff)
  const [photoFailed, setPhotoFailed] = useState(false)
  const initials = row.initials || staff.name
  const namaUnit = unit?.nama || staff.unit || settings?.namaAplikasi || 'Attin Smartschool System'
  const namaYayasan = settings?.namaYayasan || 'Yayasan Islam Attin Indonesia'

  return (
    <div
      className="sp-idcard sp-card-front relative flex h-full w-full flex-col overflow-hidden"
      style={{
        ...paletteToCssVars(palette),
        background:
          'linear-gradient(155deg, var(--card-primary) 0%, var(--card-primary-deep) 68%, var(--card-primary-strong) 100%)',
        color: 'var(--card-on-primary)',
      }}
    >
      <FrontDecor />

      {/* Lubang klip lanyard di tengah atas */}
      <span
        className="pointer-events-none absolute left-1/2 z-[3] -translate-x-1/2"
        style={{
          top: 'var(--sp-slot-top)',
          width: 'var(--sp-slot-w)',
          height: 'var(--sp-slot-h)',
          borderRadius: '9999px',
          background: 'rgba(10, 12, 24, 0.44)',
          boxShadow: 'inset 0 0.08em 0.14em rgba(0,0,0,0.45), 0 0 0 0.07em rgba(255,255,255,0.22)',
        }}
        aria-hidden="true"
      />

      {/* Header: Logo Unit + Nama Unit & Yayasan */}
      <div
        className="relative z-[2] flex shrink-0 items-center justify-center gap-[0.55em]"
        style={{
          marginTop: 'var(--sp-header-top)',
          height: 'var(--sp-header)',
          paddingInline: 'var(--sp-pad-x)',
        }}
      >
        <span
          className="flex shrink-0 items-center justify-center overflow-hidden bg-white"
          style={{
            width: 'var(--sp-logo)',
            height: 'var(--sp-logo)',
            borderRadius: '0.62em',
            boxShadow: '0 0.2em 0.55em rgba(0,0,0,0.28)',
          }}
        >
          <UnitLogo
            unit={unit}
            settings={settings}
            className="h-full w-full object-contain p-[0.16em]"
          />
        </span>
        <div className="flex min-w-0 flex-col leading-tight">
          <span
            className="truncate font-bold tracking-[-0.01em] text-white"
            style={{ fontSize: 'var(--sp-header-title)' }}
            title={namaUnit}
          >
            {namaUnit}
          </span>
          <span
            className="truncate font-medium tracking-[0.02em] text-white/75"
            style={{ fontSize: 'var(--sp-header-label)', marginTop: '0.12em' }}
            title={namaYayasan}
          >
            {namaYayasan}
          </span>
        </div>
      </div>

      {/* Area tengah: Teks aksen vertikal kiri + Foto berwarna tepat di tengah */}
      <div className="relative z-[2] flex shrink-0 items-center justify-center" style={{ marginTop: '0.5em' }}>
        {/* Teks vertikal tipis di tepi kiri (gaya majalah modern seperti referensi) */}
        <span
          className="pointer-events-none absolute font-semibold uppercase tracking-[0.24em] text-white/40"
          style={{
            left: 'var(--sp-side-text-x)',
            top: '50%',
            transform: 'translateY(-50%) rotate(180deg)',
            writingMode: 'vertical-rl',
            fontSize: 'var(--sp-side-text)',
            maxHeight: 'calc(var(--sp-photo-h) - 1.2em)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          aria-hidden="true"
        >
          {staff.role || 'PEGAWAI'}
        </span>

        {/* Bingkai Foto Pegawai — TEPAT DI TENGAH & BERWARNA ASLI */}
        <div
          className="relative mx-auto shrink-0 overflow-hidden"
          style={{
            width: 'var(--sp-photo-w)',
            height: 'var(--sp-photo-h)',
            borderRadius: 'var(--sp-photo-radius)',
            borderWidth: 'var(--sp-photo-border)',
            borderStyle: 'solid',
            borderColor: 'rgba(255,255,255,0.88)',
            background: 'rgba(255,255,255,0.14)',
            boxShadow:
              '0 0.65em 1.4em rgba(0,0,0,0.36), 0 0 0 0.22em rgba(255,255,255,0.14)',
          }}
        >
          {photo && !photoFailed ? (
            <img
              src={photo}
              alt={`Foto ${staff.name}`}
              onError={() => setPhotoFailed(true)}
              className="h-full w-full object-cover object-top"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-[0.35em] bg-white text-[var(--card-primary)]">
              <svg className="h-[3.2em] w-[3.2em] opacity-85" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.4 0-8 2.7-8 6v2h16v-2c0-3.3-3.6-6-8-6Z" />
              </svg>
              <span className="font-extrabold leading-none tracking-[0.06em]" style={{ fontSize: '1.25em' }}>
                {String(initials).slice(0, 2)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Blok Identitas rata tengah di bawah foto */}
      <div
        className="relative z-[2] flex min-h-0 flex-1 flex-col items-center justify-center text-center"
        style={{ paddingInline: 'var(--sp-pad-x)', paddingBlock: '0.45em' }}
      >
        <h3
          className="line-clamp-2 font-extrabold leading-[1.16] tracking-[-0.02em] text-white"
          style={{
            fontSize: 'var(--sp-name)',
            textWrap: 'balance',
            textShadow: '0 0.08em 0.22em rgba(0,0,0,0.28)',
          }}
          title={staff.name}
        >
          {staff.name}
        </h3>

        {/* Pil aksen bergradien tepat di tengah bawah nama */}
        <span
          className="mt-[var(--sp-pill-gap)] shrink-0 rounded-full"
          style={{
            width: 'var(--sp-pill-w)',
            height: 'var(--sp-pill)',
            background: 'linear-gradient(90deg, var(--card-accent) 0%, rgba(255,255,255,0.95) 100%)',
            boxShadow: '0 0 0.45em var(--card-accent-soft)',
          }}
          aria-hidden="true"
        />

        {/* Posisi / Jabatan */}
        <p
          className="mt-[var(--sp-pill-gap)] line-clamp-2 max-w-full font-bold uppercase leading-[1.22] tracking-[0.09em] text-white/90"
          style={{ fontSize: 'var(--sp-role)' }}
          title={staff.role}
        >
          {staff.role || '-'}
        </p>

        {/* Kapsul minimalis NIY & NIP */}
        <div
          className="mt-[0.55em] inline-flex max-w-full flex-wrap items-center justify-center gap-x-[0.55em] gap-y-[0.18em] rounded-full px-[0.8em] py-[0.22em]"
          style={{
            fontSize: 'var(--sp-meta)',
            background: 'rgba(255,255,255,0.12)',
            border: '0.07em solid rgba(255,255,255,0.22)',
          }}
        >
          <span className="inline-flex items-baseline gap-[0.3em]">
            <span className="font-bold uppercase tracking-[0.12em] text-[var(--card-accent)]">NIY</span>
            <span className="font-mono font-semibold text-white">{staff.niy || '-'}</span>
          </span>
          {staff.nip ? (
            <span className="inline-flex items-baseline gap-[0.3em]">
              <span className="text-white/40" aria-hidden="true">·</span>
              <span className="font-bold uppercase tracking-[0.12em] text-[var(--card-accent)]">NIP</span>
              <span className="font-mono font-semibold text-white">{staff.nip}</span>
            </span>
          ) : null}
        </div>
      </div>

      {/* Pita unit di kaki kartu — hanya satu identitas sekolah rata tengah */}
      <div
        className="relative z-[2] flex shrink-0 items-center justify-center"
        style={{
          height: 'var(--sp-valid-bar)',
          paddingInline: 'var(--sp-pad-x)',
          color: 'var(--card-ink)',
          background: 'rgba(255,255,255,0.96)',
          borderTop: '0.16em solid var(--card-accent)',
        }}
      >
        <span
          className="truncate text-center font-bold tracking-[0.01em]"
          style={{ fontSize: 'var(--sp-valid-value)', color: 'var(--card-ink)' }}
          title={unit?.nama || staff.unit || '-'}
        >
          {unit?.nama || staff.unit || '-'}
        </span>
      </div>
    </div>
  )
}

/** Muka belakang: latar soft-tinted, watermark logo Yayasan, aksen geometris, QR 22.2 mm, Scan Batang, dan Wave berlapis. */
function CardBack({ row, settings, unit, palette }) {
  const { staff, card, qr, barcode } = row
  const namaAplikasi = settings?.namaAplikasi || 'Attin Smartschool System'
  const tagline = settings?.tagline || 'Sistem Presensi Kepegawaian Terpadu'
  const namaUnit = unit?.nama || staff.unit || namaAplikasi
  const wordmarkFontSize =
    namaAplikasi.length > 18
      ? 'calc(var(--sp-em) * 1.15)'
      : namaAplikasi.length > 10
        ? 'calc(var(--sp-em) * 1.65)'
        : 'var(--sp-wordmark)'

  return (
    <div
      className="sp-idcard sp-card-back relative flex h-full w-full flex-col overflow-hidden"
      style={{
        ...paletteToCssVars(palette),
        background: 'linear-gradient(180deg, var(--card-soft) 0%, #ffffff 58%)',
        color: 'var(--card-ink)',
        boxShadow: 'inset 0 0 0 0.08em rgba(15, 23, 42, 0.08)',
      }}
    >
      <BackDecor logoUrl={settings?.logo} />
      <BackWave />

      {/* Lubang klip lanyard di tengah atas */}
      <span
        className="pointer-events-none absolute left-1/2 z-[3] -translate-x-1/2"
        style={{
          top: 'var(--sp-slot-top)',
          width: 'var(--sp-slot-w)',
          height: 'var(--sp-slot-h)',
          borderRadius: '9999px',
          background: 'rgba(15, 23, 42, 0.14)',
          boxShadow: 'inset 0 0.07em 0.12em rgba(0,0,0,0.2)',
        }}
        aria-hidden="true"
      />

      {/* Header kompak di atas QR: Logo Unit + Nama Unit */}
      <div
        className="relative z-[2] flex shrink-0 items-center justify-center gap-[0.42em]"
        style={{
          marginTop: 'var(--sp-header-top)',
          paddingInline: 'var(--sp-pad-x)',
        }}
      >
        <span
          className="flex shrink-0 items-center justify-center overflow-hidden rounded-[0.48em] bg-white"
          style={{
            width: 'var(--sp-back-logo)',
            height: 'var(--sp-back-logo)',
            boxShadow: '0 0.1em 0.35em rgba(15,23,42,0.12)',
            border: '0.07em solid var(--card-border)',
          }}
        >
          <UnitLogo
            unit={unit}
            settings={settings}
            className="h-full w-full object-contain p-[0.12em]"
          />
        </span>
        <span
          className="truncate font-bold tracking-[-0.01em]"
          style={{ fontSize: 'var(--sp-back-title)', color: 'var(--card-ink)' }}
          title={namaUnit}
        >
          {namaUnit}
        </span>
      </div>

      {/* Kode QR 22.2 mm (panel putih solid menjaga quiet zone 4 modul dari watermark) */}
      <div className="relative z-[2] flex shrink-0 flex-col items-center" style={{ marginTop: '0.5em' }}>
        <div
          className="rounded-[0.85em] bg-white p-[0.28em]"
          style={{
            border: '0.08em solid var(--card-border)',
            boxShadow: '0 0.35em 0.9em rgba(15, 23, 42, 0.08)',
          }}
        >
          <QRCodeSvg
            value={qr}
            title={`QR ${staff.name}`}
            className="h-[var(--sp-qr)] w-[var(--sp-qr)] text-black"
          />
        </div>

        {/* Pil aksen ala tombol "CONNECT" pada gambar referensi */}
        <span
          className="mt-[var(--sp-qr-label-gap)] inline-flex max-w-[92%] items-center justify-center rounded-full font-bold uppercase tracking-[0.04em] text-white whitespace-nowrap"
          style={{
            minWidth: 'var(--sp-back-pill-w)',
            height: 'var(--sp-back-pill-h)',
            paddingInline: '0.7em',
            fontSize: 'var(--sp-qr-label)',
            background: 'linear-gradient(90deg, var(--card-primary) 0%, var(--card-accent) 100%)',
            boxShadow: '0 0.2em 0.55em var(--card-accent-soft)',
          }}
        >
          {CARD_QR_PREFIX_LABEL} · Scan Kios
        </span>
      </div>

      {/* Scan Batang / Barcode Code-128 (panel putih solid agar tetap tajam di atas watermark) */}
      <div
        className="relative z-[2] flex shrink-0 flex-col items-center"
        style={{ marginTop: '0.48em', paddingInline: 'var(--sp-pad-x)' }}
      >
        <div
          className="flex flex-col items-center rounded-[0.65em] bg-white px-[0.45em] py-[0.26em]"
          style={{
            border: '0.07em solid var(--card-border)',
            boxShadow: '0 0.25em 0.65em rgba(15, 23, 42, 0.06)',
          }}
        >
          <BarcodeSvg
            value={barcode}
            className="h-[var(--sp-barcode-h)] w-[var(--sp-barcode-w)] text-black"
          />
          <span
            className="font-mono font-bold tracking-[0.18em]"
            style={{ fontSize: 'var(--sp-barcode-text)', color: 'var(--card-ink)', marginTop: '0.12em' }}
          >
            {barcode}
          </span>
        </div>
      </div>

      {/* Wordmark + Tagline + Nomor Kartu di dalam gelombang bawah */}
      <div
        className="relative z-[2] mt-auto flex flex-col items-center justify-end text-center"
        style={{
          minHeight: 'var(--sp-wave)',
          paddingInline: 'var(--sp-pad-x)',
          paddingBottom: '0.95em',
        }}
      >
        <h4
          className="max-w-[94%] font-black uppercase leading-[1.12] tracking-[-0.02em] text-white [text-wrap:balance]"
          style={{
            fontSize: wordmarkFontSize,
            textShadow: '0 0.08em 0.24em rgba(0,0,0,0.28)',
          }}
        >
          {namaAplikasi}
        </h4>
        <p
          className="mt-[0.32em] max-w-[92%] truncate font-medium leading-tight text-white/80"
          style={{ fontSize: 'var(--sp-tagline)' }}
        >
          {tagline}
        </p>

        {/* Nomor kartu & tanggal terbit */}
        <div
          className="mt-[0.8em] flex w-full items-center justify-between gap-[0.5em]"
          style={{ fontSize: 'var(--sp-card-id)' }}
        >
          <span className="font-mono font-semibold text-white/80">{card.id}</span>
          <span className="font-semibold uppercase tracking-[0.1em] text-white/80">
            Terbit {formatDateID(card.issued_date)}
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * Kartu untuk ditampilkan di layar (dibungkus checkbox selectable).
 * Muka depan dan muka belakang ditampilkan berdampingan — persis seperti kedua
 * gambar referensi yang memamerkan sisi depan dan sisi belakang kartu.
 */
export function EmployeeIdCard({ row, settings, units, selected, onToggle, selectable = true }) {
  const unit = units.find((u) => u.id === row.staff.unitId)
  const cardId = `id-card-${row.staff.id}`
  const { colorTheme } = useAppearanceOptional()
  const palette = cardPalette(colorTheme)

  return (
    <motion.div
      layout="position"
      transition={{ duration: 0.2, ease: SP_EASE_OUT }}
      className="flex flex-col gap-space-xs"
    >
      <div
        className={`sp-card-hover mx-auto flex w-full max-w-[460px] items-stretch justify-center gap-3 rounded-xl transition-[box-shadow,transform] duration-200 ${
          selected ? 'ring-2 ring-secondary ring-offset-2 ring-offset-surface' : ''
        }`}
      >
        {/* Tiap muka adalah container query-nya sendiri, supaya satuan "em"
            kartu dihitung dari lebar kartu — bukan lebar sepasang kartu. */}
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <div
            className="sp-card-frame w-full overflow-hidden rounded-lg shadow-sm ring-1 ring-border/60"
            style={{ aspectRatio: '53.98 / 85.6' }}
          >
            <CardFront row={row} settings={settings} unit={unit} palette={palette} />
          </div>
          <span className="text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Tampak Depan
          </span>
        </div>
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <div
            className="sp-card-frame w-full overflow-hidden rounded-lg shadow-sm ring-1 ring-border/60"
            style={{ aspectRatio: '53.98 / 85.6' }}
          >
            <CardBack row={row} settings={settings} unit={unit} palette={palette} />
          </div>
          <span className="text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Tampak Belakang
          </span>
        </div>
      </div>

      {selectable && (
        <div className="mx-auto flex w-full max-w-[460px] items-center justify-between gap-2 px-0.5">
          <label className="flex cursor-pointer select-none items-center gap-2 text-on-surface-variant">
            <input
              id={cardId}
              type="checkbox"
              checked={Boolean(selected)}
              onChange={() => onToggle?.(row.staff.id)}
              className="w-4 h-4 rounded border-outline/40 text-secondary focus:ring-2 focus:ring-secondary/40 cursor-pointer"
            />
            <span className="font-body-sm-medium text-body-sm-medium text-on-surface-variant">
              Pilih kartu
            </span>
          </label>
          <span className="font-mono text-[11px] text-outline">{row.card.id}</span>
        </div>
      )}
    </motion.div>
  )
}

/**
 * Kartu untuk area cetak: dikunci 53.98 x 85.6 mm, tanpa kontrol UI.
 *
 * `width` dipakai saat kartu ditampilkan di layar pada lebar sembarang
 * (mis. pratinjau mobile). Lebar asli dalam mm tetap dipakai ketika printing.
 */
export function EmployeeIdCardPrint({ row, settings, units, side = 'front', width, palette: paletteProp }) {
  const unit = units.find((u) => u.id === row.staff.unitId)
  const { colorTheme } = useAppearanceOptional()
  const palette = paletteProp || cardPalette(colorTheme)

  return (
    <div
      className="sp-card-frame shrink-0 overflow-hidden"
      style={width
        ? { width, height: 'auto', aspectRatio: '53.98 / 85.6' }
        : { width: '53.98mm', height: '85.6mm' }}
    >
      {side === 'back' ? (
        <CardBack row={row} settings={settings} unit={unit} palette={palette} />
      ) : (
        <CardFront row={row} settings={settings} unit={unit} palette={palette} />
      )}
    </div>
  )
}

export { CardFront, CardBack }
