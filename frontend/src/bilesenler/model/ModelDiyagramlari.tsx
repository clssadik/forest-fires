import { useId } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * Model sayfasının dört satır içi SVG diyagramı. Keskin köşeler (rx 0), ok ucu yok: yön ince
 * çizgiler, 4×4 kare düğümler ve ölçü işaretleriyle anlatılır. Renkler: saf siyah zemin, beyaz
 * opaklık katmanları ve yalnızca vurgu için ateş (#ec5a3a).
 */

const ATES = '#ec5a3a'
const YAZI = 'Inter, -apple-system, BlinkMacSystemFont, sans-serif'
const BASLIK_YAZI = "'Chakra Petch', Inter, sans-serif"

/** useId çıktısını SVG `url(#…)` içinde güvenle kullanılabilir hâle getirir. */
function svgKimligi(ham: string, ek: string) {
  return `${ham.replace(/[^a-zA-Z0-9_-]/g, '')}-${ek}`
}

/** Tüm tuvali kaplayan ince arka plan ızgarası. */
function InceIzgara({ genislik, yukseklik, adim }: { genislik: number; yukseklik: number; adim: number }) {
  const cizgiler = []
  for (let x = adim; x < genislik; x += adim) {
    cizgiler.push(<line key={`x${x}`} x1={x} y1={0} x2={x} y2={yukseklik} />)
  }
  for (let y = adim; y < yukseklik; y += adim) {
    cizgiler.push(<line key={`y${y}`} x1={0} y1={y} x2={genislik} y2={y} />)
  }
  return (
    <g stroke="#ffffff" strokeOpacity={0.035} strokeWidth={1} shapeRendering="crispEdges">
      {cizgiler}
    </g>
  )
}

/* ------------------------------------------------------------------------------------------ */
/* 1. Veri füzyonu                                                                              */
/* ------------------------------------------------------------------------------------------ */

const FUZYON_KAYNAKLARI = ['firms', 'dem', 'worldcover', 'hava'] as const

/** Hücre tensöründe kor gibi parlayan hücreler: [satır, sütun, opaklık]. */
const KOR_HUCRELERI: readonly (readonly [number, number, number])[] = [
  [2, 2, 0.9],
  [2, 3, 0.6],
  [1, 2, 0.42],
  [1, 3, 0.3],
  [3, 3, 0.32],
  [2, 4, 0.24],
  [3, 2, 0.16],
]

export function VeriFuzyonDiyagrami() {
  const { t } = useTranslation()
  const kimlik = useId()
  const parilti = svgKimligi(kimlik, 'parilti')

  const kartY = [20, 98, 176, 254]
  const kartG = 232
  const kartH = 56
  const veriYolu = 292
  const kavsakY = 165

  const hucre = 36
  const izX = 392
  const izY = kavsakY - (5 * hucre) / 2

  return (
    <svg viewBox="0 0 660 330" className="block h-auto w-full" role="img" aria-label={t('model.fuzyon.baslikAcik')}>
      <defs>
        <filter id={parilti} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      <InceIzgara genislik={660} yukseklik={330} adim={22} />

      {/* Sol: dört kaynak kartı */}
      {FUZYON_KAYNAKLARI.map((anahtar, i) => {
        const y = kartY[i]
        const vurgu = anahtar === 'firms'
        return (
          <g key={anahtar}>
            <rect x={0.5} y={y + 0.5} width={kartG} height={kartH} rx={0} fill="#000" stroke="#fff" strokeOpacity={0.16} />
            <rect x={0.5} y={y + 0.5} width={3} height={kartH} rx={0} fill={vurgu ? ATES : '#fff'} fillOpacity={vurgu ? 1 : 0.32} />
            <text x={18} y={y + 24} fill="#fff" fontFamily={YAZI} fontSize={13} fontWeight={600}>
              {t(`model.fuzyon.katmanlar.${anahtar}.ad`)}
            </text>
            <text x={18} y={y + 42} fill="#fff" fillOpacity={0.5} fontFamily={YAZI} fontSize={10.5} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {t(`model.fuzyon.katmanlar.${anahtar}.cozunurluk`)}
            </text>
            {/* Kanal: kart kenarından ortak veri yoluna */}
            <line x1={kartG + 0.5} y1={y + 28.5} x2={veriYolu} y2={y + 28.5} stroke="#fff" strokeOpacity={vurgu ? 0.55 : 0.28} />
            <rect x={kartG - 1.5} y={y + 26.5} width={4} height={4} rx={0} fill={vurgu ? ATES : '#fff'} />
          </g>
        )
      })}

      {/* Ortak veri yolu ve kavşak */}
      <line x1={veriYolu + 0.5} y1={kartY[0] + 28.5} x2={veriYolu + 0.5} y2={kartY[3] + 28.5} stroke="#fff" strokeOpacity={0.28} />
      <line x1={veriYolu + 0.5} y1={kavsakY + 0.5} x2={izX} y2={kavsakY + 0.5} stroke="#fff" strokeOpacity={0.55} />
      <rect x={veriYolu - 3.5} y={kavsakY - 3.5} width={8} height={8} rx={0} fill="#fff" />
      {/* Yeniden örnekleme işaretleri */}
      {[322, 342, 362].map((x) => (
        <line key={x} x1={x + 0.5} y1={kavsakY - 4} x2={x + 0.5} y2={kavsakY + 5} stroke="#fff" strokeOpacity={0.4} />
      ))}

      {/* Sağ: 6 × 5 hücre tensörü */}
      <g>
        {KOR_HUCRELERI.map(([s, k, o]) => (
          <rect
            key={`p${s}${k}`}
            x={izX + k * hucre}
            y={izY + s * hucre}
            width={hucre}
            height={hucre}
            rx={0}
            fill={ATES}
            fillOpacity={o * 0.8}
            filter={`url(#${parilti})`}
          />
        ))}
        {KOR_HUCRELERI.map(([s, k, o]) => (
          <rect key={`k${s}${k}`} x={izX + k * hucre} y={izY + s * hucre} width={hucre} height={hucre} rx={0} fill={ATES} fillOpacity={o} />
        ))}
        <g stroke="#fff" strokeOpacity={0.2} shapeRendering="crispEdges">
          {Array.from({ length: 7 }, (_, k) => (
            <line key={`v${k}`} x1={izX + k * hucre + 0.5} y1={izY} x2={izX + k * hucre + 0.5} y2={izY + 5 * hucre} />
          ))}
          {Array.from({ length: 6 }, (_, s) => (
            <line key={`h${s}`} x1={izX} y1={izY + s * hucre + 0.5} x2={izX + 6 * hucre} y2={izY + s * hucre + 0.5} />
          ))}
        </g>
        <rect x={izX + 0.5} y={izY + 0.5} width={6 * hucre} height={5 * hucre} rx={0} fill="none" stroke="#fff" strokeOpacity={0.5} />
      </g>

      {/* Ölçü çizgileri: üstte ve sağda 30 m */}
      <g stroke="#fff" strokeOpacity={0.6} shapeRendering="crispEdges">
        <line x1={izX} y1={izY - 12.5} x2={izX + hucre} y2={izY - 12.5} />
        <line x1={izX + 0.5} y1={izY - 17} x2={izX + 0.5} y2={izY - 8} />
        <line x1={izX + hucre + 0.5} y1={izY - 17} x2={izX + hucre + 0.5} y2={izY - 8} />
        <line x1={izX + 6 * hucre + 12.5} y1={izY} x2={izX + 6 * hucre + 12.5} y2={izY + hucre} />
        <line x1={izX + 6 * hucre + 8} y1={izY + 0.5} x2={izX + 6 * hucre + 17} y2={izY + 0.5} />
        <line x1={izX + 6 * hucre + 8} y1={izY + hucre + 0.5} x2={izX + 6 * hucre + 17} y2={izY + hucre + 0.5} />
      </g>
      <text x={izX + hucre / 2} y={izY - 22} textAnchor="middle" fill="#fff" fillOpacity={0.7} fontFamily={YAZI} fontSize={10.5}>
        30 m
      </text>
      <text x={izX + 6 * hucre + 22} y={izY + hucre / 2 + 4} fill="#fff" fillOpacity={0.7} fontFamily={YAZI} fontSize={10.5}>
        30 m
      </text>

      {/* Alt yazı */}
      <text
        x={izX + 3 * hucre}
        y={izY + 5 * hucre + 28}
        textAnchor="middle"
        fill="#fff"
        fillOpacity={0.9}
        fontFamily={BASLIK_YAZI}
        fontSize={11.5}
        fontWeight={600}
        letterSpacing={1.4}
      >
        {t('model.fuzyon.diyagram.ciktiBaslik')}
      </text>
      <text x={izX + 3 * hucre} y={izY + 5 * hucre + 46} textAnchor="middle" fill="#fff" fillOpacity={0.5} fontFamily={YAZI} fontSize={10.5}>
        {t('model.fuzyon.diyagram.ciktiAlt')}
      </text>
    </svg>
  )
}

/* ------------------------------------------------------------------------------------------ */
/* 2. Yayılım fiziği                                                                            */
/* ------------------------------------------------------------------------------------------ */

/**
 * Moore komşuluğu: [satır farkı, sütun farkı, göreli hız]. Rüzgâr batıdan doğuya, yokuş kuzeye.
 * `null` hız yanmaz engeli (su) gösterir.
 */
const KOMSULAR: readonly (readonly [number, number, number | null])[] = [
  [-1, -1, 0.14],
  [-1, 0, 0.34],
  [-1, 1, 0.58],
  [0, -1, 0.08],
  [0, 1, 0.72],
  [1, -1, null],
  [1, 0, null],
  [1, 1, 0.4],
]

export type FizikLejantTuru = 'merkez' | 'ruzgar' | 'yokus' | 'engel' | 'sicrama'

export function YayilimFizigiDiyagrami() {
  const { t } = useTranslation()
  const kimlik = useId()
  const tarama = svgKimligi(kimlik, 'tarama')

  const d = 72
  const mx = 260
  const my = 214
  const x0 = mx - d / 2
  const y0 = my - d / 2

  return (
    <svg viewBox="0 0 640 372" className="block h-auto w-full" role="img" aria-label={t('model.fizik.baslikAcik')}>
      <defs>
        <pattern id={tarama} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={7} stroke="#fff" strokeOpacity={0.4} strokeWidth={1.2} />
        </pattern>
      </defs>

      <InceIzgara genislik={640} yukseklik={372} adim={24} />

      {/* Yükselti eşyükselti eğrileri: kuzeye doğru yokuş */}
      <g fill="none" stroke="#fff" strokeOpacity={0.32} strokeDasharray="5 5">
        <path d="M 150 82 C 220 70, 300 92, 420 76" />
        <path d="M 150 60 C 220 48, 300 70, 420 54" />
        <path d="M 150 38 C 220 26, 300 48, 420 32" />
      </g>
      <line x1={438.5} y1={30} x2={438.5} y2={82} stroke="#fff" strokeOpacity={0.45} />
      <rect x={436.5} y={28} width={4} height={4} rx={0} fill="#fff" />
      <text x={448} y={60} fill="#fff" fillOpacity={0.75} fontFamily={YAZI} fontSize={12} fontStyle="italic">
        θs
      </text>

      {/* Rüzgâr: paralel çizgiler, uçta kare düğüm */}
      <text x={24} y={170} fill="#fff" fillOpacity={0.75} fontFamily={YAZI} fontSize={12} fontStyle="italic">
        V
      </text>
      {[184, 200, 216, 232, 248].map((y, i) => (
        <g key={y}>
          <line x1={24 + (i % 2) * 14} y1={y + 0.5} x2={128} y2={y + 0.5} stroke="#fff" strokeOpacity={0.5} />
          <rect x={126} y={y - 1.5} width={4} height={4} rx={0} fill="#fff" />
        </g>
      ))}

      {/* Komşu hücreler */}
      {KOMSULAR.map(([ds, dk, hiz]) => {
        const x = x0 + dk * d
        const y = y0 + ds * d
        return hiz === null ? (
          <g key={`${ds}${dk}`}>
            <rect x={x} y={y} width={d} height={d} rx={0} fill="#000" />
            <rect x={x} y={y} width={d} height={d} rx={0} fill={`url(#${tarama})`} />
          </g>
        ) : (
          <rect key={`${ds}${dk}`} x={x} y={y} width={d} height={d} rx={0} fill={ATES} fillOpacity={hiz} />
        )
      })}
      {/* Engel şeridi komşuluk dışına da uzanır */}
      <rect x={x0 - 2 * d} y={y0 + d} width={d} height={d} rx={0} fill={`url(#${tarama})`} opacity={0.55} />
      {/* Merkez hücre */}
      <rect x={x0} y={y0} width={d} height={d} rx={0} fill={ATES} />
      <text x={mx - 14} y={my + 22} textAnchor="middle" fill="#fff" fontFamily={YAZI} fontSize={15} fontWeight={600}>
        t₀
      </text>

      {/* Komşuluk ızgarası */}
      <g stroke="#fff" strokeOpacity={0.45} shapeRendering="crispEdges">
        {[0, 1, 2, 3].map((k) => (
          <line key={`v${k}`} x1={x0 - d + k * d + 0.5} y1={y0 - d} x2={x0 - d + k * d + 0.5} y2={y0 + 2 * d} />
        ))}
        {[0, 1, 2, 3].map((s) => (
          <line key={`h${s}`} x1={x0 - d} y1={y0 - d + s * d + 0.5} x2={x0 + 2 * d} y2={y0 - d + s * d + 0.5} />
        ))}
      </g>

      {/* Rüzgârla uzayan yayılım elipsi */}
      <ellipse cx={300} cy={my} rx={165} ry={92} fill="none" stroke={ATES} strokeOpacity={0.85} strokeWidth={1.2} strokeDasharray="6 5" />

      {/* Köşegen uzaklık √2 d */}
      <line x1={mx} y1={my} x2={mx + d} y2={my - d} stroke="#fff" strokeOpacity={0.85} strokeDasharray="3 3" />
      <rect x={mx + d - 2} y={my - d - 2} width={4} height={4} rx={0} fill="#fff" />
      <text x={mx + 50} y={my - 40} fill="#fff" fontFamily={YAZI} fontSize={11.5} fontWeight={500}>
        √2 d
      </text>

      {/* Dik uzaklık d (alt ölçü) */}
      <g stroke="#fff" strokeOpacity={0.6} shapeRendering="crispEdges">
        <line x1={x0} y1={y0 + 2 * d + 14.5} x2={x0 + d} y2={y0 + 2 * d + 14.5} />
        <line x1={x0 + 0.5} y1={y0 + 2 * d + 10} x2={x0 + 0.5} y2={y0 + 2 * d + 19} />
        <line x1={x0 + d + 0.5} y1={y0 + 2 * d + 10} x2={x0 + d + 0.5} y2={y0 + 2 * d + 19} />
      </g>
      <text x={mx} y={y0 + 2 * d + 34} textAnchor="middle" fill="#fff" fillOpacity={0.75} fontFamily={YAZI} fontSize={11.5} fontStyle="italic">
        d
      </text>

      {/* Kıvılcım sıçraması: noktalı yay ve rüzgâr altındaki yeni tutuşma */}
      <path d="M 350 200 Q 480 60 600 190" fill="none" stroke={ATES} strokeWidth={1.4} strokeDasharray="1.5 4.5" strokeLinecap="square" />
      <rect x={348} y={198} width={4} height={4} rx={0} fill={ATES} />
      <rect x={588} y={178} width={24} height={24} rx={0} fill={ATES} fillOpacity={0.75} stroke={ATES} />
      <text x={478} y={114} textAnchor="middle" fill="#fff" fillOpacity={0.8} fontFamily={YAZI} fontSize={11}>
        ≤ 1 km
      </text>
    </svg>
  )
}

/** Yayılım fiziği diyagramının HTML lejantındaki küçük simgeler. */
export function FizikLejantSimgesi({ tur }: { tur: FizikLejantTuru }) {
  const kimlik = useId()
  const tarama = svgKimligi(kimlik, 'lejant')
  return (
    <svg viewBox="0 0 22 12" className="h-3 w-[22px] shrink-0" aria-hidden>
      {tur === 'merkez' && <rect x={5} y={0} width={12} height={12} rx={0} fill={ATES} />}
      {tur === 'ruzgar' && (
        <>
          <line x1={0} y1={6.5} x2={18} y2={6.5} stroke="#fff" strokeOpacity={0.6} />
          <rect x={17} y={4.5} width={4} height={4} rx={0} fill="#fff" />
        </>
      )}
      {tur === 'yokus' && <line x1={0} y1={6.5} x2={22} y2={6.5} stroke="#fff" strokeOpacity={0.6} strokeDasharray="4 3" />}
      {tur === 'engel' && (
        <>
          <defs>
            <pattern id={tarama} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1={0} y1={0} x2={0} y2={4} stroke="#fff" strokeOpacity={0.55} />
            </pattern>
          </defs>
          <rect x={5.5} y={0.5} width={11} height={11} rx={0} fill={`url(#${tarama})`} stroke="#fff" strokeOpacity={0.35} />
        </>
      )}
      {tur === 'sicrama' && (
        <line x1={0} y1={6.5} x2={22} y2={6.5} stroke={ATES} strokeWidth={1.4} strokeDasharray="1.5 3.5" />
      )}
    </svg>
  )
}

/* ------------------------------------------------------------------------------------------ */
/* 3. Olasılıksal topluluk                                                                       */
/* ------------------------------------------------------------------------------------------ */

/** Belirlenimci küçük rastgele üreteç (mulberry32); her çizimde aynı yelpaze. */
function rastgeleUretec(tohum: number) {
  let a = tohum >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let z = a
    z = Math.imul(z ^ (z >>> 15), z | 1)
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296
  }
}

