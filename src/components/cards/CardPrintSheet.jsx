import { createPortal } from 'react-dom'
import { EmployeeIdCardPrint } from './EmployeeIdCard.jsx'
import { printLayoutByValue, CARD_SIZE_MM } from '../../data/employeeCard.js'
import { cardPalette } from '../../data/cardPalette.js'
import { useAppearanceOptional } from '../../context/AppearanceContext.jsx'

function chunk(list, size) {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/**
 * Area cetak. Dirender di DOM tetapi disembunyikan di layar (lihat
 * .sp-print-root di index.css) dan hanya ikut saat pengguna menekan
 * "Cetak Terpilih".
 *
 * Area ini di-portal ke <body> supaya aturan cetak cukup menyembunyikan
 * seluruh anak body lainnya. Kalau tetap di dalam pohon React, konten
 * aplikasi meski di-set visibility:hidden tetap memakan ruang dan
 * menghasilkan halaman kosong setelah kartu.
 *
 * Kartu berdua muka, jadi tiap unit cetak punya DUA halaman:
 *
 *   cr80 (printer kartu direct-to-card)
 *     kartu 1 depan | kartu 1 belakang | kartu 2 depan | kartu 2 belakang ...
 *     Kartu diberi ke printer, dicetak muka depan, lalu dibalik untuk muka
 *     belakang.
 *
 *   a4-* (lembar A4)
 *     lembar 1 = semua muka depan, lembar 2 = semua muka belakang. Pada lembar
 *     muka belakang, urutan KOLOM dibalik (bukan diputar 180°): saat kertas
 *     dibalik sisi panjang (pilihan duplex standar untuk dokumen potrait),
 *     driver pencetak sudah mencerminkan isi halaman, sehingga yang perlu
 *     diselaraskan hanya POSISI kolom — kolom paling kiri di lembar depan
 *     menjadi kolom paling kanan di lembar belakang.
 *
 * Ukuran halaman mengikuti layout:
 *   - cr80 : 53.98 x 85.60 mm, satu muka kartu per halaman
 *   - a4-* : 210 x 297 mm, kartu ditata 3 x 3 atau 2 x 3 per lembar
 */
function CardPrintSheet({ rows, settings, units, layout }) {
  // Warna kartu cetak mengikuti tema aktif, sama dengan pratinjau di layar dan
  // PDF yang diunduh. Palet dipakai langsung di sini supaya area cetak tidak
  // bergantung pada provider Appearance yang mungkin tidak ada di dalam portal.
  const { colorTheme } = useAppearanceOptional()
  const palette = cardPalette(colorTheme)

  if (!rows || rows.length === 0) return null
  if (typeof document === 'undefined') return null
  const config = printLayoutByValue(layout)
  const isCard = config.pageFormat === 'card'
  const perPage = config.columns * config.rows
  const pages = chunk(rows, perPage)
  const pageSize = isCard
    ? { width: `${CARD_SIZE_MM.width}mm`, height: `${CARD_SIZE_MM.height}mm` }
    : { width: '210mm', height: '297mm' }

  // Sel kartu di dalam satu lembar, diurutkan baris-kolom (row-major).
  // `reverseColumns` membalik urutan DI DALAM tiap baris — bukan urutan
  // baris — supaya posisi kolom tetap pas setelah kertas dibalik sisi panjang.
  const cellsFor = (pageRows, side, reverseColumns = false) => {
    const gridRows = chunk(pageRows, config.columns)
    const out = []
    gridRows.forEach((gridRow) => {
      const ordered = reverseColumns ? [...gridRow].reverse() : gridRow
      ordered.forEach((row) => out.push({ row, side }))
    })
    return out
  }

  // Halaman yang dirender, berurutan.
  const sheets = []
  pages.forEach((pageRows, index) => {
    if (isCard) {
      // Satu kartu per halaman: muka depan lalu muka belakang.
      pageRows.forEach((row) => {
        sheets.push({ key: `card-front-${row.staff.id}`, cells: cellsFor([row], 'front') })
        sheets.push({ key: `card-back-${row.staff.id}`, cells: cellsFor([row], 'back') })
      })
    } else {
      // Satu lembar untuk semua muka depan, lembar berikutnya untuk backs.
      sheets.push({ key: `sheet-front-${index}`, cells: cellsFor(pageRows, 'front') })
      sheets.push({ key: `sheet-back-${index}`, cells: cellsFor(pageRows, 'back', true) })
    }
  })

  return createPortal(
    <div className="sp-print-root">
      {sheets.map((sheet, index) => (
        <div
          key={sheet.key}
          className="sp-print-page"
          style={{ ...pageSize, breakAfter: index === sheets.length - 1 ? 'auto' : 'page' }}
        >
          <div
            className="h-full w-full"
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${config.columns}, ${CARD_SIZE_MM.width}mm)`,
              gridAutoRows: `${CARD_SIZE_MM.height}mm`,
              justifyContent: 'center',
              alignContent: 'center',
            }}
          >
            {sheet.cells.map((cell) => (
              <div
                key={`${cell.side}-${cell.row.staff.id}`}
                style={!isCard ? { outline: '0.15mm solid #cbd5e1', outlineOffset: '-0.15mm' } : undefined}
              >
                <EmployeeIdCardPrint
                  row={cell.row}
                  settings={settings}
                  units={units}
                  side={cell.side}
                  palette={palette}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>,
    document.body,
  )
}

export default CardPrintSheet
