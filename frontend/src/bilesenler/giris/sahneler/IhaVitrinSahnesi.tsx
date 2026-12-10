import { useEffect, useRef } from 'react'

/*
 * Vitrin 02 için yaşayan 2B sahne (yazısız): yörüngeden ilk kıvılcımı al, belirsiz cepheye rota çiz.
 * Saf <canvas>, yandan/alçak eğik dikey kesit:
 *  - Üstte uzay: ince yörünge yayı, üzerinde süzülen gözlem uydusu; yanan sırta inen kızılötesi
 *    huzme ve huzme yere değdikçe sıcak noktalarda atan kilit halkaları.
 *  - Ortada alçak irtifa: büyük, keskin hatlı sabit kanatlı İHA (basit 3B modelin izdüşümü),
 *    kesikli rota ve arkasında sönen iz; cephenin önündeki karanlık sırta amber tarama konisi.
 *  - Altta katmanlı koyu sırt siluetleri, ön sırt boyunca titreşen alev hattı, rüzgârla sağa
 *    eğilen alttan aydınlanmış duman sütunları ve kıvılcımlar.
 */

// ---------- Sabitler ----------

const ADIM_PX = 2 // sırt profili örnek aralığı (css px)
const ATES_SOL = 0.1 // alev hattının sol ucu (genişlik oranı)
const ATES_BAS = 0.56 // baş ateşi (sağ uç)
const TESPITLER = [0.19, 0.31, 0.43, 0.53]
const YORUNGE_SN = 46 // uydunun görünür yayı geçiş süresi
const TARAMA_SN = 3.2 // uydu huzmesinin bir taraması
const DUMAN_EN_COK = 130
const KIVILCIM_EN_COK = 90
const ALEV_SAYISI = 84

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
  let norm = 0
  for (let o = 0; o < oktav; o++) {
    top += gen * degerGurultusu(x * f, y * f, t + o * 17)
    norm += gen
    gen *= 0.5
    f *= 2.03
  }
  return top / norm
}

/** 1B sırtlı fbm: keskin doruklar. */
function sirt(x: number, t: number) {
  let top = 0
  let gen = 0.5
  let f = 1
  let norm = 0
  for (let o = 0; o < 5; o++) {
    const v = 1 - Math.abs(degerGurultusu(x * f, 0.37, t + o * 31) * 2 - 1)
    top += gen * v * v
    norm += gen
    gen *= 0.5
    f *= 2.11
  }
  return top / norm
}

