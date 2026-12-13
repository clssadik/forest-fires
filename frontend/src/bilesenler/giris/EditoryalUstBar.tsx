import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'

/** Giriş ve Model sayfalarının ortak sabit, sade editoryal üst navigasyon çubuğu. */
/**
 * `tamGenislik`: 3B ekranlarda içerik ortalanmış sütun yerine ekran kenarlarına yaslanır, böylece
 * logo altındaki bağlam şeridiyle aynı hizada durur.
 */
export function EditoryalUstBar({ tamGenislik = false }: { tamGenislik?: boolean }) {
  const { t } = useTranslation()
  const sayfa = useSayfa((d) => d.sayfa)
  const sayfaSec = useSayfa((d) => d.sayfaSec)

  const baglantilar = [
    { id: 'giris' as const, etiket: t('sayfa.giris') },
    { id: 'model' as const, etiket: t('sayfa.model') },
    { id: 'olay' as const, etiket: t('sayfa.gecmisOlaylar') },
    { id: 'canli' as const, etiket: t('sayfa.canliSimulasyon') },
  ]

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-black/90 backdrop-blur-md">
      <div
        className={`mx-auto grid h-16 w-full grid-cols-[1fr_auto] items-center gap-4 px-5 sm:px-8 md:grid-cols-[1fr_auto_1fr] ${
          tamGenislik ? '' : 'max-w-7xl'
        }`}
      >
        <button
          type="button"
          onClick={() => sayfaSec('giris')}
          className="font-baslik shrink-0 justify-self-start text-[17px] font-bold tracking-[0.22em] text-white transition-opacity hover:opacity-80"
        >
          {t('uygulama.logo')}
        </button>

        <nav aria-label={t('ustBar.menu')} className="hidden items-center justify-self-center gap-7 md:flex">
          {baglantilar.map((oge) => {
            const aktif = sayfa === oge.id
            return (
              <button
                key={oge.id}
                type="button"
                aria-current={aktif ? 'page' : undefined}
                onClick={() => sayfaSec(oge.id)}
                className={`font-baslik relative py-1 text-[13.5px] tracking-[0.03em] transition-colors ${
                  aktif ? 'font-semibold text-white' : 'text-white/50 hover:text-white'
                }`}
              >
                {oge.etiket}
                {aktif && <span aria-hidden className="absolute inset-x-0 -bottom-0.5 h-px bg-white/85" />}
              </button>
            )
          })}
        </nav>

        <div className="flex items-center justify-self-end gap-3">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="font-baslik inline-flex cursor-default items-center gap-2 bg-white px-4 py-2 text-[13px] font-semibold tracking-[0.04em] text-black sm:px-5"
          >
            <span>{t('ustBar.hakkinda')}</span>
          </button>
        </div>
      </div>

      {/* Mobil için sade yatay gezinme şeridi */}
      <nav
        aria-label={t('ustBar.menu')}
        className="flex items-center justify-center gap-5 border-t border-white/[0.06] px-4 py-2 md:hidden"
      >
        {baglantilar.map((oge) => {
          const aktif = sayfa === oge.id
          return (
            <button
              key={oge.id}
              type="button"
              aria-current={aktif ? 'page' : undefined}
              onClick={() => sayfaSec(oge.id)}
              className={`font-baslik text-[12.5px] tracking-[0.03em] transition-colors ${
                aktif ? 'font-semibold text-white' : 'text-white/50 hover:text-white'
              }`}
            >
              {oge.etiket}
            </button>
          )
        })}
      </nav>
    </header>
  )
}
