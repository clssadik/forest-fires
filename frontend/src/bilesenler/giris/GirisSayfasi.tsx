import { useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'
import { IkonIha, IkonKatman, IkonRadar, IkonYangin } from '../ikonlar'
import { Bolum, BolumBasligi, GelistiriliyorRozeti, GorselCerceve, IkonOk } from '../tanitim/Ortak'
import { TurkiyeYanginHaritasi } from './TurkiyeYanginHaritasi'

const GITHUB_ADRESI = 'https://github.com/clssadik/forest-fires'

function ParcaKarti({
  ikon,
  baslik,
  alt,
  aciklama,
  rozet,
  eylemler,
}: {
  ikon: ReactNode
  baslik: string
  alt: string
  aciklama: string
  rozet?: ReactNode
  eylemler?: ReactNode
}) {
  return (
    <article className="flex flex-col justify-between rounded-2xl bg-panel p-5 ring-1 ring-white/[0.07] transition-colors hover:ring-white/[0.13] sm:p-6">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/[0.04] text-ates-acik ring-1 ring-white/[0.08]">
            {ikon}
          </div>
          {rozet}
        </div>
        <div className="mt-4">
          <h3 className="text-[16px] font-semibold text-metin">{baslik}</h3>
          <p className="mt-0.5 text-[12px] font-medium text-soluk">{alt}</p>
        </div>
        <p className="mt-3 text-[13.5px] leading-[1.65] text-ikincil">{aciklama}</p>
      </div>
      {eylemler && <div className="mt-5 flex flex-wrap items-center gap-3 pt-2">{eylemler}</div>}
    </article>
  )
}

/** #giris: Projenin ana tanıtım sayfası. */
export function GirisSayfasi() {
  const { t } = useTranslation()
  const sayfaSec = useSayfa((d) => d.sayfaSec)
  const azalt = useReducedMotion()
  const [heroHata, setHeroHata] = useState(false)

  return (
    <div className="flex flex-col gap-16 pb-16 sm:gap-24 sm:pb-24">
      {/* 1. Hero */}
      <section className="relative overflow-hidden border-b border-white/[0.06] bg-zemin">
        {/* Arka plan statik 3B kare + koyu yer tutucu ve karartma maskesi */}
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_35%,rgba(236,90,58,0.22),transparent_58%),linear-gradient(180deg,#141312_0%,#09090a_100%)]"
        />
        {!heroHata && (
          <img
            src="/gorseller/hero.webp"
            alt=""
            aria-hidden
            onError={() => setHeroHata(true)}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-90"
          />
        )}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-zemin via-zemin/70 to-transparent"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-t from-zemin via-transparent to-zemin/45"
        />

        <div className="relative mx-auto flex min-h-[440px] w-full max-w-6xl flex-col justify-between px-5 py-14 sm:min-h-[520px] sm:px-8 sm:py-20">
          <motion.div
            initial={azalt ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: azalt ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-2xl"
          >
            <span className="inline-flex items-center gap-2 rounded-full bg-panel/80 px-3 py-1 text-[11.5px] font-medium text-ikincil ring-1 ring-white/[0.10] backdrop-blur-md">
              <span aria-hidden className="size-1.5 rounded-full bg-ates" />
              {t('giris.hero.rozet')}
            </span>

            <h1 className="mt-5 text-3xl leading-[1.12] font-semibold tracking-[-0.025em] text-metin sm:text-5xl">
              {t('giris.hero.baslik')}
            </h1>

            <p className="mt-4 max-w-xl text-[15px] leading-[1.7] text-ikincil sm:text-[16px]">
              {t('giris.hero.aciklama')}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => sayfaSec('olay')}
                className="inline-flex items-center gap-2 rounded-xl bg-ates px-5 py-2.5 text-[13.5px] font-semibold text-metin transition-colors hover:bg-ates-acik"
              >
                <span>{t('giris.hero.haritayiAc')}</span>
                <IkonOk className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => sayfaSec('model')}
                className="inline-flex items-center gap-2 rounded-xl bg-white/[0.07] px-5 py-2.5 text-[13.5px] font-medium text-metin ring-1 ring-white/[0.12] backdrop-blur-md transition-colors hover:bg-white/[0.12]"
              >
                <span>{t('giris.hero.modeliIncele')}</span>
              </button>
            </div>
          </motion.div>

          <div className="mt-10 flex justify-end">
            <span className="inline-flex items-center gap-2 rounded-full bg-zemin/75 px-3 py-1 text-[11.5px] font-medium text-soluk ring-1 ring-white/[0.08] backdrop-blur-md">
              <span aria-hidden className="size-1.5 rounded-full bg-ates" />
              {t('giris.hero.gorselEtiket')}
            </span>
          </div>
        </div>
      </section>

      {/* 2. Sorun ve yanıt */}
      <Bolum>
        <BolumBasligi etiket={t('giris.sorunYanit.etiket')} baslik={t('giris.sorunYanit.baslik')} />

        <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl bg-panel p-5 ring-1 ring-white/[0.07] sm:p-6">
            <h3 className="text-[15px] font-semibold text-metin">{t('giris.sorunYanit.sorunBaslik')}</h3>
            <p className="mt-2.5 text-[14px] leading-[1.7] text-soluk">{t('giris.sorunYanit.sorunMetin')}</p>
          </div>
          <div className="rounded-2xl bg-panel p-5 ring-1 ring-ates/25 sm:p-6">
            <h3 className="text-[15px] font-semibold text-ates-acik">{t('giris.sorunYanit.yanitBaslik')}</h3>
            <p className="mt-2.5 text-[14px] leading-[1.7] text-ikincil">{t('giris.sorunYanit.yanitMetin')}</p>
          </div>
        </div>

        {/* Akış şeridi: Uydu → Arazi ve Hava → 3B Tahmin */}
        <div className="mt-4 rounded-2xl bg-panel p-4 ring-1 ring-white/[0.07] sm:p-5">
          <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
            <div className="rounded-xl bg-white/[0.03] px-4 py-3 ring-1 ring-white/[0.05]">
              <p className="text-[13.5px] font-semibold text-metin">{t('giris.sorunYanit.akis.uydu')}</p>
              <p className="mt-0.5 text-[12px] text-soluk">{t('giris.sorunYanit.akis.uyduAlt')}</p>
            </div>
            <div aria-hidden className="flex justify-center text-ates-acik">
              <IkonOk className="size-4 rotate-90 md:rotate-0" />
            </div>
            <div className="rounded-xl bg-white/[0.03] px-4 py-3 ring-1 ring-white/[0.05]">
              <p className="text-[13.5px] font-semibold text-metin">{t('giris.sorunYanit.akis.araziHava')}</p>
              <p className="mt-0.5 text-[12px] text-soluk">{t('giris.sorunYanit.akis.araziHavaAlt')}</p>
            </div>
            <div aria-hidden className="flex justify-center text-ates-acik">
              <IkonOk className="size-4 rotate-90 md:rotate-0" />
            </div>
            <div className="rounded-xl bg-ates/10 px-4 py-3 ring-1 ring-ates/25">
              <p className="text-[13.5px] font-semibold text-ates-acik">{t('giris.sorunYanit.akis.tahmin')}</p>
              <p className="mt-0.5 text-[12px] text-ikincil">{t('giris.sorunYanit.akis.tahminAlt')}</p>
            </div>
          </div>
        </div>
      </Bolum>

      {/* 3. Sistemin dört parçası (2×2 kart) */}
      <Bolum>
        <BolumBasligi
          etiket={t('giris.parcalar.etiket')}
          baslik={t('giris.parcalar.baslik')}
          aciklama={t('giris.parcalar.aciklama')}
        />

        <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-2">
          <ParcaKarti
            ikon={<IkonRadar boyut={20} />}
            baslik={t('giris.parcalar.uydu.baslik')}
            alt={t('giris.parcalar.uydu.alt')}
            aciklama={t('giris.parcalar.uydu.aciklama')}
            eylemler={
              <button
                type="button"
                onClick={() => sayfaSec('canli')}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ates-acik transition-colors hover:text-metin"
              >
                <span>{t('giris.parcalar.uydu.baglanti')}</span>
                <IkonOk className="size-3.5" />
              </button>
            }
          />

          <ParcaKarti
            ikon={<IkonYangin boyut={20} />}
            baslik={t('giris.parcalar.model.baslik')}
            alt={t('giris.parcalar.model.alt')}
            aciklama={t('giris.parcalar.model.aciklama')}
            eylemler={
              <button
                type="button"
                onClick={() => sayfaSec('model')}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ates-acik transition-colors hover:text-metin"
              >
                <span>{t('giris.parcalar.model.baglanti')}</span>
                <IkonOk className="size-3.5" />
              </button>
            }
          />

          <ParcaKarti
            ikon={<IkonKatman boyut={20} />}
            baslik={t('giris.parcalar.harita.baslik')}
            alt={t('giris.parcalar.harita.alt')}
            aciklama={t('giris.parcalar.harita.aciklama')}
            eylemler={
              <>
                <button
                  type="button"
                  onClick={() => sayfaSec('olay')}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ates-acik transition-colors hover:text-metin"
                >
                  <span>{t('giris.parcalar.harita.gecmisBaglanti')}</span>
                  <IkonOk className="size-3.5" />
                </button>
                <span aria-hidden className="text-silik">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => sayfaSec('canli')}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ikincil transition-colors hover:text-metin"
                >
                  <span>{t('giris.parcalar.harita.canliBaglanti')}</span>
                  <IkonOk className="size-3.5" />
                </button>
              </>
            }
          />

          <ParcaKarti
            ikon={<IkonIha boyut={20} className="text-sari" />}
            baslik={t('giris.parcalar.iha.baslik')}
            alt={t('giris.parcalar.iha.alt')}
            aciklama={t('giris.parcalar.iha.aciklama')}
            rozet={<GelistiriliyorRozeti metin={t('giris.parcalar.gelistiriliyor')} />}
          />
        </div>
      </Bolum>

      {/* 4. 10 gerçek yangın */}
      <Bolum>
        <BolumBasligi
          etiket={t('giris.yanginlar.etiket')}
          baslik={t('giris.yanginlar.baslik')}
          aciklama={t('giris.yanginlar.aciklama')}
        />
        <div className="mt-7">
          <TurkiyeYanginHaritasi />
        </div>
      </Bolum>

      {/* 5. Kapanış + künye */}
      <Bolum>
        <div className="grid grid-cols-1 items-center gap-6 rounded-2xl bg-panel p-6 ring-1 ring-white/[0.08] sm:p-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <h2 className="text-2xl leading-[1.2] font-semibold tracking-[-0.02em] text-metin sm:text-[28px]">
              {t('giris.kapanis.baslik')}
            </h2>
            <p className="mt-3 text-[14.5px] leading-[1.65] text-soluk">{t('giris.kapanis.aciklama')}</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => sayfaSec('olay')}
                className="inline-flex items-center gap-2 rounded-xl bg-ates px-4 py-2.5 text-[13px] font-semibold text-metin transition-colors hover:bg-ates-acik"
              >
                <span>{t('giris.kapanis.gecmisOlaylar')}</span>
                <IkonOk className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => sayfaSec('canli')}
                className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] px-4 py-2.5 text-[13px] font-medium text-metin ring-1 ring-white/[0.10] transition-colors hover:bg-white/[0.11]"
              >
                <IkonRadar boyut={14} className="text-ates-acik" />
                <span>{t('giris.kapanis.canliSimulasyon')}</span>
              </button>
            </div>
          </div>

          <GorselCerceve
            src="/gorseller/canli.webp"
            alt={t('giris.parcalar.harita.gorselEtiket')}
            etiket={t('giris.parcalar.harita.gorselEtiket')}
          />
        </div>

        {/* Künye */}
        <footer className="mt-10 flex flex-col gap-4 border-t border-white/[0.07] pt-7 text-[12.5px] text-soluk sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <p className="font-medium text-metin">{t('giris.kunye.proje')}</p>
            <p>{t('giris.kunye.kisiler')}</p>
            <p className="text-[12px] text-soluk">
              <span className="text-silik">{t('giris.kunye.veriBaslik')}:</span> {t('giris.kunye.veriKaynaklari')}
            </p>
          </div>
          <a
            href={GITHUB_ADRESI}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl bg-white/[0.04] px-3.5 py-2 text-[12.5px] font-medium text-ikincil ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.08] hover:text-metin sm:self-auto"
          >
            <span>{t('giris.kunye.github')}</span>
            <IkonOk className="size-3.5" />
          </a>
        </footer>
      </Bolum>
    </div>
  )
}