/** Kutupsal yarıçap işlevinden Catmull-Rom ile yumuşak kapalı yol üretir. */
function kapaliEgri(cx: number, cy: number, yaricap: (aci: number) => [number, number], adim = 36) {
  const noktalar: [number, number][] = []
  for (let i = 0; i < adim; i++) {
    const aci = (i / adim) * Math.PI * 2
    const [rx, ry] = yaricap(aci)
    noktalar.push([cx + Math.cos(aci) * rx, cy + Math.sin(aci) * ry])
  }
  const n = noktalar.length
  let yol = `M ${noktalar[0][0].toFixed(1)} ${noktalar[0][1].toFixed(1)}`
  for (let i = 0; i < n; i++) {
    const p0 = noktalar[(i - 1 + n) % n]
    const p1 = noktalar[i]
    const p2 = noktalar[(i + 1) % n]
    const p3 = noktalar[(i + 2) % n]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    yol += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
  }
  return `${yol} Z`
}

/** Rüzgâr altına (doğuya) uzayan, hafif dalgalı olasılık eşçizgisi yarıçapı. */
function esCizgiYaricapi(taban: number, oran: number, uzama: number, dalga: number, faz: number) {
  return (aci: number): [number, number] => {
    const ileri = 1 + uzama * Math.cos(aci)
    const dalgalanma = 1 + dalga * Math.sin(3 * aci + faz) + dalga * 0.6 * Math.cos(5 * aci + faz * 1.7)
    const r = taban * ileri * dalgalanma
    return [r, r * oran]
  }
}

