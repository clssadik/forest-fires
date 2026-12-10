import { useEffect, useRef } from 'react'

/*
 * Vitrin 02 (uydu tespiti ve İHA keşfi) için yaşayan sahne (yazısız), editoryal fotoğrafın
 * (public/gorseller/editoryal-iha.jpg) kodla yeniden kurulmuş hali. Saf <canvas>, küçük bir
 * yazılımsal 3B rasterleyici:
 *  - Simsiyah zeminde kesik kenarlı arazi bloğu: basamaklı (katmanlı) yükseklik alanı, soldan
 *    gelen ışık, yumuşak gölge ve ortam kapanması bir kez dokuya pişirilir; örgü bu dokuyla
 *    z-tamponlu olarak çizilir. Görünen iki yan yüz kesit katmanlarıyla dokunur.
 *  - Vadinin dibinde lav gibi akkor, kesik kesik titreşen ateş hattı; araziye vuran turuncu
 *    ışık ayrı bir katmanda nefes alır, közler yükselir.
 *  - Mat karbon, sabit kanatlı İHA gerçek bir 3B örgü olarak her karede piksel piksel
 *    gölgelenir (yumuşak normaller, parlama, alttan ateş yansıması, hücum kenarı ışıkları);
 *    gövde altındaki sensörden ateş hattına inen yarı saydam tarama piramidi cepheyi tarar.
 * 16 sn'lik döngü; tüm hareketler döngüye kilitli, video dikişsiz döner.
 */

// ---------- Sabitler ----------

const DONGU_SN = 24
const DOKU = 1500 // yükseklik ve ışık dokusu çözünürlüğü
const AG = 460 // arazi örgüsü (hücre)
// Zemin, yangın karesinin ([0, 1]²) çevresine taşar; kenarlara doğru siyaha karışıp kaybolur
const ALT = -1.6
const ARALIK = 4.2
const SONUM_IC = 0.56 // merkezden (uv, gürültüyle bozulmuş) bu uzaklıktan sonra dağılmaya başlar
const SONUM_DIS = 1.32
const ICSEL = 1.5 // arazi için iç süper örnekleme
const IHA_ICSEL = 2 // İHA için iç süper örnekleme
const RELYEF = 0.74 // dünya biriminde en büyük yükseklik
const BASAMAK = 40 // katman sayısı
const KIVILCIM_ADAY = 900

// Vadinin (ve ateşin) izlediği eğri, (u, v) ∈ [0, 1]²; u → dünya x, v → dünya z
const VADI: [number, number][] = [
  [0.86, 0.0],
  [0.76, 0.13],
  [0.7, 0.26],
  [0.7, 0.4],
  [0.63, 0.52],
  [0.53, 0.6],
  [0.47, 0.72],
  [0.5, 0.85],
  [0.45, 1.0],
]
const ATES_BAS = 0.2 // ateşin vadi üzerindeki başlangıç ve bitiş oranı
const ATES_SON = 0.86

// Kamera ve ışık
const KAMERA_YON = { yaw: Math.PI / 4, egim: 0.66 }
const KAMERA_UZAKLIK = 7.2
const HEDEF: V3 = [0, 0.18, 0.02]
const ISIK: V3 = norm([-0.86, 0.7, -0.08])

type V3 = [number, number, number]

// ---------- Küçük yardımcılar ----------

function norm(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
function capraz(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function nokta(a: V3, b: V3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
function yumusak(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
function kesir(x: number) {
  return x - Math.floor(x)
}

// ---------- Gürültü ----------

function karma(x: number, y: number, t: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(t, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

function degerGurultusu(x: number, y: number, t: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  const a = karma(ix, iy, t)
  const b = karma(ix + 1, iy, t)
  const c = karma(ix, iy + 1, t)
  const d = karma(ix + 1, iy + 1, t)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbm(x: number, y: number, t: number, oktav: number) {
  let top = 0
  let gen = 0.5
  let f = 1
  let n = 0
  for (let o = 0; o < oktav; o++) {
    top += gen * degerGurultusu(x * f, y * f, t + o * 17)
    n += gen
    gen *= 0.5
    f *= 2.03
  }
  return top / n
}

/** Döngüye kilitli gürültü: zaman bir çember üzerinde gezer, 16 sn sonra aynı yere döner. */
function donguGurultusu(x: number, teta: number, t: number, r = 1.3) {
  return fbm(x + Math.cos(teta) * r, Math.sin(teta) * r + 7, t, 3)
}

// ---------- Arazi ----------

/** Noktanın vadi eğrisine uzaklığı ve eğri üzerindeki oranı. */
function vadiyeUzaklik(u: number, v: number) {
  let enIyi = 1e9
  let oran = 0
  let toplam = 0
  const uzunluklar: number[] = []
  for (let i = 0; i < VADI.length - 1; i++) {
    const l = Math.hypot(VADI[i + 1][0] - VADI[i][0], VADI[i + 1][1] - VADI[i][1])
    uzunluklar.push(l)
    toplam += l
  }
  let birikim = 0
  for (let i = 0; i < VADI.length - 1; i++) {
    const [ax, ay] = VADI[i]
    const [bx, by] = VADI[i + 1]
    const dx = bx - ax
    const dy = by - ay
    const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy)))
    const d = Math.hypot(u - ax - dx * t, v - ay - dy * t)
    if (d < enIyi) {
      enIyi = d
      oran = (birikim + t * uzunluklar[i]) / toplam
    }
    birikim += uzunluklar[i]
  }
  return { d: enIyi, oran }
}

/** Vadi eğrisinde oran → (u, v), hafif kıvrımla. */
function vadiNoktasi(oran: number): [number, number] {
  const uzunluklar: number[] = []
  let toplam = 0
  for (let i = 0; i < VADI.length - 1; i++) {
    const l = Math.hypot(VADI[i + 1][0] - VADI[i][0], VADI[i + 1][1] - VADI[i][1])
    uzunluklar.push(l)
    toplam += l
  }
  let hedef = oran * toplam
  for (let i = 0; i < VADI.length - 1; i++) {
    if (hedef <= uzunluklar[i] || i === VADI.length - 2) {
      const t = Math.min(1, hedef / uzunluklar[i])
      const [ax, ay] = VADI[i]
      const [bx, by] = VADI[i + 1]
      // Catmull-Rom ile yumuşat
      const p0 = VADI[Math.max(0, i - 1)]
      const p3 = VADI[Math.min(VADI.length - 1, i + 2)]
      const t2 = t * t
      const t3 = t2 * t
      const cr = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      return [cr(p0[0], ax, bx, p3[0]), cr(p0[1], ay, by, p3[1])]
    }
    hedef -= uzunluklar[i]
  }
  return VADI[VADI.length - 1]
}

/** Ham yükseklik (0..~1): arka doruk, yan sırtlar, sırtlı gürültü ve oyulmuş vadi. */
function hamYukseklik(u: number, v: number) {
  const g = (cu: number, cv: number, su: number, sv: number) => Math.exp(-((u - cu) ** 2) / su - (v - cv) ** 2 / sv)
  const kutle =
    0.72 * g(0.3, 0.28, 0.05, 0.045) +
    0.42 * g(0.92, 0.14, 0.02, 0.03) +
    0.3 * g(0.12, 0.74, 0.03, 0.03) +
    0.16 * g(0.88, 0.8, 0.03, 0.03) +
    0.25 * g(0.08, 0.1, 0.02, 0.03)
  const n = fbm(u * 3.3, v * 3.3, 7, 5)
  const r = 1 - Math.abs(2 * fbm(u * 5.1 + 3, v * 5.1, 19, 4) - 1)
  const r2 = 1 - Math.abs(2 * fbm(u * 15 + 9, v * 15, 23, 3) - 1)
  const r3 = 1 - Math.abs(2 * fbm(u * 34 + 5, v * 34, 37, 3) - 1)
  let h =
    0.22 + kutle + 0.32 * (n - 0.5) + 0.2 * r * r + 0.07 * r2 * r2 + 0.035 * r3 * r3 + 0.022 * (fbm(u * 90, v * 90, 29, 2) - 0.5)
  const { d } = vadiyeUzaklik(u, v)
  h -= 0.2 * Math.exp(-((d / 0.08) ** 2)) + 0.16 * Math.exp(-((d / 0.24) ** 2))
  return 0.05 + Math.log(1 + Math.exp((h - 0.05) * 18)) / 18
}

/** Katmanlı (basamaklı) yükseklik: düz basamaklar, dik yüzler; kıvrımlı katman sınırları. */
function katmanli(h: number, u: number, v: number) {
  const x = h * BASAMAK + 0.9 * (fbm(u * 13, v * 13, 31, 3) - 0.5)
  const k = Math.floor(x)
  const f = x - k
  const basamak = (k + (f < 0.7 ? f * 0.3 : 0.21 + ((f - 0.7) / 0.3) * 0.79)) / BASAMAK
  return h * 0.78 + basamak * 0.22
}

// ---------- Rasterleyici ----------

/** Üçgeni iç pikseller için ağırlıklarla dolaşır (sol-üst kural yok; küçük taşma payı). */
function ucgen(
  iw: number,
  ih: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  f: (i: number, a: number, b: number, c: number) => void,
) {
  const alan = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
  if (Math.abs(alan) < 1e-9) return
  const ia = 1 / alan
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)))
  const maxX = Math.min(iw - 1, Math.ceil(Math.max(x0, x1, x2)))
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)))
  const maxY = Math.min(ih - 1, Math.ceil(Math.max(y0, y1, y2)))
  const e = -1e-6
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5
      const a = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * ia
      if (a < e) continue
      const b = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * ia
      if (b < e) continue
      const c = 1 - a - b
      if (c < e) continue
      f(y * iw + x, a, b, c)
    }
  }
}

