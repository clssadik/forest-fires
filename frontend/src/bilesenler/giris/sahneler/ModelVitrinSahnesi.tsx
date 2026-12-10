import { useEffect, useRef } from 'react'

/*
 * Vitrin 01 (Hücresel otomat yayılım modeli) için yaşayan 2B sahne (yazısız).
 * İzometrik, patlatılmış üç katmanlı veri füzyonu yığını; saf <canvas>:
 *   alt   – 30 m yükseklik (DEM): yükseklik deformasyonlu tel kafes, gölgeli
 *           yamaç kabartması ve keskin kenarlı taban bloğu,
 *   orta  – saatlik rüzgâr: cam düzlem üstünde araziye göre bükülen akış
 *           çizgileri ve vektör okları, altta silik yakıt benekleri,
 *   üst   – 30 m hücresel otomat: 20 koşuluk olasılıksal yayılım (çekirdek,
 *           orta bant, kesikli belirsizlik sınırı), dalga dalga parlayan ve
 *           olasılıkla yükselen hücreler, tutuşma kıvılcımları.
 * Katmanları köşelerden ve aktif cepheden birleştiren ince dikey füzyon
 * hatlarında veri noktaları yukarı akar: arazi + hava → yayılım tahmini.
 * 16 sn'lik döngü; yığın hafifçe süzülür.
 */

// ---------- Sabitler ----------

const N = 64 // hücresel otomat ızgarası (N × N hücre)
const OLC = N / 40 // hücre biriminde verilen ölçüler 40'lık ızgaraya göre yazıldı
const V = N + 1 // köşe sayısı
const M = N * N
const K = 20 // topluluk koşu sayısı
const HUCRE_M = 30
const RELYEF_M = 150
const DONGU_SN = 16
const SON_SAAT = 24
const YAYILIM_PAYI = 0.86
const PENCERE = 0.4 // koşu varışının yumuşatma yarı genişliği (saat)
const RUZGAR_ACI = -0.62 // (u, v) düzleminde; ekranda sağa ve yukarı
const KOKEN = { x: 16, y: 43 } // tutuşma hücresi
const GOL = { x: 24 * OLC, y: 15 * OLC, rx: 4.6 * OLC, ry: 3 * OLC, aci: 0.5 } // yanmaz göl (hücre)
const PARCACIK = 380
const IZ = 9 // akış çizgisi iz uzunluğu
const KIVILCIM_KAPASITE = 260
const YOK = 999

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
  let frek = 1
  let norm = 0
  for (let i = 0; i < oktav; i++) {
    top += gen * degerGurultusu(x * frek, y * frek, t + i * 17)
    norm += gen
    gen *= 0.5
    frek *= 2.03
  }
  return top / norm
}

function sirtFbm(x: number, y: number, t: number, oktav: number) {
  let top = 0
  let gen = 0.55
  let frek = 1
  let agirlik = 1
  let norm = 0
  for (let i = 0; i < oktav; i++) {
    let n = 1 - Math.abs(2 * degerGurultusu(x * frek, y * frek, t + i * 31) - 1)
    n *= n
    n *= agirlik
    agirlik = Math.min(1, n * 1.6)
    top += n * gen
    norm += gen
    gen *= 0.5
    frek *= 2.1
  }
  return top / norm
}

function yumusak(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function mulberry(tohum: number) {
  let s = tohum >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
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

/** Sürekli hücre koordinatında göl maskesi (0..1). */
function golMaskesi(cx: number, cy: number) {
  const dx = cx - GOL.x
  const dy = cy - GOL.y
  const c = Math.cos(GOL.aci)
  const s = Math.sin(GOL.aci)
  const u = (dx * c + dy * s) / GOL.rx
  const v = (-dx * s + dy * c) / GOL.ry
  const d = Math.hypot(u, v) + (fbm(cx / (3 * OLC), cy / (3 * OLC), 401, 2) - 0.5) * 0.4
  return 1 - yumusak(0.85, 1.05, d)
}

// ---------- Anizotrop Dijkstra (16 komşu) ----------

const KOMSULAR: [number, number][] = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
  [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1],
]
const UZUNLUKLAR = KOMSULAR.map(([dx, dy]) => Math.hypot(dx, dy))

function dijkstra(hiz: (k: number, h: number, u: number, dx: number, dy: number) => number, kaynaklar: { k: number; t: number }[]) {
  const toa = new Float32Array(M).fill(Infinity)
  const kapali = new Uint8Array(M)
  const KAP = M * 17
  const yt = new Float64Array(KAP)
  const yk = new Int32Array(KAP)
  let n = 0
  const it = (t: number, k: number) => {
    let i = n++
    while (i > 0) {
      const p = (i - 1) >> 1
      if (yt[p] <= t) break
      yt[i] = yt[p]
      yk[i] = yk[p]
      i = p
    }
    yt[i] = t
    yk[i] = k
  }
  for (const s of kaynaklar) {
    if (s.t < toa[s.k]) toa[s.k] = s.t
    it(s.t, s.k)
  }
  while (n > 0) {
    const t = yt[0]
    const k = yk[0]
    n--
    if (n > 0) {
      const st = yt[n]
      const sk = yk[n]
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        if (l >= n) break
        const r = l + 1
        const c = r < n && yt[r] < yt[l] ? r : l
        if (yt[c] >= st) break
        yt[i] = yt[c]
        yk[i] = yk[c]
        i = c
      }
      yt[i] = st
      yk[i] = sk
    }
    if (kapali[k]) continue
    kapali[k] = 1
    const x = k % N
    const y = (k / N) | 0
    for (let j = 0; j < 16; j++) {
      const dx = KOMSULAR[j][0]
      const dy = KOMSULAR[j][1]
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue
      const h = ny * N + nx
      if (kapali[h]) continue
      const u = UZUNLUKLAR[j]
      const v = hiz(k, h, u, dx, dy)
      if (v <= 0) continue
      const yeni = t + u / v
      if (yeni < toa[h] && n < KAP) {
        toa[h] = yeni
        it(yeni, h)
      }
    }
  }
  return toa
}

// ---------- Model (bir kez hesaplanır) ----------

interface Model {
  yukseklik: Float32Array // V × V köşe, 0..1
  hucreZ: Float32Array // M, 0..1
  yakit: Float32Array // M, 0 = yanmaz
  gol: Float32Array // M, 0..1
  sirali: Float32Array // M × K, sıralı koşu varışları (saat)
  medyan: Float32Array // M
  titresim: Float32Array // M
  benek: Float32Array // M
}

let modelOnbellek: Model | null = null

