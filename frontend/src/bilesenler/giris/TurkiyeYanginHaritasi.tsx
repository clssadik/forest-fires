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
  const sayfaSec = useSayfa((d) => d.sayfaSec)
  const [seciliAd, setSeciliAd] = useState<string>(YANGINLAR_META[0].ad)

  const secili: YanginMeta & { x: number; y: number } =
    YANGIN_NOKTALARI.find((y) => y.ad === seciliAd) ?? YANGIN_NOKTALARI[0]

  return (
    <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-stretch lg:gap-12">
      {/* Sol: başlık ve seçili yangın künyesi */}
      <div className="flex flex-col justify-center">
        <h2 className="font-baslik text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-white sm:text-[36px] lg:text-[40px]">
          {t('giris.yanginlar.baslik')}
        </h2>

        {/* Seçili yangının sayıları */}
        <dl className="mt-9 grid grid-cols-3">
          {[
            { deger: secili.yanmisHa.toLocaleString('tr-TR'), etiket: t('giris.yanginlar.hektar'), vurgu: false },
            { deger: String(secili.sureSaat), etiket: t('giris.yanginlar.saat'), vurgu: false },
            {
              deger: `%${secili.sorensen.toLocaleString('tr-TR', { minimumFractionDigits: 1 })}`,
              etiket: t('giris.yanginlar.ortusme'),
              vurgu: true,
            },
          ].map((s, i) => (
            <div key={s.etiket} className={`flex flex-col-reverse ${i === 0 ? 'pr-4' : 'border-l border-white/[0.12] px-4'}`}>
              <dt className="mt-2 text-[11px] tracking-[0.04em] text-white/45">{s.etiket}</dt>
              <dd
                className={`font-baslik text-[30px] leading-none font-semibold tracking-[-0.02em] sm:text-[34px] ${
                  s.vurgu ? 'text-ates' : 'text-white'
                }`}
              >
                {s.deger}
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-7 text-[14px] text-white/60">
          <span className="font-medium text-white">{secili.baslik}</span>
          <span className="ml-3">{secili.tarih}</span>
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-6">
          <button
            type="button"
            onClick={() => gecmisSec(secili.ad)}
            className="inline-flex items-center gap-2.5 bg-white px-6 py-3 text-[12.5px] font-medium tracking-[0.02em] text-black transition-colors hover:bg-white/85"
          >
            <span>{t('giris.yanginlar.haritadaAc')}</span>
            <IkonOk className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => sayfaSec('model')}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-white/60 transition-colors hover:text-white"
          >
            <span>{t('giris.yanginlar.modeliIncele')}</span>
            <IkonOk className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Sağ: nokta motoruyla çizilen Türkiye haritası; yüksekliği sol sütunla eşit */}
      <div className="relative aspect-[800/370] lg:-mr-8 lg:aspect-auto lg:h-full">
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
    </div>
  )
}