function ornekle(d: Float32Array, n: number, u: number, v: number) {
  const x = Math.max(0, Math.min(n - 1.001, u * n - 0.5))
  const y = Math.max(0, Math.min(n - 1.001, v * n - 0.5))
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const i = iy * n + ix
  const a = d[i] + (d[i + 1] - d[i]) * fx
  const b = d[i + n] + (d[i + n + 1] - d[i + n]) * fx
  return a + (b - a) * fy
}

function tuvalYap(g: number, y: number) {
  const t = document.createElement('canvas')
  t.width = Math.max(1, g)
  t.height = Math.max(1, y)
  return t
}

function parlamaGorseli(r: number, g: number, b: number) {
  const t = tuvalYap(64, 64)
  const c = t.getContext('2d')!
  const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, `rgba(${r},${g},${b},1)`)
  gr.addColorStop(0.35, `rgba(${r},${g},${b},0.35)`)
  gr.addColorStop(1, `rgba(${r},${g},${b},0)`)
  c.fillStyle = gr
  c.fillRect(0, 0, 64, 64)
  return t
}

// ---------- Pişmiş arazi dokuları (bir kez) ----------

interface AraziDokulari {
  yukseklik: Float32Array // dünya y
  isik: Float32Array // 0..1 gri
  kor: Float32Array // ateş ışığı katsayısı
}

function araziDokulari(): AraziDokulari {
  const N = DOKU
  const h = new Float32Array(N * N)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = ALT + ((i + 0.5) / N) * ARALIK
      const v = ALT + ((j + 0.5) / N) * ARALIK
      h[j * N + i] = katmanli(hamYukseklik(u, v), u, v) * RELYEF
    }

  // ortam kapanması ve doruk vurgusu için bulanık yükseklik (iki geçişli kutu)
  const bulanik = (kaynak: Float32Array, r: number) => {
    const a = new Float32Array(N * N)
    const b = new Float32Array(N * N)
    for (let j = 0; j < N; j++) {
      let s = 0
      for (let i = -r; i <= r; i++) s += kaynak[j * N + Math.max(0, Math.min(N - 1, i))]
      for (let i = 0; i < N; i++) {
        a[j * N + i] = s / (2 * r + 1)
        s += kaynak[j * N + Math.min(N - 1, i + r + 1)] - kaynak[j * N + Math.max(0, i - r)]
      }
    }
    for (let i = 0; i < N; i++) {
      let s = 0
      for (let j = -r; j <= r; j++) s += a[Math.max(0, Math.min(N - 1, j)) * N + i]
      for (let j = 0; j < N; j++) {
        b[j * N + i] = s / (2 * r + 1)
        s += a[Math.min(N - 1, j + r + 1) * N + i] - a[Math.max(0, j - r) * N + i]
      }
    }
    return b
  }
  const hb = bulanik(bulanik(h, 7), 7)
  const hk = bulanik(h, 2)

  const ds = (2 * ARALIK) / N
  const lxz = Math.hypot(ISIK[0], ISIK[2])
  const adimU = ISIK[0] / lxz
  const adimV = ISIK[2] / lxz
  const yukselis = (ds * ISIK[1]) / lxz
  const isik = new Float32Array(N * N)
  const kor = new Float32Array(N * N)

  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i
      const u = ALT + ((i + 0.5) / N) * ARALIK
      const v = ALT + ((j + 0.5) / N) * ARALIK
      // düzensiz dağılma: gürültüyle yırtılmış sınır, kenara doğru seyrelen adacıklar
      // alan bükmesi: sınır tek bir kıvrım değil, dil dil uzanan kollar ve koylar
      const bu = u + 0.62 * (fbm(u * 1.6 + 3, v * 1.6, 71, 3) - 0.5)
      const bv = v + 0.62 * (fbm(u * 1.6, v * 1.6 + 7, 73, 3) - 0.5)
      const uzak =
        Math.hypot((bu - 0.5) * 1.1, bv - 0.5) +
        0.3 * Math.max(0, u + v - 1.05) + // kameraya yakın taraf ekranda geniş: daha erken dağılsın
        0.85 * (fbm(bu * 2.6 + 11, bv * 2.6, 83, 4) - 0.5) +
        0.3 * (fbm(u * 8, v * 8, 87, 3) - 0.5)
      const kus = yumusak(SONUM_IC - 0.2, SONUM_DIS + 0.3, uzak)
      // farklı boylarda adacıklar: iri öbekler, küçük kırıntılar
      const parca =
        fbm(u * 9, v * 9, 89, 3) * 0.45 + fbm(u * 24, v * 24, 91, 3) * 0.35 + fbm(u * 60, v * 60, 97, 2) * 0.2
      const esik = Math.pow(kus, 0.65) * 0.92
      const sonum = Math.pow(1 - kus, 0.7) * yumusak(esik - 0.035, esik + 0.035, parca)
      const iL = Math.max(0, i - 1)
      const iR = Math.min(N - 1, i + 1)
      const jU = Math.max(0, j - 1)
      const jD = Math.min(N - 1, j + 1)
      const nn = norm([
        -(h[j * N + iR] - h[j * N + iL]) / ((iR - iL) * ds),
        1,
        -(h[jD * N + i] - h[jU * N + i]) / ((jD - jU) * ds),
      ])
      // yumuşak gölge: ışığa doğru yürü, aşan eğimin en büyüğünü tut
      let asim = 0
      for (let s = 1; s < 120; s++) {
        const x = Math.round(i + adimU * s * 1.4)
        const y = Math.round(j + adimV * s * 1.4)
        if (x < 0 || y < 0 || x >= N || y >= N) break
        const fark = h[y * N + x] - (h[k] + yukselis * s * 1.4)
        if (fark > 0) asim = Math.max(asim, fark / (s * 1.4 * ds))
      }
      const golge = Math.max(0, 1 - asim * 2.6)

      const ao = Math.max(0.3, Math.min(1, 1 - (hb[k] - h[k]) * 5.5))
      const doruk = Math.max(0, Math.min(1, (h[k] - hb[k]) * 7))
      const kenar = Math.max(0, Math.min(1, (h[k] - hk[k]) * 60)) // katman sırtı
      const yuzey = 0.78 + 0.44 * (fbm(u * 80, v * 80, 3, 2) - 0.5) + 0.12 * (fbm(u * 9, v * 9, 41, 2) - 0.5)
      const ndl = Math.max(0, nokta(nn, ISIK))
      let g =
        yuzey * (0.075 * ao * (0.55 + 0.45 * nn[1]) + 0.68 * ndl * golge * (0.7 + 0.3 * ao)) +
        0.1 * doruk * (0.3 + 0.7 * golge) +
        0.05 * kenar * golge
      g = Math.pow(g / (0.9 + g), 1 / 1.45) * 0.74
      isik[k] = g * sonum

      const { d } = vadiyeUzaklik(u, v)
      const { oran } = vadiyeUzaklik(u, v)
      const boy = yumusak(ATES_BAS - 0.04, ATES_BAS + 0.04, oran) * (1 - yumusak(ATES_SON - 0.04, ATES_SON + 0.06, oran))
      kor[k] = 0.1 * Math.exp(-d / 0.16) * (0.35 + 0.65 * ao) * boy * sonum
    }
  return { yukseklik: h, isik, kor }
}

