import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'

const GITHUB_ADRESI = 'https://github.com/clssadik/forest-fires'

/** Giriş sayfasının kapanış çağrısı ve tek satırlık sade alt bilgisi. */
export function AltBilgi() {
  const { t } = useTranslation()
  const sayfaSec = useSayfa((d) => d.sayfaSec)

  const platformBaglantilari = [
    { id: 'giris' as const, etiket: t('sayfa.giris') },
    { id: 'model' as const, etiket: t('sayfa.model') },
    { id: 'olay' as const, etiket: t('sayfa.gecmisOlaylar') },
    { id: 'canli' as const, etiket: t('sayfa.canliSimulasyon') },
  ]

  return (
    <>
      {/* Kapanış çağrısı */}
      <section className="border-t border-white/[0.08] bg-black py-24 sm:py-32">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-5 text-center sm:px-8">
          <h2 className="font-baslik text-[34px] leading-[1.08] font-semibold tracking-[-0.025em] text-white sm:text-[46px] lg:text-[54px]">
            <span className="block">{t('giris.kapanis.baslikUst')}</span>
            <span className="block">{t('giris.kapanis.baslikAlt')}</span>
          </h2>

          <p className="mt-5 max-w-xl text-[15px] leading-[1.7] text-white/50 sm:text-[16px]">
            {t('giris.kapanis.aciklama')}
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => sayfaSec('olay')}
              className="font-baslik bg-white px-6 py-3 text-[13.5px] font-semibold tracking-[0.02em] text-black transition-colors hover:bg-white/85"
            >
              {t('giris.kapanis.birincil')}
            </button>
            <button
              type="button"
              onClick={() => sayfaSec('canli')}
              className="font-baslik border border-white/[0.16] bg-white/[0.03] px-6 py-3 text-[13.5px] font-medium tracking-[0.02em] text-white/80 transition-colors hover:border-white/35 hover:text-white"
            >
              {t('giris.kapanis.ikincil')}
            </button>
          </div>
        </div>
      </section>

      {/* Tek satırlık alt bilgi */}
      <footer className="border-t border-white/[0.08] bg-black">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-4 px-5 py-6 text-[12.5px] sm:px-8 lg:flex-row">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-white/40 lg:justify-start">
            <span className="font-baslik text-[13px] font-bold tracking-[0.2em] text-white">{t('uygulama.logo')}</span>
            <span>{t('giris.altBilgi.telif')}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-white/50">
            {platformBaglantilari.map((baglanti) => (
              <button
                key={baglanti.id}
                type="button"
                onClick={() => sayfaSec(baglanti.id)}
                className="transition-colors hover:text-white"
              >
                {baglanti.etiket}
              </button>
            ))}
            <a
              href={GITHUB_ADRESI}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-white"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </>
  )
}
