import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'
import { YANGINLAR_META, type YanginMeta } from '../../veri/yanginlarMeta'
import { TURKIYE_HALKALARI } from '../canli/turkiyeSiniri'
import { IkonOk } from '../tanitim/Ortak'

const GENISLIK = 800
const YUKSEKLIK = 370
const YATAY_BOSLUK = 28
const DIKEY_BOSLUK = 22

const BOYLAM_MIN = 25.3
const BOYLAM_MAX = 45.0
const ENLEM_MIN = 35.5
const ENLEM_MAX = 42.4

// Türkiye orta enlemi (~39°) için en-boy oranı korunur
const ENLEM_ORAN = Math.cos((39 * Math.PI) / 180)
const X_OLCEK = (GENISLIK - 2 * YATAY_BOSLUK) / ((BOYLAM_MAX - BOYLAM_MIN) * ENLEM_ORAN)
const Y_OLCEK = (YUKSEKLIK - 2 * DIKEY_BOSLUK) / (ENLEM_MAX - ENLEM_MIN)
const OLCEK = Math.min(X_OLCEK, Y_OLCEK)

const HARITA_G = (BOYLAM_MAX - BOYLAM_MIN) * ENLEM_ORAN * OLCEK
const HARITA_Y = (ENLEM_MAX - ENLEM_MIN) * OLCEK
const X_BAS = (GENISLIK - HARITA_G) / 2
const Y_BAS = (YUKSEKLIK - HARITA_Y) / 2

function noktaYansit(enlem: number, boylam: number): [number, number] {
  const x = X_BAS + (boylam - BOYLAM_MIN) * ENLEM_ORAN * OLCEK
  const y = Y_BAS + (ENLEM_MAX - enlem) * OLCEK
  return [x, y]
}