function modelKur(): Model {
  if (modelOnbellek) return modelOnbellek

  // Arazi (köşelerde): yönlü sırtlar + tepe fbm
  const yukseklik = new Float32Array(V * V)
  const aci = -0.75
  const ca = Math.cos(aci)
  const sa = Math.sin(aci)
  let enAz = Infinity
  let enCok = -Infinity
  for (let j = 0; j < V; j++) {
    for (let i = 0; i < V; i++) {
      const u = i / N
      const v = j / N
      const wx = fbm(u * 1.4 + 2.3, v * 1.4 + 5.1, 13, 3) - 0.5
      const wy = fbm(u * 1.4 + 8.6, v * 1.4 + 0.7, 29, 3) - 0.5
      const rx = u * ca - v * sa + wx * 0.45
      const ry = u * sa + v * ca + wy * 0.45
      const z = 0.6 * sirtFbm(rx * 1.4, ry * 3.2, 43, 5) + 0.32 * fbm(u * 2.2, v * 2.2, 59, 4) + 0.18 * (1 - v)
      yukseklik[j * V + i] = z
      if (z < enAz) enAz = z
      if (z > enCok) enCok = z
    }
  }
  for (let i = 0; i < V * V; i++) yukseklik[i] = (yukseklik[i] - enAz) / (enCok - enAz)

  // Göl: köşelerde düzleştir
  let golSeviye = 0
  let golSay = 0
  const golKose = new Float32Array(V * V)
  for (let j = 0; j < V; j++) {
    for (let i = 0; i < V; i++) {
      const g = golMaskesi(i - 0.5, j - 0.5)
      golKose[j * V + i] = g
      if (g > 0.5) {
        golSeviye += yukseklik[j * V + i]
        golSay++
      }
    }
  }
  golSeviye = golSay ? (golSeviye / golSay) * 0.85 : 0.3
  for (let i = 0; i < V * V; i++) yukseklik[i] += (golSeviye - yukseklik[i]) * golKose[i]

  // Hücre yüksekliği, yakıt, göl
  const hucreZ = new Float32Array(M)
  const yakit = new Float32Array(M)
  const gol = new Float32Array(M)
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const c = y * N + x
      hucreZ[c] = (yukseklik[y * V + x] + yukseklik[y * V + x + 1] + yukseklik[(y + 1) * V + x] + yukseklik[(y + 1) * V + x + 1]) / 4
      const f = fbm(x / (7 * OLC) + 4.2, y / (7 * OLC) + 1.9, 77, 3)
      let yk = 0.55 + 1.0 * (f - 0.3) + 0.2 * (fbm(x / (2.5 * OLC), y / (2.5 * OLC), 91, 2) - 0.5)
      if (f < 0.3) yk = 0
      gol[c] = golMaskesi(x, y)
      if (gol[c] > 0.5) yk = 0
      if (hucreZ[c] > 0.86) yk *= 0.4
      if (Math.hypot(x - KOKEN.x, y - KOKEN.y) < 2.5 * OLC) yk = Math.max(yk, 0.75)
      yakit[c] = yk
    }
  }

  // 20 koşuluk topluluk
  const rnd = mulberry(20261207)
  const koken = KOKEN.y * N + KOKEN.x
  const kosular = new Float32Array(K * M)
  for (let r = 0; r < K; r++) {
    const a = RUZGAR_ACI + (rnd() + rnd() + rnd() - 1.5) * 0.62
    const wx = Math.cos(a)
    const wy = Math.sin(a)
    const guc = 0.5 + 1.1 * rnd()
    const hizKat = 0.7 + 0.6 * rnd()
    const yk = new Float32Array(M)
    for (let c = 0; c < M; c++) {
      if (yakit[c] <= 0) continue
      yk[c] = yakit[c] * (0.7 + 0.6 * fbm((c % N) / (3 * OLC) + r * 3.7, ((c / N) | 0) / (3 * OLC) + r * 1.3, 300 + r * 17, 2))
    }
    const hiz = (k: number, h: number, u: number, dx: number, dy: number) => {
      if (yk[h] <= 0) return 0
      const cos = (dx * wx + dy * wy) / u
      const ruzgar = cos >= 0 ? 1 + 4.2 * guc * Math.pow(cos, 1.4) : Math.max(0.22, 1 + 0.7 * cos)
      const tan = ((hucreZ[h] - hucreZ[k]) * RELYEF_M) / ((u * HUCRE_M) / OLC)
      const egim = Math.exp(1.7 * Math.max(-0.6, Math.min(1, tan)))
      return ruzgar * egim * yk[h] * hizKat
    }
    let toa = dijkstra(hiz, [{ k: koken, t: 0 }])
    if (rnd() < 0.4) {
      const d = (11 + 8 * rnd()) * OLC
      const sx = Math.round(KOKEN.x + wx * d)
      const sy = Math.round(KOKEN.y + wy * d)
      if (sx > 0 && sy > 0 && sx < N - 1 && sy < N - 1) {
        const sk = sy * N + sx
        if (yk[sk] > 0 && Number.isFinite(toa[sk])) {
          toa = dijkstra(hiz, [
            { k: koken, t: 0 },
            { k: sk, t: toa[sk] * (0.42 + 0.2 * rnd()) },
          ])
        }
      }
    }
    kosular.set(toa, r * M)
  }

  const sirali = new Float32Array(M * K)
  const medyan = new Float32Array(M)
  const tmp = new Float32Array(K)
  for (let c = 0; c < M; c++) {
    for (let r = 0; r < K; r++) tmp[r] = kosular[r * M + c]
    tmp.sort()
    sirali.set(tmp, c * K)
    medyan[c] = (tmp[K / 2 - 1] + tmp[K / 2]) / 2
  }
  const msira = Float32Array.from(medyan).sort()
  let q = msira[Math.floor(M * 0.42)]
  if (!Number.isFinite(q)) {
    q = 1
    for (let i = M - 1; i >= 0; i--) {
      if (Number.isFinite(msira[i])) {
        q = msira[i]
        break
      }
    }
  }
  const carp = SON_SAAT / q
  const olc = (v: number) => (Number.isFinite(v) ? Math.min(YOK, v * carp) : YOK)
  for (let i = 0; i < M * K; i++) sirali[i] = olc(sirali[i])
  for (let c = 0; c < M; c++) medyan[c] = olc(medyan[c])

  const titresim = new Float32Array(M)
  const benek = new Float32Array(M)
  for (let c = 0; c < M; c++) {
    titresim[c] = karma(c, 7, 911)
    benek[c] = karma(c, 3, 433)
  }

  modelOnbellek = { yukseklik, hucreZ, yakit, gol, sirali, medyan, titresim, benek }
  return modelOnbellek
}

/** Köşe yükseklik alanından çift doğrusal örnek; u, v ∈ [0, 1]. */
function yukseklikOrnek(h: Float32Array, u: number, v: number) {
  const x = Math.max(0, Math.min(N - 1e-4, u * N))
  const y = Math.max(0, Math.min(N - 1e-4, v * N))
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const a = h[iy * V + ix]
  const b = h[iy * V + ix + 1]
  const c = h[(iy + 1) * V + ix]
  const d = h[(iy + 1) * V + ix + 1]
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
}

