import QRCodeSvg from './QRCodeSvg.jsx'
import BarcodeSvg from './BarcodeSvg.jsx'
import { YayasanLogo, UnitLogo } from './CardLogos.jsx'
import { cardPhotoOf, formatDateID, CARD_QR_PREFIX_LABEL } from '../../data/employeeCard.js'
import { cardPalette, paletteToCssVars } from '../../data/cardPalette.js'
import { useAppearanceOptional } from '../../context/AppearanceContext.jsx'

/**
 * Kartu ID Pegawai PVC CR80 dalam orientasi POTRAIT (53.98 x 85.60 mm).
 *
 * Kartu ini BERDUA MUKA, seperti dua gambar referensi:
 *   - Muka depan : foto, nama, jabatan, NIY/NIP, badge status, logo, pita
 *                  validitas. Tanpa QR dan tanpa barcode.
 *   - Muka belakang : QR Code 22 mm + barcode + wordmark + wave. Tanpa foto.
 *
 * Seluruh ukuran memakai satuan `em` yang skalanya berasal dari lebar kartu
 * (lihat .sp-idcard di index.css + CARD_GEOMETRY di data/employeeCard.js).
 * Konsekuensinya komponen yang sama bisa dipakai dua kali tanpa prop berbeda:
 *   - di layar : bungkusnya mengikuti lebar kolom grid,
 *   - di cetak : bungkusnya dikunci 53.98mm x 85.60mm (skala 1:1 ke kertas).
 *
 * Warna diambil dari palet tema aktif (src/data/cardPalette.js) sehingga DOM
 * dan PDF memakai warna yang persis sama — kartu ikut tema aplikasi seperti
 * pada contoh referensi (ungu & hijau).
 *
 * Tidak ada data dummy: foto, nama, jabatan, NIY, unit, dan masa berlaku
 * semuanya berasal dari data pegawai + tabel employee_card.
 */

/**
 * Dekorasi latar modern: glow lembut + garis diagonal tipis.
 *
 * Gaya lama memakai dua polygon besar dengan opacity tinggi sehingga terlihat
 * datar dan "berat". Versi ini memakai:
 *   - dua glow radial (aksen) di sudut, memberi kesan cahaya/kedalaman,
 *   - satu pita diagonal transparan yang sangat tipis di kanan-atas,
 *   - grid titik halus supaya permukaan tidak terasa kosong.
 * Semua memakai CSS var dan opacity rendah sehingga terbaca di atas warna
 * apa pun (ungu, hijau, biru, dst) dan tetap tercetak dengan baik.
 */
function CardDecor({ variant }) {
  const isFront = variant === 'front'
  return (
    <>
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: isFront
            ? 'radial-gradient(120% 80% at 88% 6%, var(--card-accent-soft) 0%, transparent 52%), radial-gradient(90% 60% at 0% 100%, rgba(255,255,255,0.16) 0%, transparent 55%)'
            : 'radial-gradient(100% 70% at 50% 0%, var(--card-accent-soft) 0%, transparent 58%), radial-gradient(80% 60% at 100% 100%, rgba(0,0,0,0.22) 0%, transparent 60%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.18) 0.6px, transparent 0)',
          backgroundSize: '1.1em 1.1em',
          opacity: 0.5,
          maskImage: isFront
            ? 'linear-gradient(160deg, #000 0%, transparent 46%)'
            : 'linear-gradient(200deg, #000 0%, transparent 40%)',
          WebkitMaskImage: isFront
            ? 'linear-gradient(160deg, #000 0%, transparent 46%)'
            : 'linear-gradient(200deg, #000 0%, transparent 40%)',
        }}
        aria-hidden="true"
      />
      {/* Pita diagonal tipis di kanan-atas */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <polygon points="100,0 100,34 70,0" fill="var(--card-light)" opacity="0.08" />
        <polyline
          points="62,0 100,44"
          fill="none"
          stroke="var(--card-accent)"
          strokeWidth="0.7"
          opacity="0.55"
        />
      </svg>
    </>
  )
}

/**
 * Gelombang di kaki muka belakang — bentuk wave yang meniru contoh "three
 * wise" (wordmark "MEDIA" berdiri di atas wave ungu).
 */
function BackWave() {
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 bottom-0 w-full"
      style={{ height: 'var(--sp-wave)' }}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M0,58 C22,34 44,44 62,30 C78,18 92,26 100,20 L100,100 L0,100 Z"
        fill="var(--card-wave)"
      />
      <path
        d="M0,72 C24,52 46,62 66,48 C82,37 93,44 100,39 L100,100 L0,100 Z"
        fill="var(--card-primary-deep)"
        opacity="0.85"
      />
    </svg>
  )
}