const TURKIYE_YOLU = TURKIYE_HALKALARI.map((halka) => {
  if (halka.length === 0) return ''
  return (
    halka
      .map(([enlem, boylam], i) => {
        const [x, y] = noktaYansit(enlem, boylam)
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ') + ' Z'
  )
}).join(' ')

const YANGIN_NOKTALARI = YANGINLAR_META.map((y) => {
  const [x, yKonum] = noktaYansit(y.enlem, y.boylam)
  return { ...y, x, y: yKonum }
})

/** Koyu SVG Türkiye haritası üzerinde 10 gerçek yangın noktası ve yanda olay bilgi kartı. */
export function TurkiyeYanginHaritasi() {
  const { t } = useTranslation()
  const gecmisSec = useSayfa((d) => d.gecmisSec)
  const [seciliAd, setSeciliAd] = useState<string>(YANGINLAR_META[0].ad)

  const secili: YanginMeta & { x: number; y: number } =
    YANGIN_NOKTALARI.find((y) => y.ad === seciliAd) ?? YANGIN_NOKTALARI[0]

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
      {/* Sol: Koyu SVG Türkiye haritası */}
      <div className="relative overflow-hidden rounded-2xl bg-panel p-4 ring-1 ring-white/[0.07] sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-[11.5px] font-medium text-soluk">
            <span aria-hidden className="size-1.5 rounded-full bg-ates" />
            {t('giris.yanginlar.haritaEtiket')}
          </span>
          <span className="text-[11.5px] font-medium text-ikincil">{secili.baslik}</span>
        </div>

        <svg
          viewBox={`0 0 ${GENISLIK} ${YUKSEKLIK}`}
          role="img"
          aria-label={t('giris.yanginlar.haritaEtiket')}
          className="h-auto w-full select-none"
        >
          <defs>
            <radialGradient id="turkiye-parilti" cx="50%" cy="50%" r="65%">
              <stop offset="0%" stopColor="rgba(236,90,58,0.08)" />
              <stop offset="100%" stopColor="rgba(236,90,58,0)" />
            </radialGradient>
          </defs>

          {/* Arka plan koordinat çizgileri */}
          {[92, 185, 278].map((yCizgi) => (
            <line
              key={`yatay-${yCizgi}`}
              x1={16}
              y1={yCizgi}
              x2={GENISLIK - 16}
              y2={yCizgi}
              stroke="rgba(255,255,255,0.04)"
              strokeDasharray="3 6"
            />
          ))}
          {[160, 320, 480, 640].map((xCizgi) => (
            <line
              key={`dikey-${xCizgi}`}
              x1={xCizgi}
              y1={16}
              x2={xCizgi}
              y2={YUKSEKLIK - 16}
              stroke="rgba(255,255,255,0.04)"
              strokeDasharray="3 6"
            />
          ))}

          <rect x={0} y={0} width={GENISLIK} height={YUKSEKLIK} fill="url(#turkiye-parilti)" />

          {/* Türkiye sınırı */}
          <path
            d={TURKIYE_YOLU}
            fill="#1b1918"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth={1.2}
            strokeLinejoin="round"
          />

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
                    r={14}
                    fill="none"
                    stroke="rgba(236,90,58,0.45)"
                    strokeWidth={1.5}
                    className="canli-nabiz-halka origin-center"
                    style={{ transformOrigin: `${yangin.x}px ${yangin.y}px` }}
                  />
                )}

                <circle
                  cx={yangin.x}
                  cy={yangin.y}
                  r={aktif ? 6.5 : 4.5}
                  fill={aktif ? '#ec5a3a' : '#f28a5e'}
                  fillOpacity={aktif ? 1 : 0.78}
                  stroke={aktif ? '#f0eeec' : '#141312'}
                  strokeWidth={aktif ? 2 : 1.5}
                />
              </g>
            )
          })}

          {/* Seçili noktanın harita üstü etiketi */}
          {(() => {
            const sagda = secili.x < GENISLIK * 0.72
            const etiketX = sagda ? secili.x + 14 : secili.x - 14
            const etiketY = Math.max(26, Math.min(YUKSEKLIK - 18, secili.y + 4))
            return (
              <text
                x={etiketX}
                y={etiketY}
                textAnchor={sagda ? 'start' : 'end'}
                fill="#f0eeec"
                fontSize={12.5}
                fontWeight={600}
                style={{ paintOrder: 'stroke', stroke: '#09090a', strokeWidth: 4, strokeLinejoin: 'round' }}
              >
                {secili.baslik}
              </text>
            )
          })()}
        </svg>

        {/* Hızlı seçim çipleri: mobil ve klavye kullanımını kolaylaştırır */}
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3">
          {YANGINLAR_META.map((y) => {
            const aktif = y.ad === secili.ad
            return (
              <button
                key={y.ad}
                type="button"
                aria-pressed={aktif}
                onClick={() => setSeciliAd(y.ad)}
                className={`rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                  aktif
                    ? 'bg-ates/18 text-ates-acik ring-1 ring-ates/35'
                    : 'bg-white/[0.03] text-soluk hover:bg-white/[0.07] hover:text-metin'
                }`}
              >
                {y.baslik}
              </button>
            )
          })}
        </div>
      </div>

      {/* Sağ: Seçili yangın bilgi kartı */}
      <aside className="flex flex-col justify-between rounded-2xl bg-panel p-5 ring-1 ring-white/[0.07]">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-ates/12 px-2.5 py-0.5 text-[11px] font-medium text-ates-acik ring-1 ring-ates/25">
            <span aria-hidden className="size-1.5 rounded-full bg-ates" />
            {t('giris.yanginlar.etiket')}
          </div>

          <h3 className="mt-3 text-xl font-semibold tracking-tight text-metin">{secili.baslik}</h3>

          <dl className="mt-4 space-y-3 border-t border-white/[0.06] pt-4 text-[13px]">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-soluk">{t('giris.yanginlar.konum')}</dt>
              <dd className="text-right font-medium text-metin">{secili.konum}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-soluk">{t('giris.yanginlar.tarih')}</dt>
              <dd className="text-right font-medium text-metin">{secili.tarih}</dd>
            </div>
          </dl>

          <p className="mt-4 rounded-xl bg-white/[0.03] px-3 py-2.5 text-[12.5px] leading-relaxed text-ikincil ring-1 ring-white/[0.05]">
            {t('giris.yanginlar.dogrulamaNotu')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => gecmisSec(secili.ad)}
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ates px-4 py-2.5 text-[13px] font-semibold text-metin transition-colors hover:bg-ates-acik"
        >
          <span>{t('giris.yanginlar.haritadaAc')}</span>
          <IkonOk className="size-4" />
        </button>
      </aside>
    </div>
  )
}