const TOPLULUK_YOLLARI = (() => {
  const rastgele = rastgeleUretec(20)
  const yollar: string[] = []
  const bx = 46
  const by = 176
  for (let i = 0; i < 20; i++) {
    const sapma = (rastgele() + rastgele() + rastgele() - 1.5) / 1.5
    const ex = 290 + rastgele() * 22
    const ey = by + sapma * 112
    const c1x = 110 + rastgele() * 30
    const c1y = by + (rastgele() - 0.5) * 34
    const c2x = 200 + rastgele() * 30
    const c2y = by + sapma * 70 + (rastgele() - 0.5) * 36
    yollar.push(`M ${bx} ${by} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`)
  }
  return yollar
})()

const TOP_MERKEZ_X = 478
const TOP_MERKEZ_Y = 176
const DIS_EGRI = kapaliEgri(TOP_MERKEZ_X + 26, TOP_MERKEZ_Y, esCizgiYaricapi(122, 0.72, 0.22, 0.045, 0.4))
const ORTA_EGRI = kapaliEgri(TOP_MERKEZ_X + 12, TOP_MERKEZ_Y, esCizgiYaricapi(86, 0.7, 0.24, 0.05, 1.3))
const CEKIRDEK_EGRI = kapaliEgri(TOP_MERKEZ_X, TOP_MERKEZ_Y, esCizgiYaricapi(46, 0.62, 0.28, 0.06, 2.1))

