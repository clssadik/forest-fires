import { BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, Vector3 } from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rastgeleUreteci } from '../model/gurultu'

/**
 * Prosedürel ağaç modelleri (birim: km; örnek ölçeği ~1): iğne yapraklı koni ve maki çalısı,
 * gerçek boyuta yakın. Her köşe `aTac` (yaprak 1, gövde 0) taşır; yanma gölgelendiricisi bunu kullanır. Yüzler köşelidir (düz gölgeleme): ışık alan yüz
 * açık, gölgedeki koyu; düşük poligonlu, okunaklı bir taç.
 */

/** `cam`: iğne yapraklı koni (orman), `maki`: yuvarlak çalı. */
export type AgacTuru = 'cam' | 'maki'

const GOVDE = new Color('#4a3424')
/** Taç renkleri: alt (gölgede kalan iç) ve üst (güneş alan uç). */
const KONI = ['#122210', '#2f4d24']
const CALI = ['#283a17', '#5a7832']

interface Parca {
  g: BufferGeometry
  tac: boolean
}

/** Köşelere renk (alttan üste koyu → açık; gölgede kalan alt yapraklar) ve aTac yazar. */
function boya(g: BufferGeometry, alt: Color, ust: Color, y0: number, y1: number, tac: boolean, r: () => number) {
  const p = g.attributes.position
  const renk = new Float32Array(p.count * 3)
  const tacDizi = new Float32Array(p.count).fill(tac ? 1 : 0)
  const c = new Color()
  // Köşesiz (indekssiz) geometride her üçlü bir yüzdür: ton yüz başına bir kez değişir
  let ton = 1
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(Math.max((p.getY(i) - y0) / (y1 - y0), 0), 1)
    c.copy(alt).lerp(ust, t * t * 0.6 + t * 0.4)
    if (tac && i % 3 === 0) ton = 0.86 + r() * 0.28
    if (tac) c.multiplyScalar(ton)
    c.toArray(renk, i * 3)
  }
  g.setAttribute('color', new BufferAttribute(renk, 3))
  g.setAttribute('aTac', new BufferAttribute(tacDizi, 1))
  return g
}

/** Yüzleri ayırıp düz normal verir: her yüz tek tonda ışık alır (köşeli, düşük poligon görünüm). */
function koseli(g: BufferGeometry) {
  const d = g.index ? g.toNonIndexed() : g
  d.deleteAttribute('normal')
  d.computeVertexNormals()
  return d
}

/** Gürültüyle bozulmuş, köşeli yaprak kümesi. */
function kume(merkez: Vector3, yaricap: number, basiklik: number, r: () => number) {
  const ham = new IcosahedronGeometry(yaricap, 0)
  ham.deleteAttribute('normal')
  ham.deleteAttribute('uv')
  const g = mergeVertices(ham)
  const p = g.attributes.position
  const v = new Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar(0.78 + r() * 0.42)
    v.y *= basiklik
    p.setXYZ(i, v.x + merkez.x, v.y + merkez.y, v.z + merkez.z)
  }
  return koseli(g)
}

function govde(yukseklik: number, alt: number, ust: number, r: () => number): Parca {
  const ham = new CylinderGeometry(ust, alt, yukseklik, 5, 1, true)
  ham.translate(0, yukseklik / 2, 0)
  ham.deleteAttribute('uv')
  const g = koseli(ham)
  return { g: boya(g, GOVDE.clone().multiplyScalar(0.7), GOVDE, 0, yukseklik, false, r), tac: false }
}

/**
 * Taça ortam örtmesi (ambient occlusion) işler: tacın alt kısmı ve yere yakın yapraklar koyulaşır,
 * tepe açık kalır. Gövde, tacın altında kaldığı için hep biraz gölgededir.
 */
function ortamOrtmesi(g: BufferGeometry) {
  const p = g.attributes.position
  const renk = g.attributes.color
  const tac = g.attributes.aTac
  let y0 = Infinity
  let y1 = -Infinity
  for (let i = 0; i < p.count; i++) {
    if (tac.getX(i) < 0.5) continue
    y0 = Math.min(y0, p.getY(i))
    y1 = Math.max(y1, p.getY(i))
  }
  if (!(y1 > y0)) return
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(Math.max((p.getY(i) - y0) / (y1 - y0), 0), 1)
    const k = tac.getX(i) < 0.5 ? 0.7 : 0.5 + 0.5 * Math.sqrt(t)
    renk.setXYZ(i, renk.getX(i) * k, renk.getY(i) * k, renk.getZ(i) * k)
  }
}

function birlestir(parcalar: Parca[]) {
  const g = mergeGeometries(parcalar.map((p) => p.g))
  if (!g) throw new Error('ağaç geometrisi birleştirilemedi')
  ortamOrtmesi(g)
  g.computeBoundingSphere()
  return g
}

/**
 * İğne yapraklı ağaç: kısa ince gövde üstünde tek, köşeli, koyu yeşil koni. Gerçek boyuta yakın
 * (örnek ölçeği 1'de ~28 m): uzaktan tek tek değil, sık bir benek dokusu olarak okunur.
 */
function koni(kenar: number, tohum: number) {
  const r = rastgeleUreteci(tohum)
  const ham = new ConeGeometry(0.0062, 0.024, kenar, 1, true)
  ham.translate(0, 0.004 + 0.012, 0)
  ham.deleteAttribute('uv')
  const g = koseli(ham)
  return birlestir([
    govde(0.006, 0.0011, 0.0008, r),
    { g: boya(g, new Color(KONI[0]), new Color(KONI[1]), 0.004, 0.028, true, r), tac: true },
  ])
}

/** Çalı: yere yakın, yuvarlak, köşeli tek küme; koniden açık zeytin yeşili. */
function cali(tohum: number) {
  const r = rastgeleUreteci(tohum)
  const g = kume(new Vector3(0, 0.0045, 0), 0.0065, 0.72, r)
  return birlestir([{ g: boya(g, new Color(CALI[0]), new Color(CALI[1]), 0, 0.01, true, r), tac: true }])
}

export function agacGeometrisi(tur: AgacTuru): BufferGeometry {
  return tur === 'maki' ? cali(13) : koni(7, 11)
}

/** Uzak ağaçlar için basit model (ayrıntı düzeyi): aynı siluet, daha az yüz. */
export function basitAgacGeometrisi(tur: AgacTuru): BufferGeometry {
  return tur === 'maki' ? cali(21) : koni(4, 21)
}
