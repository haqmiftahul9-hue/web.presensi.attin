import Icon from '../Icon.jsx'

function SuccessSheet({ terbuka, judul, detail, baris = [], onTutup, onRiwayat }) {
  if (!terbuka) return null

  return (
    <div className="absolute inset-0 z-[60] flex items-end justify-center">
      <button
        type="button"
        onClick={onTutup}
        aria-label="Tutup konfirmasi"
        className="absolute inset-0 bg-[#0f172a]/55 backdrop-blur-[3px]"
      />

      <div className="relative w-full bg-white dark:bg-card rounded-t-[28px] px-5 pt-6 pb-7 shadow-[0_-12px_40px_rgba(16,31,106,0.14)] animate-sp-rise border-t border-[var(--sp-min-line)]">
        <span className="absolute left-1/2 -translate-x-1/2 top-2.5 w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-700" />

        <div className="flex flex-col items-center text-center gap-2">
          <span className="w-14 h-14 rounded-full bg-status-success-soft border border-status-success-border flex items-center justify-center animate-sp-rise">
            <Icon name="task_alt" className="text-status-success-text text-[28px]" />
          </span>
          <span className="font-headline-sm text-[17px] text-sp-ink dark:text-white font-bold">{judul}</span>
          {detail && <span className="font-body-sm text-[12.5px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">{detail}</span>}
        </div>

        {baris.length > 0 && (
          <div className="mt-4 rounded-2xl bg-[var(--sp-min-muted)] border border-[var(--sp-min-line)] py-1 divide-y divide-[var(--sp-min-line)]">
            {baris.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="font-body-sm text-[12.5px] text-slate-500 dark:text-slate-400 shrink-0">{item.label}</span>
                <span className="font-body-md-medium text-[13px] text-sp-ink dark:text-white font-semibold text-right min-w-0 tabular-nums">{item.nilai}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onRiwayat}
            className="sp-btn flex-1 px-4 py-3 bg-[var(--sp-min-muted)] text-sp-ink dark:text-white font-label-md text-[13px] font-semibold rounded-full border border-[var(--sp-min-line)] active:scale-[0.98] transition-all"
          >
            Lihat Riwayat
          </button>
          <button
            type="button"
            onClick={onTutup}
            className="sp-btn flex-1 px-4 py-3 bg-[var(--sp-min-navy)] text-white font-label-md text-[13px] font-semibold rounded-full active:scale-[0.98] transition-all"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  )
}

export default SuccessSheet