/** İHA keşif hattı: orta bandın içinde, cephe boyunca dönüm noktaları. */
const IHA_NOKTALARI: readonly (readonly [number, number])[] = (() => {
  const orta = esCizgiYaricapi(86, 0.7, 0.24, 0.05, 1.3)
  const cekirdek = esCizgiYaricapi(46, 0.62, 0.28, 0.06, 2.1)
  const noktalar: [number, number][] = []
  for (let i = 0; i <= 6; i++) {
    const aci = (-120 + i * 40) * (Math.PI / 180)
    const [ox, oy] = orta(aci)
    const [kx, ky] = cekirdek(aci)
    const k = 0.42
    const cx = TOP_MERKEZ_X + 12 * (1 - k)
    noktalar.push([cx + Math.cos(aci) * (ox * (1 - k) + kx * k), TOP_MERKEZ_Y + Math.sin(aci) * (oy * (1 - k) + ky * k)])
  }
  return noktalar
})()

export type ToplulukLejantTuru = 'cekirdek' | 'orta' | 'dis' | 'iha'

export function ToplulukOlasilikDiyagrami() {
  const { t } = useTranslation()
  const iha = IHA_NOKTALARI.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

  return (
    <svg viewBox="0 0 680 340" className="block h-auto w-full" role="img" aria-label={t('model.topluluk.baslikAcik')}>
      <InceIzgara genislik={680} yukseklik={340} adim={20} />

      {/* Sol: 20 stokastik yörünge */}
      <text x={24} y={34} fill="#fff" fillOpacity={0.6} fontFamily={YAZI} fontSize={11}>
        {t('model.topluluk.diyagram.solEtiket')}
      </text>
      <g fill="none" strokeWidth={1}>
        {TOPLULUK_YOLLARI.map((yol, i) => (
          <path key={i} d={yol} stroke={i === 7 ? ATES : '#fff'} strokeOpacity={i === 7 ? 0.95 : 0.26} />
        ))}
      </g>
      {/* Yörünge uçlarında küçük işaretler */}
      <line x1={322.5} y1={60} x2={322.5} y2={292} stroke="#fff" strokeOpacity={0.12} />
      {[60, 118, 176, 234, 292].map((y) => (
        <line key={y} x1={318} y1={y + 0.5} x2={327} y2={y + 0.5} stroke="#fff" strokeOpacity={0.35} />
      ))}
      <rect x={42} y={172} width={8} height={8} rx={0} fill={ATES} />

      {/* Bölücü */}
      <line x1={340.5} y1={20} x2={340.5} y2={320} stroke="#fff" strokeOpacity={0.14} />

      {/* Sağ: olasılık eşçizgileri */}
      <path d={DIS_EGRI} fill="#fff" fillOpacity={0.025} stroke="#fff" strokeOpacity={0.55} strokeDasharray="5 4" />
      <path d={ORTA_EGRI} fill={ATES} fillOpacity={0.22} stroke={ATES} strokeOpacity={0.5} />
      <path d={CEKIRDEK_EGRI} fill={ATES} fillOpacity={0.88} />

      {/* İHA keşif hattı */}
      <polyline points={iha} fill="none" stroke="#fff" strokeOpacity={0.9} strokeDasharray="4 3" />
      {IHA_NOKTALARI.map(([x, y], i) => (
        <rect key={i} x={x - 2.5} y={y - 2.5} width={5} height={5} rx={0} fill="#000" stroke="#fff" strokeWidth={1.2} />
      ))}

      <rect x={TOP_MERKEZ_X - 26} y={TOP_MERKEZ_Y - 4} width={8} height={8} rx={0} fill="#fff" />
    </svg>
  )
}