/** Muka depan: foto + identitas + logo. Tanpa QR, tanpa barcode. */
function CardFront({ row, settings, unit, palette }) {
  const { staff, card } = row
  const photo = cardPhotoOf(staff)
  const initials = row.initials || staff.name
  const namaAplikasi = settings?.namaAplikasi || 'SIMPEG'
  const namaYayasan = settings?.namaYayasan || 'Yayasan Islam Attin Indonesia'

  return (
    <div
      className="sp-idcard sp-card-front relative flex h-full w-full flex-col overflow-hidden"
      style={{
        ...paletteToCssVars(palette),
        background:
          'linear-gradient(158deg, var(--card-primary) 0%, var(--card-primary-deep) 62%, var(--card-primary-strong) 100%)',
        color: 'var(--card-on-primary)',
      }}
    >
      <CardDecor variant="front" />

      {/* Header: chip logo + wordmark aplikasi */}
      <div
        className="relative z-[1] flex shrink-0 items-center justify-between"
        style={{ height: 'var(--sp-header)', paddingInline: 'var(--sp-pad-x)' }}
      >
        <div className="flex min-w-0 items-center gap-[0.5em]">
          <span
            className="flex shrink-0 items-center justify-center overflow-hidden bg-white"
            style={{
              width: 'var(--sp-logo)',
              height: 'var(--sp-logo)',
              borderRadius: '0.7em',
              boxShadow: '0 0.15em 0.5em rgba(0,0,0,0.28)',
            }}
          >
            <YayasanLogo
              settings={settings}
              inkClass="text-[var(--card-primary)]"
              className="h-full w-full object-contain p-[0.15em]"
            />
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span
              className="truncate font-semibold uppercase tracking-[0.2em] text-white/60"
              style={{ fontSize: 'var(--sp-header-label)' }}
            >
              Kartu Identitas
            </span>
            <span
              className="truncate font-bold leading-tight tracking-[-0.01em] text-white"
              style={{ fontSize: 'var(--sp-header-title)' }}
              title={namaAplikasi}
            >
              {namaAplikasi}
            </span>
          </span>
        </div>
        <UnitLogo
          unit={unit}
          className="h-[var(--sp-logo)] w-[var(--sp-logo)] shrink-0 rounded-full ring-1 ring-white/25"
        />
      </div>

      {/* Slot lanyard — seperti klip pada kedua gambar referensi */}
      <span
        className="absolute left-1/2 z-[2] -translate-x-1/2 bg-black/25"
        style={{
          top: 'calc(var(--sp-header) - 0.2em)',
          width: 'var(--sp-slot-w)',
          height: 'var(--sp-slot-h)',
          borderRadius: '9999px',
        }}
        aria-hidden="true"
      />

      {/* Blok foto + identitas */}
      <div className="relative z-[1] flex min-h-0 flex-1 flex-col px-[var(--sp-pad-x)]">
        {/* Teks vertikal jabatan di tepi kiri (contoh: "DESIGNER" / "minim care") */}
        <span
          className="absolute font-semibold uppercase tracking-[0.22em] text-white/55"
          style={{
            left: 'var(--sp-side-text-x)',
            top: 'calc(var(--sp-header) + 0.4em)',
            writingMode: 'vertical-rl',
            fontSize: 'var(--sp-side-text)',
            maxHeight: 'calc(var(--sp-photo-h) - 0.8em)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={staff.role}
        >
          {staff.role || 'Pegawai'}
        </span>

        {/* Foto di sudut kanan-atas */}
        <div className="flex min-h-0 flex-1 justify-end">
          <div
            className="relative shrink-0 overflow-hidden"
            style={{
              width: 'var(--sp-photo-w)',
              height: 'var(--sp-photo-h)',
              borderRadius: 'var(--sp-photo-radius)',
              borderWidth: 'var(--sp-photo-border)',
              borderStyle: 'solid',
              borderColor: 'rgba(255,255,255,0.55)',
              background: 'rgba(255,255,255,0.12)',
              boxShadow: '0 0.5em 1.2em rgba(0,0,0,0.32), inset 0 0 0 1px rgba(255,255,255,0.12)',
            }}
          >
            {photo ? (
              <img
                src={photo}
                alt={`Foto ${staff.name}`}
                className="h-full w-full object-cover"
                style={{ filter: 'grayscale(100%) contrast(108%)' }}
              />
            ) : (
              // Pegawai tanpa foto: monogram inisial + siluet, sama dengan
              // avatar tabel Data Guru/Pegawai supaya konsisten dengan
              // halaman lain. SVG inline (bukan icon font) agar ikut tercetak.
              <div className="flex h-full w-full flex-col items-center justify-center gap-[0.3em] bg-white text-[var(--card-primary)]">
                <svg className="h-[2.4em] w-[2.4em]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.4 0-8 2.7-8 6v2h16v-2c0-3.3-3.6-6-8-6Z" />
                </svg>
                <span className="font-semibold leading-none tracking-[0.04em]" style={{ fontSize: '1.1em' }}>
                  {String(initials).slice(0, 2)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Identitas di bawah foto */}
        <div className="flex flex-col" style={{ marginTop: 'var(--sp-gap)' }}>
          <h3
            className="font-extrabold leading-[1.14] tracking-[-0.02em] text-white"
            style={{ fontSize: 'var(--sp-name)', textShadow: '0 0.06em 0.18em rgba(0,0,0,0.22)' }}
            title={staff.name}
          >
            {staff.name}
          </h3>

          {/* Pil aksen di bawah nama — bergradien + glow halus */}
          <span
            className="mt-[var(--sp-pill-gap)] self-start rounded-full"
            style={{
              width: 'var(--sp-pill-w)',
              height: 'var(--sp-pill)',
              background: 'linear-gradient(90deg, var(--card-accent) 0%, rgba(255,255,255,0.92) 100%)',
              boxShadow: '0 0 0.4em var(--card-accent-soft)',
            }}
            aria-hidden="true"
          />

          <p
            className="truncate font-semibold uppercase leading-[1.25] tracking-[0.08em] text-white/80"
            style={{ fontSize: 'var(--sp-role)', marginTop: 'var(--sp-pill-gap)' }}
            title={staff.role}
          >
            {staff.role || '-'}
          </p>

          <dl
            className="flex flex-col gap-[0.08em] leading-[1.25]"
            style={{ fontSize: 'var(--sp-meta)', marginTop: '0.45em' }}
          >
            <div className="flex items-baseline gap-[0.3em]">
              <dt className="w-[2.6em] shrink-0 font-bold uppercase tracking-[0.14em] text-[var(--card-accent)]">NIY</dt>
              <dd className="truncate font-mono font-semibold text-white">{staff.niy || '-'}</dd>
            </div>
            {staff.nip ? (
              <div className="flex items-baseline gap-[0.3em]">
                <dt className="w-[2.6em] shrink-0 font-bold uppercase tracking-[0.14em] text-[var(--card-accent)]">NIP</dt>
                <dd className="truncate font-mono font-semibold text-white">{staff.nip}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      </div>

      {/* Pita identitas di kaki kartu — panel putih lembut dengan garis aksen */}
      <div
        className="relative z-[1] flex shrink-0 items-center justify-between gap-[0.6em] px-[var(--sp-pad-x)]"
        style={{
          height: 'var(--sp-valid-bar)',
          color: 'var(--card-ink)',
          background: 'rgba(255,255,255,0.94)',
          borderTop: '0.18em solid var(--card-accent)',
        }}
      >
        <span
          className="truncate font-semibold uppercase tracking-[0.16em]"
          style={{ fontSize: 'var(--sp-valid-label)', color: 'var(--card-muted)' }}
        >
          Unit
        </span>
        <span
          className="truncate text-right font-bold"
          style={{ fontSize: 'var(--sp-valid-value)', color: 'var(--card-ink)' }}
          title={unit?.nama || staff.unit || '-'}
        >
          {unit?.nama || staff.unit || '-'}
        </span>
      </div>
    </div>
  )
}

/** Muka belakang: QR + barcode + wordmark. Tanpa foto. */
function CardBack({ row, settings, palette }) {
  const { staff, card, qr, barcode } = row
  const namaAplikasi = settings?.namaAplikasi || 'SIMPEG'
  const tagline = settings?.tagline || 'Sistem Presensi Kepegawaian Terpadu'

  return (
    <div
      className="sp-idcard sp-card-back relative flex h-full w-full flex-col overflow-hidden"
      style={{
        ...paletteToCssVars(palette),
        background:
          'linear-gradient(200deg, var(--card-primary-deep) 0%, var(--card-primary) 52%, var(--card-primary-strong) 100%)',
        color: 'var(--card-on-primary)',
      }}
    >
      <CardDecor variant="back" />
      <BackWave />

      {/* QR Code 22 mm di panel putih (quiet zone 4 modul dari QRCodeSvg) */}
      <div
        className="relative z-[1] flex shrink-0 flex-col items-center justify-center bg-white"
        style={{
          marginTop: 'calc(var(--sp-pad-x) + 0.5em)',
          marginInline: 'var(--sp-pad-x)',
          borderRadius: '1em',
          padding: 'var(--sp-qr-panel-pad)',
          boxShadow: '0 0.6em 1.4em rgba(0,0,0,0.28)',
        }}
      >
        <QRCodeSvg
          value={qr}
          title={`QR ${staff.name}`}
          className="h-[var(--sp-qr)] w-[var(--sp-qr)] text-black"
        />
        <span
          className="font-bold uppercase leading-none tracking-[0.18em] text-[var(--card-muted)]"
          style={{ fontSize: 'var(--sp-qr-label)', marginTop: 'var(--sp-qr-label-gap)' }}
        >
          {CARD_QR_PREFIX_LABEL} · Scan Kios
        </span>
      </div>

      {/* Barcode 39.2 x 7.2 mm */}
      <div
        className="relative z-[1] mt-[var(--sp-gap)] flex shrink-0 flex-col items-center justify-center bg-white"
        style={{
          marginInline: 'var(--sp-pad-x)',
          borderRadius: '0.7em',
          padding: '0.45em 0',
          boxShadow: '0 0.4em 1em rgba(0,0,0,0.22)',
        }}
      >
        <BarcodeSvg
          value={barcode}
          className="h-[var(--sp-barcode-h)] w-[var(--sp-barcode-w)] text-black"
        />
        <span
          className="font-mono font-semibold tracking-[0.16em] text-[var(--card-ink)]"
          style={{ fontSize: 'var(--sp-barcode-text)', marginTop: '0.14em' }}
        >
          {barcode}
        </span>
      </div>

      {/* Wordmark + wave */}
      <div
        className="relative z-[1] mt-auto flex flex-col items-center justify-center px-[var(--sp-pad-x)] pb-[var(--sp-pad-x)] text-center"
        style={{ minHeight: 'var(--sp-wave)' }}
      >
        <h4
          className="font-black uppercase leading-none tracking-[-0.03em] text-white"
          style={{ fontSize: 'var(--sp-wordmark)', textShadow: '0 0.06em 0.2em rgba(0,0,0,0.25)' }}
        >
          {namaAplikasi}
        </h4>
        <p
          className="mt-[0.4em] max-w-[92%] font-medium leading-tight text-white/70"
          style={{ fontSize: 'var(--sp-tagline)' }}
        >
          {tagline}
        </p>

        {/* Nomor kartu & tanggal terbit, di atas wave */}
        <div
          className="mt-[0.9em] flex w-full items-center justify-between gap-[0.5em]"
          style={{ fontSize: 'var(--sp-card-id)' }}
        >
          <span className="font-mono font-semibold text-white/70">{card.id}</span>
          <span className="font-semibold uppercase tracking-[0.12em] text-white/70">
            Terbit {formatDateID(card.issued_date)}
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * Kartu untuk ditampilkan di layar (dibungkus checkbox selectable).
 * Muka depan dan muka belakang ditampilkan berdampingan — persis seperti dua
 * gambar referensi yang memamerkan sisi depan dan sisi belakang kartu.
 */
export function EmployeeIdCard({ row, settings, units, selected, onToggle, selectable = true }) {
  const unit = units.find((u) => u.id === row.staff.unitId)
  const cardId = `id-card-${row.staff.id}`
  const { colorTheme } = useAppearanceOptional()
  const palette = cardPalette(colorTheme)

  return (
    <div className="flex flex-col gap-space-xs">
      <div
        className={`mx-auto flex w-full max-w-[460px] items-stretch justify-center gap-3 rounded-xl transition-all duration-200 ${
          selected ? 'ring-2 ring-secondary ring-offset-2 ring-offset-surface' : ''
        }`}
      >
        {/* Tiap muka adalah container query-nya sendiri, supaya satuan "em"
            kartu dihitung dari lebar kartu — bukan lebar sepasang kartu. */}
        <div
          className="sp-card-frame min-w-0 flex-1 overflow-hidden rounded-lg shadow-sm"
          style={{ aspectRatio: '53.98 / 85.6' }}
        >
          <CardFront row={row} settings={settings} unit={unit} palette={palette} />
        </div>
        <div
          className="sp-card-frame min-w-0 flex-1 overflow-hidden rounded-lg shadow-sm"
          style={{ aspectRatio: '53.98 / 85.6' }}
        >
          <CardBack row={row} settings={settings} palette={palette} />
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
    </div>
  )
}

/**
 * Kartu untuk area cetak: dikunci 53.98 x 85.6 mm, tanpa kontrol UI.
 *
 * `width` dipakai saat kartu ditampilkan di layar pada lebar sembarang
 * (mis. pratinjau mobile). Lebar asli dalam mm tetap dipakai ketika printing.
 *
 * `palette` opsional: area cetak sudah menghitung palet sekali untuk seluruh
 * lembar (CardPrintSheet), jadi kartu tidak perlu membaca provider per kartu.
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
        <CardBack row={row} settings={settings} palette={palette} />
      ) : (
        <CardFront row={row} settings={settings} unit={unit} palette={palette} />
      )}
    </div>
  )
}

export { CardFront, CardBack }
