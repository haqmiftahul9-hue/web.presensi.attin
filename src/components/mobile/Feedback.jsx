import Icon from '../Icon.jsx'

function Spinner({ className = 'w-4 h-4' }) {
  return (
    <Icon
      name="progress_activity"
      role="progressbar"
      aria-label="Sedang memproses"
      className={`${className} animate-spin`}
    />
  )
}

function Skeleton({ className = 'h-4 w-full', lines = 1 }) {
  return (
    <div className="flex flex-col gap-2.5" aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className={`${className} rounded-xl bg-[var(--sp-min-muted)] sp-pulse`}
          style={i > 0 ? { opacity: 1 - i * 0.18 } : undefined}
        />
      ))}
    </div>
  )
}

function LoadingState({ judul = 'Memuat data…', detail, lines = 3 }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-sp-ink dark:text-slate-100">
        <Spinner />
        <span className="font-body-md-medium text-body-md-medium font-semibold">{judul}</span>
      </div>
      {detail && <span className="font-body-sm text-body-sm text-slate-500 dark:text-slate-400">{detail}</span>}
      <div className="sp-card p-4">
        <Skeleton lines={lines} />
      </div>
    </div>
  )
}

function EmptyState({ ikon = 'inbox', judul, detail, aksi }) {
  return (
    <div className="sp-card p-6 flex flex-col items-center text-center gap-2.5">
      <span className="w-12 h-12 rounded-full bg-[var(--sp-min-muted)] flex items-center justify-center">
        <Icon name={ikon} className="text-[22px] text-slate-500 dark:text-slate-400" />
      </span>
      <span className="font-headline-sm text-[15px] font-bold text-sp-ink dark:text-white">{judul}</span>
      {detail && <span className="font-body-sm text-body-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">{detail}</span>}
      {aksi}
    </div>
  )
}

function ErrorState({ ikon = 'error_outline', judul = 'Terjadi kesalahan', detail, onCoba }) {
  return (
    <div className="sp-card p-5 flex flex-col items-center text-center gap-2.5">
      <span className="w-12 h-12 rounded-full bg-status-danger-soft flex items-center justify-center">
        <Icon name={ikon} className="text-[22px] text-status-danger-text" />
      </span>
      <span className="font-headline-sm text-[15px] font-bold text-sp-ink dark:text-white">{judul}</span>
      {detail && <span className="font-body-sm text-body-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">{detail}</span>}
      {onCoba && (
        <button
          type="button"
          onClick={onCoba}
          className="sp-press sp-btn mt-1 px-5 py-2.5 bg-[var(--sp-min-navy)] text-white rounded-full font-label-md text-label-md font-semibold flex items-center justify-center gap-1.5"
        >
          <Icon name="refresh" className="text-[16px]" />
          Coba lagi
        </button>
      )}
    </div>
  )
}

export { Spinner, Skeleton, LoadingState, EmptyState, ErrorState }