function yumusak(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function kesir(x: number) {
  return x - Math.floor(x)
}

function mulberry(tohum: number) {
  let a = tohum >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function tuvalYap(g: number, y: number) {
  const t = document.createElement('canvas')
  t.width = g
  t.height = y
  return t
}

// ---------- Renkler ve hazır görseller ----------

const SICAKLIK = (() => {
  const duraklar: [number, number, number, number][] = [
    [0, 40, 4, 2],
    [0.2, 112, 18, 8],
    [0.4, 196, 54, 24],
    [0.55, 236, 90, 58],
    [0.72, 255, 150, 62],
    [0.88, 255, 210, 138],
    [1, 255, 244, 214],
  ]
  const t = new Uint8Array(256 * 3)
  for (let i = 0; i < 256; i++) {
    const v = i / 255
    let j = 0
    while (j < duraklar.length - 2 && v > duraklar[j + 1][0]) j++
    const a = duraklar[j]
    const b = duraklar[j + 1]
    const f = (v - a[0]) / (b[0] - a[0])
    for (let c = 0; c < 3; c++) t[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * f
  }
  return t
})()

function sicaklikRengi(T: number) {
  const i = Math.max(0, Math.min(255, (T * 255) | 0)) * 3
  return `rgb(${SICAKLIK[i]},${SICAKLIK[i + 1]},${SICAKLIK[i + 2]})`
}

function parlamaGorseli(r: number, g: number, b: number) {
  const B = 64
  const t = tuvalYap(B, B)
  const c = t.getContext('2d')!
  const gr = c.createRadialGradient(B / 2, B / 2, 0, B / 2, B / 2, B / 2)
  gr.addColorStop(0, 'rgba(255,246,220,1)')
  gr.addColorStop(0.16, `rgba(${r},${g},${b},0.85)`)
  gr.addColorStop(0.45, `rgba(${r},${g},${b},0.22)`)
  gr.addColorStop(1, `rgba(${r},${g},${b},0)`)
  c.fillStyle = gr
  c.fillRect(0, 0, B, B)
  return t
}

/** Dikey alev dili: taban altta ortada, yukarı sivrilen damla; akkor çekirdek → kızıl uç. */
function alevGorseli(enSicak: number) {
  const G = 40
  const Y = 104
  const t = tuvalYap(G, Y)
  const c = t.getContext('2d')!
  const veri = c.createImageData(G, Y)
  const taban = 0.16
  for (let y = 0; y < Y; y++) {
    const h = 1 - (y + 0.5) / Y // 0 taban, 1 uç
    const yari = (G / 2 - 2) * (h < taban ? Math.sqrt(h / taban) : Math.pow(1 - (h - taban) / (1 - taban), 0.55))
    for (let x = 0; x < G; x++) {
      const dx = yari > 0.01 ? (x + 0.5 - G / 2) / yari : 9
      const dy = h < taban ? (taban - h) / taban : 0
      const r = Math.hypot(dx, dy)
      if (r >= 1) continue
      const k = Math.pow(1 - r, 1.3)
      const T = Math.min(1, enSicak * (0.3 + 0.8 * k) * (1 - 0.5 * h))
      const li = Math.min(255, (T * 255) | 0) * 3
      const o = (y * G + x) * 4
      veri.data[o] = SICAKLIK[li]
      veri.data[o + 1] = SICAKLIK[li + 1]
      veri.data[o + 2] = SICAKLIK[li + 2]
      veri.data[o + 3] = Math.min(255, k * 1.35 * 255)
    }
  }
  c.putImageData(veri, 0, 0)
  return t
}

/** Duman bulutçukları: fbm maskeli, iki ton (gri gövde, alttan sıcak ışık). */
function dumanGorselleri() {
  const B = 96
  const gri: HTMLCanvasElement[] = []
  const sicak: HTMLCanvasElement[] = []
  for (let v = 0; v < 4; v++) {
    const maske = new Float32Array(B * B)
    for (let y = 0; y < B; y++) {
      for (let x = 0; x < B; x++) {
        const dx = (x - B / 2) / (B / 2)
        const dy = (y - B / 2) / (B / 2)
        const r = Math.hypot(dx, dy)
        if (r >= 1) continue
        const bulut = fbm(x / 18 + v * 7.3, y / 18 + v * 3.1, 400 + v, 4)
        maske[y * B + x] = Math.max(0, Math.min(1, (bulut - 0.3) * 2.2)) * Math.pow(1 - r * r, 1.7)
      }
    }
    const boya = (r: number, g: number, b: number) => {
      const t = tuvalYap(B, B)
      const c = t.getContext('2d')!
      const veri = c.createImageData(B, B)
      for (let i = 0; i < B * B; i++) {
        veri.data[i * 4] = r
        veri.data[i * 4 + 1] = g
        veri.data[i * 4 + 2] = b
        veri.data[i * 4 + 3] = maske[i] * 255
      }
      c.putImageData(veri, 0, 0)
      return t
    }
    gri.push(boya(112, 108, 106))
    sicak.push(boya(255, 112, 42))
  }
  return { gri, sicak }
}

// ---------- İHA modeli (birim uzay: x ileri, y sağ kanat, z yukarı) ----------

type V3 = [number, number, number]
interface Yuzey {
  noktalar: V3[]
  tur: 'govde' | 'kanat' | 'kuyruk'
  eksen: V3 | null // gövde yüzeyleri için dışa dönük normalin referansı
}

const GOVDE_ISTASYON: [number, number][] = [
  [1.0, 0],
  [0.86, 0.06],
  [0.6, 0.105],
  [0.2, 0.115],
  [-0.3, 0.09],
  [-0.72, 0.055],
  [-0.98, 0.032],
]
const CEVRE = 8

function govdeNoktasi(i: number, k: number): V3 {
  const [x, r] = GOVDE_ISTASYON[i]
  const a = (k / CEVRE) * Math.PI * 2
  return [x, r * Math.cos(a), r * Math.sin(a) * 0.92 + (x > 0.5 ? (x - 0.5) * -0.05 : 0)]
}

const IHA_MODELI: Yuzey[] = (() => {
  const yuzeyler: Yuzey[] = []
  for (let i = 0; i < GOVDE_ISTASYON.length - 1; i++) {
    const xm = (GOVDE_ISTASYON[i][0] + GOVDE_ISTASYON[i + 1][0]) / 2
    for (let k = 0; k < CEVRE; k++) {
      const a = govdeNoktasi(i, k)
      const b = govdeNoktasi(i + 1, k)
      const c = govdeNoktasi(i + 1, (k + 1) % CEVRE)
      const d = govdeNoktasi(i, (k + 1) % CEVRE)
      yuzeyler.push({ noktalar: i === 0 ? [a, b, c] : [a, b, c, d], tur: 'govde', eksen: [xm, 0, 0] })
    }
  }
  // kuyruk kapağı
  const son = GOVDE_ISTASYON.length - 1
  yuzeyler.push({
    noktalar: Array.from({ length: CEVRE }, (_, k) => govdeNoktasi(son, k)),
    tur: 'govde',
    eksen: [0, 0, 0],
  })
  for (const yon of [-1, 1]) {
    // hafif ok açılı, dihedralli uzun kanat (keşif İHA'sı)
    yuzeyler.push({
      noktalar: [
        [0.2, yon * 0.1, 0.035],
        [0.04, yon * 1.32, 0.13],
        [-0.12, yon * 1.32, 0.13],
        [-0.2, yon * 0.1, 0.035],
      ],
      tur: 'kanat',
      eksen: null,
    })
    // V kuyruk
    yuzeyler.push({
      noktalar: [
        [-0.66, yon * 0.03, 0.04],
        [-0.88, yon * 0.34, 0.3],
        [-0.98, yon * 0.34, 0.3],
        [-0.96, yon * 0.03, 0.04],
      ],
      tur: 'kuyruk',
      eksen: null,
    })
  }
  return yuzeyler
})()

// ---------- Bileşen ----------

interface Duman {
  x: number // genişlik oranı
  y: number // yükseklik oranı
  vy: number
  yas: number
  omur: number
  boy: number
  donus: number
  tur: number
}

interface Kivilcim {
  x: number
  y: number
  vx: number
  vy: number
  yas: number
  omur: number
  faz: number
}

export function IhaVitrinSahnesi({ kayitModu = false }: { kayitModu?: boolean } = {}) {
  const tuvalRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const tuval = tuvalRef.current
    if (!tuval) return
    const ctx = tuval.getContext('2d')
    if (!ctx) return

    const azalt = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const rnd = mulberry(20261210)

    const zemin = tuvalYap(1, 1) // gökyüzü, yörünge, arka ve ateş sırtları
    const onDag = tuvalYap(1, 1) // en öndeki sırt + kenar kararması
    const vurgu = tuvalYap(1, 1) // tarama izinde aydınlanan ateş sırtı eğrileri
    const isikAmber = parlamaGorseli(242, 184, 74)
    const isikAtes = parlamaGorseli(236, 90, 58)
    const alevBas = alevGorseli(1)
    const alevKanat = alevGorseli(0.62)
    const duman = dumanGorselleri()

    // Alev dilleri (oran uzayında, bir kez)
    const alevler = Array.from({ length: ALEV_SAYISI }, (_, i) => {
      const x = ATES_SOL + ((i + 0.5 * karma(i, 1, 2)) / ALEV_SAYISI) * (ATES_BAS - ATES_SOL)
      const ilerleme = (x - ATES_SOL) / (ATES_BAS - ATES_SOL)
      const kesinti = 0.4 + 0.6 * yumusak(0.25, 0.6, fbm(x * 24, 0.5, 61, 3))
      return {
        x,
        guc: (0.16 + 0.84 * Math.pow(ilerleme, 1.6)) * kesinti,
        faz: karma(i, 3, 4) * Math.PI * 2,
        hiz: 3 + 5 * karma(i, 5, 6),
        bas: ilerleme > 0.55,
      }
    })
    // Yanmış yamaçta tüten közler (sırt altında, oran uzayında)
    const korlar = Array.from({ length: 90 }, (_, i) => ({
      x: ATES_SOL - 0.03 + karma(i, 7, 8) * (ATES_BAS - ATES_SOL),
      d: Math.pow(karma(i, 9, 10), 1.6) * 0.075,
      faz: karma(i, 11, 12) * Math.PI * 2,
      guc: 0.3 + 0.7 * karma(i, 13, 14),
    }))

    let G = 0
    let Y = 0
    let dpr = 1
    let U = 40 // İHA birim boyu (css px)
    let tepeler: Float32Array[] = []
    let atesSirti = new Path2D()

    const SIRTLAR = [
      { taban: 0.68, genlik: 0.27, frekans: 3.2, tohum: 101, renk: '#141417' },
      { taban: 0.78, genlik: 0.25, frekans: 2.6, tohum: 211, renk: '#0f0f11' },
      { taban: 0.86, genlik: 0.2, frekans: 2.1, tohum: 307, renk: '#09090a' },
      { taban: 1.0, genlik: 0.1, frekans: 3.4, tohum: 401, renk: '#040405' },
    ]

    const tepe = (k: number, x: number) => {
      const t = tepeler[k]
      const f = Math.max(0, Math.min(t.length - 1.001, x / ADIM_PX))
      const i = Math.floor(f)
      return t[i] + (t[i + 1] - t[i]) * (f - i)
    }

    const sirtYolu = (k: number) => {
      const p = new Path2D()
      const t = tepeler[k]
      p.moveTo(0, Y + 2)
      for (let i = 0; i < t.length; i++) p.lineTo(i * ADIM_PX, t[i])
      p.lineTo(G + 2, Y + 2)
      p.closePath()
      return p
    }

    const tepeCizgisi = (z: CanvasRenderingContext2D, k: number) => {
      const t = tepeler[k]
      z.beginPath()
      for (let i = 0; i < t.length; i++) {
        if (i === 0) z.moveTo(0, t[0])
        else z.lineTo(i * ADIM_PX, t[i])
      }
    }

    /** Sırtın içine, tepe çizgisini giderek yumuşayan izlerle izleyen katman çizgileri. */
    const katmanCizgileri = (z: CanvasRenderingContext2D, k: number, renk: (j: number) => string, genislik: number) => {
      const t = tepeler[k]
      for (let j = 1; j <= 8; j++) {
        const pencere = 1 + j * 3
        const derinlik = Y * 0.011 * j * (1 + 0.32 * j)
        z.beginPath()
        for (let i = 0; i < t.length; i++) {
          let top = 0
          let say = 0
          for (let q = -pencere; q <= pencere; q += 2) {
            top += t[Math.max(0, Math.min(t.length - 1, i + q))]
            say++
          }
          const y = top / say + derinlik
          if (i === 0) z.moveTo(0, y)
          else z.lineTo(i * ADIM_PX, y)
        }
        z.strokeStyle = renk(j)
        z.lineWidth = genislik
        z.stroke()
      }
    }

    // Yörünge geometrisi
    const yorunge = () => ({ cx: G * 0.5, cy: Y * 1.67, rx: G * 1.2, ry: Y * 1.54 })
    const PHI_SOL = Math.acos(-0.483)
    const PHI_SAG = Math.acos(0.483)

    const sahneKur = () => {
      for (const t of [zemin, onDag, vurgu]) {
        t.width = tuval.width
        t.height = tuval.height
      }
      // sırt profilleri
      const n = Math.ceil(G / ADIM_PX) + 2
      tepeler = SIRTLAR.map((s, k) => {
        const t = new Float32Array(n)
        for (let i = 0; i < n; i++) {
          const u = (i * ADIM_PX) / G
          // büyük kütle (belirgin doruklar) + sırtlı ayrıntı
          const kutle = yumusak(0.22, 0.78, fbm(u * s.frekans + k * 3.7, 0.5, s.tohum, 2))
          let h = 0.78 * kutle + 0.22 * sirt(u * s.frekans * 3.1, s.tohum + 9)
          if (k === 2) {
            h = 0.45 * h + 0.25
            h += 0.62 * Math.exp(-Math.pow((u - 0.75) / 0.11, 2)) // cephenin önündeki karanlık sırt
            h += 0.18 * Math.exp(-Math.pow((u - 0.32) / 0.2, 2))
          }
          t[i] = Y * (s.taban - s.genlik * h)
        }
        return t
      })
      atesSirti = sirtYolu(2)

      const z = zemin.getContext('2d')!
      z.setTransform(dpr, 0, 0, dpr, 0, 0)
      const gok = z.createLinearGradient(0, 0, 0, Y)
      gok.addColorStop(0, '#000000')
      gok.addColorStop(0.42, '#030304')
      gok.addColorStop(0.7, '#0b0b0d')
      gok.addColorStop(1, '#0e0e10')
      z.fillStyle = gok
      z.fillRect(0, 0, G, Y)

      // yıldızlar: yukarıda yoğun, ufka doğru seyrek
      const yr = mulberry(77)
      for (let i = 0; i < 170; i++) {
        const x = yr() * G
        const y = Math.pow(yr(), 1.7) * Y * 0.6
        const a = (0.12 + 0.55 * yr()) * (1 - y / (Y * 0.65))
        z.fillStyle = `rgba(236,236,240,${a})`
        const r = yr() < 0.08 ? 1.1 : 0.55
        z.beginPath()
        z.arc(x, y, r, 0, Math.PI * 2)
        z.fill()
      }

      // yörünge yayları: kenarlarda sönen ince çizgiler
      const o = yorunge()
      const yay = z.createLinearGradient(0, 0, G, 0)
      yay.addColorStop(0, 'rgba(236,236,240,0)')
      yay.addColorStop(0.5, 'rgba(236,236,240,0.26)')
      yay.addColorStop(1, 'rgba(236,236,240,0)')
      z.strokeStyle = yay
      z.lineWidth = 0.9
      z.beginPath()
      z.ellipse(o.cx, o.cy, o.rx, o.ry, 0, Math.PI + 0.9, Math.PI * 2 - 0.9)
      z.stroke()
      z.setLineDash([2, 7])
      z.lineWidth = 0.6
      z.beginPath()
      z.ellipse(o.cx, o.cy + Y * 0.035, o.rx * 1.03, o.ry, 0, Math.PI + 0.9, Math.PI * 2 - 0.9)
      z.stroke()
      z.setLineDash([])

      // arka sırtlar ve ateş sırtı: pus, dolgu, ay ışığı kenarı, katman çizgileri
      for (let k = 0; k < 3; k++) {
        const t = tepeler[k]
        let enUst = Y
        for (let i = 0; i < t.length; i++) enUst = Math.min(enUst, t[i])
        const pus = z.createLinearGradient(0, enUst - Y * 0.12, 0, enUst + Y * 0.05)
        pus.addColorStop(0, 'rgba(40,40,46,0)')
        pus.addColorStop(1, `rgba(40,40,46,${0.18 - k * 0.04})`)
        z.fillStyle = pus
        z.fillRect(0, enUst - Y * 0.12, G, Y * 0.17)

        const yol = sirtYolu(k)
        z.fillStyle = SIRTLAR[k].renk
        z.fill(yol)
        z.save()
        z.clip(yol)
        const carpan = [0.7, 0.85, 1][k]
        katmanCizgileri(z, k, (j) => `rgba(236,236,240,${(0.085 - 0.008 * j) * carpan})`, Math.max(0.5, 1 / dpr))
        z.restore()
        tepeCizgisi(z, k)
        z.strokeStyle = `rgba(236,236,240,${0.13 - k * 0.025})`
        z.lineWidth = 0.9
        z.stroke()
      }

      // en ön sırt + kenar kararması (duman ve alevlerin önüne biner)
      const d = onDag.getContext('2d')!
      d.setTransform(dpr, 0, 0, dpr, 0, 0)
      const onYol = sirtYolu(3)
      d.fillStyle = SIRTLAR[3].renk
      d.fill(onYol)
      d.save()
      d.clip(onYol)
      katmanCizgileri(d, 3, (j) => `rgba(236,236,240,${0.06 - 0.006 * j})`, Math.max(0.5, 1 / dpr))
      d.restore()
      tepeCizgisi(d, 3)
      d.strokeStyle = 'rgba(236,236,240,0.08)'
      d.lineWidth = 0.9
      d.stroke()
      const vin = d.createRadialGradient(G / 2, Y * 0.48, Math.min(G, Y) * 0.4, G / 2, Y / 2, Math.hypot(G, Y) * 0.62)
      vin.addColorStop(0, 'rgba(0,0,0,0)')
      vin.addColorStop(1, 'rgba(0,0,0,0.55)')
      d.fillStyle = vin
      d.fillRect(0, 0, G, Y)

      // tarama izinde aydınlanacak amber katman çizgileri (ateş sırtı)
      const v = vurgu.getContext('2d')!
      v.setTransform(dpr, 0, 0, dpr, 0, 0)
      v.save()
      v.clip(atesSirti)
      katmanCizgileri(v, 2, (j) => `rgba(242,184,74,${0.95 - j * 0.07})`, 1)
      v.restore()
      tepeCizgisi(v, 2)
      v.strokeStyle = 'rgba(255,214,150,1)'
      v.lineWidth = 1.4
      v.stroke()
    }

    const boyutla = () => {
      const r = tuval.getBoundingClientRect()
      G = Math.max(1, r.width)
      Y = Math.max(1, r.height)
      dpr = kayitModu ? 1 : Math.min(window.devicePixelRatio || 1, 2.5)
      tuval.width = Math.round(G * dpr)
      tuval.height = Math.round(Y * dpr)
      U = Math.min(G * 0.105, Y * 0.15)
      sahneKur()
    }

    // ---------- Duman ve kıvılcımlar (oran uzayında) ----------

    const dumanlar: Duman[] = []
    const kivilcimlar: Kivilcim[] = []
    let dumanBirikim = 0
    let kivilcimBirikim = 0

    const alevTabani = (x: number) => tepe(2, x * G) / Y + 0.004

    const parcacikGuncelle = (dt: number) => {
      dumanBirikim += dt * 15
      while (dumanBirikim > 1 && dumanlar.length < DUMAN_EN_COK) {
        dumanBirikim -= 1
        const a = alevler[Math.min(ALEV_SAYISI - 1, Math.floor(Math.pow(rnd(), 0.55) * ALEV_SAYISI))]
        dumanlar.push({
          x: a.x + (rnd() - 0.5) * 0.01,
          y: alevTabani(a.x) - 0.01,
          vy: -(0.035 + 0.03 * rnd()) * (0.6 + 0.6 * a.guc),
          yas: 0,
          omur: 8 + 5 * rnd(),
          boy: 0.8 + 0.5 * rnd(),
          donus: rnd() * Math.PI * 2,
          tur: (rnd() * 4) | 0,
        })
      }
      if (dumanBirikim > 1) dumanBirikim = 1
      for (let k = dumanlar.length - 1; k >= 0; k--) {
        const d = dumanlar[k]
        d.yas += dt
        if (d.yas >= d.omur) {
          dumanlar.splice(k, 1)
          continue
        }
        const yukselis = Math.max(0, alevTabani(d.x) - d.y)
        d.x += (0.006 + 0.07 * yukselis + 0.004 * Math.sin(d.yas * 0.8 + d.donus)) * dt // rüzgâr yükseldikçe artar
        d.y += d.vy * dt * (1 - 0.45 * Math.min(1, yukselis * 2))
        d.donus += dt * 0.06
      }

      kivilcimBirikim += dt * 30
      while (kivilcimBirikim > 1 && kivilcimlar.length < KIVILCIM_EN_COK) {
        kivilcimBirikim -= 1
        const a = alevler[Math.min(ALEV_SAYISI - 1, Math.floor(Math.pow(rnd(), 0.4) * ALEV_SAYISI))]
        kivilcimlar.push({
          x: a.x,
          y: alevTabani(a.x) - 0.02 * a.guc,
          vx: 0.015 + 0.045 * rnd(),
          vy: -(0.05 + 0.1 * rnd()),
          yas: 0,
          omur: 1.2 + 1.6 * rnd(),
          faz: rnd() * 10,
        })
      }
      if (kivilcimBirikim > 1) kivilcimBirikim = 1
      for (let k = kivilcimlar.length - 1; k >= 0; k--) {
        const p = kivilcimlar[k]
        p.yas += dt
        if (p.yas >= p.omur) {
          kivilcimlar.splice(k, 1)
          continue
        }
        p.vx += Math.sin(p.yas * 7 + p.faz) * 0.05 * dt
        p.vy += 0.025 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
      }
    }

    // ---------- İHA izdüşümü ----------

    const IHA_GORUS = 0.38 // kamera yükselim açısı (aşağı bakış)
    const cosE = Math.cos(IHA_GORUS)
    const sinE = Math.sin(IHA_GORUS)
    const AY_ISIGI: V3 = (() => {
      const v: V3 = [-0.35, -0.55, 0.76]
      const n = Math.hypot(...v)
      return [v[0] / n, v[1] / n, v[2] / n]
    })()
    const ATES_ISIGI: V3 = [-0.2, -0.3, -0.93]

    interface Poz {
      ux: number
      uy: number
      yalpa: number
      sapma: number
      ekranAci: number
    }

    const dondur = (p: V3, poz: Poz): V3 => {
      const cr = Math.cos(poz.yalpa)
      const sr = Math.sin(poz.yalpa)
      const y1 = p[1] * cr - p[2] * sr
      const z1 = p[1] * sr + p[2] * cr
      const cs = Math.cos(poz.sapma)
      const ss = Math.sin(poz.sapma)
      return [p[0] * cs - y1 * ss, p[0] * ss + y1 * cs, z1]
    }

    const ekrana = (w: V3, poz: Poz) => {
      const lx = w[0]
      const ly = -(w[2] * cosE + w[1] * sinE)
      const ca = Math.cos(poz.ekranAci)
      const sa = Math.sin(poz.ekranAci)
      return { x: poz.ux + U * (lx * ca - ly * sa), y: poz.uy + U * (lx * sa + ly * ca) }
    }

    const nokta = (p: V3, poz: Poz) => ekrana(dondur(p, poz), poz)

    const ihaCiz = (poz: Poz, an: number, atesIsik: number) => {
      const c = ctx
      // pervane diski (kuyrukta, gövdenin ardında)
      c.beginPath()
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2
        const p = nokta([-1.03, Math.cos(a) * 0.2, Math.sin(a) * 0.2], poz)
        if (k === 0) c.moveTo(p.x, p.y)
        else c.lineTo(p.x, p.y)
      }
      c.closePath()
      c.fillStyle = 'rgba(210,210,216,0.07)'
      c.fill()
      c.strokeStyle = 'rgba(236,236,240,0.16)'
      c.lineWidth = 0.7
      c.stroke()
      const p0 = nokta([-1.03, 0, 0], poz)
      for (const kol of [0, Math.PI]) {
        const a = an * 37 + kol
        const p1 = nokta([-1.03, Math.cos(a) * 0.2, Math.sin(a) * 0.2], poz)
        c.strokeStyle = 'rgba(236,236,240,0.2)'
        c.lineWidth = 1
        c.beginPath()
        c.moveTo(p0.x, p0.y)
        c.lineTo(p1.x, p1.y)
        c.stroke()
      }

      // yüzeyler: döndür, normal, ışık, ressam sıralaması
      const cizilecek: { yol: { x: number; y: number }[]; d: number; renk: string }[] = []
      for (const yz of IHA_MODELI) {
        const w = yz.noktalar.map((p) => dondur(p, poz))
        const a = w[0]
        const b = w[1]
        const cc = w[2]
        const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const e2: V3 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]]
        let n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
        const nl = Math.hypot(...n) || 1
        n = [n[0] / nl, n[1] / nl, n[2] / nl]
        let mx = 0
        let my = 0
        let mz = 0
        for (const p of w) {
          mx += p[0]
          my += p[1]
          mz += p[2]
        }
        mx /= w.length
        my /= w.length
        mz /= w.length
        if (yz.eksen) {
          const e = dondur(yz.eksen, poz)
          const dis = (mx - e[0]) * n[0] + (my - e[1]) * n[1] + (mz - e[2]) * n[2]
          if (dis < 0) n = [-n[0], -n[1], -n[2]]
          if (n[1] * cosE - n[2] * sinE >= 0.02) continue // arka yüz
        } else if (n[1] * cosE - n[2] * sinE > 0) {
          n = [-n[0], -n[1], -n[2]] // ince levha: kameraya dönük yüzü göster
        }
        const isik = Math.max(0, n[0] * AY_ISIGI[0] + n[1] * AY_ISIGI[1] + n[2] * AY_ISIGI[2])
        const ates = Math.max(0, n[0] * ATES_ISIGI[0] + n[1] * ATES_ISIGI[1] + n[2] * ATES_ISIGI[2]) * atesIsik
        const parlak = Math.pow(isik, 1.25) * (yz.tur === 'govde' ? 1 : 0.92)
        const r = Math.min(255, 24 + 214 * parlak + 150 * ates)
        const g = Math.min(255, 25 + 212 * parlak + 58 * ates)
        const bb = Math.min(255, 28 + 210 * parlak + 30 * ates)
        cizilecek.push({
          yol: w.map((p) => ekrana(p, poz)),
          d: my * cosE - mz * sinE,
          renk: `rgb(${r | 0},${g | 0},${bb | 0})`,
        })
      }
      cizilecek.sort((a, b) => b.d - a.d)
      c.lineJoin = 'round'
      for (const p of cizilecek) {
        c.beginPath()
        p.yol.forEach((q, k) => (k === 0 ? c.moveTo(q.x, q.y) : c.lineTo(q.x, q.y)))
        c.closePath()
        c.fillStyle = p.renk
        c.fill()
        c.strokeStyle = p.renk
        c.lineWidth = 0.7
        c.stroke()
      }

      // keskin üst kenar ışığı: sırt çizgisi, kanat ve kuyruk hücum kenarları
      c.strokeStyle = 'rgba(255,255,255,0.9)'
      c.lineWidth = 1.2
      c.lineCap = 'round'
      c.beginPath()
      GOVDE_ISTASYON.forEach((_, i) => {
        const q = nokta(govdeNoktasi(i, 2), poz)
        if (i === 0) c.moveTo(q.x, q.y)
        else c.lineTo(q.x, q.y)
      })
      for (const yon of [-1, 1]) {
        const a = nokta([0.2, yon * 0.1, 0.035], poz)
        const b = nokta([0.04, yon * 1.32, 0.13], poz)
        c.moveTo(a.x, a.y)
        c.lineTo(b.x, b.y)
        const t0 = nokta([-0.66, yon * 0.03, 0.04], poz)
        const t1 = nokta([-0.88, yon * 0.34, 0.3], poz)
        c.moveTo(t0.x, t0.y)
        c.lineTo(t1.x, t1.y)
      }
      c.stroke()

      // gövde altı gimbal: koyu küre, amber mercek
      const gimbal = nokta([0.48, 0, -0.13], poz)
      c.fillStyle = '#141416'
      c.beginPath()
      c.arc(gimbal.x, gimbal.y, U * 0.07, 0, Math.PI * 2)
      c.fill()
      c.strokeStyle = 'rgba(236,236,240,0.35)'
      c.lineWidth = 0.7
      c.stroke()
      c.globalCompositeOperation = 'lighter'
      c.globalAlpha = 0.9
      c.drawImage(isikAmber, gimbal.x - U * 0.09, gimbal.y - U * 0.09, U * 0.18, U * 0.18)

      // kanat ucu flaşları: çift çakma
      const f = kesir(an * 0.85)
      const cakma = f < 0.06 ? 1 - f / 0.06 : f > 0.16 && f < 0.22 ? 1 - (f - 0.16) / 0.06 : 0
      for (const yon of [-1, 1]) {
        const q = nokta([-0.04, yon * 1.33, 0.13], poz)
        const r = U * (0.12 + 0.42 * cakma)
        c.globalCompositeOperation = 'lighter'
        c.globalAlpha = Math.min(1, 0.6 + 0.5 * cakma)
        c.drawImage(isikAmber, q.x - r, q.y - r, r * 2, r * 2)
        if (cakma > 0) {
          const R = r * 2.2
          c.globalAlpha = cakma * 0.45
          c.drawImage(isikAmber, q.x - R, q.y - R, R * 2, R * 2)
        }
        c.globalAlpha = 1
        c.globalCompositeOperation = 'source-over'
        c.fillStyle = '#ffe6b8'
        c.beginPath()
        c.arc(q.x, q.y, 1.3 + cakma * 0.8, 0, Math.PI * 2)
        c.fill()
      }
      c.globalCompositeOperation = 'source-over'
      c.globalAlpha = 1
    }

    // ---------- Uydu ----------

    const uyduCiz = (x: number, y: number, aci: number, an: number) => {
      const c = ctx
      const S = Math.min(G, Y) * 0.034
      c.save()
      c.translate(x, y)
      c.rotate(aci)
      // gövdeyle paneller arası kol
      c.strokeStyle = 'rgba(236,236,240,0.6)'
      c.lineWidth = 0.8
      c.beginPath()
      c.moveTo(-S * 1.6, 0)
      c.lineTo(S * 1.6, 0)
      c.stroke()
      // güneş panelleri
      for (const yon of [-1, 1]) {
        const x0 = yon < 0 ? -S * 2.95 : S * 0.55
        c.fillStyle = '#1a1c21'
        c.fillRect(x0, -S * 0.36, S * 2.4, S * 0.72)
        c.strokeStyle = 'rgba(236,236,240,0.18)'
        c.lineWidth = 0.5
        c.beginPath()
        for (let k = 1; k < 5; k++) {
          c.moveTo(x0 + (k / 5) * S * 2.4, -S * 0.36)
          c.lineTo(x0 + (k / 5) * S * 2.4, S * 0.36)
        }
        c.moveTo(x0, 0)
        c.lineTo(x0 + S * 2.4, 0)
        c.stroke()
        c.strokeStyle = 'rgba(236,236,240,0.7)'
        c.lineWidth = 0.7
        c.strokeRect(x0, -S * 0.36, S * 2.4, S * 0.72)
        // panelde gezen parıltı
        const p = kesir(an * 0.08 + (yon > 0 ? 0.5 : 0))
        const gx = x0 + p * S * 2.4
        const gr = c.createLinearGradient(gx - S * 0.5, 0, gx + S * 0.5, 0)
        gr.addColorStop(0, 'rgba(236,236,240,0)')
        gr.addColorStop(0.5, 'rgba(236,236,240,0.22)')
        gr.addColorStop(1, 'rgba(236,236,240,0)')
        c.fillStyle = gr
        c.fillRect(x0, -S * 0.36, S * 2.4, S * 0.72)
      }
      // gövde
      const gv = c.createLinearGradient(0, -S * 0.42, 0, S * 0.42)
      gv.addColorStop(0, '#f2f2f4')
      gv.addColorStop(1, '#7c7d82')
      c.fillStyle = gv
      c.fillRect(-S * 0.38, -S * 0.42, S * 0.76, S * 0.84)
      c.strokeStyle = 'rgba(0,0,0,0.5)'
      c.lineWidth = 0.6
      c.strokeRect(-S * 0.38, -S * 0.42, S * 0.76, S * 0.84)
      // yere bakan algılayıcı
      c.fillStyle = '#2a2b30'
      c.beginPath()
      c.ellipse(0, S * 0.5, S * 0.24, S * 0.1, 0, 0, Math.PI * 2)
      c.fill()
      c.globalCompositeOperation = 'lighter'
      c.globalAlpha = 0.55 + 0.45 * Math.max(0, Math.sin(an * 2.2))
      c.drawImage(isikAtes, -S * 0.3, S * 0.2, S * 0.6, S * 0.6)
      c.restore()
      c.globalCompositeOperation = 'source-over'
      c.globalAlpha = 1
    }

    // ---------- Çizim ----------

    const rotaTaban = (x: number) => Y * (0.35 - 0.025 * yumusak(0, 0.35, x / G) + 0.12 * yumusak(0.35, 1.05, x / G))

    const ciz = (an: number) => {
      const c = ctx
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.globalAlpha = 1
      c.globalCompositeOperation = 'source-over'
      c.drawImage(zemin, 0, 0)
      c.setTransform(dpr, 0, 0, dpr, 0, 0)

      const atesX0 = ATES_SOL * G
      const atesX1 = ATES_BAS * G
      const nefes = 0.85 + 0.1 * Math.sin(an * 1.7) + 0.05 * Math.sin(an * 5.3)

      // --- uydu ve kızılötesi huzme ---
      const o = yorunge()
      const ilerleme = kesir(an / YORUNGE_SN)
      const phi = PHI_SOL + (PHI_SAG - PHI_SOL) * ilerleme
      const sx = o.cx + o.rx * Math.cos(phi)
      const sy = o.cy - o.ry * Math.sin(phi)
      const uyduAci = Math.atan2(o.ry * Math.cos(phi), o.rx * Math.sin(phi)) // φ azalırken yay teğeti
      const huzmeAlfa = yumusak(-0.04, 0.12, sx / G) * yumusak(1.04, 0.88, sx / G)

      // uydunun ardında sönen yörünge izi
      c.lineCap = 'round'
      for (let k = 0; k < 24; k++) {
        const a0 = phi + k * 0.006
        const a1 = phi + (k + 1) * 0.006
        c.strokeStyle = `rgba(236,236,240,${0.5 * Math.pow(1 - k / 24, 1.5)})`
        c.lineWidth = 1.1
        c.beginPath()
        c.moveTo(o.cx + o.rx * Math.cos(a0), o.cy - o.ry * Math.sin(a0))
        c.lineTo(o.cx + o.rx * Math.cos(a1), o.cy - o.ry * Math.sin(a1))
        c.stroke()
      }

      const yerSol = { x: atesX0, y: tepe(2, atesX0) }
      const yerSag = { x: atesX1, y: tepe(2, atesX1) }
      const tf = kesir(an / TARAMA_SN)
      if (huzmeAlfa > 0.01) {
        const h = c.createLinearGradient(sx, sy, (yerSol.x + yerSag.x) / 2, (yerSol.y + yerSag.y) / 2)
        h.addColorStop(0, `rgba(236,90,58,${0.13 * huzmeAlfa})`)
        h.addColorStop(0.7, `rgba(236,90,58,${0.035 * huzmeAlfa})`)
        h.addColorStop(1, `rgba(236,90,58,${0.07 * huzmeAlfa})`)
        c.globalCompositeOperation = 'screen'
        c.fillStyle = h
        c.beginPath()
        c.moveTo(sx, sy)
        c.lineTo(yerSol.x, yerSol.y)
        c.lineTo(yerSag.x, yerSag.y)
        c.closePath()
        c.fill()
        // huzme kenarları ve inen tarama bandı
        c.strokeStyle = `rgba(236,90,58,${0.2 * huzmeAlfa})`
        c.lineWidth = 0.6
        c.beginPath()
        c.moveTo(sx, sy)
        c.lineTo(yerSol.x, yerSol.y)
        c.moveTo(sx, sy)
        c.lineTo(yerSag.x, yerSag.y)
        c.stroke()
        const bf = Math.pow(tf, 1.4)
        c.strokeStyle = `rgba(255,210,138,${0.55 * huzmeAlfa * (0.3 + 0.7 * bf)})`
        c.lineWidth = 1.2
        c.beginPath()
        c.moveTo(sx + (yerSol.x - sx) * bf, sy + (yerSol.y - sy) * bf)
        c.lineTo(sx + (yerSag.x - sx) * bf, sy + (yerSag.y - sy) * bf)
        c.stroke()
        c.globalCompositeOperation = 'source-over'
      }
      uyduCiz(sx, sy, uyduAci, an)

      // --- ateşin gökyüzüne vurduğu sıcak ışık ---
      c.globalCompositeOperation = 'lighter'
      const ortaX = (atesX0 + atesX1 * 2) / 3
      const ortaY = tepe(2, ortaX)
      const parilti = c.createRadialGradient(ortaX, ortaY, 0, ortaX, ortaY, G * 0.5)
      parilti.addColorStop(0, `rgba(236,90,58,${0.16 * nefes})`)
      parilti.addColorStop(0.5, `rgba(236,90,58,${0.05 * nefes})`)
      parilti.addColorStop(1, 'rgba(236,90,58,0)')
      c.fillStyle = parilti
      c.fillRect(0, 0, G, Y)
      // sırt yamacına düşen ateş ışığı ve közler
      c.save()
      c.clip(atesSirti)
      const yamac = c.createRadialGradient(atesX1 * 0.85, ortaY + Y * 0.02, 0, atesX1 * 0.85, ortaY + Y * 0.02, G * 0.32)
      yamac.addColorStop(0, `rgba(236,90,58,${0.2 * nefes})`)
      yamac.addColorStop(1, 'rgba(236,90,58,0)')
      c.fillStyle = yamac
      c.fillRect(0, 0, G, Y)
      for (const k of korlar) {
        const x = k.x * G
        const y = tepe(2, x) + k.d * Y
        const a = k.guc * (0.45 + 0.55 * Math.max(0, Math.sin(an * 1.3 + k.faz)))
        const r = 2 + 4 * a
        c.globalAlpha = a * 0.8
        c.drawImage(isikAtes, x - r, y - r, r * 2, r * 2)
      }
      c.restore()
      c.globalAlpha = 1
      c.globalCompositeOperation = 'source-over'

      // --- duman sütunları ---
      for (const d of dumanlar) {
        const yasO = d.yas / d.omur
        const a = Math.sin(Math.PI * Math.min(1, yasO * 1.1)) * (1 - yasO * 0.35)
        const r = (0.018 + 0.11 * Math.pow(yasO, 0.7)) * d.boy * Y
        c.save()
        c.translate(d.x * G, d.y * Y)
        c.rotate(d.donus)
        c.globalAlpha = 0.3 * a
        c.drawImage(duman.gri[d.tur], -r, -r, r * 2, r * 2)
        const sicak = Math.max(0, 1 - Math.max(0, alevTabani(d.x) - d.y) * 5)
        if (sicak > 0) {
          c.globalCompositeOperation = 'lighter'
          c.globalAlpha = 0.34 * sicak * a * nefes
          c.drawImage(duman.sicak[d.tur], -r, -r, r * 2, r * 2)
          c.globalCompositeOperation = 'source-over'
        }
        c.restore()
      }
      c.globalAlpha = 1

      // --- alev hattı ---
      c.globalCompositeOperation = 'lighter'
      c.beginPath()
      for (let x = atesX0; x <= atesX1; x += ADIM_PX) {
        if (x === atesX0) c.moveTo(x, tepe(2, x))
        else c.lineTo(x, tepe(2, x))
      }
      c.strokeStyle = `rgba(255,150,62,${0.55 * nefes})`
      c.lineWidth = 1.6
      c.stroke()
      const olcekH = Y * 0.075
      for (const a of alevler) {
        const x = a.x * G
        const y = tepe(2, x) + 2
        const titresim = 0.62 + 0.24 * Math.sin(an * a.hiz + a.faz) + 0.14 * Math.sin(an * 1.9 + a.x * 40)
        const h = olcekH * a.guc * titresim * (a.bas ? 1 : 0.75) + 2
        const w = h * 0.62 + 3
        c.save()
        c.translate(x, y)
        c.transform(1, 0, -0.32 - 0.08 * Math.sin(an * 0.9 + a.faz), 1, 0, 0) // rüzgârla sağa eğilme
        c.globalAlpha = Math.min(1, 0.5 + a.guc)
        c.drawImage(a.bas ? alevBas : alevKanat, -w / 2, -h, w, h)
        c.restore()
        if (a.bas && a.guc > 0.5) {
          const r = h * 0.9
          c.globalAlpha = 0.22 * titresim
          c.drawImage(isikAtes, x - r, y - r * 0.9, r * 2, r * 2)
        }
      }
      c.globalAlpha = 1
      // kıvılcımlar
      for (const p of kivilcimlar) {
        const oran = p.yas / p.omur
        const a = Math.pow(1 - oran, 1.1) * (0.6 + 0.4 * Math.sin(an * 24 + p.faz))
        if (a < 0.03) continue
        const x = p.x * G
        const y = p.y * Y
        c.globalAlpha = a
        c.strokeStyle = sicaklikRengi(0.95 - 0.5 * oran)
        c.lineWidth = 1.1
        c.beginPath()
        c.moveTo(x - p.vx * G * 0.04, y - p.vy * Y * 0.04)
        c.lineTo(x, y)
        c.stroke()
      }
      c.globalAlpha = 1
      c.globalCompositeOperation = 'source-over'

      // --- en ön sırt ve kenar kararması ---
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.drawImage(onDag, 0, 0)
      c.setTransform(dpr, 0, 0, dpr, 0, 0)

      // --- termal tespit kilit halkaları (huzme yere değince atar) ---
      for (let i = 0; i < TESPITLER.length; i++) {
        const x = TESPITLER[i] * G
        const y = tepe(2, x) - Y * 0.012
        const yas = kesir(tf + 0.04 - i * 0.03)
        const rx = Math.max(10, G * 0.018) * (1 + 1.6 * yas)
        c.globalAlpha = Math.pow(1 - yas, 1.5) * 0.85 * (0.35 + 0.65 * huzmeAlfa)
        c.strokeStyle = 'rgb(255,210,138)'
        c.lineWidth = 1.1
        c.beginPath()
        c.ellipse(x, y, rx, rx * 0.38, 0, 0, Math.PI * 2)
        c.stroke()
        // sabit kilit köşeleri
        const k = Math.max(9, G * 0.015)
        const m = k * 0.45
        c.globalAlpha = 0.55 + 0.25 * huzmeAlfa
        c.strokeStyle = '#f2b84a'
        c.lineWidth = 1
        c.beginPath()
        for (const [dx, dy] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          c.moveTo(x + dx * k, y + (dy * k - dy * m) * 0.7)
          c.lineTo(x + dx * k, y + dy * k * 0.7)
          c.lineTo(x + dx * k - dx * m, y + dy * k * 0.7)
        }
        c.stroke()
        c.globalAlpha = 1
        c.fillStyle = '#ffe6b8'
        c.beginPath()
        c.arc(x, y, 1.4, 0, Math.PI * 2)
        c.fill()
      }

      // --- İHA pozu ---
      const ux = G * (0.42 + 0.025 * Math.sin(an * 0.21))
      const uy = rotaTaban(ux) + Y * 0.016 * Math.sin(an * 0.33 + 1)
      const tasma = uy - rotaTaban(ux)
      const rotaY = (x: number) => rotaTaban(x) + tasma * Math.exp(-Math.pow((x - ux) / (G * 0.22), 2))
      const egim = Math.atan2(rotaY(ux + 4) - rotaY(ux - 4), 8)
      const poz: Poz = {
        ux,
        uy,
        yalpa: -0.14 + 0.09 * Math.cos(an * 0.33 + 1),
        sapma: -0.42 + 0.05 * Math.sin(an * 0.21),
        ekranAci: egim * 0.9,
      }

      // --- rota: ileride kesikli, arkada sönen iz ---
      c.lineCap = 'round'
      c.beginPath()
      for (let x = ux; x <= G + 10; x += 4) {
        if (x === ux) c.moveTo(x, rotaY(x))
        else c.lineTo(x, rotaY(x))
      }
      c.setLineDash([5, 7])
      c.lineDashOffset = -an * 16
      c.strokeStyle = 'rgba(242,184,74,0.55)'
      c.lineWidth = 1.1
      c.stroke()
      c.setLineDash([])
      const izUzun = G * 0.36
      const kuyruk = nokta([-1.0, 0, 0], poz)
      const kay = kuyruk.y - rotaY(kuyruk.x)
      for (const katman of [0, 1]) {
        c.globalCompositeOperation = katman === 0 ? 'lighter' : 'source-over'
        for (let d = 0; d < izUzun; d += 4) {
          const sonum = Math.pow(1 - d / izUzun, 1.3)
          const x0 = kuyruk.x - d
          const x1 = kuyruk.x - d - 4
          const y0 = rotaY(x0) + kay * (1 - d / izUzun)
          const y1 = rotaY(x1) + kay * (1 - (d + 4) / izUzun)
          c.globalAlpha = katman === 0 ? sonum * 0.2 : sonum * 0.9
          c.strokeStyle = katman === 0 ? '#f2b84a' : d < izUzun * 0.2 ? '#ffd28a' : '#f2b84a'
          c.lineWidth = katman === 0 ? 6 * (0.4 + 0.6 * sonum) : 0.9 + 1.2 * sonum
          c.beginPath()
          c.moveTo(x0, y0)
          c.lineTo(x1, y1)
          c.stroke()
        }
      }
      c.globalCompositeOperation = 'source-over'
      c.globalAlpha = 1

      // --- İHA tarama konisi: cephenin önündeki karanlık sırta ---
      const hx = G * (0.72 + 0.045 * Math.sin(an * 0.5))
      const hy = tepe(2, hx) + Y * 0.04
      const rx = G * 0.075
      const ry = Y * 0.028
      const kaynak = nokta([0.48, 0, -0.13], poz)
      let enAz = Infinity
      let enCok = -Infinity
      let pAz = { x: hx - rx, y: hy }
      let pCok = { x: hx + rx, y: hy }
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2
        const p = { x: hx + Math.cos(a) * rx, y: hy + Math.sin(a) * ry }
        const aci = Math.atan2(p.y - kaynak.y, p.x - kaynak.x)
        if (aci < enAz) {
          enAz = aci
          pAz = p
        }
        if (aci > enCok) {
          enCok = aci
          pCok = p
        }
      }
      c.globalCompositeOperation = 'screen'
      const koni = c.createLinearGradient(kaynak.x, kaynak.y, hx, hy)
      koni.addColorStop(0, 'rgba(242,184,74,0.42)')
      koni.addColorStop(0.5, 'rgba(242,184,74,0.15)')
      koni.addColorStop(1, 'rgba(242,184,74,0.08)')
      c.fillStyle = koni
      c.beginPath()
      c.moveTo(kaynak.x, kaynak.y)
      c.lineTo(pAz.x, pAz.y)
      c.lineTo(pCok.x, pCok.y)
      c.closePath()
      c.fill()
      // koni içinde aşağı akan tarama çizgileri
      for (let j = 0; j < 4; j++) {
        const f = kesir(an * 0.7 + j / 4)
        c.strokeStyle = `rgba(255,214,150,${0.22 * Math.sin(Math.PI * f)})`
        c.lineWidth = 0.8
        c.beginPath()
        c.moveTo(kaynak.x + (pAz.x - kaynak.x) * f, kaynak.y + (pAz.y - kaynak.y) * f)
        c.lineTo(kaynak.x + (pCok.x - kaynak.x) * f, kaynak.y + (pCok.y - kaynak.y) * f)
        c.stroke()
      }
      const kenar = c.createLinearGradient(kaynak.x, kaynak.y, hx, hy)
      kenar.addColorStop(0, 'rgba(255,210,138,0.85)')
      kenar.addColorStop(1, 'rgba(255,210,138,0.15)')
      c.strokeStyle = kenar
      c.lineWidth = 1
      c.beginPath()
      c.moveTo(kaynak.x, kaynak.y)
      c.lineTo(pAz.x, pAz.y)
      c.moveTo(kaynak.x, kaynak.y)
      c.lineTo(pCok.x, pCok.y)
      c.stroke()
      // yerdeki iz: sırt yüzeyinde aydınlanan katman çizgileri
      c.save()
      c.beginPath()
      c.ellipse(hx, hy, rx * 1.15, ry * 2.4, 0, 0, Math.PI * 2)
      c.clip()
      c.clip(atesSirti)
      const ic = c.createRadialGradient(hx, hy, 0, hx, hy, rx * 1.15)
      ic.addColorStop(0, 'rgba(242,184,74,0.34)')
      ic.addColorStop(1, 'rgba(242,184,74,0.05)')
      c.fillStyle = ic
      c.fillRect(hx - rx * 1.2, hy - ry * 2.5, rx * 2.4, ry * 5)
      c.globalCompositeOperation = 'lighter'
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.drawImage(vurgu, 0, 0)
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
      const tx = hx + (kesir(an * 0.8) * 2 - 1) * rx * 1.15
      const tg = c.createLinearGradient(tx - rx * 0.3, 0, tx + 2, 0)
      tg.addColorStop(0, 'rgba(255,214,150,0)')
      tg.addColorStop(1, 'rgba(255,214,150,0.45)')
      c.fillStyle = tg
      c.fillRect(tx - rx * 0.3, hy - ry * 2.5, rx * 0.3 + 2, ry * 5)
      c.globalCompositeOperation = 'source-over'
      c.strokeStyle = 'rgba(242,184,74,0.75)'
      c.lineWidth = 1.1
      c.beginPath()
      c.ellipse(hx, hy, rx, ry, 0, 0, Math.PI * 2)
      c.stroke()
      c.restore()

      // --- İHA: koyu gökyüzünden ayıran çok hafif hale, sonra model ---
      const hale = c.createRadialGradient(ux, uy, 0, ux, uy, U * 1.7)
      hale.addColorStop(0, 'rgba(236,236,240,0.06)')
      hale.addColorStop(1, 'rgba(236,236,240,0)')
      c.fillStyle = hale
      c.fillRect(ux - U * 1.7, uy - U * 1.7, U * 3.4, U * 3.4)
      ihaCiz(poz, an, 0.55 * nefes)
    }

    // Durağan kare: uydu sol üstte, İHA cephenin önünü tarıyor
    const SAKIN_AN = YORUNGE_SN * 0.3 + 0.9

    boyutla()

    if (kayitModu) {
      for (let i = 0; i < 600; i++) parcacikGuncelle(1 / 60)
      let an = SAKIN_AN - 4
      const w = window as unknown as {
        __sahneKayit?: { tuval: HTMLCanvasElement; adim: (dt: number) => void; poster: () => void }
      }
      w.__sahneKayit = {
        tuval,
        adim(dt: number) {
          an += dt
          parcacikGuncelle(dt)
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
      for (let i = 0; i < 720; i++) parcacikGuncelle(1 / 60)
      ciz(SAKIN_AN)
      const ro = new ResizeObserver(() => {
        boyutla()
        ciz(SAKIN_AN)
      })
      ro.observe(tuval)
      return () => ro.disconnect()
    }

    for (let i = 0; i < 600; i++) parcacikGuncelle(1 / 60)
    let an = SAKIN_AN - 4
    let kare = 0
    let gorunur = true
    let onceki = 0
    let calisiyor = false

    const adim = (simdi: number) => {
      const dt = onceki ? Math.min(0.05, (simdi - onceki) / 1000) : 1 / 60
      onceki = simdi
      an += dt
      parcacikGuncelle(dt)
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
