import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'
import { Bolum, IkonOk } from '../tanitim/Ortak'
import { TurkiyeYanginHaritasi } from './TurkiyeYanginHaritasi'
import { VitrinVideo } from './VitrinVideo'

const GITHUB_ADRESI = 'https://github.com/clssadik/forest-fires'
const GECIS = [0.22, 1, 0.36, 1] as const

/** Hero videosunun küçük ekran kaydı: kutuyu kaplamak için 1300 cihaz pikselinden azı gerekiyorsa oynar. */
const HERO_KUCUK = {
  src: '/videolar/hero-yayilim-kucuk.mp4',
  poster: '/videolar/hero-yayilim-kucuk.webp',
  esik: 1300,
  oran: 1.6,
}

const VERI_KAYNAKLARI = [
  { ad: 'NASA FIRMS', stil: 'font-semibold tracking-[0.14em]' },
  { ad: 'Copernicus DEM', stil: 'font-medium tracking-[0.01em]' },
  { ad: 'ESA WorldCover', stil: 'font-medium tracking-[0.03em]' },
  { ad: 'ERA5 / Open-Meteo', stil: 'font-normal tracking-[0.01em]' },
  { ad: 'Sentinel-2', stil: 'font-semibold tracking-[0.08em]' },
] as const

/** Giriş sayfasına özel editoryal üst navigasyon çubuğu; kaydırdıkça yüzen liquid glass lense dönüşür. */
function EditoryalUstBar() {
  const { t } = useTranslation()
  const sayfa = useSayfa((d) => d.sayfa)
  const sayfaSec = useSayfa((d) => d.sayfaSec)
  const ustRef = useRef<HTMLElement>(null)
  const [kaydirildi, setKaydirildi] = useState(false)
  const [fare, setFare] = useState<{ x: number; y: number; icerde: boolean }>({ x: 50, y: 50, icerde: false })

  useEffect(() => {
    const el = ustRef.current
    if (!el) return

    let kap: HTMLElement | null = el.parentElement
    while (kap && kap !== document.body) {
      const oy = getComputedStyle(kap).overflowY
      if (oy === 'auto' || oy === 'scroll') break
      kap = kap.parentElement
    }
    const hedef: HTMLElement | Window = kap && kap !== document.body ? kap : window

    const guncelle = () => {
      const y = hedef instanceof Window ? hedef.scrollY : hedef.scrollTop
      setKaydirildi(y > 28)
    }

    guncelle()
    hedef.addEventListener('scroll', guncelle, { passive: true })
    return () => hedef.removeEventListener('scroll', guncelle)
  }, [])

  const baglantilar = [
    { id: 'giris' as const, etiket: t('sayfa.giris') },
    { id: 'model' as const, etiket: t('sayfa.model') },
    { id: 'olay' as const, etiket: t('sayfa.gecmisOlaylar') },
    { id: 'canli' as const, etiket: t('sayfa.canliSimulasyon') },
  ]

  const fareHareket = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (!r.width || !r.height) return
    setFare({
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
      icerde: true,
    })
  }

  return (
    <header
      ref={ustRef}
      className={`sticky top-0 z-30 transition-[padding] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        kaydirildi ? 'px-3 pt-3 sm:px-6' : 'px-0 pt-0'
      }`}
    >
      <div
        onPointerMove={fareHareket}
        onPointerLeave={() => setFare((onceki) => ({ ...onceki, icerde: false }))}
        style={
          kaydirildi
            ? {
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.04) 48%, rgba(255,255,255,0.07) 100%)',
                backdropFilter: 'blur(26px) saturate(210%) brightness(1.12) contrast(1.06)',
                WebkitBackdropFilter: 'blur(26px) saturate(210%) brightness(1.12) contrast(1.06)',
                boxShadow:
                  'inset 0 1px 0 0 rgba(255,255,255,0.38), inset 0 -1px 0 0 rgba(255,255,255,0.14), inset 1px 0 0 0 rgba(255,255,255,0.12), inset -1px 0 0 0 rgba(255,255,255,0.12), 0 20px 48px -12px rgba(0,0,0,0.78), 0 4px 16px rgba(0,0,0,0.45)',
              }
            : {
                backgroundColor: 'rgba(0,0,0,0.85)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
              }
        }
        className={`relative mx-auto overflow-hidden transition-[max-width,border-radius,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          kaydirildi
            ? 'max-w-6xl rounded-2xl border border-white/[0.18]'
            : 'max-w-none rounded-none border-b border-white/[0.07]'
        }`}
      >
        {/* Liquid glass içbükey üst kırılma kubbesi + alt kostik yansıma */}
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
            kaydirildi ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'radial-gradient(ellipse 75% 85% at 50% -25%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.04) 45%, transparent 72%), radial-gradient(ellipse 60% 70% at 50% 130%, rgba(255,255,255,0.12) 0%, transparent 65%)',
          }}
        />

        {/* Üst cam kenarında keskin optik ışık yayı */}
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-x-8 top-0 h-px transition-opacity duration-500 ${
            kaydirildi ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.55) 22%, rgba(255,255,255,0.92) 50%, rgba(255,255,255,0.55) 78%, transparent 100%)',
          }}
        />

        {/* İmleci takip eden yumuşak sıvı cam parıltısı */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: kaydirildi && fare.icerde ? 1 : 0,
            background: `radial-gradient(240px circle at ${fare.x}% ${fare.y}%, rgba(255,255,255,0.14), transparent 70%)`,
          }}
        />

        <div
          className={`relative mx-auto grid w-full max-w-7xl grid-cols-[1fr_auto] items-center gap-4 px-5 transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] sm:px-8 md:grid-cols-[1fr_auto_1fr] ${
            kaydirildi ? 'h-14' : 'h-16'
          }`}
        >
          <button
            type="button"
            onClick={() => sayfaSec('giris')}
            className="font-baslik shrink-0 justify-self-start text-[17px] font-bold tracking-[0.22em] text-white transition-opacity hover:opacity-80"
          >
            {t('uygulama.logo')}
          </button>

          <nav aria-label={t('ustBar.menu')} className="hidden items-center justify-self-center gap-1 md:flex">
            {baglantilar.map((oge) => {
              const aktif = sayfa === oge.id
              return (
                <button
                  key={oge.id}
                  type="button"
                  aria-current={aktif ? 'page' : undefined}
                  onClick={() => sayfaSec(oge.id)}
                  className={`font-baslik relative px-3.5 py-1.5 text-[13.5px] tracking-[0.03em] transition-all duration-300 ${
                    kaydirildi
                      ? aktif
                        ? 'rounded-xl bg-white/[0.14] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_2px_10px_rgba(0,0,0,0.25)]'
                        : 'rounded-xl text-white/60 hover:bg-white/[0.06] hover:text-white'
                      : aktif
                        ? 'font-semibold text-white'
                        : 'text-white/45 hover:text-white'
                  }`}
                >
                  {oge.etiket}
                  {aktif && !kaydirildi && (
                    <span aria-hidden className="absolute inset-x-3.5 -bottom-0.5 h-px bg-white/80" />
                  )}
                </button>
              )
            })}
          </nav>

          <div className="flex items-center justify-self-end gap-3">
            <button
              type="button"
              disabled
              aria-disabled="true"
              className={`font-baslik inline-flex cursor-default items-center gap-2 px-4 py-1.5 text-[13px] font-semibold tracking-[0.04em] transition-all duration-300 sm:px-5 ${
                kaydirildi
                  ? 'rounded-xl bg-white/90 text-black shadow-[inset_0_1px_0_rgba(255,255,255,1),0_4px_14px_rgba(0,0,0,0.35)]'
                  : 'bg-white py-2 text-black'
              }`}
            >
              <span>{t('ustBar.hakkinda')}</span>
            </button>
          </div>
        </div>

        {/* Mobil için sade yatay gezinme şeridi */}
        <nav
          aria-label={t('ustBar.menu')}
          className="relative flex items-center justify-center gap-5 border-t border-white/[0.08] px-4 py-2 md:hidden"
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
      </div>
    </header>
  )
}