// ---------- Yayılım: varış zamanı alanı (bir kez) ----------

const YT_N = 240 // varış zamanı ızgarası
const YT_ALT = -0.25 // ızgaranın kapsadığı uv aralığı
const YT_ARALIK = 1.5
const CEPHE_EN = 0.02 // cephe bandının (normalleştirilmiş zaman) genişliği

/**
 * Eğim, rüzgâr ve yakıtla anizotrop Dijkstra varış zamanı; vadide birkaç noktadan tutuşur.
 * Döngü sonunda (t = 1) yanmış alanın görünür arazinin anlamlı bir kısmını kaplaması için
 * normalleştirilir. Yanmayan hücreler Infinity.
 */
function varisZamani(yukseklik: Float32Array): Float32Array {
  const N = YT_N
  const h = new Float32Array(N * N)
  const yakit = new Float32Array(N * N)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = YT_ALT + ((i + 0.5) / N) * YT_ARALIK
      const v = YT_ALT + ((j + 0.5) / N) * YT_ARALIK
      h[j * N + i] = ornekle(yukseklik, DOKU, (u - ALT) / ARALIK, (v - ALT) / ARALIK)
      const f = 0.55 * fbm(u * 4, v * 4, 101, 3) + 0.45 * fbm(u * 16, v * 16, 103, 3)
      yakit[j * N + i] = 0.02 + 2 * yumusak(0.43, 0.6, f)
    }
  const toa = new Float32Array(N * N).fill(Infinity)
  // ikili yığın
  const yIdx = new Int32Array(N * N * 8)
  const yDeg = new Float32Array(N * N * 8)
  let n = 0
  const ekle = (k: number, d: number) => {
    let i = n++
    while (i > 0) {
      const ust = (i - 1) >> 1
      if (yDeg[ust] <= d) break
      yIdx[i] = yIdx[ust]
      yDeg[i] = yDeg[ust]
      i = ust
    }
    yIdx[i] = k
    yDeg[i] = d
  }
  const al = () => {
    const k = yIdx[0]
    const sonK = yIdx[--n]
    const sonD = yDeg[n]
    let i = 0
    for (;;) {
      let c = 2 * i + 1
      if (c >= n) break
      if (c + 1 < n && yDeg[c + 1] < yDeg[c]) c++
      if (yDeg[c] >= sonD) break
      yIdx[i] = yIdx[c]
      yDeg[i] = yDeg[c]
      i = c
    }
    yIdx[i] = sonK
    yDeg[i] = sonD
    return k
  }
  for (const oran of [0.5]) {
    const [u, v] = vadiNoktasi(oran)
    const i = Math.round(((u - YT_ALT) / YT_ARALIK) * N)
    const j = Math.round(((v - YT_ALT) / YT_ARALIK) * N)
    const k = j * N + i
    toa[k] = 0
    ekle(k, 0)
  }
  const ds = (2 * YT_ARALIK) / N // hücre (dünya)
  const RU = -Math.SQRT1_2 // rüzgâr: uzak köşeye (yamaçtan yukarı)
  const RV = -Math.SQRT1_2
  const komsu = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
    [2, 1],
    [1, 2],
    [-2, 1],
    [-1, 2],
    [2, -1],
    [1, -2],
    [-2, -1],
    [-1, -2],
  ]
  while (n > 0) {
    const d0 = yDeg[0]
    const k = al()
    if (d0 > toa[k]) continue
    const i = k % N
    const j = (k / N) | 0
    for (const [di, dj] of komsu) {
      const ii = i + di
      const jj = j + dj
      if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue
      const kk = jj * N + ii
      const l = Math.hypot(di, dj)
      const mesafe = l * ds
      const egim = (h[kk] - h[k]) / mesafe
      const ruz = (di * RU + dj * RV) / l
      const hiz =
        (0.22 + 3.4 * Math.pow(Math.max(0, ruz), 2)) *
        Math.min(6, Math.max(0.2, Math.exp(3.2 * egim))) *
        yakit[kk]
      const t = toa[k] + mesafe / hiz
      if (t < toa[kk]) {
        toa[kk] = t
        if (n < yDeg.length) ekle(kk, t)
      }
    }
  }
  // normalleştir: görünür çekirdekte (merkeze yakın) hücrelerin ~%40'ı döngü sonunda yanmış olsun
  const ornek: number[] = []
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = YT_ALT + ((i + 0.5) / N) * YT_ARALIK
      const v = YT_ALT + ((j + 0.5) / N) * YT_ARALIK
      if (Math.hypot(u - 0.5, v - 0.5) < 0.55 && isFinite(toa[j * N + i])) ornek.push(toa[j * N + i])
    }
  ornek.sort((a, b) => a - b)
  const olcek = ornek[Math.floor(ornek.length * 0.24)] || 1
  for (let k = 0; k < N * N; k++) toa[k] /= olcek
  return toa
}

