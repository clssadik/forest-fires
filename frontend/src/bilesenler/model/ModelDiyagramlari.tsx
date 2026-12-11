import { useId } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * Model sayfasının iki sade SVG diyagramı. Keskin köşeler, ok ucu yok, matematik simgesi yok:
 * saf siyah zemin, beyaz opaklık katmanları ve yalnızca vurgu için ateş rengi (#ec5a3a).
 */

const ATES = '#ec5a3a'
const YAZI = 'Inter, -apple-system, BlinkMacSystemFont, sans-serif'

/** useId çıktısını SVG `url(#…)` içinde güvenle kullanılabilir hâle getirir. */
function svgKimligi(ham: string, ek: string) {
  return `${ham.replace(/[^a-zA-Z0-9_-]/g, '')}-${ek}`
}

/* ------------------------------------------------------------------------------------------ */
/* 1. Yayılımı yönlendiren etkenler                                                             */
/* ------------------------------------------------------------------------------------------ */

const HUCRE = 22
const SUTUN = 22
const SATIR = 14
const GENISLIK = SUTUN * HUCRE
const YUKSEKLIK = SATIR * HUCRE

/** Başlangıç karesi ve engel şeridi (satır indeksleri). */
const BAS_SUTUN = 7
const BAS_SATIR = 7
const ENGEL_UST = 9
const ENGEL_ALT = 11

/**
 * Rüzgâr ve yokuş yüzünden sağa ve hafif yukarı uzayan yanık izi. Her kare için 0..1 arası
 * yoğunluk; engel şeridinin altına geçmez. Sabit, deterministik bir şekil.
 */
const YANIK_KARELERI: readonly (readonly [number, number, number])[] = (() => {
  const aci = -0.3
  const cos = Math.cos(aci)
  const sin = Math.sin(aci)
  const kareler: [number, number, number][] = []
  for (let s = 0; s < ENGEL_UST; s++) {
    for (let k = 0; k < SUTUN; k++) {
      const dx = k - BAS_SUTUN
      const dy = s - BAS_SATIR
      const boyuna = dx * cos + dy * sin
      const enine = -dx * sin + dy * cos
      const yariBoy = boyuna > 0 ? 8.5 : 2.4
      const uzaklik = Math.hypot(boyuna / yariBoy, enine / 3.2)
      if (uzaklik < 1) kareler.push([s, k, Math.pow(1 - uzaklik, 1.1)])
    }
  }
  return kareler
})()

export function YayilimEtkenDiyagrami() {
  const { t } = useTranslation()
  const kimlik = useId()
  const parilti = svgKimligi(kimlik, 'parilti')
  const tarama = svgKimligi(kimlik, 'tarama')
  const isik = svgKimligi(kimlik, 'isik')

  const basX = BAS_SUTUN * HUCRE
  const basY = BAS_SATIR * HUCRE
  const engelY = ENGEL_UST * HUCRE
  const engelH = (ENGEL_ALT - ENGEL_UST) * HUCRE

  const izgara = []
  for (let k = 1; k < SUTUN; k++) {
    izgara.push(<line key={`k${k}`} x1={k * HUCRE + 0.5} y1={0} x2={k * HUCRE + 0.5} y2={YUKSEKLIK} />)
  }
  for (let s = 1; s < SATIR; s++) {
    izgara.push(<line key={`s${s}`} x1={0} y1={s * HUCRE + 0.5} x2={GENISLIK} y2={s * HUCRE + 0.5} />)
  }

  const etiket = {
    fill: '#fff',
    fillOpacity: 0.72,
    fontFamily: YAZI,
    fontSize: 14,
    fontWeight: 500,
  } as const

  return (
    <svg
      viewBox={`0 0 ${GENISLIK} ${YUKSEKLIK}`}
      className="block h-auto w-full"
      role="img"
      aria-label={t('model.etkenler.baslikAcik')}
    >
      <defs>
        <filter id={parilti} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <radialGradient id={isik}>
          <stop offset="0%" stopColor={ATES} stopOpacity={0.45} />
          <stop offset="100%" stopColor={ATES} stopOpacity={0} />
        </radialGradient>
        <pattern id={tarama} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="8" stroke="#fff" strokeOpacity={0.22} strokeWidth={1.5} />
        </pattern>
      </defs>

      {/* 30 m kare ızgara */}
      <g stroke="#fff" strokeOpacity={0.05} shapeRendering="crispEdges">
        {izgara}
      </g>

      {/* Sağ üstte tepe eş yükselti çizgileri */}
      <g fill="none" stroke="#fff" strokeOpacity={0.14}>
        {[0, 1, 2, 3].map((i) => (
          <ellipse key={i} cx={392} cy={88} rx={28 + i * 26} ry={16 + i * 15} />
        ))}
      </g>

      {/* Rüzgâr akım çizgileri */}
      <g stroke="#fff" strokeOpacity={0.35} strokeLinecap="square">
        <line x1={22} y1={44.5} x2={176} y2={44.5} />
        <line x1={44} y1={58.5} x2={220} y2={58.5} />
        <line x1={22} y1={72.5} x2={154} y2={72.5} />
      </g>

      {/* Yanık izi: yumuşak parıltı + kareler */}
      <circle cx={basX + HUCRE / 2} cy={basY + HUCRE / 2} r={110} fill={`url(#${isik})`} />
      <g filter={`url(#${parilti})`}>
        {YANIK_KARELERI.map(([s, k, o]) => (
          <rect key={`p${s}-${k}`} x={k * HUCRE} y={s * HUCRE} width={HUCRE} height={HUCRE} fill={ATES} fillOpacity={o * 0.5} />
        ))}
      </g>
      {/* Su ve kaya engeli */}
      <rect x={0} y={engelY} width={GENISLIK} height={engelH} fill="#fff" fillOpacity={0.025} />
      <rect x={0} y={engelY} width={GENISLIK} height={engelH} fill={`url(#${tarama})`} />
      <g stroke="#fff" strokeOpacity={0.3} shapeRendering="crispEdges">
        <line x1={0} y1={engelY + 0.5} x2={GENISLIK} y2={engelY + 0.5} />
        <line x1={0} y1={engelY + engelH - 0.5} x2={GENISLIK} y2={engelY + engelH - 0.5} />
      </g>

      {YANIK_KARELERI.map(([s, k, o]) => (
        <rect
          key={`k${s}-${k}`}
          x={k * HUCRE + 1}
          y={s * HUCRE + 1}
          width={HUCRE - 2}
          height={HUCRE - 2}
          fill={ATES}
          fillOpacity={0.12 + o * 0.78}
        />
      ))}
      <rect x={basX + 1} y={basY + 1} width={HUCRE - 2} height={HUCRE - 2} fill="#fff" />

      {/* Etiketler */}
      <text x={22} y={30} {...etiket}>
        {t('model.etkenler.diyagram.ruzgar')}
      </text>
      <text x={GENISLIK - 22} y={24} textAnchor="end" {...etiket}>
        {t('model.etkenler.diyagram.yokus')}
      </text>
      <line x1={basX - 54} y1={basY + HUCRE / 2 + 0.5} x2={basX} y2={basY + HUCRE / 2 + 0.5} stroke="#fff" strokeOpacity={0.6} />
      <text x={basX - 60} y={basY + HUCRE / 2 + 4.5} textAnchor="end" {...etiket} fillOpacity={0.9}>
        {t('model.etkenler.diyagram.baslangic')}
      </text>
      <text x={GENISLIK - 22} y={engelY + engelH + 32} textAnchor="end" {...etiket}>
        {t('model.etkenler.diyagram.engel')}
      </text>
    </svg>
  )
}

/* ------------------------------------------------------------------------------------------ */
/* 2. Olasılık bantları                                                                         */
/* ------------------------------------------------------------------------------------------ */

const BANT_ETIKETLERI = [
  { metin: '%10–%40', y: 104, dugumX: 356, renk: '#fff' },
  { metin: '%40–%80', y: 152, dugumX: 300, renk: '#fff' },
  { metin: '%80+', y: 200, dugumX: 230, renk: ATES },
] as const

export function OlasilikBantDiyagrami() {
  const { t } = useTranslation()
  const kimlik = useId()
  const parilti = svgKimligi(kimlik, 'parilti')
  const etiketX = 436

  return (
    <svg viewBox="0 0 540 360" className="block h-auto w-full" role="img" aria-label={t('model.olasilik.baslikSoluk')}>
      <defs>
        <filter id={parilti} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>

      {/* Dış bant: düşük olasılık */}
      <ellipse cx={222} cy={186} rx={192} ry={128} fill="#fff" fillOpacity={0.025} stroke="#fff" strokeOpacity={0.45} strokeDasharray="5 6" />

      {/* Orta bant */}
      <ellipse cx={206} cy={188} rx={136} ry={86} fill={ATES} fillOpacity={0.3} />

      {/* Çekirdek: yüksek olasılık */}
      <ellipse cx={186} cy={190} rx={82} ry={50} fill={ATES} fillOpacity={0.6} filter={`url(#${parilti})`} />
      <ellipse cx={186} cy={190} rx={80} ry={48} fill={ATES} fillOpacity={0.9} />

      {/* Tutuşma noktası */}
      <rect x={128} y={186} width={8} height={8} fill="#fff" />

      {/* Açıklama çizgileri */}
      {BANT_ETIKETLERI.map(({ metin, y, dugumX, renk }) => (
        <g key={metin}>
          <line x1={dugumX} y1={y + 0.5} x2={etiketX - 10} y2={y + 0.5} stroke="#fff" strokeOpacity={0.5} />
          <rect x={dugumX - 2.5} y={y - 2} width={5} height={5} fill="#fff" />
          <text
            x={etiketX}
            y={y + 5}
            fill={renk}
            fontFamily={YAZI}
            fontSize={15}
            fontWeight={600}
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {metin}
          </text>
        </g>
      ))}
    </svg>
  )
}