/** Topluluk diyagramı lejantındaki kare örnekler. */
export function ToplulukLejantSimgesi({ tur }: { tur: ToplulukLejantTuru }) {
  return (
    <svg viewBox="0 0 22 12" className="h-3 w-[22px] shrink-0" aria-hidden>
      {tur === 'cekirdek' && <rect x={5} y={0} width={12} height={12} rx={0} fill={ATES} fillOpacity={0.88} />}
      {tur === 'orta' && <rect x={5.5} y={0.5} width={11} height={11} rx={0} fill={ATES} fillOpacity={0.22} stroke={ATES} strokeOpacity={0.6} />}
      {tur === 'dis' && <rect x={5.5} y={0.5} width={11} height={11} rx={0} fill="none" stroke="#fff" strokeOpacity={0.6} strokeDasharray="3 2" />}
      {tur === 'iha' && (
        <>
          <line x1={0} y1={6.5} x2={22} y2={6.5} stroke="#fff" strokeOpacity={0.85} strokeDasharray="4 3" />
          <rect x={8.5} y={4} width={5} height={5} rx={0} fill="#000" stroke="#fff" strokeWidth={1.2} />
        </>
      )}
    </svg>
  )
}

/* ------------------------------------------------------------------------------------------ */
/* 4. Doğrulama örtüşmesi                                                                        */
/* ------------------------------------------------------------------------------------------ */