// ---------- İHA örgüsü (yerel: x ileri, y yukarı, z sağ) ----------

interface Orgu {
  konum: Float32Array
  normal: Float32Array
  isima: Float32Array // hücum kenarı turuncu ışığı
  ucgenler: Uint32Array
}

function ihaOrgusu(): Orgu {
  const k: number[] = []
  const is: number[] = []
  const u: number[] = []
  const ekle = (x: number, y: number, z: number, e = 0) => {
    k.push(x, y, z)
    is.push(e)
    return k.length / 3 - 1
  }
  const dortgen = (a: number, b: number, c: number, d: number) => u.push(a, b, c, a, c, d)

  // gövde
  const BOL = 22
  const HALKA = 18
  const xK = -0.3
  const xB = 0.32
  const govdeBas = k.length / 3
  for (let s = 0; s <= BOL; s++) {
    const t = s / BOL
    const x = xK + (xB - xK) * t
    const r = 0.056 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.95)), 0.55) * (t > 0.8 ? 1 - (t - 0.8) * 1.6 : 1)
    const yMerkez = 0.012 * Math.sin(Math.PI * t) - 0.004
    for (let a = 0; a < HALKA; a++) {
      const f = (a / HALKA) * Math.PI * 2
      const cy = Math.sin(f)
      const isima = cy < -0.55 && t > 0.25 && t < 0.75 ? 0.35 : 0
      ekle(x, yMerkez + cy * r * 0.82, Math.cos(f) * r, isima)
    }
  }
  for (let s = 0; s < BOL; s++)
    for (let a = 0; a < HALKA; a++) {
      const a2 = (a + 1) % HALKA
      dortgen(
        govdeBas + s * HALKA + a,
        govdeBas + s * HALKA + a2,
        govdeBas + (s + 1) * HALKA + a2,
        govdeBas + (s + 1) * HALKA + a,
      )
    }
  // burun ve kuyruk kapakları
  const burun = ekle(xB + 0.004, 0.0, 0)
  const kuyruk = ekle(xK - 0.004, -0.004, 0)
  for (let a = 0; a < HALKA; a++) {
    const a2 = (a + 1) % HALKA
    u.push(govdeBas + BOL * HALKA + a, burun, govdeBas + BOL * HALKA + a2)
    u.push(govdeBas + a2, kuyruk, govdeBas + a)
  }

  // kanatlar
  const KORT = [0, 0.015, 0.05, 0.12, 0.25, 0.42, 0.6, 0.78, 0.9, 1]
  const ACIKLIK = 14
  const profil = (x: number) =>
    5 * 0.1 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)
  for (const yon of [-1, 1]) {
    for (const yuz of [1, -1]) {
      const bas = k.length / 3
      for (let s = 0; s <= ACIKLIK; s++) {
        const t = s / ACIKLIK
        const z = 0.04 + 0.68 * t
        const hucum = 0.07 - 0.26 * Math.pow(t, 0.92)
        const firar = -0.11 - 0.17 * t + 0.06 * t * t
        const kort = hucum - firar
        const dihedral = 0.05 * t * t + 0.02 * t
        for (const c of KORT) {
          const x = hucum - kort * c
          const y = -0.006 + dihedral + yuz * profil(c) * kort * (yuz > 0 ? 1 : 0.55)
          const e = c < 0.02 && t < 0.6 ? 0.55 * (1 - t / 0.6) : 0
          ekle(x, y, yon * z, e)
        }
      }
      const KN = KORT.length
      for (let s = 0; s < ACIKLIK; s++)
        for (let c = 0; c < KN - 1; c++) {
          const a = bas + s * KN + c
          const b = bas + (s + 1) * KN + c
          if (yon * yuz > 0) dortgen(a, a + 1, b + 1, b)
          else dortgen(a, b, b + 1, a + 1)
        }
    }
  }

  // kanatçıklar (uçlarda yukarı ve hafif dışa kalkan levhalar)
  for (const yon of [-1, 1]) {
    for (const yuz of [1, -1]) {
      const bas = k.length / 3
      for (let s = 0; s <= 4; s++) {
        const t = s / 4
        const y = 0.064 + 0.12 * t
        const z = yon * (0.72 + 0.03 * t)
        const hucum = -0.18 - 0.07 * t
        const firar = -0.27 - 0.03 * t
        for (const c of [0, 0.5, 1]) {
          const x = hucum + (firar - hucum) * c
          ekle(x, y - 0.012 * (1 - t), z + yuz * yon * 0.004 * (1 - Math.abs(c - 0.5)), 0)
        }
      }
      for (let s = 0; s < 4; s++)
        for (let c = 0; c < 2; c++) {
          const a = bas + s * 3 + c
          const b = bas + (s + 1) * 3 + c
          if (yon * yuz > 0) dortgen(a, b, b + 1, a + 1)
          else dortgen(a, a + 1, b + 1, b)
        }
    }
  }

  // sensör küresi (gövde altı)
  const KB = 10
  const kureBas = k.length / 3
  for (let a = 0; a <= KB; a++)
    for (let b = 0; b <= KB; b++) {
      const th = (a / KB) * Math.PI
      const ph = (b / KB) * Math.PI * 2
      ekle(0.13 + 0.026 * Math.sin(th) * Math.cos(ph), -0.058 + 0.026 * Math.cos(th), 0.026 * Math.sin(th) * Math.sin(ph))
    }
  for (let a = 0; a < KB; a++)
    for (let b = 0; b < KB; b++) {
      const i = kureBas + a * (KB + 1) + b
      dortgen(i, i + KB + 1, i + KB + 2, i + 1)
    }

  // yumuşak normaller
  const konum = new Float32Array(k)
  const normal = new Float32Array(konum.length)
  for (let i = 0; i < u.length; i += 3) {
    const a = u[i] * 3
    const b = u[i + 1] * 3
    const c = u[i + 2] * 3
    const n = capraz(
      [konum[b] - konum[a], konum[b + 1] - konum[a + 1], konum[b + 2] - konum[a + 2]],
      [konum[c] - konum[a], konum[c + 1] - konum[a + 1], konum[c + 2] - konum[a + 2]],
    )
    for (const q of [a, b, c]) {
      normal[q] += n[0]
      normal[q + 1] += n[1]
      normal[q + 2] += n[2]
    }
  }
  for (let i = 0; i < normal.length; i += 3) {
    const n = norm([normal[i], normal[i + 1], normal[i + 2]])
    normal[i] = n[0]
    normal[i + 1] = n[1]
    normal[i + 2] = n[2]
  }
  return { konum, normal, isima: new Float32Array(is), ucgenler: new Uint32Array(u) }
}

