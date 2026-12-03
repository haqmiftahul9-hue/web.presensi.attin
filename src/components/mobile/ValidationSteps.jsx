import Icon from '../Icon.jsx'

const STATUS_STYLE = {
  menunggu: {
    icon: 'radio_button_unchecked',
    badge: 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400 border border-[var(--sp-min-line)]',
    label: 'Menunggu',
  },
  berjalan: {
    icon: 'progress_activity',
    badge: 'bg-[var(--sp-min-ice)] text-[var(--sp-min-navy)] dark:text-blue-200 border border-[var(--sp-min-ice-border)]',
    label: 'Memeriksa',
  },
  berhasil: {
    icon: 'check_circle',
    badge: 'bg-status-success-soft text-status-success-text border border-status-success-border',
    label: 'Lolos',
  },
  gagal: {
    icon: 'cancel',
    badge: 'bg-status-danger-soft text-status-danger-text border border-status-danger-border',
    label: 'Gagal',
  },
}

function ValidationSteps({ langkah, statusPenutup, pesanPenutup }) {
  return (
    <section className="sp-card p-4 flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--sp-min-line)]">
        <span className="font-headline-sm text-[15px] font-bold text-sp-ink dark:text-white">Validasi Presensi</span>
        <span
          className={`px-2.5 py-1 rounded-full font-label-sm text-[11px] font-semibold shrink-0 ${
            statusPenutup === 'berhasil'
              ? 'bg-status-success-soft text-status-success-text'
              : statusPenutup === 'gagal'
                ? 'bg-status-danger-soft text-status-danger-text'
                : 'bg-[var(--sp-min-muted)] text-slate-500 dark:text-slate-400'
          }`}
        >
          {statusPenutup === 'berhasil' ? 'Tersimpan' : statusPenutup === 'gagal' ? 'Ditolak' : 'Belum Jalan'}
        </span>
      </div>

      <ol className="flex flex-col gap-3">
        {langkah.map((item, index) => {
          const gaya = STATUS_STYLE[item.status] || STATUS_STYLE.menunggu
          return (
            <li key={item.key} className="flex items-start gap-3">
              <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${gaya.badge}`}>
                <Icon name={gaya.icon} className={`text-[15px] ${item.status === 'berjalan' ? 'animate-spin' : ''}`} />
              </span>
              <div className="flex flex-col min-w-0 flex-1 gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-body-md-medium text-[13.5px] font-semibold text-sp-ink dark:text-white">
                    {index + 1}. {item.judul}
                  </span>
                  <span className={`font-label-sm text-[10.5px] font-medium px-2.5 py-0.5 rounded-full shrink-0 ${gaya.badge}`}>
                    {gaya.label}
                  </span>
                </div>
                <span className="font-body-sm text-[12px] text-slate-500 dark:text-slate-400 leading-snug">{item.detail}</span>
              </div>
            </li>
          )
        })}
      </ol>

      {pesanPenutup && (
        <p
          className={`p-3 rounded-2xl font-body-sm text-[12px] flex items-start gap-2 leading-snug border ${
            statusPenutup === 'gagal'
              ? 'bg-status-danger-soft text-status-danger-bright border-status-danger-border'
              : statusPenutup === 'berhasil'
                ? 'bg-status-success-soft text-status-success-bright border-status-success-border'
                : 'bg-[var(--sp-min-muted)] text-slate-600 dark:text-slate-300 border-[var(--sp-min-line)]'
          }`}
        >
          <Icon name={statusPenutup === 'gagal' ? 'error' : statusPenutup === 'berhasil' ? 'task_alt' : 'info'} className="text-[15px] shrink-0 mt-0.5" />
          <span>{pesanPenutup}</span>
        </p>
      )}
    </section>
  )
}

export default ValidationSteps