const PIK = 12
const SUTUN = 30
const SATIR = 18
const IZ_X = 20
const IZ_Y = 20

/** Hücre merkezinin hafif dalgalı bir elipsin içinde olup olmadığı. */
function elipsIcinde(s: number, k: number, ms: number, mk: number, rs: number, rk: number, faz: number) {
  const ds = (s + 0.5 - ms) / rs
  const dk = (k + 0.5 - mk) / rk
  const aci = Math.atan2(ds, dk)
  const sinir = 1 + 0.08 * Math.sin(3 * aci + faz) + 0.05 * Math.cos(5 * aci - faz)
  return Math.hypot(ds, dk) <= sinir
}

const GERCEK = Array.from({ length: SATIR }, (_, s) => Array.from({ length: SUTUN }, (_, k) => elipsIcinde(s, k, 9.6, 11.5, 6.6, 8.8, 0.6)))
const MODEL = Array.from({ length: SATIR }, (_, s) => Array.from({ length: SUTUN }, (_, k) => elipsIcinde(s, k, 8.6, 18.2, 6.2, 9.3, 2.2)))

type HucreSinifi = 'dogru' | 'fazla' | 'kacirilan' | null

function hucreSinifi(s: number, k: number): HucreSinifi {
  const g = GERCEK[s][k]
  const m = MODEL[s][k]
  if (g && m) return 'dogru'
  if (m) return 'fazla'
  if (g) return 'kacirilan'
  return null
}

