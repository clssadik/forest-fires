import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'
import { YANGINLAR_META, type YanginMeta } from '../../veri/yanginlarMeta'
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
    <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
      {/* Sol: başlık ve seçili yangın künyesi */}
      <div className="flex flex-col justify-center">
        <h2 className="font-baslik text-[26px] leading-[1.12] font-semibold tracking-[-0.02em] sm:text-[32px] lg:text-[36px]">
          <span className="block text-white">{t('giris.yanginlar.baslikAcik')}</span>
          <span className="block text-white/30">{t('giris.yanginlar.baslikSoluk')}</span>
        </h2>

        <div className="mt-6 space-y-5 border-t border-white/[0.08] pt-6">
          <div>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <p className="text-[14px] font-medium text-white">{secili.baslik}</p>
              <span className="text-[12.5px] text-white/45">{secili.tarih}</span>
            </div>
            <p className="mt-1.5 text-[14.5px] leading-[1.75] text-white/75">{t('giris.yanginlar.aciklama')}</p>
          </div>

          {/* Seçili yangının sayıları */}
          <dl className="grid grid-cols-3 pt-1">
            {[
              { deger: secili.yanmisHa.toLocaleString('tr-TR'), etiket: t('giris.yanginlar.hektar'), vurgu: false },
              { deger: String(secili.sureSaat), etiket: t('giris.yanginlar.saat'), vurgu: false },
              {
                deger: `%${secili.sorensen.toLocaleString('tr-TR', { minimumFractionDigits: 1 })}`,
                etiket: t('giris.yanginlar.ortusme'),
                vurgu: true,
              },
            ].map((s, i) => (
              <div key={s.etiket} className={`flex flex-col-reverse ${i === 0 ? '' : 'border-l border-white/[0.12] pl-4'}`}>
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
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3.5">
          <button
            type="button"
            onClick={() => gecmisSec(secili.ad)}
            className="font-baslik bg-white px-6 py-3 text-[13px] font-semibold tracking-[0.02em] text-black transition-colors hover:bg-white/85"
          >
            {t('giris.yanginlar.haritadaAc')}
          </button>
          <button
            type="button"
            onClick={() => sayfaSec('model')}
            className="font-baslik border border-white/[0.16] bg-white/[0.03] px-6 py-3 text-[13px] font-medium tracking-[0.02em] text-white/80 transition-colors hover:border-white/35 hover:text-white"
          >
            {t('giris.yanginlar.modeliIncele')}
          </button>
        </div>
      </div>

      {/* Sağ: nokta motoruyla çizilen Türkiye haritası; max-w-7xl ızgarasına hizalı */}
      <div className="relative aspect-[800/370] w-full">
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