// ---------- Bileşen ----------

interface Kivilcim {
  c: number
  dogum: number
  guc: number
}

interface Huzme {
  c: number
  dogum: number
  faz: number
}

const KIVILCIM_OMUR = 0.7
const HUZME_OMUR = 2.4

export function ModelVitrinSahnesi({ kayitModu = false }: { kayitModu?: boolean } = {}) {
  const tuvalRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const tuval = tuvalRef.current
    if (!tuval) return
    const ctx = tuval.getContext('2d')
    if (!ctx) return

    const azalt = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const model = modelKur()
    const rnd = mulberry(7041)

    // Ekran dışı katmanlar (her biri tam tuval boyunda, süzülme ofsetiyle basılır)
    const katArka = tuvalYap(1, 1)
    const katAlt = tuvalYap(1, 1)
    const katOrta = tuvalYap(1, 1)
    const katUst = tuvalYap(1, 1)
    const hucreTuval = tuvalYap(N, N)
    const haleTuval = tuvalYap(N / 2, N / 2)
    const hucreCtx = hucreTuval.getContext('2d')!
    const haleCtx = haleTuval.getContext('2d')!
    const hucreVeri = hucreCtx.createImageData(N, N)
    const olasilik = new Float32Array(M)

    // ---------- İzometrik geometri ----------

    let G = 0
    let Y = 0
    let dpr = 1
    let A = 1 // izometrik yarı genişlik
    let S = 1 // katman aralığı
    let R = 1 // DEM kabartma yüksekliği
    let KAL = 1 // taban bloğu kalınlığı
    let cx = 0
    let cy = 0
    const zAltT = () => -S - R * 0.35
    const zOrtaT = () => 0
    const zUstT = () => S

    // (u, v) ∈ [0, 1]², z yukarı (px)
    const px = (u: number, v: number) => cx + (u - v) * A
    const py = (u: number, v: number, z: number) => cy + (u + v - 1) * A * 0.5 - z

    const elmas = (c: CanvasRenderingContext2D, z: number) => {
      c.beginPath()
      c.moveTo(px(0, 0), py(0, 0, z))
      c.lineTo(px(1, 0), py(1, 0, z))
      c.lineTo(px(1, 1), py(1, 1, z))
      c.lineTo(px(0, 1), py(0, 1, z))
      c.closePath()
    }

    const kosePayraklari = (c: CanvasRenderingContext2D, z: number, alfa: number) => {
      const L = 0.05
      c.strokeStyle = `rgba(255,255,255,${alfa})`
      c.lineWidth = 1.1
      c.beginPath()
      for (const [u, v, du, dv] of [
        [0, 0, 1, 1],
        [1, 0, -1, 1],
        [1, 1, -1, -1],
        [0, 1, 1, -1],
      ] as const) {
        c.moveTo(px(u + du * L, v), py(u + du * L, v, z))
        c.lineTo(px(u, v), py(u, v, z))
        c.lineTo(px(u, v + dv * L), py(u, v + dv * L, z))
      }
      c.stroke()
    }

    const camKenari = (c: CanvasRenderingContext2D, z: number, kalinlik: number, alfa: number) => {
      // ön iki kenarın altında ince cam kalınlığı
      c.beginPath()
      c.moveTo(px(0, 1), py(0, 1, z))
      c.lineTo(px(1, 1), py(1, 1, z))
      c.lineTo(px(1, 0), py(1, 0, z))
      c.lineTo(px(1, 0), py(1, 0, z - kalinlik))
      c.lineTo(px(1, 1), py(1, 1, z - kalinlik))
      c.lineTo(px(0, 1), py(0, 1, z - kalinlik))
      c.closePath()
      c.fillStyle = `rgba(200,204,212,${alfa * 0.35})`
      c.fill()
      c.beginPath()
      c.moveTo(px(0, 1), py(0, 1, z - kalinlik))
      c.lineTo(px(1, 1), py(1, 1, z - kalinlik))
      c.lineTo(px(1, 0), py(1, 0, z - kalinlik))
      c.strokeStyle = `rgba(255,255,255,${alfa * 0.5})`
      c.lineWidth = 0.6
      c.stroke()
    }

    const katHazirla = (k: HTMLCanvasElement) => {
      k.width = tuval.width
      k.height = tuval.height
      const c = k.getContext('2d')!
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
      c.lineJoin = 'round'
      c.lineCap = 'round'
      return c
    }

    // Alt katman: DEM tel kafesi, kabartma ve taban bloğu
    const altKur = () => {
      const c = katHazirla(katAlt)
      const z0 = zAltT()
      const h = model.yukseklik
      const zk = (i: number, j: number) => z0 + h[j * V + i] * R

      // taban gölgesi (zemine düşen yumuşak leke)
      const gx = px(0.5, 0.5)
      const gy = py(0.5, 0.5, z0 - KAL) + A * 0.08
      const gg = c.createRadialGradient(gx, gy, 0, gx, gy, A * 1.1)
      gg.addColorStop(0, 'rgba(0,0,0,0.6)')
      gg.addColorStop(1, 'rgba(0,0,0,0)')
      c.save()
      c.translate(gx, gy)
      c.scale(1, 0.5)
      c.translate(-gx, -gy)
      c.fillStyle = gg
      c.fillRect(gx - A * 1.2, gy - A * 1.2, A * 2.4, A * 2.4)
      c.restore()

      // gölgeli yüzey dörtgenleri (arkadan öne)
      const lx = -0.62
      const ly = -0.36
      const lz = 0.7
      const kabartma = 3.2
      for (let s = 0; s <= 2 * (N - 1); s++) {
        for (let i = Math.max(0, s - (N - 1)); i <= Math.min(N - 1, s); i++) {
          const j = s - i
          const c00 = h[j * V + i]
          const c10 = h[j * V + i + 1]
          const c01 = h[(j + 1) * V + i]
          const c11 = h[(j + 1) * V + i + 1]
          const du = ((c10 + c11 - c00 - c01) / 2) * kabartma
          const dv = ((c01 + c11 - c00 - c10) / 2) * kabartma
          const n = Math.hypot(du, dv, 1)
          const isik = Math.max(0, (-du * lx - dv * ly + lz) / n)
          const cell = j * N + i
          const gol = model.gol[cell]
          let t = 12 + 72 * Math.pow(isik, 1.5) + 22 * model.hucreZ[cell]
          if (model.yakit[cell] <= 0 && gol < 0.5) t += 10 * model.benek[cell] // kayalık
          t = t * (1 - gol) + 5 * gol
          c.beginPath()
          c.moveTo(px(i / N, j / N), py(i / N, j / N, zk(i, j)))
          c.lineTo(px((i + 1) / N, j / N), py((i + 1) / N, j / N, zk(i + 1, j)))
          c.lineTo(px((i + 1) / N, (j + 1) / N), py((i + 1) / N, (j + 1) / N, zk(i + 1, j + 1)))
          c.lineTo(px(i / N, (j + 1) / N), py(i / N, (j + 1) / N, zk(i, j + 1)))
          c.closePath()
          c.fillStyle = `rgb(${t | 0},${t | 0},${(t * 1.05) | 0})`
          c.fill()
          c.strokeStyle = c.fillStyle
          c.lineWidth = 0.5
          c.stroke()
        }
      }

      // tel kafes: sabit u ve sabit v çizgileri
      for (const ana of [false, true]) {
        c.beginPath()
        for (let k = 0; k <= N; k++) {
          if ((k % 5 === 0) !== ana) continue
          for (let i = 0; i <= N; i++) {
            const x = px(i / N, k / N)
            const y = py(i / N, k / N, zk(i, k))
            if (i === 0) c.moveTo(x, y)
            else c.lineTo(x, y)
          }
          for (let j = 0; j <= N; j++) {
            const x = px(k / N, j / N)
            const y = py(k / N, j / N, zk(k, j))
            if (j === 0) c.moveTo(x, y)
            else c.lineTo(x, y)
          }
        }
        c.strokeStyle = ana ? 'rgba(236,238,244,0.34)' : 'rgba(236,238,244,0.14)'
        c.lineWidth = ana ? 0.85 : 0.55
        c.stroke()
      }

      // ön etekler (keskin kenarlı blok)
      const etek = (kenar: 'u' | 'v') => {
        c.beginPath()
        for (let k = 0; k <= N; k++) {
          const i = kenar === 'u' ? N : k
          const j = kenar === 'u' ? k : N
          const x = px(i / N, j / N)
          const y = py(i / N, j / N, zk(i, j))
          if (k === 0) c.moveTo(x, y)
          else c.lineTo(x, y)
        }
        const uc = kenar === 'u' ? [1, 1, 1, 0] : [1, 1, 0, 1]
        c.lineTo(px(uc[0], uc[1]), py(uc[0], uc[1], z0 - KAL))
        c.lineTo(px(uc[2], uc[3]), py(uc[2], uc[3], z0 - KAL))
        c.closePath()
        const gr = c.createLinearGradient(0, py(1, 1, z0 + R), 0, py(1, 1, z0 - KAL))
        gr.addColorStop(0, kenar === 'u' ? '#141417' : '#0d0d10')
        gr.addColorStop(1, kenar === 'u' ? '#09090b' : '#060608')
        c.fillStyle = gr
        c.fill()
        c.strokeStyle = 'rgba(255,255,255,0.28)'
        c.lineWidth = 0.85
        c.stroke()
      }
      etek('u')
      etek('v')
      // dikey köşe kenarı
      c.beginPath()
      c.moveTo(px(1, 1), py(1, 1, zk(N, N)))
      c.lineTo(px(1, 1), py(1, 1, z0 - KAL))
      c.moveTo(px(1, 0), py(1, 0, zk(N, 0)))
      c.lineTo(px(1, 0), py(1, 0, z0 - KAL))
      c.moveTo(px(0, 1), py(0, 1, zk(0, N)))
      c.lineTo(px(0, 1), py(0, 1, z0 - KAL))
      c.strokeStyle = 'rgba(255,255,255,0.42)'
      c.lineWidth = 0.95
      c.stroke()

      // arkadaki taban çizgileri (kesikli, görünmez kenar ipucu)
      c.setLineDash([2, 4])
      c.beginPath()
      c.moveTo(px(0, 1), py(0, 1, z0 - KAL))
      c.lineTo(px(0, 0), py(0, 0, z0 - KAL))
      c.lineTo(px(1, 0), py(1, 0, z0 - KAL))
      c.strokeStyle = 'rgba(255,255,255,0.08)'
      c.stroke()
      c.setLineDash([])
    }

    // Orta katman: cam düzlem, yakıt benekleri
    const ortaKur = () => {
      const c = katHazirla(katOrta)
      const z = zOrtaT()
      elmas(c, z)
      c.fillStyle = 'rgba(16,17,20,0.3)'
      c.fill()
      // yakıt: ince gri benekler (yanmazda boş)
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const yk = model.yakit[j * N + i]
          if (yk <= 0) continue
          for (let q = 0; q < 2; q++) {
            const u = (i + karma(i, j, 71 + q)) / N
            const v = (j + karma(i, j, 83 + q)) / N
            c.fillStyle = `rgba(190,196,190,${Math.min(0.2, 0.05 + 0.12 * yk)})`
            c.fillRect(px(u, v) - 0.6, py(u, v, z) - 0.4, 1.2, 0.8)
          }
        }
      }
      elmas(c, z)
      c.strokeStyle = 'rgba(255,255,255,0.4)'
      c.lineWidth = 0.9
      c.stroke()
      camKenari(c, z, 2.2, 0.5)
      kosePayraklari(c, z, 0.5)
    }

    // Üst katman: koyu cam, hücre ızgarası
    const ustKur = () => {
      const c = katHazirla(katUst)
      const z = zUstT()
      elmas(c, z)
      c.fillStyle = 'rgba(6,6,8,0.42)'
      c.fill()
      for (const ana of [false, true]) {
        c.beginPath()
        for (let k = 1; k < N; k++) {
          if ((k % 10 === 0) !== ana) continue
          c.moveTo(px(k / N, 0), py(k / N, 0, z))
          c.lineTo(px(k / N, 1), py(k / N, 1, z))
          c.moveTo(px(0, k / N), py(0, k / N, z))
          c.lineTo(px(1, k / N), py(1, k / N, z))
        }
        c.strokeStyle = ana ? 'rgba(255,255,255,0.17)' : 'rgba(255,255,255,0.08)'
        c.lineWidth = ana ? 0.75 : 0.55
        c.stroke()
      }
      elmas(c, z)
      c.strokeStyle = 'rgba(255,255,255,0.5)'
      c.lineWidth = 1.0
      c.stroke()
      camKenari(c, z, 2.6, 0.65)
      kosePayraklari(c, z, 0.7)
    }

    const arkaKur = () => {
      const c = katHazirla(katArka)
      c.fillStyle = '#000'
      c.fillRect(0, 0, G, Y)
      const g = c.createRadialGradient(G * 0.5, Y * 0.45, 0, G * 0.5, Y * 0.45, Math.min(G, Y) * 0.48)
      g.addColorStop(0, 'rgba(18,18,22,0.85)')
      g.addColorStop(0.55, 'rgba(6,6,8,0.45)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g
      c.fillRect(0, 0, G, Y)
    }

    const boyutla = () => {
      const r = tuval.getBoundingClientRect()
      G = Math.max(1, r.width)
      Y = Math.max(1, r.height)
      dpr = Math.min(window.devicePixelRatio || 1, 2.5)
      tuval.width = Math.round(G * dpr)
      tuval.height = Math.round(Y * dpr)
      A = Math.min(G * 0.46, Y * 0.44)
      R = Y * 0.095
      KAL = Y * 0.024
      S = A * 0.5
      cx = G / 2
      // yığının dikey ortası: üst elmasın tepesi ile taban bloğunun altı
      const ust = -A * 0.5 - S
      const alt = A * 0.5 + S + R * 0.35 + KAL
      cy = Y / 2 - (ust + alt) / 2
      arkaKur()
      altKur()
      ortaKur()
      ustKur()
    }

    // ---------- Olasılık alanı ----------

    const kivilcimlar: Kivilcim[] = []
    let oncekiSaat = -1

    const alanGuncelle = (saat: number, an: number, kivilcimUret: boolean) => {
      const { sirali } = model
      const ust = saat + PENCERE
      const alt = saat - PENCERE
      for (let c = 0; c < M; c++) {
        const b = c * K
        if (sirali[b] > ust) {
          olasilik[c] = 0
          continue
        }
        let top = 0
        for (let r = 0; r < K; r++) {
          const tr = sirali[b + r]
          if (tr > ust) break
          if (tr <= alt) top += 1
          else {
            const u = (saat - tr + PENCERE) / (2 * PENCERE)
            top += u * u * (3 - 2 * u)
          }
          if (kivilcimUret && tr > oncekiSaat && tr <= saat && rnd() < 0.3 && kivilcimlar.length < KIVILCIM_KAPASITE) {
            kivilcimlar.push({ c, dogum: an, guc: 0.3 + 0.7 * ((r + 1) / K) })
          }
        }
        olasilik[c] = top / K
      }
      oncekiSaat = saat
    }

    /** Hücre rengi (RGBA, A 0..1) ve yükselme oranı. */
    const hucreRengi = (c: number, saat: number, an: number): [number, number, number, number, number] => {
      const p = olasilik[c]
      const { medyan, titresim, benek } = model
      const aZarf = yumusak(0.03, 0.2, p) * (0.45 + 0.55 * benek[c]) * (0.8 + 0.2 * Math.sin(an * 1.3 + benek[c] * 6.28))
      let R0 = 160
      let G0 = 136
      let B0 = 116
      let A0 = 0.3 * aZarf
      const m = yumusak(0.38, 0.6, p)
      R0 += (242 - R0) * m
      G0 += (138 - G0) * m
      B0 += (94 - B0) * m
      A0 += (0.5 - A0) * m
      const cc = yumusak(0.7, 0.88, p)
      let yuk = 0
      if (cc > 0) {
        const yas = Math.max(0, saat - medyan[c])
        const isi = Math.exp(-yas / 6)
        const taze = Math.exp(-yas / 0.8)
        // tutuşma noktasından dışa yayılan parıltı dalgaları
        const dalga = Math.pow(0.5 + 0.5 * Math.cos((2 * Math.PI * yas) / 3.2), 8)
        const parilti = 0.84 + 0.2 * Math.sin(an * (2.2 + titresim[c] * 2.6) + titresim[c] * 40) + 0.35 * dalga
        let cr = 120 + (236 - 120) * isi
        let cg = 22 + (90 - 22) * isi
        let cb = 14 + (58 - 14) * isi
        cr += (255 - cr) * taze * 0.6
        cg += (210 - cg) * taze * 0.6
        cb += (138 - cb) * taze * 0.6
        R0 += (Math.min(255, cr * parilti) - R0) * cc
        G0 += (Math.min(255, cg * parilti) - G0) * cc
        B0 += (Math.min(255, cb * parilti) - B0) * cc
        A0 += (0.95 - A0) * cc
        yuk = cc * (0.55 + 0.45 * isi) + 0.25 * dalga * cc
      }
      return [R0, G0, B0, A0, yuk]
    }

    // ---------- Rüzgâr akışı ----------

    const pu = new Float32Array(PARCACIK * IZ)
    const pv = new Float32Array(PARCACIK * IZ)
    const pYas = new Float32Array(PARCACIK)
    const pOmur = new Float32Array(PARCACIK)
    const pHiz = new Float32Array(PARCACIK)
    const parcacikDogur = (k: number, ilk: boolean) => {
      // rüzgâr üstü kenarlardan (ilkte her yerden) doğar
      let u = rnd()
      let v = rnd()
      if (!ilk) {
        if (rnd() < 0.5) u = rnd() * 0.15
        else v = 0.85 + rnd() * 0.15
      }
      for (let q = 0; q < IZ; q++) {
        pu[k * IZ + q] = u
        pv[k * IZ + q] = v
      }
      pYas[k] = ilk ? rnd() * 4 : 0
      pOmur[k] = 3 + rnd() * 4
      pHiz[k] = 0.75 + rnd() * 0.5
    }
    for (let k = 0; k < PARCACIK; k++) parcacikDogur(k, true)

    const ruzgarAlani = (u: number, v: number, an: number): [number, number] => {
      // saatlik yön salınımı + arazi bükmesi + hafif girdap
      const a = RUZGAR_ACI + 0.16 * Math.sin((2 * Math.PI * an) / DONGU_SN) + (fbm(u * 3 + an * 0.04, v * 3, 7, 2) - 0.5) * 0.9
      let wu = Math.cos(a)
      let wv = Math.sin(a)
      const e = 0.02
      const h = model.yukseklik
      const gu = (yukseklikOrnek(h, u + e, v) - yukseklikOrnek(h, u - e, v)) / (2 * e)
      const gv = (yukseklikOrnek(h, u, v + e) - yukseklikOrnek(h, u, v - e)) / (2 * e)
      // yukarı eğimli bileşeni kısmen yana sapt (sırt çevresinden akış)
      const yukari = wu * gu + wv * gv
      if (yukari > 0) {
        wu -= gu * yukari * 0.22
        wv -= gv * yukari * 0.22
      }
      const hiz = 1 - 0.25 * Math.tanh(yukari * 0.5) + 0.3 * yukseklikOrnek(h, u, v)
      const n = Math.hypot(wu, wv) || 1
      return [(wu / n) * hiz, (wv / n) * hiz]
    }

    const ruzgarGuncelle = (dt: number, an: number) => {
      for (let k = 0; k < PARCACIK; k++) {
        const b = k * IZ
        for (let q = IZ - 1; q > 0; q--) {
          pu[b + q] = pu[b + q - 1]
          pv[b + q] = pv[b + q - 1]
        }
        const [wu, wv] = ruzgarAlani(pu[b], pv[b], an)
        pu[b] += wu * 0.075 * pHiz[k] * dt
        pv[b] += wv * 0.075 * pHiz[k] * dt
        pYas[k] += dt
        if (pYas[k] > pOmur[k] || pu[b] < 0 || pu[b] > 1 || pv[b] < 0 || pv[b] > 1) parcacikDogur(k, false)
      }
    }

    // ---------- Füzyon hüzmeleri ----------

    const huzmeler: Huzme[] = []
    let sonHuzme = -10
    const huzmeSec = (saat: number, an: number) => {
      if (an - sonHuzme < 0.45) return
      sonHuzme = an
      for (let deneme = 0; deneme < 40; deneme++) {
        const c = (rnd() * M) | 0
        const d = saat - model.medyan[c]
        if (d > 0 && d < 2.5 && olasilik[c] > 0.5) {
          huzmeler.push({ c, dogum: an, faz: rnd() })
          break
        }
      }
      while (huzmeler.length > 9) huzmeler.shift()
    }

    // ---------- Çizim ----------

    const ofsetler = (an: number) => [Math.sin(an * 0.55) * 2.2, Math.sin(an * 0.55 + 1.1) * 2.6, Math.sin(an * 0.55 + 2.2) * 3]

    /** z1'den z2'ye dikey hat; renk alttan üste geçer. */
    const dikeyHat = (u: number, v: number, z1: number, z2: number, r1: string, r2: string, kesik: boolean) => {
      const x = px(u, v)
      const y1 = py(u, v, z1)
      const y2 = py(u, v, z2)
      const g = ctx.createLinearGradient(x, y1, x, y2)
      g.addColorStop(0, r1)
      g.addColorStop(1, r2)
      ctx.strokeStyle = g
      ctx.setLineDash(kesik ? [2, 3.5] : [])
      ctx.beginPath()
      ctx.moveTo(x, y1)
      ctx.lineTo(x, y2)
      ctx.stroke()
      ctx.setLineDash([])
    }

    const veriNoktasi = (u: number, v: number, z: number, renk: string, r: number) => {
      ctx.fillStyle = renk
      ctx.beginPath()
      ctx.arc(px(u, v), py(u, v, z), r, 0, Math.PI * 2)
      ctx.fill()
    }

    /** Füzyon hatları ve yükselen noktalar; alt (DEM→rüzgâr) veya üst (rüzgâr→hücre) bölüm. */
    const fuzyonCiz = (bolum: 0 | 1, zA: number, zO: number, zU: number, an: number, alfa: number) => {
      const h = model.yukseklik
      const za = bolum === 0 ? 0 : 1
      ctx.lineWidth = 0.7
      // köşe bağlantıları
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ] as const) {
        const zTaban = zA + yukseklikOrnek(h, u, v) * R
        const z1 = za === 0 ? zTaban : zO
        const z2 = za === 0 ? zO : zU
        dikeyHat(u, v, z1, z2, `rgba(255,255,255,${0.16 * alfa})`, `rgba(255,255,255,${0.16 * alfa})`, true)
        const f = (an * 0.12 + u * 0.37 + v * 0.61) % 1
        const z = zTaban + (zU - zTaban) * f
        if (z >= z1 && z <= z2) veriNoktasi(u, v, z, `rgba(255,255,255,${0.55 * alfa})`, 1.1)
      }
      // tutuşma ve aktif cephe hüzmeleri
      const ku = (KOKEN.x + 0.5) / N
      const kv = (KOKEN.y + 0.5) / N
      const hatlar: { u: number; v: number; a: number; faz: number }[] = [{ u: ku, v: kv, a: 0.9, faz: 0 }]
      for (const hz of huzmeler) {
        const yas = an - hz.dogum
        if (yas < 0 || yas > HUZME_OMUR) continue
        const a = Math.min(1, yas / 0.3) * Math.min(1, (HUZME_OMUR - yas) / 0.8)
        hatlar.push({ u: ((hz.c % N) + 0.5) / N, v: (((hz.c / N) | 0) + 0.5) / N, a, faz: hz.faz })
      }
      ctx.globalCompositeOperation = 'lighter'
      for (const l of hatlar) {
        const zTaban = zA + yukseklikOrnek(h, l.u, l.v) * R
        const z1 = za === 0 ? zTaban : zO
        const z2 = za === 0 ? zO : zU
        const aa = l.a * alfa
        if (za === 0) dikeyHat(l.u, l.v, z1, z2, `rgba(230,232,238,${0.32 * aa})`, `rgba(255,236,206,${0.4 * aa})`, false)
        else dikeyHat(l.u, l.v, z1, z2, `rgba(255,236,206,${0.4 * aa})`, `rgba(242,138,94,${0.6 * aa})`, false)
        for (let q = 0; q < 3; q++) {
          const f = (an * 0.42 + l.faz + q / 3) % 1
          const z = zTaban + (zU - zTaban) * f
          if (z < z1 || z > z2) continue
          const sicak = (z - zTaban) / (zU - zTaban)
          const r = 255
          const g = (236 - 60 * sicak) | 0
          const b = (220 - 120 * sicak) | 0
          veriNoktasi(l.u, l.v, z, `rgba(${r},${g},${b},${0.85 * aa})`, 1.3)
        }
        if (za === 0) {
          // DEM yüzeyinde örnekleme halkası
          ctx.strokeStyle = `rgba(255,255,255,${0.35 * aa})`
          ctx.lineWidth = 0.6
          ctx.beginPath()
          ctx.ellipse(px(l.u, l.v), py(l.u, l.v, zTaban), A * 0.022, A * 0.011, 0, 0, Math.PI * 2)
          ctx.stroke()
          ctx.lineWidth = 0.7
        }
      }
      ctx.globalCompositeOperation = 'source-over'
    }

    const ruzgarCiz = (z: number, an: number, alfa: number) => {
      // vektör okları
      ctx.lineWidth = 0.85
      ctx.strokeStyle = `rgba(236,238,244,${0.48 * alfa})`
      ctx.beginPath()
      const L = 0.045
      for (let j = 0; j < 7; j++) {
        for (let i = 0; i < 7; i++) {
          const u = (i + 0.5) / 7
          const v = (j + 0.5) / 7
          const [wu, wv] = ruzgarAlani(u, v, an)
          const u2 = u + wu * L
          const v2 = v + wv * L
          const x1 = px(u - wu * L * 0.5, v - wv * L * 0.5)
          const y1 = py(u - wu * L * 0.5, v - wv * L * 0.5, z)
          const x2 = px(u2 - wu * L * 0.5, v2 - wv * L * 0.5)
          const y2 = py(u2 - wu * L * 0.5, v2 - wv * L * 0.5, z)
          ctx.moveTo(x1, y1)
          ctx.lineTo(x2, y2)
          const aci = Math.atan2(y2 - y1, x2 - x1)
          const k = 3.2
          ctx.moveTo(x2 - Math.cos(aci - 0.5) * k, y2 - Math.sin(aci - 0.5) * k)
          ctx.lineTo(x2, y2)
          ctx.lineTo(x2 - Math.cos(aci + 0.5) * k, y2 - Math.sin(aci + 0.5) * k)
        }
      }
      ctx.stroke()

      // akış çizgileri
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineWidth = 0.9
      for (let k = 0; k < PARCACIK; k++) {
        const b = k * IZ
        const yasA = Math.min(1, pYas[k] / 0.6) * Math.min(1, (pOmur[k] - pYas[k]) / 0.8)
        if (yasA <= 0) continue
        ctx.strokeStyle = `rgba(232,236,244,${0.55 * yasA * alfa})`
        ctx.beginPath()
        ctx.moveTo(px(pu[b], pv[b]), py(pu[b], pv[b], z))
        for (let q = 1; q < IZ; q++) ctx.lineTo(px(pu[b + q], pv[b + q]), py(pu[b + q], pv[b + q], z))
        ctx.stroke()
        ctx.fillStyle = `rgba(255,255,255,${0.78 * yasA * alfa})`
        ctx.fillRect(px(pu[b], pv[b]) - 0.8, py(pu[b], pv[b], z) - 0.8, 1.6, 1.6)
      }
      ctx.globalCompositeOperation = 'source-over'
    }

    /** İzometrik düzleme N × N görüntü basmak için afin dönüşüm. */
    const duzlemDonusumu = (z: number, olcek: number) => {
      const a = (A / N) * olcek
      ctx.setTransform(a * dpr, (a / 2) * dpr, -a * dpr, (a / 2) * dpr, px(0, 0) * dpr, py(0, 0, z) * dpr)
    }

    const hucreCiz = (z: number, saat: number, an: number, alfa: number) => {
      // renk görüntüsü (ışıma için)
      const d = hucreVeri.data
      const renkler: ([number, number, number, number, number] | null)[] = new Array<[number, number, number, number, number] | null>(M)
      for (let c = 0; c < M; c++) {
        if (olasilik[c] <= 0.005) {
          renkler[c] = null
          d[c * 4 + 3] = 0
          continue
        }
        const r = hucreRengi(c, saat, an)
        renkler[c] = r
        d[c * 4] = r[0]
        d[c * 4 + 1] = r[1]
        d[c * 4 + 2] = r[2]
        d[c * 4 + 3] = r[3] * 255
      }
      hucreCtx.putImageData(hucreVeri, 0, 0)
      haleCtx.clearRect(0, 0, haleTuval.width, haleTuval.height)
      haleCtx.imageSmoothingEnabled = true
      haleCtx.drawImage(hucreTuval, 0, 0, haleTuval.width, haleTuval.height)

      // alttaki cama ve araziye düşen sıcak yansıma
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.imageSmoothingEnabled = true
      duzlemDonusumu(zOrtaT(), 1)
      ctx.globalAlpha = 0.12 * alfa
      ctx.drawImage(haleTuval, 0, 0, N, N)
      duzlemDonusumu(z, 1)
      ctx.globalAlpha = 0.28 * alfa
      ctx.drawImage(haleTuval, -1.5, -1.5, N + 3, N + 3)
      ctx.restore()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // hücreler: arkadan öne, olasılıkla yükselen prizmalar
      const E = A * 0.05
      const ic = 0.08
      ctx.globalAlpha = alfa
      for (let s = 0; s <= 2 * (N - 1); s++) {
        for (let i = Math.max(0, s - (N - 1)); i <= Math.min(N - 1, s); i++) {
          const j = s - i
          const r = renkler[j * N + i]
          if (!r) continue
          const [cr, cg, cb, ca, yuk] = r
          const u0 = (i + ic) / N
          const u1 = (i + 1 - ic) / N
          const v0 = (j + ic) / N
          const v1 = (j + 1 - ic) / N
          const zt = z + yuk * E
          if (yuk > 0.02) {
            // sağ yüz (u = u1) ve sol ön yüz (v = v1)
            ctx.fillStyle = `rgba(${(cr * 0.5) | 0},${(cg * 0.42) | 0},${(cb * 0.4) | 0},${ca})`
            ctx.beginPath()
            ctx.moveTo(px(u1, v0), py(u1, v0, zt))
            ctx.lineTo(px(u1, v1), py(u1, v1, zt))
            ctx.lineTo(px(u1, v1), py(u1, v1, z))
            ctx.lineTo(px(u1, v0), py(u1, v0, z))
            ctx.closePath()
            ctx.fill()
            ctx.fillStyle = `rgba(${(cr * 0.34) | 0},${(cg * 0.28) | 0},${(cb * 0.26) | 0},${ca})`
            ctx.beginPath()
            ctx.moveTo(px(u0, v1), py(u0, v1, zt))
            ctx.lineTo(px(u1, v1), py(u1, v1, zt))
            ctx.lineTo(px(u1, v1), py(u1, v1, z))
            ctx.lineTo(px(u0, v1), py(u0, v1, z))
            ctx.closePath()
            ctx.fill()
          }
          ctx.fillStyle = `rgba(${cr | 0},${cg | 0},${cb | 0},${ca})`
          ctx.beginPath()
          ctx.moveTo(px(u0, v0), py(u0, v0, zt))
          ctx.lineTo(px(u1, v0), py(u1, v0, zt))
          ctx.lineTo(px(u1, v1), py(u1, v1, zt))
          ctx.lineTo(px(u0, v1), py(u0, v1, zt))
          ctx.closePath()
          ctx.fill()
        }
      }

      // bant sınırları: hücre kenarı boyunca basamaklı çizgiler
      const sinir = (esik: number, renk: string, kesik: number[], kalinlik: number) => {
        ctx.beginPath()
        for (let j = 0; j < N; j++) {
          for (let i = 0; i < N; i++) {
            if (olasilik[j * N + i] < esik) continue
            const ic2 = (ii: number, jj: number) => ii >= 0 && jj >= 0 && ii < N && jj < N && olasilik[jj * N + ii] >= esik
            if (!ic2(i - 1, j)) {
              ctx.moveTo(px(i / N, j / N), py(i / N, j / N, z))
              ctx.lineTo(px(i / N, (j + 1) / N), py(i / N, (j + 1) / N, z))
            }
            if (!ic2(i + 1, j)) {
              ctx.moveTo(px((i + 1) / N, j / N), py((i + 1) / N, j / N, z))
              ctx.lineTo(px((i + 1) / N, (j + 1) / N), py((i + 1) / N, (j + 1) / N, z))
            }
            if (!ic2(i, j - 1)) {
              ctx.moveTo(px(i / N, j / N), py(i / N, j / N, z))
              ctx.lineTo(px((i + 1) / N, j / N), py((i + 1) / N, j / N, z))
            }
            if (!ic2(i, j + 1)) {
              ctx.moveTo(px(i / N, (j + 1) / N), py(i / N, (j + 1) / N, z))
              ctx.lineTo(px((i + 1) / N, (j + 1) / N), py((i + 1) / N, (j + 1) / N, z))
            }
          }
        }
        ctx.setLineDash(kesik)
        ctx.strokeStyle = renk
        ctx.lineWidth = kalinlik
        ctx.stroke()
        ctx.setLineDash([])
      }
      sinir(0.15, 'rgba(222,196,160,0.55)', [2, 3], 0.8)
      sinir(0.5, 'rgba(242,138,94,0.55)', [], 0.7)

      // tutuşma kıvılcımları: hücre yüzü parlar, ince ışık yükselir
      ctx.globalCompositeOperation = 'lighter'
      for (let q = kivilcimlar.length - 1; q >= 0; q--) {
        const k = kivilcimlar[q]
        const yas = an - k.dogum
        if (yas > KIVILCIM_OMUR || yas < 0) {
          kivilcimlar[q] = kivilcimlar[kivilcimlar.length - 1]
          kivilcimlar.pop()
          continue
        }
        const f = 1 - yas / KIVILCIM_OMUR
        const a = k.guc * f * f * alfa
        const i = k.c % N
        const j = (k.c / N) | 0
        const zt = z + (renkler[k.c]?.[4] ?? 0) * E + (1 - f) * 3
        ctx.fillStyle = `rgba(255,226,180,${0.7 * a})`
        ctx.beginPath()
        ctx.moveTo(px(i / N, j / N), py(i / N, j / N, zt))
        ctx.lineTo(px((i + 1) / N, j / N), py((i + 1) / N, j / N, zt))
        ctx.lineTo(px((i + 1) / N, (j + 1) / N), py((i + 1) / N, (j + 1) / N, zt))
        ctx.lineTo(px(i / N, (j + 1) / N), py(i / N, (j + 1) / N, zt))
        ctx.closePath()
        ctx.fill()
        if (k.guc > 0.6) {
          const xm = px((i + 0.5) / N, (j + 0.5) / N)
          const ym = py((i + 0.5) / N, (j + 0.5) / N, zt)
          ctx.strokeStyle = `rgba(255,210,138,${0.6 * a})`
          ctx.lineWidth = 0.7
          ctx.beginPath()
          ctx.moveTo(xm, ym)
          ctx.lineTo(xm, ym - (4 + 10 * (1 - f)))
          ctx.stroke()
        }
      }

      // tutuşma noktası
      const ku = (KOKEN.x + 0.5) / N
      const kv = (KOKEN.y + 0.5) / N
      const kx = px(ku, kv)
      const ky = py(ku, kv, z + E)
      const nabiz = 0.75 + 0.25 * Math.sin(an * 2.4)
      const gr = ctx.createRadialGradient(kx, ky, 0, kx, ky, A * 0.07)
      gr.addColorStop(0, `rgba(255,236,200,${0.85 * nabiz * alfa})`)
      gr.addColorStop(0.3, `rgba(255,170,90,${0.3 * nabiz * alfa})`)
      gr.addColorStop(1, 'rgba(236,90,58,0)')
      ctx.fillStyle = gr
      ctx.fillRect(kx - A * 0.07, ky - A * 0.07, A * 0.14, A * 0.14)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }

    const ciz = (saat: number, alfa: number, an: number) => {
      const [rb0, rb1, rb2] = azalt ? [0, 0, 0] : ofsetler(an)
      const py0 = Math.round(-rb0 * dpr)
      const py1 = Math.round(-rb1 * dpr)
      const py2 = Math.round(-rb2 * dpr)
      const b0 = -py0 / dpr
      const b1 = -py1 / dpr
      const b2 = -py2 / dpr
      const zA = zAltT() + b0
      const zO = zOrtaT() + b1
      const zU = zUstT() + b2
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.drawImage(katArka, 0, 0)
      ctx.drawImage(katAlt, 0, py0)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      fuzyonCiz(0, zA, zO, zU, an, 1)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(katOrta, 0, py1)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ruzgarCiz(zO, an, 1)
      fuzyonCiz(1, zA, zO, zU, an, 1)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(katUst, 0, py2)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (alfa > 0) hucreCiz(zU, saat, an, alfa)
    }

    const dongu = (an: number) => {
      const p = (an % DONGU_SN) / DONGU_SN
      const ilerleme = Math.min(1, p / YAYILIM_PAYI)
      const saat = SON_SAAT * Math.pow(ilerleme, 1.1)
      const alfa = p < 0.02 ? p / 0.02 : p > 0.9 ? Math.max(0, 1 - (p - 0.9) / 0.1) : 1
      return { saat, alfa }
    }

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
          const { saat, alfa } = dongu(an)
          if (saat < oncekiSaat) {
            oncekiSaat = -1
            kivilcimlar.length = 0
            huzmeler.length = 0
          }
          alanGuncelle(saat, an, alfa > 0.5)
          huzmeSec(saat, an)
          ruzgarGuncelle(dt, an)
          ciz(saat, alfa, an)
        },
        poster() {
          const saat = SON_SAAT * 0.65
          for (let i = 0; i < 90; i++) ruzgarGuncelle(1 / 30, 4)
          alanGuncelle(saat, 0, false)
          for (let i = 0; i < 6; i++) {
            sonHuzme = -10
            huzmeSec(saat, 1)
          }
          ciz(saat, 1, 1.2)
        },
      }
      return () => {
        delete w.__sahneKayit
      }
    }

    if (azalt) {
      // Durağan kare: ~%65 yayılım; akış çizgileri ön koşturulur
      const saat = SON_SAAT * 0.65
      for (let i = 0; i < 90; i++) ruzgarGuncelle(1 / 30, 4)
      alanGuncelle(saat, 0, false)
      for (let i = 0; i < 6; i++) {
        sonHuzme = -10
        huzmeSec(saat, 1)
      }
      const tek = () => ciz(saat, 1, 1.2)
      tek()
      const ro = new ResizeObserver(() => {
        boyutla()
        tek()
      })
      ro.observe(tuval)
      return () => ro.disconnect()
    }

    let kare = 0
    let gorunur = true
    let onceki = 0
    let an = 0
    let calisiyor = false

    const adim = (simdi: number) => {
      const dt = onceki ? Math.min(0.05, (simdi - onceki) / 1000) : 1 / 60
      onceki = simdi
      an += dt
      const { saat, alfa } = dongu(an)
      if (saat < oncekiSaat) {
        oncekiSaat = -1
        kivilcimlar.length = 0
        huzmeler.length = 0
      }
      alanGuncelle(saat, an, alfa > 0.5)
      huzmeSec(saat, an)
      ruzgarGuncelle(dt, an)
      ciz(saat, alfa, an)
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
      if (!calisiyor) {
        const { saat, alfa } = dongu(an)
        ciz(saat, alfa, an)
      }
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
      aria-label="Hücresel otomat olasılıksal yayılım modeli görselleştirmesi"
      className="block h-full w-full"
    />
  )
}
