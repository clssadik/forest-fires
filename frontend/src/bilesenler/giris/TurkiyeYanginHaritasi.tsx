import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'
import { YANGINLAR_META, type YanginMeta } from '../../veri/yanginlarMeta'
import { IkonOk } from '../tanitim/Ortak'
import { TurkiyeNoktaHaritasi } from './TurkiyeNoktaHaritasi'
import { HARITA_GENISLIK, HARITA_YUKSEKLIK, YANGIN_NOKTALARI } from './turkiyeIzdusum'

const GENISLIK = HARITA_GENISLIK
const YUKSEKLIK = HARITA_YUKSEKLIK

/** Sol: bölüm başlığı ve seçili yangın künyesi, sağ: SVG Türkiye haritası ve 10 hızlı seçim düğmesi. */
export function TurkiyeYanginHaritasi() {
  const { t } = useTranslation()
  const gecmisSec = useSayfa((d) => d.gecmisSec)
  const [seciliAd, setSeciliAd] = useState<string>(YANGINLAR_META[0].ad)

  const secili: YanginMeta & { x: number; y: number } =
    YANGIN_NOKTALARI.find((y) => y.ad === seciliAd) ?? YANGIN_NOKTALARI[0]

  return (
    <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
      {/* Sol: başlık, açıklama ve seçili yangın künyesi */}
      <div>
        <h2 className="font-baslik text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-white sm:text-[36px] lg:text-[40px]">
          {t('giris.yanginlar.baslik')}
        </h2>
        <p className="mt-4 text-[14.5px] leading-[1.75] text-white/75">{t('giris.yanginlar.aciklama')}</p>

        <div className="mt-7 border-t border-white/[0.08] pt-6">
          <p className="text-[10.5px] font-medium tracking-[0.2em] text-white/45 uppercase">
            {t('giris.yanginlar.etiket')}
          </p>
          <h3 className="mt-3 font-baslik text-2xl font-semibold tracking-[-0.02em] text-white sm:text-[28px]">
            {secili.baslik}
          </h3>

          <dl className="mt-5 divide-y divide-white/[0.08] border-y border-white/[0.08] text-[13px]">
            <div className="flex items-baseline justify-between gap-3 py-3">
              <dt className="text-white/45">{t('giris.yanginlar.konum')}</dt>
              <dd className="text-right font-medium text-white/90">{secili.konum}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 py-3">
              <dt className="text-white/45">{t('giris.yanginlar.tarih')}</dt>
              <dd className="text-right font-medium text-white/90">{secili.tarih}</dd>
            </div>
          </dl>

          <p className="mt-5 border-l border-ates/70 pl-3.5 text-[12.5px] leading-relaxed text-white/55">
            {t('giris.yanginlar.dogrulamaNotu')}
          </p>

          <button
            type="button"
            onClick={() => gecmisSec(secili.ad)}
            className="mt-6 inline-flex items-center gap-2.5 bg-white px-6 py-3 text-[12.5px] font-medium tracking-[0.02em] text-black transition-colors hover:bg-white/85"
          >
            <span>{t('giris.yanginlar.haritadaAc')}</span>
            <IkonOk className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Sağ: çerçeveli SVG Türkiye haritası ve hızlı seçim düğmeleri */}
      <div className="relative overflow-hidden border border-white/[0.1] bg-black p-5 sm:p-7">
        <div className="relative mb-4">
          <span className="text-[10.5px] font-medium tracking-[0.2em] text-white/45 uppercase">
            {t('giris.yanginlar.haritaEtiket')}
          </span>
        </div>

        <div className="relative" style={{ aspectRatio: `${GENISLIK} / ${YUKSEKLIK}` }}>
          <TurkiyeNoktaHaritasi seciliAd={secili.ad} />
        <svg
          viewBox={`0 0 ${GENISLIK} ${YUKSEKLIK}`}
          role="img"
          aria-label={t('giris.yanginlar.haritaEtiket')}
          className="absolute inset-0 h-full w-full select-none"
        >
          {/* 10 yangın noktası */}
          {YANGIN_NOKTALARI.map((yangin) => {
            const aktif = yangin.ad === secili.ad
            return (
              <g
                key={yangin.ad}
                role="button"
                tabIndex={0}
                aria-label={`${yangin.baslik} — ${yangin.konum}`}
                aria-pressed={aktif}
                onClick={() => setSeciliAd(yangin.ad)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setSeciliAd(yangin.ad)
                  }
                }}
                className="cursor-pointer outline-none"
              >
                {/* Geniş tıklama alanı */}
                <circle cx={yangin.x} cy={yangin.y} r={16} fill="transparent" />

                {aktif && (
                  <circle
                    cx={yangin.x}
                    cy={yangin.y}
                    r={24}
                    fill="none"
                    stroke="rgba(240,238,236,0.55)"
                    strokeWidth={1}
                    strokeDasharray="2 4"
                  />
                )}

                <circle
                  cx={yangin.x}
                  cy={yangin.y}
                  r={aktif ? 2.6 : 3.4}
                  fill={aktif ? '#f0eeec' : '#ec5a3a'}
                  stroke="#09090a"
                  strokeWidth={1.2}
                />
              </g>
            )
          })}

          {/* Seçili noktanın harita üstü etiketi */}
          {(() => {
            const sagda = secili.x < GENISLIK * 0.72
            const etiketX = sagda ? secili.x + 30 : secili.x - 30
            const etiketY = Math.max(26, Math.min(YUKSEKLIK - 18, secili.y + 4))
            return (
              <text
                x={etiketX}
                y={etiketY}
                textAnchor={sagda ? 'start' : 'end'}
                fill="#f0eeec"
                fontSize={12.5}
                fontWeight={500}
                style={{ paintOrder: 'stroke', stroke: '#080809', strokeWidth: 4.5, strokeLinejoin: 'round' }}
              >
                {secili.baslik}
              </text>
            )
          })()}
        </svg>
        </div>

        {/* Hızlı seçim şeridi */}
        <div className="relative mt-5 flex flex-wrap gap-1.5 border-t border-white/[0.08] pt-5">
          {YANGINLAR_META.map((y) => {
            const aktif = y.ad === secili.ad
            return (
              <button
                key={y.ad}
                type="button"
                aria-pressed={aktif}
                onClick={() => setSeciliAd(y.ad)}
                className={`border px-3 py-1 text-[11px] font-medium tracking-[0.02em] transition-colors ${
                  aktif
                    ? 'border-white bg-white text-black'
                    : 'border-white/[0.1] bg-black text-white/50 hover:border-white/30 hover:text-white'
                }`}
              >
                {y.baslik}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