/** Bir hücre kümesinin dış sınırını piksel kenarlarından çizen yol. */
function sinirYolu(kume: boolean[][]) {
  const parca: string[] = []
  const ic = (s: number, k: number) => s >= 0 && s < SATIR && k >= 0 && k < SUTUN && kume[s][k]
  for (let s = 0; s < SATIR; s++) {
    for (let k = 0; k < SUTUN; k++) {
      if (!kume[s][k]) continue
      const x = IZ_X + k * PIK
      const y = IZ_Y + s * PIK
      if (!ic(s - 1, k)) parca.push(`M ${x} ${y} H ${x + PIK}`)
      if (!ic(s + 1, k)) parca.push(`M ${x} ${y + PIK} H ${x + PIK}`)
      if (!ic(s, k - 1)) parca.push(`M ${x} ${y} V ${y + PIK}`)
      if (!ic(s, k + 1)) parca.push(`M ${x + PIK} ${y} V ${y + PIK}`)
    }
  }
  return parca.join(' ')
}

/** Verilen sütunda o sınıfa ait en alttaki hücrenin satırı (etiket çizgisinin başladığı yer). */
function enAltSatir(k: number, sinif: HucreSinifi) {
  for (let s = SATIR - 1; s >= 0; s--) {
    if (hucreSinifi(s, k) === sinif) return s
  }
  return null
}

const GERCEK_SINIR = sinirYolu(GERCEK)
const MODEL_SINIR = sinirYolu(MODEL)

const HUCRE_DOLGUSU: Record<Exclude<HucreSinifi, null>, { renk: string; opaklik: number }> = {
  dogru: { renk: ATES, opaklik: 0.78 },
  fazla: { renk: ATES, opaklik: 0.2 },
  kacirilan: { renk: '#ffffff', opaklik: 0.2 },
}

