import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useOlay } from '../../durum/olay'
import { Sahne } from '../../sahne/Sahne'
import { HaritaKontrolleri } from './HaritaKontrolleri'
import { ModLejanti } from './ModLejanti'
import { Pusula } from './Pusula'
import { RadarBilgisi } from './RadarBilgisi'
import { Saat } from './Saat'

/** Harita alanı: 3B/2B sahne ve üstündeki kontroller (docs/02 §4). */
export function Harita() {
  const { t } = useTranslation()
  const veri = useOlay((d) => d.veri)
  const yukleme = useOlay((d) => d.yukleme)
  const hata = useOlay((d) => d.hata)
  const ref = useRef<HTMLDivElement>(null)
  const tamEkran = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void ref.current?.requestFullscreen()
  }
  return (
    <div ref={ref} className="relative min-h-0 flex-1 overflow-hidden bg-zemin [&:fullscreen]:[--sag-ortu:0px] [&_canvas]:cursor-grab [&_canvas:active]:cursor-grabbing">
      {veri ? (
        <>
          {/* Yangın değişince sahne (kamera dahil) yeni bölgeye göre baştan kurulur. */}
          <Sahne key={veri.bilgi.ad} veri={veri} />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-24 bg-gradient-to-b from-black/40 via-black/15 to-transparent"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-24 bg-gradient-to-t from-black/40 via-black/15 to-transparent"
          />
          <Pusula />
          {veri.bilgi.canli && (
            <div
              title={veri.bilgi.canli.uyari ?? veri.bilgi.canli.guven_notu}
              className="pointer-events-auto absolute top-4 left-16 z-30 flex items-center gap-2 rounded-full bg-panel/80 px-3 py-1.5 text-[12px] font-medium text-metin shadow-[0_8px_24px_rgba(0,0,0,0.4)] ring-1 ring-white/[0.10] backdrop-blur-xl select-none"
            >
              <span aria-hidden className="relative flex size-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ates opacity-70" />
                <span className="relative inline-flex size-2 rounded-full bg-ates" />
              </span>
              <span className="tabular-nums">{t('canli.rozet', { saat: veri.bilgi.canli.saat })}</span>
              {veri.bilgi.canli.uyari && (
                <span
                  title={veri.bilgi.canli.uyari}
                  className="max-w-[220px] truncate rounded-full bg-sari/15 px-2 py-0.5 text-[11px] text-sari ring-1 ring-sari/25"
                >
                  {veri.bilgi.canli.uyari}
                </span>
              )}
            </div>
          )}
          <Saat veri={veri} />
          <RadarBilgisi />
          <ModLejanti veri={veri} />
          <HaritaKontrolleri veri={veri} tamEkran={tamEkran} />
        </>
      ) : (
        <div className="absolute inset-0 grid place-items-center p-8 text-center text-[13px] text-soluk">
          {yukleme === 'hata' ? (
            <div>
              <p className="font-semibold text-metin">{t('olay.yuklenemedi')}</p>
              <p className="mt-1">{hata}</p>
            </div>
          ) : (
            t('olay.yukleniyor')
          )}
        </div>
      )}
    </div>
  )
}