// ---------- Bileşen ----------

export function IhaVitrinSahnesi({ kayitModu = false }: { kayitModu?: boolean } = {}) {
  const tuvalRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const tuval = tuvalRef.current
    if (!tuval) return
    const ctx = tuval.getContext('2d')
    if (!ctx) return

    const azalt = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dokular = araziDokulari()
    const orgu = ihaOrgusu()
    const isikAtes = parlamaGorseli(255, 120, 45)
    const isikSari = parlamaGorseli(255, 196, 120)

    const zemin = tuvalYap(1, 1) // arka plan
    const araziTuval = tuvalYap(1, 1) // aydınlık arazi
    const korTuval = tuvalYap(1, 1) // araziye vuran ateş ışığı
    const ihaTuval = tuvalYap(1, 1)

    let G = 1
    let Y = 1
    let dpr = 1
    let F = 1
    let cx = 0
    let cy = 0
    let derinlik = new Float32Array(1)
    let dw = 1
    let dh = 1

    // kamera tabanı
    const kp: V3 = [
      HEDEF[0] + Math.sin(KAMERA_YON.yaw) * Math.cos(KAMERA_YON.egim) * KAMERA_UZAKLIK,
      HEDEF[1] + Math.sin(KAMERA_YON.egim) * KAMERA_UZAKLIK,
      HEDEF[2] + Math.cos(KAMERA_YON.yaw) * Math.cos(KAMERA_YON.egim) * KAMERA_UZAKLIK,
    ]
    const ileri = norm([HEDEF[0] - kp[0], HEDEF[1] - kp[1], HEDEF[2] - kp[2]])
    const sag = norm(capraz(ileri, [0, 1, 0]))
    const ust = capraz(sag, ileri)

    /** Dünya → css piksel (x, y) ve kamera derinliği. */
    const izdus = (x: number, y: number, z: number) => {
      const dx = x - kp[0]
      const dy = y - kp[1]
      const dz = z - kp[2]
      const d = dx * ileri[0] + dy * ileri[1] + dz * ileri[2]
      return {
        x: cx + ((dx * sag[0] + dy * sag[1] + dz * sag[2]) / d) * F,
        y: cy - ((dx * ust[0] + dy * ust[1] + dz * ust[2]) / d) * F,
        z: d,
      }
    }
    const dokuOku = (d: Float32Array, u: number, v: number) => ornekle(d, DOKU, (u - ALT) / ARALIK, (v - ALT) / ARALIK)
    const yer = (u: number, v: number) => dokuOku(dokular.yukseklik, u, v)
    const varis = varisZamani(dokular.yukseklik)
    const toaOku = (u: number, v: number) => {
      const x = ((u - YT_ALT) / YT_ARALIK) * YT_N - 0.5
      const y = ((v - YT_ALT) / YT_ARALIK) * YT_N - 0.5
      if (x < 0 || y < 0 || x >= YT_N - 1 || y >= YT_N - 1) return Infinity
      const ix = Math.floor(x)
      const iy = Math.floor(y)
      const k = iy * YT_N + ix
      const a = varis[k]
      const b = varis[k + 1]
      const c = varis[k + YT_N]
      const d = varis[k + YT_N + 1]
      if (!isFinite(a + b + c + d)) return Math.min(a, b, c, d) // kenar: en yakın sonlu değer yoksa yanmaz
      const fx = x - ix
      const fy = y - iy
      return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
    }

    // yanacak pikseller (iç çözünürlükte) ve kıvılcım adayları
    let yanIdx = new Uint32Array(0)
    let yanToa = new Float32Array(0)
    let yanTohum = new Float32Array(0)
    let koyuVeri = new ImageData(1, 1)
    let isikVeri = new ImageData(1, 1)
    const koyuTuval = tuvalYap(1, 1)
    const yanginTuval = tuvalYap(1, 1)
    const kivilcimlar = Array.from({ length: KIVILCIM_ADAY }, (_, k) => {
      const u = 0.5 + (karma(k, 41, 3) - 0.5) * 1.1
      const v = 0.5 + (karma(k, 43, 5) - 0.5) * 1.1
      return { u, v, toa: toaOku(u, v), tohum: karma(k, 47, 7) }
    }).filter((k) => k.toa < 1.1)

    /** Varış zamanına göre her karede: kararmış yanık, akkor cephe bandı ve sönen közler. */
    const yanginCiz = (an: number) => {
      const t = ((an % DONGU_SN) / DONGU_SN) * 1.0
      const kv = koyuVeri.data
      const iv = isikVeri.data
      const w = CEPHE_EN
      for (let n = 0; n < yanIdx.length; n++) {
        const o = yanIdx[n] * 4
        const d = t - yanToa[n]
        if (d < -w) {
          kv[o + 3] = 0
          iv[o] = iv[o + 1] = iv[o + 2] = 0
          continue
        }
        const tohum = yanTohum[n]
        const titre = 0.7 + 0.3 * Math.sin(an * (5 + 4 * tohum) + tohum * 60)
        let g = d < 0 ? Math.exp(-((d / (w * 0.3)) ** 2)) : Math.exp(-((d / w) ** 2)) + 0.22 * Math.exp(-d / (w * 3))
        if (d > w * 2 && tohum > 0.975) g += 0.9 * Math.exp(-d / 0.22) * titre // sönen közler
        g *= titre * (0.75 + 0.5 * yanTohum[(n * 7) % yanTohum.length])
        iv[o] = 255 * Math.min(1, 1.5 * g)
        iv[o + 1] = 255 * Math.min(1, 1.05 * g ** 1.5)
        iv[o + 2] = 255 * Math.min(1, 0.55 * g ** 3)
        kv[o + 3] = d > 0 ? 115 * yumusak(0, w * 2.5, d) : 0
      }
      koyuTuval.getContext('2d')!.putImageData(koyuVeri, 0, 0)
      yanginTuval.getContext('2d')!.putImageData(isikVeri, 0, 0)
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(koyuTuval, 0, 0, tuval.width, tuval.height)
      ctx.globalCompositeOperation = 'lighter'
      // geniş ışıma: araziye vuran ateş ışığı
      ctx.filter = `blur(${Math.round(tuval.width * 0.008)}px)`
      ctx.globalAlpha = 0.9
      ctx.drawImage(yanginTuval, 0, 0, tuval.width, tuval.height)
      ctx.filter = 'none'
      ctx.globalAlpha = 1
      ctx.drawImage(yanginTuval, 0, 0, tuval.width, tuval.height)
      ctx.restore()

      // cepheden yükselen kıvılcımlar
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (const k of kivilcimlar) {
        const d = t - k.toa
        if (d < 0 || d > 0.06) continue
        const faz = d / 0.06
        const wy = yer(k.u, k.v)
        const s = izdus(k.u * 2 - 1 - faz * 0.05, wy + faz * (0.1 + 0.1 * k.tohum), k.v * 2 - 1 - faz * 0.05)
        const r = 1 + 1.4 * k.tohum
        ctx.globalAlpha = Math.sin(Math.PI * faz) * 0.8
        ctx.drawImage(isikSari, s.x - r, s.y - r, r * 2, r * 2)
      }
      ctx.restore()
    }

    const sahneKur = () => {
    // ateş hattı (dünya) ve görünürlüğü

      // ---- arka plan ----
      for (const t of [zemin]) {
        t.width = tuval.width
        t.height = tuval.height
      }
      const z = zemin.getContext('2d')!
      z.setTransform(dpr, 0, 0, dpr, 0, 0)
      z.fillStyle = '#000'
      z.fillRect(0, 0, G, Y)

      // ---- arazi rasterleme ----
      dw = Math.round(tuval.width * ICSEL)
      dh = Math.round(tuval.height * ICSEL)
      const olc = dpr * ICSEL
      derinlik = new Float32Array(dw * dh).fill(Infinity)
      const gri = new Float32Array(dw * dh)
      const korB = new Float32Array(dw * dh)
      const toaB = new Float32Array(dw * dh).fill(Infinity)

      const V = AG + 1
      const px = new Float32Array(V * V)
      const py = new Float32Array(V * V)
      const pz = new Float32Array(V * V)
      for (let j = 0; j < V; j++)
        for (let i = 0; i < V; i++) {
          const u = ALT + (i / AG) * ARALIK
          const v = ALT + (j / AG) * ARALIK
          const p = izdus(u * 2 - 1, yer(u, v), v * 2 - 1)
          const k = j * V + i
          px[k] = p.x * olc
          py[k] = p.y * olc
          pz[k] = p.z
        }
      for (let j = 0; j < AG; j++)
        for (let i = 0; i < AG; i++) {
          const a = j * V + i
          const b = a + 1
          const c = a + V + 1
          const d = a + V
          for (const [p0, p1, p2] of [
            [a, b, c],
            [a, c, d],
          ]) {
            const u0 = ALT + ((p0 % V) / AG) * ARALIK
            const v0 = ALT + (Math.floor(p0 / V) / AG) * ARALIK
            const u1 = ALT + ((p1 % V) / AG) * ARALIK
            const v1 = ALT + (Math.floor(p1 / V) / AG) * ARALIK
            const u2 = ALT + ((p2 % V) / AG) * ARALIK
            const v2 = ALT + (Math.floor(p2 / V) / AG) * ARALIK
            ucgen(dw, dh, px[p0], py[p0], px[p1], py[p1], px[p2], py[p2], (q, w0, w1, w2) => {
              const zz = w0 * pz[p0] + w1 * pz[p1] + w2 * pz[p2]
              if (zz >= derinlik[q]) return
              derinlik[q] = zz
              const u = w0 * u0 + w1 * u1 + w2 * u2
              const v = w0 * v0 + w1 * v1 + w2 * v2
              gri[q] = dokuOku(dokular.isik, u, v)
              korB[q] = dokuOku(dokular.kor, u, v)
              toaB[q] = toaOku(u, v)
            })
          }
        }


      // tuvallere aktar
      for (const t of [araziTuval, korTuval]) {
        t.width = dw
        t.height = dh
      }
      const ai = new ImageData(dw, dh)
      const ki = new ImageData(dw, dh)
      for (let q = 0; q < dw * dh; q++) {
        if (derinlik[q] === Infinity) continue
        const g = gri[q]
        const o = q * 4
        ai.data[o] = 255 * g
        ai.data[o + 1] = 255 * g
        ai.data[o + 2] = 255 * g * 1.02
        ai.data[o + 3] = 255
        const kk = korB[q] * (0.45 + 1.4 * g)
        ki.data[o] = 255 * Math.min(1, kk * 1.0)
        ki.data[o + 1] = 255 * Math.min(1, kk * 0.36)
        ki.data[o + 2] = 255 * Math.min(1, kk * 0.1)
        ki.data[o + 3] = 255
      }
      araziTuval.getContext('2d')!.putImageData(ai, 0, 0)
      korTuval.getContext('2d')!.putImageData(ki, 0, 0)

      // döngü içinde yanacak (ve görünen) pikseller
      let say = 0
      for (let q = 0; q < dw * dh; q++) if (toaB[q] < 1.05) say++
      yanIdx = new Uint32Array(say)
      yanToa = new Float32Array(say)
      yanTohum = new Float32Array(say)
      say = 0
      for (let q = 0; q < dw * dh; q++)
        if (toaB[q] < 1.05) {
          yanIdx[say] = q
          yanToa[say] = toaB[q]
          yanTohum[say] = karma(q % dw, (q / dw) | 0, 53)
          say++
        }
      for (const t of [koyuTuval, yanginTuval]) {
        t.width = dw
        t.height = dh
      }
      koyuVeri = new ImageData(dw, dh)
      isikVeri = new ImageData(dw, dh)
      for (let i = 0; i < isikVeri.data.length; i += 4) isikVeri.data[i + 3] = 255

    }

    const boyutla = () => {
      const r = tuval.getBoundingClientRect()
      G = Math.max(1, r.width)
      Y = Math.max(1, r.height)
      dpr = Math.min(window.devicePixelRatio || 1, 2.5)
      tuval.width = Math.round(G * dpr)
      tuval.height = Math.round(Y * dpr)
      F = Math.min(G * 1.82, Y * 2.43)
      cx = G * 0.5
      cy = Y * 0.55
      sahneKur()
    }

    // ---------- İHA çizimi (her kare) ----------

    let ihaBuf = new ImageData(1, 1)
    let ihaDer = new Float32Array(1)

    const ihaPoz = (teta: number) => {
      // arazinin üstünde, ateşi iki kez kesen eğik bir tur
      const RX = 0.62
      const RZ = 0.5
      const konum: V3 = [
        0.16 + Math.cos(teta) * RX,
        1.28 + 0.05 * Math.sin(teta * 2 + 0.4),
        0.08 + Math.sin(teta) * RZ,
      ]
      const yaw = Math.atan2(Math.cos(teta) * RZ, -Math.sin(teta) * RX) // ileri yön (teğet)
      const yalpa = 0.26 + 0.05 * Math.sin(teta * 2) // dönüşün içine yatış
      const yunus = 0.03 * Math.cos(teta * 2)
      const ol = 0.6
      // yerel eksenler
      const fx: V3 = [Math.cos(yaw) * Math.cos(yunus), Math.sin(yunus), Math.sin(yaw) * Math.cos(yunus)]
      let rz: V3 = norm(capraz(fx, [0, 1, 0]))
      let uy: V3 = capraz(rz, fx)
      // yuvarlanma: rz ve uy'yi fx çevresinde döndür
      const c = Math.cos(yalpa)
      const s = Math.sin(yalpa)
      const rz2: V3 = [rz[0] * c + uy[0] * s, rz[1] * c + uy[1] * s, rz[2] * c + uy[2] * s]
      const uy2: V3 = [uy[0] * c - rz[0] * s, uy[1] * c - rz[1] * s, uy[2] * c - rz[2] * s]
      rz = rz2
      uy = uy2
      const donustur = (x: number, y: number, z: number): V3 => [
        konum[0] + (fx[0] * x + uy[0] * y + rz[0] * z) * ol,
        konum[1] + (fx[1] * x + uy[1] * y + rz[1] * z) * ol,
        konum[2] + (fx[2] * x + uy[2] * y + rz[2] * z) * ol,
      ]
      const yonDon = (x: number, y: number, z: number): V3 => [
        fx[0] * x + uy[0] * y + rz[0] * z,
        fx[1] * x + uy[1] * y + rz[1] * z,
        fx[2] * x + uy[2] * y + rz[2] * z,
      ]
      return { donustur, yonDon, fx, rz }
    }

    const ihaCiz = (teta: number, korGuc: number) => {
      const poz = ihaPoz(teta)
      const n = orgu.konum.length / 3
      const sx = new Float32Array(n)
      const sy = new Float32Array(n)
      const sz = new Float32Array(n)
      const nw = new Float32Array(n * 3)
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      const olc = dpr * IHA_ICSEL
      for (let i = 0; i < n; i++) {
        const w = poz.donustur(orgu.konum[i * 3], orgu.konum[i * 3 + 1], orgu.konum[i * 3 + 2])
        const p = izdus(w[0], w[1], w[2])
        sx[i] = p.x * olc
        sy[i] = p.y * olc
        sz[i] = p.z
        minX = Math.min(minX, sx[i])
        minY = Math.min(minY, sy[i])
        maxX = Math.max(maxX, sx[i])
        maxY = Math.max(maxY, sy[i])
        const nn = poz.yonDon(orgu.normal[i * 3], orgu.normal[i * 3 + 1], orgu.normal[i * 3 + 2])
        nw[i * 3] = nn[0]
        nw[i * 3 + 1] = nn[1]
        nw[i * 3 + 2] = nn[2]
      }
      const ox = Math.floor(minX) - 2
      const oy = Math.floor(minY) - 2
      const bw = Math.ceil(maxX - ox) + 3
      const bh = Math.ceil(maxY - oy) + 3
      if (ihaBuf.width !== bw || ihaBuf.height !== bh) {
        ihaBuf = new ImageData(bw, bh)
        ihaDer = new Float32Array(bw * bh)
      } else ihaBuf.data.fill(0)
      ihaDer.fill(Infinity)
      const veri = ihaBuf.data
      const bakis: V3 = [-ileri[0], -ileri[1], -ileri[2]]
      const yansima = (nx: number, ny: number, nz: number) => {
        // ışığın yansıması ile bakış
        const d = 2 * (nx * ISIK[0] + ny * ISIK[1] + nz * ISIK[2])
        const rx = d * nx - ISIK[0]
        const ry = d * ny - ISIK[1]
        const rz = d * nz - ISIK[2]
        return Math.max(0, rx * bakis[0] + ry * bakis[1] + rz * bakis[2])
      }
      const T = orgu.ucgenler
      for (let t = 0; t < T.length; t += 3) {
        const a = T[t]
        const b = T[t + 1]
        const c = T[t + 2]
        ucgen(bw, bh, sx[a] - ox, sy[a] - oy, sx[b] - ox, sy[b] - oy, sx[c] - ox, sy[c] - oy, (q, w0, w1, w2) => {
          const zz = w0 * sz[a] + w1 * sz[b] + w2 * sz[c]
          if (zz >= ihaDer[q]) return
          ihaDer[q] = zz
          let nx = w0 * nw[a * 3] + w1 * nw[b * 3] + w2 * nw[c * 3]
          let ny = w0 * nw[a * 3 + 1] + w1 * nw[b * 3 + 1] + w2 * nw[c * 3 + 1]
          let nz = w0 * nw[a * 3 + 2] + w1 * nw[b * 3 + 2] + w2 * nw[c * 3 + 2]
          const l = Math.hypot(nx, ny, nz) || 1
          nx /= l
          ny /= l
          nz /= l
          // kameraya bakmayan normal: çevir (ince yüzeyler)
          if (nx * bakis[0] + ny * bakis[1] + nz * bakis[2] < 0) {
            nx = -nx
            ny = -ny
            nz = -nz
          }
          const ndl = Math.max(0, nx * ISIK[0] + ny * ISIK[1] + nz * ISIK[2])
          const r = yansima(nx, ny, nz)
          const parlak = Math.pow(r, 28) * 0.55 + Math.pow(r, 6) * 0.08
          const kenar = Math.pow(1 - Math.abs(nx * bakis[0] + ny * bakis[1] + nz * bakis[2]), 3)
          const alt = Math.max(0, -ny)
          const e = w0 * orgu.isima[a] + w1 * orgu.isima[b] + w2 * orgu.isima[c]
          const gri = 0.05 + 0.3 * ndl + parlak * 1.3 + 0.16 * kenar + 0.05 * Math.max(0, ny)
          const sicak = alt * 0.09 * korGuc + e * 0.9
          const o = q * 4
          veri[o] = Math.min(255, 255 * (gri + sicak))
          veri[o + 1] = Math.min(255, 255 * (gri + sicak * 0.42))
          veri[o + 2] = Math.min(255, 255 * (gri * 1.04 + sicak * 0.14))
          veri[o + 3] = 255
        })
      }
      ihaTuval.width = bw
      ihaTuval.height = bh
      ihaTuval.getContext('2d')!.putImageData(ihaBuf, 0, 0)
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(ihaTuval, ox / IHA_ICSEL, oy / IHA_ICSEL, bw / IHA_ICSEL, bh / IHA_ICSEL)
      ctx.restore()

      // itici pervane: yarı saydam bulanık disk
      const merkez = poz.donustur(-0.315, 0.0, 0)
      const halka: { x: number; y: number }[] = []
      for (let i = 0; i < 28; i++) {
        const f = (i / 28) * Math.PI * 2
        const w = poz.donustur(-0.315, Math.sin(f) * 0.1, Math.cos(f) * 0.1)
        halka.push(izdus(w[0], w[1], w[2]))
      }
      const m = izdus(merkez[0], merkez[1], merkez[2])
      ctx.save()
      ctx.beginPath()
      halka.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
      ctx.closePath()
      ctx.fillStyle = 'rgba(190,190,196,0.07)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(200,200,206,0.1)'
      ctx.lineWidth = 0.6
      ctx.stroke()
      const pa = teta * 40
      ctx.strokeStyle = 'rgba(210,210,216,0.16)'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      const k1 = halka[Math.floor(kesir(pa / (Math.PI * 2)) * 28) % 28]
      const k2 = halka[(Math.floor(kesir(pa / (Math.PI * 2)) * 28) + 14) % 28]
      ctx.moveTo(k1.x, k1.y)
      ctx.lineTo(k2.x, k2.y)
      ctx.stroke()
      ctx.fillStyle = 'rgba(40,40,44,1)'
      ctx.beginPath()
      ctx.arc(m.x, m.y, 1.6, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      // sensör camında turuncu yansıma
      const lens = poz.donustur(0.15, -0.07, 0)
      const lp = izdus(lens[0], lens[1], lens[2])
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      const lr = G * 0.012
      ctx.globalAlpha = 0.55 + 0.25 * korGuc
      ctx.drawImage(isikAtes, lp.x - lr, lp.y - lr, lr * 2, lr * 2)
      ctx.restore()
      return poz
    }

    // ---------- Tarama piramidi ----------

    const taramaCiz = (teta: number, poz: ReturnType<typeof ihaPoz>) => {
      const tepe = poz.donustur(0.14, -0.085, 0)
      const ap = izdus(tepe[0], tepe[1], tepe[2])
      // hedef: İHA'nın önünde ve iç yanında gezinen yer noktası; tur boyunca alan sürekli değişir
      const ileriXZ = norm([poz.fx[0], 0, poz.fx[2]])
      const sagXZ: V3 = [-ileriXZ[2], 0, ileriXZ[0]]
      const one = 0.34 + 0.08 * Math.sin(teta * 3)
      const yana = 0.16 * Math.sin(teta * 2 + 1.1)
      const hx = tepe[0] + ileriXZ[0] * one + sagXZ[0] * yana
      const hz = tepe[2] + ileriXZ[2] * one + sagXZ[2] * yana
      const h = { x: hx, y: yer((hx + 1) / 2, (hz + 1) / 2), z: hz }
      const YA = 0.24 + 0.05 * Math.sin(teta * 2)
      const YB = 0.16 + 0.03 * Math.cos(teta * 3)
      const koseler: [number, number][] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]
      const kenarNoktalari = (k: number) => {
        const [a1, b1] = koseler[k]
        const [a2, b2] = koseler[(k + 1) % 4]
        const pts: { x: number; y: number }[] = []
        for (let i = 0; i <= 14; i++) {
          const t = i / 14
          const a = a1 + (a2 - a1) * t
          const b = b1 + (b2 - b1) * t
          const wx = h.x + ileriXZ[0] * a * YA + sagXZ[0] * b * YB
          const wz = h.z + ileriXZ[2] * a * YA + sagXZ[2] * b * YB
          const u = (wx + 1) / 2
          const v = (wz + 1) / 2
          pts.push(izdus(wx, yer(u, v) + 0.004, wz))
        }
        return pts
      }
      const kenarlar = [0, 1, 2, 3].map(kenarNoktalari)
      const hp = izdus(h.x, h.y, h.z)

      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      // yüzler
      for (const pts of kenarlar) {
        const gr = ctx.createLinearGradient(ap.x, ap.y, hp.x, hp.y)
        gr.addColorStop(0, 'rgba(255,214,160,0.05)')
        gr.addColorStop(1, 'rgba(255,200,140,0.1)')
        ctx.fillStyle = gr
        ctx.beginPath()
        ctx.moveTo(ap.x, ap.y)
        for (const p of pts) ctx.lineTo(p.x, p.y)
        ctx.closePath()
        ctx.fill()
      }
      // taban izi (araziye yapışık)
      ctx.beginPath()
      kenarlar.forEach((pts, k) => pts.forEach((p, i) => (k === 0 && i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))))
      ctx.closePath()
      ctx.fillStyle = 'rgba(255,190,120,0.05)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,205,150,0.55)'
      ctx.lineWidth = 0.9
      ctx.stroke()
      // kenar çizgileri
      ctx.strokeStyle = 'rgba(255,215,165,0.38)'
      ctx.lineWidth = 0.8
      for (const pts of kenarlar) {
        ctx.beginPath()
        ctx.moveTo(ap.x, ap.y)
        ctx.lineTo(pts[0].x, pts[0].y)
        ctx.stroke()
      }
      // aşağı inen tarama bantları
      for (let b = 0; b < 3; b++) {
        const f = kesir(teta / (Math.PI * 2) * 4 + b / 3)
        const a = Math.sin(Math.PI * f) * 0.18
        ctx.strokeStyle = `rgba(255,215,165,${a})`
        ctx.lineWidth = 0.7
        ctx.beginPath()
        kenarlar.forEach((pts, k) => {
          const p = pts[0]
          const x = ap.x + (p.x - ap.x) * f
          const y = ap.y + (p.y - ap.y) * f
          if (k === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        })
        ctx.closePath()
        ctx.stroke()
      }
      ctx.restore()
    }


    // ---------- Kare ----------

    const ciz = (an: number) => {
      const teta = ((an % DONGU_SN) / DONGU_SN) * Math.PI * 2
      const korGuc = 0.82 + 0.18 * donguGurultusu(0.3, teta, 61, 1.6)

      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.drawImage(zemin, 0, 0)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(araziTuval, 0, 0, tuval.width, tuval.height)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.6 + 0.3 * korGuc
      ctx.drawImage(korTuval, 0, 0, tuval.width, tuval.height)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      yanginCiz(an)
      const poz = ihaPoz(teta)
      taramaCiz(teta, poz)
      ihaCiz(teta, korGuc)

    }

    // Durağan kare: tarama piramidi ateşin üstünde
    const SAKIN_AN = DONGU_SN * 0.55

    boyutla()

    if (kayitModu) {
      let an = 0
      const w = window as unknown as {
        __sahneKayit?: { tuval: HTMLCanvasElement; adim: (dt: number) => void; poster: () => void }
      }
      w.__sahneKayit = {
        tuval,
        adim(dt: number) {
          an += dt
          ciz(an)
        },
        poster() {
          ciz(SAKIN_AN)
        },
      }
      return () => {
        delete w.__sahneKayit
      }
    }

    if (azalt) {
      ciz(SAKIN_AN)
      const ro = new ResizeObserver(() => {
        boyutla()
        ciz(SAKIN_AN)
      })
      ro.observe(tuval)
      return () => ro.disconnect()
    }

    let an = SAKIN_AN
    let kare = 0
    let gorunur = true
    let onceki = 0
    let calisiyor = false

    const adim = (simdi: number) => {
      const dt = onceki ? Math.min(0.05, (simdi - onceki) / 1000) : 1 / 60
      onceki = simdi
      an += dt
      ciz(an)
      kare = requestAnimationFrame(adim)
    }
    const baslat = () => {
      if (calisiyor || !gorunur || document.hidden) return
      calisiyor = true
      onceki = 0
      kare = requestAnimationFrame(adim)
    }
    const durdur = () => {
      calisiyor = false
      cancelAnimationFrame(kare)
    }
    const io = new IntersectionObserver((g) => {
      gorunur = g[0]?.isIntersecting ?? true
      if (gorunur) baslat()
      else durdur()
    })
    io.observe(tuval)
    const gorunurluk = () => (document.hidden ? durdur() : baslat())
    document.addEventListener('visibilitychange', gorunurluk)
    baslat()

    const ro = new ResizeObserver(() => {
      boyutla()
      if (!calisiyor) ciz(an)
    })
    ro.observe(tuval)
    return () => {
      durdur()
      io.disconnect()
      ro.disconnect()
      document.removeEventListener('visibilitychange', gorunurluk)
    }
  }, [kayitModu])

  return (
    <canvas
      ref={tuvalRef}
      role="img"
      aria-label="Uydu termal tespiti ve otonom İHA keşif rotası görselleştirmesi"
      className="block h-full w-full"
    />
  )
}
