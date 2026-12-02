import Icon from '../Icon.jsx'
/**
 * Bottom sheet konfirmasi setelah presensi tersimpan. Muncul sebagai hasil akhir
 * alur tombol presensi: lokasi -> waktu -> biometrik -> simpan. Angka waktu dan
 * metode di sheet ini dibaca dari state yang sama dengan ringkasan hari ini,
 * jadi tidak mungkin berbeda dari yang tercatat di store.
 */
function SuccessSheet({ terbuka, judul, detail, baris = [], onTutup, onRiwayat }) {
  if (!terbuka) return null

  return (
    // `absolute`, bukan `fixed`: sheet ini harus menutupi shell 430px saja.
    // Dengan `fixed inset-0` di desktop, tiranya memenuhi layar laptop dan
    // membuat pratinjau perangkat kehilangan kesan aplikasi mobile.
    <div className="absolute inset-0 z-[60] flex items-end justify-center">
      <button
        type="button"
        onClick={onTutup}
        aria-label="Tutup konfirmasi"
        className="absolute inset-0 bg-primary-strong/60 backdrop-blur-[2px]"
      />

      <div className="relative w-full bg-card rounded-t-[28px] px-5 pt-6 pb-7 shadow-2xl animate-sp-rise border-t border-border">
        <span className="absolute left-1/2 -translate-x-1/2 top-2.5 w-10 h-1 rounded-full bg-muted-foreground/30" />

        <div className="flex flex-col items-center text-center gap-2">
          <span className="w-16 h-16 rounded-full bg-status-success-soft border-2 border-status-success/30 flex items-center justify-center animate-sp-rise shadow-xs">
            <Icon name="task_alt" className="text-status-success-text text-[34px]" />
          </span>
          <span className="font-headline-sm text-headline-sm text-foreground font-bold">{judul}</span>
          {detail && <span className="font-body-sm text-body-sm text-muted-foreground leading-snug">{detail}</span>}
        </div>

        {baris.length > 0 && (
          <div className="mt-4 rounded-2xl bg-sp-surface-sunken border border-border py-1 divide-y divide-border">
            {baris.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-3 px-3.5 py-3">
                <span className="font-body-sm text-body-sm text-muted-foreground shrink-0">{item.label}</span>
                <span className="font-body-md-medium text-body-md-medium text-foreground font-semibold text-right min-w-0">{item.nilai}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 flex gap-2.5">
          <button
            type="button"
            onClick={onRiwayat}
            className="sp-btn flex-1 px-4 py-3 bg-muted hover:bg-accent text-foreground font-label-md text-label-md font-semibold rounded-xl border border-border active:scale-[0.98] transition-all"
          >
            Lihat Riwayat
          </button>
          <button
            type="button"
            onClick={onTutup}
            className="sp-btn flex-1 px-4 py-3 bg-primary hover:bg-primary-strong text-white font-label-md text-label-md font-semibold rounded-xl shadow-md active:scale-[0.98] transition-all"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  )
}

export default SuccessSheet