import { motion, useReducedMotion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'
import { Bolum, IkonOk } from '../tanitim/Ortak'
import { TurkiyeYanginHaritasi } from './TurkiyeYanginHaritasi'
import { VitrinVideo } from './VitrinVideo'

const GITHUB_ADRESI = 'https://github.com/clssadik/forest-fires'
const GECIS = [0.22, 1, 0.36, 1] as const

const VERI_KAYNAKLARI = [
  { ad: 'NASA FIRMS', rol: 'firms' },
  { ad: 'Copernicus DEM', rol: 'dem' },
  { ad: 'ESA WorldCover', rol: 'worldcover' },
  { ad: 'ERA5 / Open-Meteo', rol: 'hava' },
  { ad: 'Sentinel-2', rol: 'sentinel' },
] as const

/** Giriş sayfasına özel keskin, sade editoryal üst navigasyon çubuğu. */
function EditoryalUstBar() {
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
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-black/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <button
          type="button"
          onClick={() => sayfaSec('giris')}
          className="font-baslik shrink-0 text-[17px] font-bold tracking-[0.22em] text-white transition-opacity hover:opacity-80"
        >
          {t('uygulama.logo')}
        </button>

        <nav aria-label={t('ustBar.menu')} className="hidden items-center gap-7 md:flex">
          {baglantilar.map((oge) => {
            const aktif = sayfa === oge.id
            return (
              <button
                key={oge.id}
                type="button"
                aria-current={aktif ? 'page' : undefined}
                onClick={() => sayfaSec(oge.id)}
                className={`relative py-1 text-[12.5px] tracking-[0.02em] transition-colors ${
                  aktif ? 'font-medium text-white' : 'text-white/45 hover:text-white'
                }`}
              >
                {oge.etiket}
                {aktif && <span aria-hidden className="absolute inset-x-0 -bottom-0.5 h-px bg-white/80" />}
              </button>
            )
          })}
        </nav>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => sayfaSec('olay')}
            className="inline-flex items-center gap-2 bg-white px-4 py-2 text-[12px] font-medium tracking-[0.02em] text-black transition-colors hover:bg-white/85 sm:px-5"
          >
            <span>{t('giris.hero.haritayiAc')}</span>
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
              className={`text-[11.5px] transition-colors ${
                aktif ? 'font-medium text-white' : 'text-white/45 hover:text-white'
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

/** #giris: Saf siyah zeminli, keskin editoryal tanıtım sayfası. */
export function GirisSayfasi() {
  const { t } = useTranslation()
  const sayfaSec = useSayfa((d) => d.sayfaSec)
  const azalt = useReducedMotion()

  const istatistikler = (['yangin', 'veri', 'etken'] as const).map((anahtar, i) => ({
    sira: String(i + 1).padStart(2, '0'),
    deger: t(`giris.hero.istatistikler.${anahtar}.deger`),
    birim: t(`giris.hero.istatistikler.${anahtar}.birim`),
    etiket: t(`giris.hero.istatistikler.${anahtar}.etiket`),
  }))

  const akisAdimlari = [
    {
      sira: '01',
      baslik: t('giris.sorunYanit.akis.uydu'),
      alt: t('giris.sorunYanit.akis.uyduAlt'),
    },
    {
      sira: '02',
      baslik: t('giris.sorunYanit.akis.araziHava'),
      alt: t('giris.sorunYanit.akis.araziHavaAlt'),
    },
    {
      sira: '03',
      baslik: t('giris.sorunYanit.akis.tahmin'),
      alt: t('giris.sorunYanit.akis.tahminAlt'),
    },
  ]

  return (
    <div className="flex flex-col overflow-x-clip bg-black text-white">
      <EditoryalUstBar />

      {/* 1. Hero — sıkı oranlı 2 sütunlu sahne: solda net değer önerisi, sağda teknik çerçeveli topoğrafik maket */}
      <section className="relative overflow-hidden bg-black">
        <div className="mx-auto flex w-full max-w-7xl flex-col px-5 pt-10 pb-12 sm:px-8 sm:pt-12 sm:pb-14 lg:pt-14 lg:pb-14">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-12">
            {/* Sol: Somut başlık, ne yapılabileceğini anlatan açıklama ve iki doğrudan eylem */}
            <motion.div
              initial={azalt ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: azalt ? 0 : 0.6, ease: GECIS }}
              className="max-w-xl"
            >
              <h1 className="font-baslik text-[32px] leading-[1.06] font-semibold tracking-[-0.02em] sm:text-[38px] lg:text-[40px] xl:text-[44px]">
                <span className="block text-white">{t('giris.hero.baslikUst')}</span>
                <span className="mt-0.5 block text-white/38">{t('giris.hero.baslikAlt')}</span>
              </h1>

              <p className="mt-5 max-w-lg text-[14.5px] leading-[1.75] text-white/60 sm:text-[15.5px]">
                {t('giris.hero.aciklama')}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => sayfaSec('olay')}
                  className="inline-flex items-center gap-2.5 bg-white px-6 py-3 text-[12.5px] font-medium tracking-[0.02em] text-black transition-colors hover:bg-white/85"
                >
                  <span>{t('giris.hero.haritayiAc')}</span>
                  <IkonOk className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => sayfaSec('canli')}
                  className="inline-flex items-center gap-2 border border-white/[0.18] px-6 py-3 text-[12.5px] font-medium tracking-[0.02em] text-white/85 transition-colors hover:border-white/40 hover:text-white"
                >
                  <span>{t('giris.hero.canliCalistir')}</span>
                </button>
              </div>
            </motion.div>

            {/* Sağ: Boşlukta yüzmeyen, teknik telemetri çerçeveli topoğrafik maket */}
            <motion.div
              initial={azalt ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: azalt ? 0 : 0.7, delay: azalt ? 0 : 0.08, ease: GECIS }}
              className="flex flex-col border border-white/[0.1] bg-[#040405]"
            >
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-2.5 text-[10px] font-medium tracking-[0.18em] text-white/45 uppercase">
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden className="size-1.5 bg-ates" />
                  {t('giris.hero.cerceveUstSol')}
                </span>
                <span className="hidden text-white/35 sm:inline">{t('giris.hero.cerceveUstSag')}</span>
              </div>

              <div className="relative aspect-[16/10] w-full overflow-hidden bg-black">
                <VitrinVideo
                  src="/videolar/hero-yayilim.mp4"
                  poster="/videolar/hero-yayilim.webp"
                  etiket={t('giris.hero.sahne.etiket')}
                  oncelikli
                  className="absolute inset-0 block h-full w-full object-cover"
                />
              </div>

              <div className="grid grid-cols-2 divide-x divide-y divide-white/[0.08] border-t border-white/[0.08] text-center text-[10.5px] tracking-[0.04em] text-white/55 sm:grid-cols-4 sm:divide-y-0">
                <div className="px-2 py-2.5">{t('giris.hero.parametreler.dem')}</div>
                <div className="px-2 py-2.5">{t('giris.hero.parametreler.ortu')}</div>
                <div className="px-2 py-2.5">{t('giris.hero.parametreler.ruzgar')}</div>
                <div className="px-2 py-2.5">{t('giris.hero.parametreler.dogrulama')}</div>
              </div>
            </motion.div>
          </div>

        </div>
      </section>

      {/* 2. Teknik künye: numaralı ölçü şeridi ve açık veri kaynakları, tek çizgi ritminde */}
      <section className="border-y border-white/[0.08] bg-black">
        <motion.div
          initial={azalt ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: azalt ? 0 : 0.6, delay: azalt ? 0 : 0.16, ease: GECIS }}
          className="mx-auto grid w-full max-w-7xl grid-cols-1 divide-y divide-white/[0.08] px-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-8"
        >
          {istatistikler.map((olcu) => (
            <div key={olcu.sira} className="py-8 sm:px-7 sm:py-10 sm:first:pl-0 sm:last:pr-0 lg:px-6">
              <div className="flex items-center gap-2.5 text-[10.5px] font-medium tracking-[0.18em] text-white/35">
                <span>{olcu.sira}</span>
                <span aria-hidden className="h-px w-5 bg-ates" />
              </div>
              <p className="mt-6 flex items-baseline gap-2 sm:mt-8">
                <span className="font-baslik text-[52px] leading-none font-semibold tracking-[-0.03em] text-white tabular-nums lg:text-[64px]">
                  {olcu.deger}
                </span>
                <span className="text-[15px] font-medium tracking-[0.01em] text-white/40 lg:text-[17px]">
                  {olcu.birim}
                </span>
              </p>
              <p className="mt-4 max-w-[280px] text-[13px] leading-[1.6] text-white/55">{olcu.etiket}</p>
            </div>
          ))}
        </motion.div>

        <div className="border-t border-white/[0.08]">
          <div className="mx-auto grid w-full max-w-7xl grid-cols-2 px-5 sm:px-8 lg:grid-cols-6">
            <p className="col-span-2 flex items-center gap-2 pt-6 pb-2 text-[10px] font-medium tracking-[0.22em] text-white/35 uppercase lg:col-span-1 lg:py-6">
              <span aria-hidden className="size-1.5 bg-ates" />
              {t('giris.veriSeridi.etiket')}
            </p>
            {VERI_KAYNAKLARI.map((kaynak) => (
              <div
                key={kaynak.ad}
                className="group border-t border-white/[0.08] py-4 pr-3 lg:border-t-0 lg:border-l lg:px-6 lg:py-6"
              >
                <p className="text-[10px] font-medium tracking-[0.18em] text-white/30 uppercase">
                  {t(`giris.veriSeridi.roller.${kaynak.rol}`)}
                </p>
                <p className="mt-1.5 text-[13.5px] font-medium tracking-[0.01em] text-white/75 transition-colors group-hover:text-white">
                  {kaynak.ad}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Manifesto: veri şeridinin 6 sütunlu ızgarasına oturan sola hizalı iki tonlu cümle */}
      <Bolum className="max-w-7xl">
        <div className="grid grid-cols-1 gap-5 py-12 sm:py-16 lg:grid-cols-6 lg:gap-0">
          <p className="flex items-center gap-2 text-[10px] font-medium tracking-[0.22em] text-white/35 uppercase lg:items-start lg:pt-3">
            <span aria-hidden className="size-1.5 bg-ates" />
            {t('giris.sorunYanit.etiket')}
          </p>
          <p className="font-baslik text-[26px] leading-[1.18] font-medium tracking-[-0.02em] sm:text-[34px] lg:col-span-5 lg:pl-6 lg:text-[40px]">
            <span className="block text-white">{t('giris.sorunYanit.manifestoAcik')}</span>
            <span className="block text-white/40">{t('giris.sorunYanit.manifestoSoluk')}</span>
          </p>
        </div>
      </Bolum>

      {/* 4. Editoryal Vitrin 01 — Yayılım Modeli ve 3 Aşamalı Veri Akışı */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] pt-14 pb-20 sm:pt-20 sm:pb-28">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:gap-16">
          <div>
            <h2 className="font-baslik text-[32px] leading-[1.08] font-semibold tracking-[-0.02em] sm:text-[44px]">
              <span className="text-white">{t('giris.vitrin.model.baslikAcik')} </span>
              <span className="text-white/30">{t('giris.vitrin.model.baslikSoluk')}</span>
            </h2>

            <p className="mt-6 max-w-lg text-[14.5px] leading-[1.75] text-white/55">
              {t('giris.parcalar.model.aciklama')}
            </p>

            {/* İnce çizgili 3 aşamalı akış listesi */}
            <div className="mt-8 divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {akisAdimlari.map((adim) => (
                <div key={adim.sira} className="grid grid-cols-[28px_1fr] gap-3 py-4">
                  <span className="text-[11px] font-medium tracking-[0.14em] text-white/35">{adim.sira}</span>
                  <div>
                    <p className="text-[13.5px] font-medium text-white/90">{adim.baslik}</p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-white/50">{adim.alt}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => sayfaSec('model')}
                className="inline-flex items-center gap-2.5 bg-white px-6 py-3 text-[12.5px] font-medium tracking-[0.02em] text-black transition-colors hover:bg-white/85"
              >
                <span>{t('giris.parcalar.model.baglanti')}</span>
                <IkonOk className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => sayfaSec('olay')}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/60 transition-colors hover:text-white"
              >
                <span>{t('giris.parcalar.harita.gecmisBaglanti')}</span>
                <IkonOk className="size-3.5" />
              </button>
            </div>
          </div>

          <div className="relative aspect-[4/3] w-full overflow-hidden border border-white/[0.1] bg-black">
            <VitrinVideo
              src="/videolar/model-vitrin.mp4"
              poster="/videolar/model-vitrin.webp"
              etiket="Hücresel otomat olasılıksal yayılım modeli görselleştirmesi"
            />
          </div>
        </div>
      </Bolum>

      {/* 5. Editoryal Vitrin 02 — Uydu Algılama ve Otonom İHA Keşfi */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-20 sm:py-28">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <div className="order-2 lg:order-1">
            <div className="relative aspect-[4/3] w-full overflow-hidden border border-white/[0.1] bg-black">
              <VitrinVideo
                src="/videolar/iha-vitrin.mp4"
                poster="/videolar/iha-vitrin.webp"
                etiket="Uydu termal tespiti ve otonom İHA keşif rotası görselleştirmesi"
              />
            </div>
          </div>

          <div className="order-1 lg:order-2">
            <h2 className="font-baslik text-[32px] leading-[1.08] font-semibold tracking-[-0.02em] sm:text-[44px]">
              <span className="text-white">{t('giris.vitrin.iha.baslikAcik')} </span>
              <span className="text-white/30">{t('giris.vitrin.iha.baslikSoluk')}</span>
            </h2>

            <div className="mt-6 space-y-5 border-t border-white/[0.08] pt-6">
              <div>
                <p className="text-[13px] font-medium text-white/90">{t('giris.parcalar.uydu.baslik')}</p>
                <p className="mt-1.5 text-[14px] leading-[1.7] text-white/55">{t('giris.parcalar.uydu.aciklama')}</p>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-[13px] font-medium text-white/90">{t('giris.parcalar.iha.baslik')}</p>
                  <span className="border border-sari/35 px-2 py-0.5 text-[10px] font-medium tracking-[0.12em] text-sari uppercase">
                    {t('giris.parcalar.gelistiriliyor')}
                  </span>
                </div>
                <p className="mt-1.5 text-[14px] leading-[1.7] text-white/55">{t('giris.parcalar.iha.aciklama')}</p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => sayfaSec('canli')}
                className="inline-flex items-center gap-2.5 bg-white px-6 py-3 text-[12.5px] font-medium tracking-[0.02em] text-black transition-colors hover:bg-white/85"
              >
                <span>{t('giris.parcalar.uydu.baglanti')}</span>
                <IkonOk className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => sayfaSec('model')}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/60 transition-colors hover:text-white"
              >
                <span>{t('giris.parcalar.model.baglanti')}</span>
                <IkonOk className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </Bolum>

      {/* 6. 10 Gerçek Yangın — Türkiye Haritası */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-20 sm:py-28">
        <div className="max-w-2xl">
          <h2 className="font-baslik text-[32px] leading-[1.08] font-semibold tracking-[-0.02em] text-white sm:text-[44px]">
            {t('giris.yanginlar.baslik')}
          </h2>
          <p className="mt-4 text-[14.5px] leading-[1.7] text-white/55">{t('giris.yanginlar.aciklama')}</p>
        </div>

        <div className="mt-12">
          <TurkiyeYanginHaritasi />
        </div>
      </Bolum>

      {/* 7. Minimal Kapanış Çağrısı + Akademik Künye */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] pt-20 pb-14 sm:pt-28 sm:pb-16">
        <div className="grid grid-cols-1 items-end gap-10 lg:grid-cols-[1fr_auto]">
          <div className="max-w-2xl">
            <h2 className="font-baslik text-[34px] leading-[1.06] font-semibold tracking-[-0.02em] text-white sm:text-[48px]">
              {t('giris.kapanis.baslik')}
            </h2>
            <p className="mt-4 max-w-xl text-[14.5px] leading-[1.7] text-white/55">
              {t('giris.kapanis.aciklama')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => sayfaSec('olay')}
              className="inline-flex items-center gap-2.5 bg-white px-6 py-3.5 text-[12.5px] font-medium tracking-[0.02em] text-black transition-colors hover:bg-white/85"
            >
              <span>{t('giris.kapanis.gecmisOlaylar')}</span>
              <IkonOk className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => sayfaSec('canli')}
              className="inline-flex items-center gap-2 border border-white/[0.18] px-6 py-3.5 text-[12.5px] font-medium tracking-[0.02em] text-white/85 transition-colors hover:border-white/40 hover:text-white"
            >
              <span>{t('giris.kapanis.canliSimulasyon')}</span>
            </button>
          </div>
        </div>

        <footer className="mt-20 flex flex-col gap-6 border-t border-white/[0.08] pt-8 text-[12px] text-white/45 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <p className="font-medium text-white/85">{t('giris.kunye.proje')}</p>
            <p>{t('giris.kunye.kisiler')}</p>
            <p className="text-[11.5px] text-white/35">
              <span>{t('giris.kunye.veriBaslik')}:</span> {t('giris.kunye.veriKaynaklari')}
            </p>
          </div>

          <a
            href={GITHUB_ADRESI}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-2 self-start border border-white/[0.14] px-4 py-2 text-[12px] font-medium text-white/75 transition-colors hover:border-white/35 hover:text-white sm:self-auto"
          >
            <span>{t('giris.kunye.github')}</span>
            <IkonOk className="size-3.5" />
          </a>
        </footer>
      </Bolum>
    </div>
  )
}
