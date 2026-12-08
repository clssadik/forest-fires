import { useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'
import { IkonIha, IkonKatman, IkonRadar, IkonYangin } from '../ikonlar'
import { Bolum, GelistiriliyorRozeti, IkonOk } from '../tanitim/Ortak'
import { TurkiyeYanginHaritasi } from './TurkiyeYanginHaritasi'

const GITHUB_ADRESI = 'https://github.com/clssadik/forest-fires'
const GECIS = [0.22, 1, 0.36, 1] as const

const VERI_KAYNAKLARI = [
  { ad: 'NASA FIRMS', stil: 'font-semibold tracking-[0.14em]' },
  { ad: 'Copernicus DEM', stil: 'font-medium tracking-[-0.01em]' },
  { ad: 'ESA WorldCover', stil: 'font-medium tracking-[0.02em]' },
  { ad: 'ERA5 / Open-Meteo', stil: 'font-normal tracking-[-0.01em]' },
  { ad: 'Sentinel-2', stil: 'font-semibold tracking-[0.06em]' },
] as const

function HapEtiket({ metin, className = '' }: { metin: string; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full bg-white/[0.04] px-3.5 py-1 text-[11px] font-medium tracking-[0.12em] text-ikincil uppercase ring-1 ring-white/[0.09] backdrop-blur-md ${className}`}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-ates shadow-[0_0_8px_rgba(236,90,58,0.9)]" />
      {metin}
    </span>
  )
}

function OrtaliBaslik({
  etiket,
  baslik,
  aciklama,
}: {
  etiket: string
  baslik: string
  aciklama?: string
}) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
      <HapEtiket metin={etiket} />
      <h2 className="mt-5 text-3xl leading-[1.08] font-light tracking-[-0.035em] text-metin sm:text-5xl">
        {baslik}
      </h2>
      {aciklama && (
        <p className="mt-4 max-w-xl text-[14.5px] leading-[1.7] text-soluk sm:text-[15.5px]">{aciklama}</p>
      )}
    </div>
  )
}

function OnizlemeGorseli({
  src,
  alt,
  ustKatman,
}: {
  src: string
  alt: string
  ustKatman?: ReactNode
}) {
  const [hata, setHata] = useState(false)

  return (
    <div className="relative mx-3 mb-3 aspect-[4/3] overflow-hidden rounded-2xl bg-[#070708] ring-1 ring-white/[0.07]">
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(236,90,58,0.16),transparent_65%)]"
      />
      {!hata && (
        <img
          src={src}
          alt={alt}
          decoding="async"
          onError={() => setHata(true)}
          className="relative h-full w-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.04]"
        />
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080809]/85 via-transparent to-[#080809]/35"
      />
      {ustKatman}
    </div>
  )
}

function ParcaKarti({
  sira,
  ikon,
  baslik,
  alt,
  aciklama,
  rozet,
  eylemler,
  onizleme,
}: {
  sira: string
  ikon: ReactNode
  baslik: string
  alt: string
  aciklama: string
  rozet?: ReactNode
  eylemler?: ReactNode
  onizleme: ReactNode
}) {
  return (
    <article className="group flex flex-col justify-between overflow-hidden rounded-[24px] bg-gradient-to-b from-[#121110] to-[#080809] ring-1 ring-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-all duration-300 hover:ring-white/[0.16]">
      <div className="p-5 pb-4 sm:p-6 sm:pb-5">
        <div className="flex items-center justify-between gap-2">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/[0.04] text-ates-acik ring-1 ring-white/[0.08]">
            {ikon}
          </div>
          {rozet ?? <span className="text-[11px] font-medium tracking-[0.14em] text-silik">{sira}</span>}
        </div>

        <h3 className="mt-5 text-[18px] font-medium tracking-[-0.02em] text-metin">{baslik}</h3>
        <p className="mt-0.5 text-[12px] font-medium text-soluk">{alt}</p>
        <p className="mt-3 text-[13.5px] leading-[1.65] text-ikincil/90">{aciklama}</p>

        {eylemler && <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">{eylemler}</div>}
      </div>

      {onizleme}
    </article>
  )
}

function IhaRotaKatmani() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 240 180"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <path
        d="M28 136 C68 118, 82 64, 128 74 C164 82, 178 44, 212 36"
        fill="none"
        stroke="#f2b84a"
        strokeWidth="1.6"
        strokeDasharray="4 4"
        strokeOpacity="0.85"
      />
      {[
        [28, 136],
        [98, 76],
        [162, 68],
        [212, 36],
      ].map(([cx, cy], i) => (
        <g key={i}>
          <circle cx={cx} cy={cy} r={8} fill="rgba(242,184,74,0.16)" />
          <circle cx={cx} cy={cy} r={3} fill="#f2b84a" />
        </g>
      ))}
    </svg>
  )
}

/** #giris: Projenin ana tanıtım sayfası. */
export function GirisSayfasi() {
  const { t } = useTranslation()
  const sayfaSec = useSayfa((d) => d.sayfaSec)
  const azalt = useReducedMotion()
  const [heroHata, setHeroHata] = useState(false)
  const [dagHata, setDagHata] = useState(false)
  const [sirtHata, setSirtHata] = useState(false)

  const istatistikler = [
    {
      deger: t('giris.hero.istatistikler.yangin.deger'),
      etiket: t('giris.hero.istatistikler.yangin.etiket'),
      alt: t('giris.hero.istatistikler.yangin.alt'),
    },
    {
      deger: t('giris.hero.istatistikler.veri.deger'),
      etiket: t('giris.hero.istatistikler.veri.etiket'),
      alt: t('giris.hero.istatistikler.veri.alt'),
    },
    {
      deger: t('giris.hero.istatistikler.etken.deger'),
      etiket: t('giris.hero.istatistikler.etken.etiket'),
      alt: t('giris.hero.istatistikler.etken.alt'),
    },
  ]

  return (
    <div className="flex flex-col overflow-x-hidden bg-[#050506] text-metin">
      {/* 1. Hero — saf siyah zemin, karanlığa eriyen gece yangın hattı, dev editoryal tipografi */}
      <section className="relative isolate overflow-hidden bg-[#050506]">
        {/* Derin ateş halosu */}
        <motion.div
          aria-hidden
          animate={
            azalt
              ? undefined
              : {
                  opacity: [0.55, 0.85, 0.55],
                  scale: [1, 1.06, 1],
                }
          }
          transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute top-[10%] left-1/2 h-[420px] w-[580px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(236,90,58,0.28)_0%,rgba(236,90,58,0.08)_44%,transparent_72%)] blur-3xl sm:h-[540px] sm:w-[780px]"
        />

        {/* Merkez parlayan gece yangını fotoğrafı — kenarları siyaha erir */}
        {!heroHata && (
          <motion.div
            aria-hidden
            animate={
              azalt
                ? undefined
                : {
                    scale: [1, 1.03, 1],
                    opacity: [0.88, 1, 0.88],
                  }
            }
            transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <img
              src="/gorseller/hero-gece.webp"
              alt=""
              onError={() => setHeroHata(true)}
              style={{
                maskImage: 'radial-gradient(ellipse 68% 66% at 54% 48%, black 34%, transparent 86%)',
                WebkitMaskImage: 'radial-gradient(ellipse 68% 66% at 54% 48%, black 34%, transparent 86%)',
              }}
              className="h-full w-full max-w-[1380px] object-cover object-center opacity-95"
            />
          </motion.div>
        )}

        {/* Kenar ve alt karartma maskeleri */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050506]/75 via-transparent to-[#050506]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050506]/85 via-transparent to-[#050506]/65"
        />

        <div className="relative mx-auto flex min-h-[600px] w-full max-w-6xl flex-col justify-between px-5 pt-12 pb-14 sm:min-h-[680px] sm:px-8 sm:pt-16 sm:pb-16 lg:min-h-[740px] lg:pt-20">
          {/* Üst editoryal başlık katmanı */}
          <motion.div
            initial={azalt ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: azalt ? 0 : 0.65, ease: GECIS }}
            className="max-w-4xl"
          >
            <HapEtiket metin={t('giris.hero.rozet')} />

            <h1 className="mt-7 text-[40px] leading-[1.01] font-light tracking-[-0.04em] sm:text-[62px] lg:text-[78px]">
              <span className="block text-metin drop-shadow-[0_6px_30px_rgba(0,0,0,0.65)]">
                {t('giris.hero.baslikUst')}
              </span>
              <span className="mt-1 block bg-gradient-to-r from-metin/65 via-ates-acik/90 to-metin/35 bg-clip-text text-transparent">
                {t('giris.hero.baslikAlt')}
              </span>
            </h1>
          </motion.div>

          {/* Alt satır: solda açıklama + eylemler, sağda cam kapsam kartları */}
          <motion.div
            initial={azalt ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: azalt ? 0 : 0.65, delay: azalt ? 0 : 0.12, ease: GECIS }}
            className="mt-16 grid grid-cols-1 items-end gap-8 lg:mt-24 lg:grid-cols-[1fr_auto]"
          >
            <div className="max-w-md">
              <p className="text-[14.5px] leading-[1.7] text-ikincil/90 sm:text-[15.5px]">
                {t('giris.hero.aciklama')}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => sayfaSec('olay')}
                  className="inline-flex items-center gap-2 rounded-full bg-ates px-6 py-3 text-[13.5px] font-medium text-metin shadow-[0_0_32px_rgba(236,90,58,0.42)] transition-all hover:bg-ates-acik hover:shadow-[0_0_40px_rgba(242,138,94,0.52)]"
                >
                  <span>{t('giris.hero.haritayiAc')}</span>
                  <IkonOk className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => sayfaSec('model')}
                  className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-6 py-3 text-[13.5px] font-medium text-metin ring-1 ring-white/[0.14] backdrop-blur-md transition-colors hover:bg-white/[0.11]"
                >
                  <span>{t('giris.hero.modeliIncele')}</span>
                </button>
              </div>
            </div>

            {/* Kapsam istatistik kartları (yalnızca kapsam sayıları) */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {istatistikler.map((kart) => (
                <div
                  key={kart.etiket}
                  className="min-w-0 rounded-2xl bg-[#0b0b0c]/75 px-3 py-3 ring-1 ring-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.09)] backdrop-blur-xl sm:min-w-[132px] sm:px-4 sm:py-4"
                >
                  <p className="text-[24px] leading-none font-light tracking-[-0.03em] text-metin sm:text-[32px]">
                    {kart.deger}
                  </p>
                  <p className="mt-2 text-[11px] font-medium leading-tight text-ikincil sm:text-[12px]">
                    {kart.etiket}
                  </p>
                  <p className="mt-0.5 text-[10px] leading-tight text-soluk sm:text-[10.5px]">{kart.alt}</p>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* 2. Açık veri kaynakları şeridi */}
      <div className="border-y border-white/[0.06] bg-[#070708]/80">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-5 py-7 sm:px-8 sm:py-8">
          <p className="text-[10.5px] font-medium tracking-[0.2em] text-silik uppercase">
            {t('giris.veriSeridi.etiket')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 sm:gap-x-12">
            {VERI_KAYNAKLARI.map((kaynak) => (
              <span
                key={kaynak.ad}
                className={`text-[13px] text-white/45 transition-colors hover:text-white/80 sm:text-[14.5px] ${kaynak.stil}`}
              >
                {kaynak.ad}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Ana bölümler arası bol boşluk */}
      <div className="flex flex-col gap-24 py-20 sm:gap-32 sm:py-28">
        {/* 3. Sorun ve yanıt — dev iki tonlu manifesto + atmosferik bento */}
        <Bolum>
          <div className="flex flex-col items-center text-center">
            <HapEtiket metin={t('giris.sorunYanit.etiket')} />

            <p className="mt-7 max-w-4xl text-[24px] leading-[1.26] font-light tracking-[-0.03em] sm:text-[36px] lg:text-[42px]">
              <span className="text-metin">{t('giris.sorunYanit.manifestoAcik')} </span>
              <span className="text-ates-acik">{t('giris.sorunYanit.manifestoVurgu')} </span>
              <span className="text-metin">{t('giris.sorunYanit.manifestoDevam')} </span>
              <span className="text-white/35">{t('giris.sorunYanit.manifestoSoluk')}</span>
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-[1.15fr_0.85fr]">
            {/* Sol: Atmosferik gece yangını fotoğrafı üstünde sorun / yanıt */}
            <div className="relative flex min-h-[340px] flex-col justify-end overflow-hidden rounded-[24px] bg-[#0c0b0b] p-5 ring-1 ring-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:min-h-[380px] sm:p-6">
              {!dagHata && (
                <img
                  src="/gorseller/yangin-dag.webp"
                  alt=""
                  aria-hidden
                  decoding="async"
                  onError={() => setDagHata(true)}
                  className="absolute inset-0 h-full w-full object-cover object-center opacity-75"
                />
              )}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060607] via-[#060607]/75 to-[#060607]/20"
              />

              <div className="relative grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-[#0a0a0b]/80 p-4 ring-1 ring-white/[0.08] backdrop-blur-md">
                  <h3 className="text-[14px] font-medium text-metin">{t('giris.sorunYanit.sorunBaslik')}</h3>
                  <p className="mt-2 text-[13px] leading-[1.65] text-soluk">
                    {t('giris.sorunYanit.sorunMetin')}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#0e0b0a]/85 p-4 ring-1 ring-ates/30 backdrop-blur-md">
                  <h3 className="text-[14px] font-medium text-ates-acik">
                    {t('giris.sorunYanit.yanitBaslik')}
                  </h3>
                  <p className="mt-2 text-[13px] leading-[1.65] text-ikincil">
                    {t('giris.sorunYanit.yanitMetin')}
                  </p>
                </div>
              </div>
            </div>

            {/* Sağ: 3 aşamalı veri akışı */}
            <div className="flex flex-col justify-between rounded-[24px] bg-gradient-to-b from-[#121110] to-[#080809] p-5 ring-1 ring-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:p-6">
              <div className="space-y-3">
                {[
                  {
                    sira: '01',
                    baslik: t('giris.sorunYanit.akis.uydu'),
                    alt: t('giris.sorunYanit.akis.uyduAlt'),
                    vurgu: false,
                  },
                  {
                    sira: '02',
                    baslik: t('giris.sorunYanit.akis.araziHava'),
                    alt: t('giris.sorunYanit.akis.araziHavaAlt'),
                    vurgu: false,
                  },
                  {
                    sira: '03',
                    baslik: t('giris.sorunYanit.akis.tahmin'),
                    alt: t('giris.sorunYanit.akis.tahminAlt'),
                    vurgu: true,
                  },
                ].map((adim) => (
                  <div
                    key={adim.sira}
                    className={`flex items-center justify-between gap-4 rounded-2xl px-4 py-4 ring-1 ${
                      adim.vurgu
                        ? 'bg-ates/12 ring-ates/30 shadow-[0_0_24px_rgba(236,90,58,0.12)]'
                        : 'bg-white/[0.025] ring-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <span
                        className={`grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-medium ring-1 ${
                          adim.vurgu
                            ? 'bg-ates/20 text-ates-acik ring-ates/40'
                            : 'bg-white/[0.04] text-soluk ring-white/[0.08]'
                        }`}
                      >
                        {adim.sira}
                      </span>
                      <div>
                        <p
                          className={`text-[14.5px] font-medium ${
                            adim.vurgu ? 'text-ates-acik' : 'text-metin'
                          }`}
                        >
                          {adim.baslik}
                        </p>
                        <p className="mt-0.5 text-[12.5px] text-soluk">{adim.alt}</p>
                      </div>
                    </div>
                    <IkonOk className={`size-4 shrink-0 ${adim.vurgu ? 'text-ates-acik' : 'text-silik'}`} />
                  </div>
                ))}
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-white/[0.06] pt-4 text-[12px] text-soluk">
                <span>{t('giris.sorunYanit.gorselEtiket')}</span>
                <button
                  type="button"
                  onClick={() => sayfaSec('model')}
                  className="inline-flex items-center gap-1.5 font-medium text-ates-acik transition-colors hover:text-metin"
                >
                  <span>{t('giris.hero.modeliIncele')}</span>
                  <IkonOk className="size-3.5" />
                </button>
              </div>
            </div>
          </div>
        </Bolum>

        {/* 4. Sistemin dört parçası — 4 uzun dikey kart + küçük ürün kesitleri */}
        <Bolum>
          <OrtaliBaslik
            etiket={t('giris.parcalar.etiket')}
            baslik={t('giris.parcalar.baslik')}
            aciklama={t('giris.parcalar.aciklama')}
          />

          <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <ParcaKarti
              sira="01"
              ikon={<IkonRadar boyut={18} />}
              baslik={t('giris.parcalar.uydu.baslik')}
              alt={t('giris.parcalar.uydu.alt')}
              aciklama={t('giris.parcalar.uydu.aciklama')}
              eylemler={
                <button
                  type="button"
                  onClick={() => sayfaSec('canli')}
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ates-acik transition-colors hover:text-metin"
                >
                  <span>{t('giris.parcalar.uydu.baglanti')}</span>
                  <IkonOk className="size-3.5" />
                </button>
              }
              onizleme={
                <OnizlemeGorseli
                  src="/gorseller/canli.webp"
                  alt={t('giris.parcalar.uydu.baslik')}
                />
              }
            />

            <ParcaKarti
              sira="02"
              ikon={<IkonYangin boyut={18} />}
              baslik={t('giris.parcalar.model.baslik')}
              alt={t('giris.parcalar.model.alt')}
              aciklama={t('giris.parcalar.model.aciklama')}
              eylemler={
                <button
                  type="button"
                  onClick={() => sayfaSec('model')}
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ates-acik transition-colors hover:text-metin"
                >
                  <span>{t('giris.parcalar.model.baglanti')}</span>
                  <IkonOk className="size-3.5" />
                </button>
              }
              onizleme={
                <OnizlemeGorseli
                  src="/gorseller/varis-zamani.webp"
                  alt={t('giris.parcalar.model.baslik')}
                />
              }
            />

            <ParcaKarti
              sira="03"
              ikon={<IkonKatman boyut={18} />}
              baslik={t('giris.parcalar.harita.baslik')}
              alt={t('giris.parcalar.harita.alt')}
              aciklama={t('giris.parcalar.harita.aciklama')}
              eylemler={
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => sayfaSec('olay')}
                    className="inline-flex items-center gap-1 text-[12.5px] font-medium text-ates-acik transition-colors hover:text-metin"
                  >
                    <span>{t('giris.parcalar.harita.gecmisBaglanti')}</span>
                    <IkonOk className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => sayfaSec('canli')}
                    className="inline-flex items-center gap-1 text-[12.5px] font-medium text-ikincil transition-colors hover:text-metin"
                  >
                    <span>{t('giris.parcalar.harita.canliBaglanti')}</span>
                    <IkonOk className="size-3.5" />
                  </button>
                </div>
              }
              onizleme={
                <OnizlemeGorseli
                  src="/gorseller/hero.webp"
                  alt={t('giris.parcalar.harita.baslik')}
                />
              }
            />

            <ParcaKarti
              sira="04"
              ikon={<IkonIha boyut={18} className="text-sari" />}
              baslik={t('giris.parcalar.iha.baslik')}
              alt={t('giris.parcalar.iha.alt')}
              aciklama={t('giris.parcalar.iha.aciklama')}
              rozet={<GelistiriliyorRozeti metin={t('giris.parcalar.gelistiriliyor')} />}
              onizleme={
                <OnizlemeGorseli
                  src="/gorseller/yangin-orman.webp"
                  alt={t('giris.parcalar.iha.baslik')}
                  ustKatman={<IhaRotaKatmani />}
                />
              }
            />
          </div>
        </Bolum>

        {/* 5. 10 gerçek yangın — Türkiye haritası */}
        <Bolum>
          <OrtaliBaslik
            etiket={t('giris.yanginlar.etiket')}
            baslik={t('giris.yanginlar.baslik')}
            aciklama={t('giris.yanginlar.aciklama')}
          />
          <div className="mt-12">
            <TurkiyeYanginHaritasi />
          </div>
        </Bolum>

        {/* 6. Kapanış çağrısı + künye */}
        <Bolum>
          <div className="relative overflow-hidden rounded-[28px] bg-[#0a0909] p-7 ring-1 ring-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.09)] sm:p-12">
            {/* Arka plan atmosferik sırt yangını yansıması */}
            {!sirtHata && (
              <img
                src="/gorseller/yangin-sirt.webp"
                alt=""
                aria-hidden
                decoding="async"
                onError={() => setSirtHata(true)}
                className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
              />
            )}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#060607] via-[#060607]/85 to-[#060607]/30"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060607]/90 via-transparent to-[#060607]/50"
            />

            <div className="relative max-w-xl">
              <HapEtiket metin={t('giris.kapanis.etiket')} />

              <h2 className="mt-5 text-3xl leading-[1.1] font-light tracking-[-0.035em] text-metin sm:text-[42px]">
                {t('giris.kapanis.baslik')}
              </h2>
              <p className="mt-4 text-[14.5px] leading-[1.7] text-ikincil/90 sm:text-[15.5px]">
                {t('giris.kapanis.aciklama')}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => sayfaSec('olay')}
                  className="inline-flex items-center gap-2 rounded-full bg-ates px-6 py-3 text-[13.5px] font-medium text-metin shadow-[0_0_30px_rgba(236,90,58,0.4)] transition-all hover:bg-ates-acik hover:shadow-[0_0_38px_rgba(242,138,94,0.5)]"
                >
                  <span>{t('giris.kapanis.gecmisOlaylar')}</span>
                  <IkonOk className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => sayfaSec('canli')}
                  className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] px-6 py-3 text-[13.5px] font-medium text-metin ring-1 ring-white/[0.14] backdrop-blur-md transition-colors hover:bg-white/[0.13]"
                >
                  <IkonRadar boyut={14} className="text-ates-acik" />
                  <span>{t('giris.kapanis.canliSimulasyon')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Künye */}
          <footer className="mt-14 flex flex-col gap-5 border-t border-white/[0.07] pt-8 text-[12.5px] text-soluk sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5">
              <p className="font-medium text-metin">{t('giris.kunye.proje')}</p>
              <p>{t('giris.kunye.kisiler')}</p>
              <p className="text-[12px] text-soluk">
                <span className="text-silik">{t('giris.kunye.veriBaslik')}:</span>{' '}
                {t('giris.kunye.veriKaynaklari')}
              </p>
              <p className="text-[11.5px] text-silik">{t('giris.kunye.fotograflar')}</p>
            </div>
            <a
              href={GITHUB_ADRESI}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-white/[0.04] px-4 py-2 text-[12.5px] font-medium text-ikincil ring-1 ring-white/[0.09] transition-colors hover:bg-white/[0.09] hover:text-metin sm:self-auto"
            >
              <span>{t('giris.kunye.github')}</span>
              <IkonOk className="size-3.5" />
            </a>
          </footer>
        </Bolum>
      </div>
    </div>
  )
}