export function DogrulamaOrtusmeDiyagrami() {
  const { t } = useTranslation()
  const altY = IZ_Y + SATIR * PIK

  const etiketler = [
    { sinif: 'kacirilan' as const, sutun: 5, metin: t('model.dogrulama.diyagram.kacirilan') },
    { sinif: 'dogru' as const, sutun: 15, metin: t('model.dogrulama.diyagram.dogru') },
    { sinif: 'fazla' as const, sutun: 24, metin: t('model.dogrulama.diyagram.fazla') },
  ]

  return (
    <svg viewBox="0 0 400 326" className="block h-auto w-full" role="img" aria-label={t('model.dogrulama.diyagram.formul')}>
      {/* Hücre dolguları */}
      {GERCEK.map((satir, s) =>
        satir.map((_, k) => {
          const sinif = hucreSinifi(s, k)
          if (!sinif) return null
          const dolgu = HUCRE_DOLGUSU[sinif]
          return (
            <rect key={`${s}-${k}`} x={IZ_X + k * PIK} y={IZ_Y + s * PIK} width={PIK} height={PIK} rx={0} fill={dolgu.renk} fillOpacity={dolgu.opaklik} />
          )
        }),
      )}

      {/* Piksel ızgarası */}
      <g stroke="#fff" strokeOpacity={0.07} shapeRendering="crispEdges">
        {Array.from({ length: SUTUN + 1 }, (_, k) => (
          <line key={`v${k}`} x1={IZ_X + k * PIK + 0.5} y1={IZ_Y} x2={IZ_X + k * PIK + 0.5} y2={altY} />
        ))}
        {Array.from({ length: SATIR + 1 }, (_, s) => (
          <line key={`h${s}`} x1={IZ_X} y1={IZ_Y + s * PIK + 0.5} x2={IZ_X + SUTUN * PIK} y2={IZ_Y + s * PIK + 0.5} />
        ))}
      </g>

      {/* Sınırlar: gerçek yanık beyaz, model ateş */}
      <path d={GERCEK_SINIR} fill="none" stroke="#fff" strokeWidth={1.5} strokeLinecap="square" />
      <path d={MODEL_SINIR} fill="none" stroke={ATES} strokeWidth={1.5} strokeLinecap="square" />

      {/* Dik etiket çizgileri ve etiketler */}
      {etiketler.map(({ sinif, sutun, metin }) => {
        const s = enAltSatir(sutun, sinif)
        if (s === null) return null
        const x = IZ_X + sutun * PIK + PIK / 2
        const y = IZ_Y + s * PIK + PIK / 2
        return (
          <g key={sinif}>
            <line x1={x + 0.5} y1={y} x2={x + 0.5} y2={altY + 14} stroke="#fff" strokeOpacity={0.6} />
            <rect x={x - 1.5} y={y - 2} width={4} height={4} rx={0} fill="#fff" />
            <line x1={x - 3.5} y1={altY + 14.5} x2={x + 4.5} y2={altY + 14.5} stroke="#fff" strokeOpacity={0.6} />
            <text x={x} y={altY + 31} textAnchor="middle" fill="#fff" fillOpacity={0.85} fontFamily={YAZI} fontSize={11}>
              {metin}
            </text>
          </g>
        )
      })}

      {/* Formül şeridi */}
      <rect x={0.5} y={altY + 50.5} width={399} height={34} rx={0} fill="#000" stroke="#fff" strokeOpacity={0.16} />
      <text
        x={200}
        y={altY + 72}
        textAnchor="middle"
        fill="#fff"
        fontFamily={BASLIK_YAZI}
        fontSize={12.5}
        fontWeight={500}
        letterSpacing={0.3}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {t('model.dogrulama.diyagram.formul')}
      </text>
    </svg>
  )
}

/** Doğrulama diyagramının sınır çizgisi örnekleri. */
export function OrtusmeLejantSimgesi({ tur }: { tur: 'gercek' | 'model' }) {
  return (
    <svg viewBox="0 0 22 12" className="h-3 w-[22px] shrink-0" aria-hidden>
      <rect x={5.5} y={0.75} width={11} height={10.5} rx={0} fill="none" stroke={tur === 'model' ? ATES : '#fff'} strokeWidth={1.5} />
    </svg>
  )
}
