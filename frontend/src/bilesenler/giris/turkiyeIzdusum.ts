/** Giriş sayfası Türkiye haritasının izdüşümü: nokta tuvali ve SVG katmanı aynı görünüm kutusunu paylaşır. */

import { YANGINLAR_META } from '../../veri/yanginlarMeta'
import { TURKIYE_HALKALARI } from '../canli/turkiyeSiniri'

export const HARITA_GENISLIK = 800
export const HARITA_YUKSEKLIK = 370
const YATAY_BOSLUK = 28
const DIKEY_BOSLUK = 22

const BOYLAM_MIN = 25.3
const BOYLAM_MAX = 45.0
const ENLEM_MIN = 35.5
const ENLEM_MAX = 42.4

// Türkiye orta enlemi (~39°) için en-boy oranı korunur
const ENLEM_ORAN = Math.cos((39 * Math.PI) / 180)
const OLCEK = Math.min(
  (HARITA_GENISLIK - 2 * YATAY_BOSLUK) / ((BOYLAM_MAX - BOYLAM_MIN) * ENLEM_ORAN),
  (HARITA_YUKSEKLIK - 2 * DIKEY_BOSLUK) / (ENLEM_MAX - ENLEM_MIN),
)
const X_BAS = (HARITA_GENISLIK - (BOYLAM_MAX - BOYLAM_MIN) * ENLEM_ORAN * OLCEK) / 2
const Y_BAS = (HARITA_YUKSEKLIK - (ENLEM_MAX - ENLEM_MIN) * OLCEK) / 2

export function noktaYansit(enlem: number, boylam: number): [number, number] {
  return [X_BAS + (boylam - BOYLAM_MIN) * ENLEM_ORAN * OLCEK, Y_BAS + (ENLEM_MAX - enlem) * OLCEK]
}

export const TURKIYE_YOLU = TURKIYE_HALKALARI.map((halka) =>
  halka.length === 0
    ? ''
    : halka
        .map(([enlem, boylam], i) => {
          const [x, y] = noktaYansit(enlem, boylam)
          return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
        })
        .join(' ') + ' Z',
).join(' ')

export const YANGIN_NOKTALARI = YANGINLAR_META.map((y) => {
  const [x, yKonum] = noktaYansit(y.enlem, y.boylam)
  return { ...y, x, y: yKonum }
})
