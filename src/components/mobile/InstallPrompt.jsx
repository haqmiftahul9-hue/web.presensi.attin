import Icon from '../Icon.jsx'
import { usePwaInstall } from '../../hooks/usePwaInstall.js'

function InstallPrompt() {
  const { bisaPasang, pasang, nanti, perluPetunjukIos, tampilkanBanner } = usePwaInstall()
  if (!tampilkanBanner) return null

  return (
    <div className="sp-install-banner absolute inset-x-0 bottom-[112px] z-40 mx-auto w-[calc(100%-32px)] max-w-[398px] animate-sp-rise">
      <div className="flex items-start gap-3 rounded-[24px] bg-[var(--sp-min-navy)] p-4 text-white shadow-[0_14px_32px_-12px_rgba(16,31,106,0.45)] border border-white/15">
        <span className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0">
          <Icon name="download_for_offline" className="text-[20px] text-white" />
        </span>

        <div className="flex flex-col gap-1 min-w-0 flex-1">
          <span className="font-headline-sm text-[13px] sm:text-[14px] font-bold text-white leading-[1.25] [text-wrap:balance]">Pasang Attin Smartschool System</span>
          {perluPetunjukIos ? (
            <span className="font-body-sm text-[12px] text-white/85 leading-[1.4]">
              Ketuk Bagikan lalu pilih &ldquo;Tambahkan ke Layar Utama&rdquo; agar bisa dibuka seperti aplikasi.
            </span>
          ) : (
            <span className="font-body-sm text-[12px] text-white/85 leading-[1.4]">
              Buka presensi lebih cepat dan tetap bisa dipakai saat sinyal hilang.
            </span>
          )}

          <div className="mt-2 flex items-center gap-2">
            {bisaPasang && (
              <button
                type="button"
                onClick={pasang}
                className="sp-preserve-white flex min-h-[40px] items-center gap-1.5 rounded-full bg-white px-4 py-2 font-label-md text-xs font-bold text-[var(--sp-min-navy)] transition-transform active:scale-[0.97]"
              >
                <Icon name="install_mobile" className="text-[15px]" />
                Pasang
              </button>
            )}
            <button
              type="button"
              onClick={nanti}
              className="flex min-h-[40px] items-center rounded-full px-3.5 py-2 font-label-md text-xs text-white/85 transition-transform active:scale-[0.97]"
            >
              Nanti
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={nanti}
          aria-label="Tutup ajakan pasang aplikasi"
          className="w-8 h-8 -mt-1 -mr-1 rounded-full flex items-center justify-center text-white/60 hover:text-white transition-colors shrink-0"
        >
          <Icon name="close" className="text-[16px]" />
        </button>
      </div>
    </div>
  )
}

export default InstallPrompt