/** #giris: Saf siyah zeminli, keskin editoryal tanıtım sayfası. */
export function GirisSayfasi() {
  const { t } = useTranslation()
  const sayfaSec = useSayfa((d) => d.sayfaSec)
  const azalt = useReducedMotion()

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

      {/* 1. Hero: solda değer önerisi, sağda sayfa kenarına taşan noktalı termal harita videosu (çerçevesiz) */}
      <section className="relative overflow-hidden bg-black">
        <div className="relative z-10 mx-auto flex w-full max-w-7xl px-5 pt-10 pb-6 sm:px-8 sm:pt-12 lg:min-h-[640px] lg:items-center lg:py-16">
          <motion.div
            initial={azalt ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: azalt ? 0 : 0.6, ease: GECIS }}
            className="max-w-xl lg:max-w-[540px]"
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
                className="inline-flex items-center gap-2 border border-white/[0.18] bg-black/40 px-6 py-3 text-[12.5px] font-medium tracking-[0.02em] text-white/85 backdrop-blur-sm transition-colors hover:border-white/40 hover:text-white"
              >
                <span>{t('giris.hero.canliCalistir')}</span>
              </button>
            </div>
          </motion.div>
        </div>

        {/* Sağ: kenara taşan video; sol, üst ve alt kenarlar zemine erir */}
        <motion.div
          initial={azalt ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: azalt ? 0 : 1.1, delay: azalt ? 0 : 0.1, ease: GECIS }}
          className="relative aspect-[16/10] w-full lg:absolute lg:inset-y-0 lg:right-0 lg:aspect-auto lg:w-[66%]"
        >
          <VitrinVideo
            src="/videolar/hero-yayilim.mp4"
            poster="/videolar/hero-yayilim.webp"
            kucuk={HERO_KUCUK}
            etiket={t('giris.hero.sahne.etiket')}
            oncelikli
            className="absolute inset-0 block h-full w-full object-cover"
          />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-black to-transparent lg:h-28" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black via-black/75 to-transparent lg:h-52" />
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 hidden w-[46%] bg-gradient-to-r from-black via-black/65 to-transparent lg:block" />
        </motion.div>
      </section>

      {/* 2. Açık veri kaynakları şeridi */}
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
        <motion.div
          initial={azalt ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: azalt ? 0 : 0.6, delay: azalt ? 0 : 0.14, ease: GECIS }}
          className="relative px-6 py-8 sm:px-10 sm:py-10"
        >
          <span aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_62%_55%_at_50%_50%,rgba(255,255,255,0.045),transparent_72%)]" />
          <div className="relative flex flex-col items-center gap-6 text-center">
            <p className="text-[11px] font-medium tracking-[0.28em] text-white/45 uppercase">
              {t('giris.veriSeridi.etiket')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4 sm:gap-x-14 lg:gap-x-16">
              {VERI_KAYNAKLARI.map((kaynak) => (
                <span
                  key={kaynak.ad}
                  className={`font-baslik text-[17px] text-white/75 transition-colors hover:text-white sm:text-[20px] lg:text-[22px] ${kaynak.stil}`}
                >
                  {kaynak.ad}
                </span>
              ))}
            </div>
          </div>
        </motion.div>
      </div>

      {/* 3. İki tonlu editoryal özet */}
      <Bolum className="max-w-7xl py-12 sm:py-16">
        <div className="mx-auto max-w-5xl text-center">
          <p className="font-baslik text-[22px] leading-[1.32] font-medium tracking-[-0.015em] sm:text-[30px] lg:text-[36px]">
            <span className="text-white">{t('giris.sorunYanit.manifestoAcik')} </span>
            <span className="text-white/45">{t('giris.sorunYanit.manifestoSoluk')}</span>
          </p>
        </div>
      </Bolum>

      {/* 4. Editoryal Vitrin 01 — Yayılım Modeli ve 3 Aşamalı Veri Akışı */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-12 sm:py-16">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
          <div>
            <h2 className="font-baslik text-[26px] leading-[1.12] font-semibold tracking-[-0.02em] sm:text-[32px] lg:text-[36px]">
              <span className="block text-white">{t('giris.vitrin.model.baslikAcik')}</span>
              <span className="block text-white/30">{t('giris.vitrin.model.baslikSoluk')}</span>
            </h2>

            <p className="mt-5 max-w-lg text-[15px] leading-[1.75] text-white/75">
              {t('giris.parcalar.model.aciklama')}
            </p>

            {/* İnce çizgili 3 aşamalı akış listesi */}
            <div className="mt-7 divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {akisAdimlari.map((adim) => (
                <div key={adim.sira} className="grid grid-cols-[28px_1fr] gap-3 py-4">
                  <span className="text-[12px] font-medium tracking-[0.14em] text-white/50">{adim.sira}</span>
                  <div>
                    <p className="text-[14px] font-medium text-white">{adim.baslik}</p>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-white/68">{adim.alt}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative mx-auto aspect-square w-full max-w-[508px] overflow-hidden bg-black">
            <VitrinVideo
              src="/videolar/model-vitrin.mp4"
              poster="/videolar/model-vitrin.webp"
              etiket="Hücresel otomat olasılıksal yayılım modeli görselleştirmesi"
              className="block h-full w-full object-contain"
            />
          </div>
        </div>
      </Bolum>

      {/* 5. Editoryal Vitrin 02 — Uydu Algılama ve Otonom İHA Keşfi */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-12 sm:py-16">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <div className="order-2 lg:order-1">
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-black lg:-ml-6 xl:-ml-10">
              <VitrinVideo
                src="/videolar/iha-vitrin.mp4"
                poster="/videolar/iha-vitrin.webp"
                etiket="Uydu termal tespiti ve otonom İHA keşif rotası görselleştirmesi"
              />
            </div>
          </div>

          <div className="order-1 lg:order-2">
            <h2 className="font-baslik text-[26px] leading-[1.12] font-semibold tracking-[-0.02em] sm:text-[34px] lg:text-[36px]">
              <span className="text-white">{t('giris.vitrin.iha.baslikAcik')} </span>
              <span className="text-white/30">{t('giris.vitrin.iha.baslikSoluk')}</span>
            </h2>

            <div className="mt-6 space-y-5 border-t border-white/[0.08] pt-6">
              <div>
                <p className="text-[14px] font-medium text-white">{t('giris.parcalar.uydu.baslik')}</p>
                <p className="mt-1.5 text-[14.5px] leading-[1.75] text-white/75">{t('giris.parcalar.uydu.aciklama')}</p>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-[14px] font-medium text-white">{t('giris.parcalar.iha.baslik')}</p>
                  <span className="border border-sari/35 px-2 py-0.5 text-[10px] font-medium tracking-[0.12em] text-sari uppercase">
                    {t('giris.parcalar.gelistiriliyor')}
                  </span>
                </div>
                <p className="mt-1.5 text-[14.5px] leading-[1.75] text-white/75">{t('giris.parcalar.iha.aciklama')}</p>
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
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-12 sm:py-16">
        <TurkiyeYanginHaritasi />
      </Bolum>

      {/* 7. Minimal Kapanış Çağrısı + Akademik Künye */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] pt-12 pb-10 sm:pt-16 sm:pb-12">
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

        <footer className="mt-12 flex flex-col gap-6 border-t border-white/[0.08] pt-8 text-[12px] text-white/45 sm:flex-row sm:items-end sm:justify-between">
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
