import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

/*
 * Giriş sayfası hero görselinin kaynağı (önceden MP4 olarak kaydedilir).
 * Prosedürel sırt/vadi arazisi; eğim + rüzgâr + yakıtla anizotrop Dijkstra varış
 * zamanı (TOA). Her kare kartografik dille çizilir (eş yükselti eğrileri, taralı
 * yanık alan, cephe çizgisi ve alev çentikleri, rüzgâr okları, duman, kıvılcım,
 * sıçrama odakları), sonra her model hücresi tek, yumuşak kenarlı bir noktaya
 * indirgenir. Gidip gelen bir sürgünün sağında aynı sahne termal ısı alanından
 * (alev, soğuyan yanık, güneş almış yamaç) demir paletiyle gösterilir.
 * 18 sn'lik döngü; sürgü ve rüzgâr okları döngüye kilitli, video dikişsiz döner.
 */

// ---------- Sabitler ----------

const AG = 480 // arazi ve ateş ızgarası (genişlik)
const AY = 300
const N = AG * AY
const YG = 240 // yayılım (Dijkstra) ızgarası
const YY = 150
const HUCRE_M = 37.5 // yayılım hücresi (m); ince hücre bunun yarısı
const YUKSEKLIK_M = 850
const DONGU_SN = 18
const SON_SAAT = 24
const YAYILIM_PAYI = 0.88 // döngünün yayılımla geçen kısmı; kalanı sönüş
const RUZGAR = { x: Math.SQRT1_2, y: -Math.SQRT1_2 } // GB'den KD'ye eser (ekranda sağ üst)
const KOKEN = { x: 70, y: 96 } // tutuşma (yayılım ızgarası)
const GT = 256 // döşenebilir gürültü dokusu
const BAS_KAPASITE = 8192
const IC_KAPASITE = 4096
const KANAT_KAPASITE = 8192
const RUZGAR_ACI = Math.atan2(-Math.SQRT1_2, Math.SQRT1_2)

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

function periyodikGurultu(x: number, y: number, P: number, t: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  const x0 = ((ix % P) + P) % P
  const y0 = ((iy % P) + P) % P
  const x1 = (x0 + 1) % P
  const y1 = (y0 + 1) % P
  const a = karma(x0, y0, t)
  const b = karma(x1, y0, t)
  const c = karma(x0, y1, t)
  const d = karma(x1, y1, t)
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

function kutuBulanik(a: Float32Array, G: number, Y: number, r: number) {
  const ara = new Float32Array(a.length)
  const son = new Float32Array(a.length)
  for (let y = 0; y < Y; y++) {
    for (let x = 0; x < G; x++) {
      let top = 0
      let n = 0
      for (let k = -r; k <= r; k++) {
        const xx = x + k
        if (xx < 0 || xx >= G) continue
        top += a[y * G + xx]
        n++
      }
      ara[y * G + x] = top / n
    }
  }
  for (let y = 0; y < Y; y++) {
    for (let x = 0; x < G; x++) {
      let top = 0
      let n = 0
      for (let k = -r; k <= r; k++) {
        const yy = y + k
        if (yy < 0 || yy >= Y) continue
        top += ara[yy * G + x]
        n++
      }
      son[y * G + x] = top / n
    }
  }
  return son
}

// ---------- Eş değer eğrileri (marching squares + zincirleme) ----------

type Egri = number[] // x0, y0, x1, y1, ...

function esDegerEgrileri(alan: Float32Array, G: number, Y: number, esik: number): Egri[] {
  const noktalar = new Map<number, [number, number]>()
  const komsu = new Map<number, number[]>()
  const kenar = [0, 0, 0, 0]

  const nokta = (id: number, x: number, y: number) => {
    if (!noktalar.has(id)) noktalar.set(id, [x, y])
  }
  const bagla = (e1: number, e2: number) => {
    const a = komsu.get(e1)
    if (a) a.push(e2)
    else komsu.set(e1, [e2])
    const b = komsu.get(e2)
    if (b) b.push(e1)
    else komsu.set(e2, [e1])
  }

  for (let y = 0; y < Y - 1; y++) {
    for (let x = 0; x < G - 1; x++) {
      const va = alan[y * G + x]
      const vb = alan[y * G + x + 1]
      const vc = alan[(y + 1) * G + x + 1]
      const vd = alan[(y + 1) * G + x]
      const a = va < esik
      const b = vb < esik
      const c = vc < esik
      const d = vd < esik
      if (a === b && b === c && c === d) continue

      // kenar kimlikleri: üst, sağ, alt, sol
      const ust = (y * G + x) * 2
      const sag = (y * G + x + 1) * 2 + 1
      const alt = ((y + 1) * G + x) * 2
      const sol = (y * G + x) * 2 + 1
      let n = 0
      if (a !== b) {
        nokta(ust, x + (esik - va) / (vb - va), y)
        kenar[n++] = ust
      }
      if (b !== c) {
        nokta(sag, x + 1, y + (esik - vb) / (vc - vb))
        kenar[n++] = sag
      }
      if (c !== d) {
        nokta(alt, x + (esik - vd) / (vc - vd), y + 1)
        kenar[n++] = alt
      }
      if (d !== a) {
        nokta(sol, x, y + (esik - va) / (vd - va))
        kenar[n++] = sol
      }
      if (n === 2) {
        bagla(kenar[0], kenar[1])
      } else if (n === 4) {
        const merkez = (va + vb + vc + vd) / 4 < esik
        if (a === merkez) {
          bagla(ust, sag)
          bagla(alt, sol)
        } else {
          bagla(ust, sol)
          bagla(sag, alt)
        }
      }
    }
  }

  const ziyaret = new Set<number>()
  const egriler: Egri[] = []
  const yuru = (bas: number) => {
    const e: Egri = []
    let onceki = -1
    let simdi = bas
    for (;;) {
      ziyaret.add(simdi)
      const p = noktalar.get(simdi)!
      e.push(p[0], p[1])
      const k = komsu.get(simdi)!
      let sonraki = -1
      for (const s of k) {
        if (s !== onceki && !ziyaret.has(s)) {
          sonraki = s
          break
        }
      }
      if (sonraki < 0) {
        if (k.includes(bas) && e.length > 4) e.push(e[0], e[1])
        break
      }
      onceki = simdi
      simdi = sonraki
    }
    if (e.length >= 4) egriler.push(e)
  }
  for (const [id, k] of komsu) if (k.length === 1 && !ziyaret.has(id)) yuru(id)
  for (const id of komsu.keys()) if (!ziyaret.has(id)) yuru(id)
  return egriler
}

function egriYolu(ctx: CanvasRenderingContext2D, e: Egri, s: number, ox: number, oy: number, carpan = 1, kayma = 0) {
  const X = (i: number) => ox + (e[i] * carpan + kayma) * s
  const Yy = (i: number) => oy + (e[i + 1] * carpan + kayma) * s
  ctx.moveTo(X(0), Yy(0))
  if (e.length === 4) {
    ctx.lineTo(X(2), Yy(2))
    return
  }
  for (let i = 2; i < e.length - 2; i += 2) {
    ctx.quadraticCurveTo(X(i), Yy(i), (X(i) + X(i + 2)) / 2, (Yy(i) + Yy(i + 2)) / 2)
  }
  ctx.lineTo(X(e.length - 2), Yy(e.length - 2))
}

// ---------- Model (bir kez hesaplanır) ----------

interface Model {
  yukseklik: Float32Array // AG × AY, 0..1
  golge: Float32Array // AG × AY, 0..1 (mikro kabartmalı)
  egriler: { egri: Egri; ana: boolean }[]
  toa: Float32Array // AG × AY, saat
  toaKaba: Float32Array // YG × YY, saat (tahmini varış çizgileri)
  hiz: Float32Array // AG × AY, ince hücre / saat (yayılım hızı)
  siddet: Float32Array // AG × AY, 0 geri ateş .. 1 baş ateşi
  yakit: Float32Array // AG × AY
  kor: Float32Array // AG × AY, yanık içinde kalan köz cepleri
  korSure: Float32Array // saat
  faz: Float32Array
  kul: Float32Array // kül tonu
  doku: Float32Array // GT × GT döşenebilir türbülans
  sicrama: { x: number; y: number; saat: number } // ince ızgara
}

let modelOnbellek: Model | null = null

function dijkstra(hiz: (k: number, h: number, uzunluk: number, dx: number, dy: number) => number, kaynaklar: { k: number; t: number }[]) {
  const M = YG * YY
  const toa = new Float32Array(M).fill(Infinity)
  const kapali = new Uint8Array(M)
  let yt: number[] = []
  let yk: number[] = []
  const it = (t: number, k: number) => {
    let i = yt.length
    yt.push(t)
    yk.push(k)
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
  const cek = () => {
    const t0 = yt[0]
    const k0 = yk[0]
    const st = yt.pop()!
    const sk = yk.pop()!
    if (yt.length) {
      let i = 0
      const n = yt.length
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
    return [t0, k0] as const
  }
  for (const s of kaynaklar) {
    toa[s.k] = Math.min(toa[s.k], s.t)
    it(s.t, s.k)
  }
  const komsular: [number, number][] = [
    [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
    [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1],
  ]
  const uzunluklar = komsular.map(([dx, dy]) => Math.hypot(dx, dy))
  while (yt.length) {
    const [t, k] = cek()
    if (kapali[k]) continue
    kapali[k] = 1
    const x = k % YG
    const y = (k / YG) | 0
    for (let j = 0; j < 16; j++) {
      const nx = x + komsular[j][0]
      const ny = y + komsular[j][1]
      if (nx < 0 || ny < 0 || nx >= YG || ny >= YY) continue
      const h = ny * YG + nx
      if (kapali[h]) continue
      const u = uzunluklar[j]
      const yeni = t + u / hiz(k, h, u, komsular[j][0], komsular[j][1])
      if (yeni < toa[h]) {
        toa[h] = yeni
        it(yeni, h)
      }
    }
    if (yt.length > 400000) {
      const tt: number[] = []
      const kk: number[] = []
      for (let i = 0; i < yt.length; i++) {
        if (kapali[yk[i]]) continue
        tt.push(yt[i])
        kk.push(yk[i])
      }
      yt = []
      yk = []
      for (let i = 0; i < tt.length; i++) it(tt[i], kk[i])
    }
  }
  return toa
}

/** Kaba ızgaradan ince ızgaraya çift doğrusal örnekleme. */
function inceltilmis(a: Float32Array) {
  const son = new Float32Array(N)
  for (let y = 0; y < AY; y++) {
    const v = Math.min(YY - 1, Math.max(0, (y + 0.5) / 2 - 0.5))
    const y0 = Math.floor(v)
    const y1 = Math.min(YY - 1, y0 + 1)
    const fy = v - y0
    for (let x = 0; x < AG; x++) {
      const u = Math.min(YG - 1, Math.max(0, (x + 0.5) / 2 - 0.5))
      const x0 = Math.floor(u)
      const x1 = Math.min(YG - 1, x0 + 1)
      const fx = u - x0
      const ust = a[y0 * YG + x0] * (1 - fx) + a[y0 * YG + x1] * fx
      const alt = a[y1 * YG + x0] * (1 - fx) + a[y1 * YG + x1] * fx
      son[y * AG + x] = ust * (1 - fy) + alt * fy
    }
  }
  return son
}

function modelKur(): Model {
  if (modelOnbellek) return modelOnbellek

  // Arazi: yönlü sırtlar + bükülmüş fbm + geniş eğim
  const yukseklik = new Float32Array(N)
  const aci = -0.62
  const ca = Math.cos(aci)
  const sa = Math.sin(aci)
  let enAz = Infinity
  let enCok = -Infinity
  for (let y = 0; y < AY; y++) {
    for (let x = 0; x < AG; x++) {
      const u = x / AY
      const v = y / AY
      const wx = fbm(u * 1.6 + 3.1, v * 1.6 + 7.7, 11, 3) - 0.5
      const wy = fbm(u * 1.6 + 9.4, v * 1.6 + 1.3, 23, 3) - 0.5
      const rx = u * ca - v * sa + wx * 0.55
      const ry = u * sa + v * ca + wy * 0.55
      const sirt = sirtFbm(rx * 1.7, ry * 4.2, 41, 6)
      const tepe = fbm(u * 2.6, v * 2.6, 57, 5)
      const egim = 0.35 * (u / 1.6) + 0.25 * (1 - v)
      const z = 0.58 * sirt + 0.32 * tepe + 0.22 * egim
      yukseklik[y * AG + x] = z
      if (z < enAz) enAz = z
      if (z > enCok) enCok = z
    }
  }
  for (let i = 0; i < N; i++) yukseklik[i] = (yukseklik[i] - enAz) / (enCok - enAz)

  // Kabartma gölgesi (KB'dan): yalnız gölgelemede kullanılan ince sırt ve oyuntu ayrıntısı
  const ayrinti = new Float32Array(N)
  for (let y = 0; y < AY; y++) {
    for (let x = 0; x < AG; x++) {
      const u = x / AY
      const v = y / AY
      const ince = sirtFbm(u * 22 + 1.7, v * 22 + 4.1, 171, 3) - 0.5
      const kum = fbm(u * 60, v * 60, 191, 2) - 0.5
      ayrinti[y * AG + x] = yukseklik[y * AG + x] + 0.014 * ince + 0.004 * kum
    }
  }
  const golge = new Float32Array(N)
  const lx = -0.55
  const ly = -0.55
  const lz = 0.63
  const olcek = (YUKSEKLIK_M / (HUCRE_M / 2)) * 0.9
  for (let y = 0; y < AY; y++) {
    for (let x = 0; x < AG; x++) {
      const x0 = Math.max(0, x - 1)
      const x1 = Math.min(AG - 1, x + 1)
      const y0 = Math.max(0, y - 1)
      const y1 = Math.min(AY - 1, y + 1)
      const dzx = ((ayrinti[y * AG + x1] - ayrinti[y * AG + x0]) / (x1 - x0)) * olcek
      const dzy = ((ayrinti[y1 * AG + x] - ayrinti[y0 * AG + x]) / (y1 - y0)) * olcek
      const n = Math.hypot(dzx, dzy, 1)
      golge[y * AG + x] = Math.max(0, (-dzx * lx - dzy * ly + lz) / n)
    }
  }

  // Eş yükselti eğrileri: 0,025 aralık, her 5. ana eğri
  const egriler: { egri: Egri; ana: boolean }[] = []
  for (let i = 1; i < 40; i++) {
    for (const egri of esDegerEgrileri(yukseklik, AG, AY, i * 0.025)) egriler.push({ egri, ana: i % 5 === 0 })
  }

  // Yayılım ızgarası: yükseklik ve yakıt
  const z = new Float32Array(YG * YY)
  const yakitKaba = new Float32Array(YG * YY)
  for (let y = 0; y < YY; y++) {
    for (let x = 0; x < YG; x++) {
      const a = 2 * y * AG + 2 * x
      z[y * YG + x] = (yukseklik[a] + yukseklik[a + 1] + yukseklik[a + AG] + yukseklik[a + AG + 1]) / 4
      const f = fbm(x / 34, y / 34, 77, 4)
      const ince = fbm(x / 7, y / 7, 91, 2)
      let yk = 0.45 + 0.9 * f + 0.25 * (ince - 0.5)
      if (f < 0.3) yk = 0.07
      yakitKaba[y * YG + x] = yk
    }
  }

  const hizFn = (k: number, h: number, u: number, dx: number, dy: number) => {
    const cos = (dx * RUZGAR.x + dy * RUZGAR.y) / u
    const ruzgar = cos >= 0 ? 1 + 2.6 * Math.pow(cos, 1.6) : Math.max(0.35, 1 + 0.65 * cos)
    const tan = ((z[h] - z[k]) * YUKSEKLIK_M) / (u * HUCRE_M)
    const egim = Math.exp(2.2 * Math.max(-0.6, Math.min(1, tan)))
    return ruzgar * egim * yakitKaba[h]
  }

  const koken = KOKEN.y * YG + KOKEN.x
  const ilk = dijkstra(hizFn, [{ k: koken, t: 0 }])
  const tSon = Float32Array.from(ilk).sort()[Math.floor(ilk.length * 0.33)]
  const saatBirimi = tSon / SON_SAAT

  // Kıvılcım sıçraması: ana cephenin ~15. saatte varacağı noktanın biraz ötesinde 9. saatte yeni odak
  let sx = KOKEN.x
  let sy = KOKEN.y
  for (let r = 1; r < 400; r++) {
    const x = Math.round(KOKEN.x + RUZGAR.x * r)
    const y = Math.round(KOKEN.y + RUZGAR.y * r)
    if (x < 2 || y < 2 || x >= YG - 2 || y >= YY - 2) break
    sx = x
    sy = y
    if (ilk[y * YG + x] / saatBirimi > 15) {
      sx = Math.min(YG - 3, Math.round(x + RUZGAR.x * 9))
      sy = Math.max(2, Math.round(y + RUZGAR.y * 9))
      break
    }
  }
  const sicramaSaat = 9
  const ham = dijkstra(hizFn, [
    { k: koken, t: 0 },
    { k: sy * YG + sx, t: sicramaSaat * saatBirimi },
  ])

  // Saate çevir ve hafifçe yumuşat (ızgara izlerini siler)
  const toaKaba = new Float32Array(YG * YY)
  for (let y = 0; y < YY; y++) {
    for (let x = 0; x < YG; x++) {
      let top = 0
      let n = 0
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const xx = x + i
          const yy = y + j
          if (xx < 0 || yy < 0 || xx >= YG || yy >= YY) continue
          const w = i === 0 && j === 0 ? 2 : 1
          top += ham[yy * YG + xx] * w
          n += w
        }
      }
      toaKaba[y * YG + x] = top / n / saatBirimi
    }
  }
  toaKaba[koken] = 0

  // İnce ızgara alanları
  const toa = inceltilmis(toaKaba)
  const yakit = inceltilmis(yakitKaba)

  // Yerel yayılım hızı ve rüzgâr hizası: TOA gradyanından
  let logHiz = new Float32Array(N)
  let hiza = new Float32Array(N)
  for (let y = 0; y < AY; y++) {
    for (let x = 0; x < AG; x++) {
      const x0 = Math.max(0, x - 1)
      const x1 = Math.min(AG - 1, x + 1)
      const y0 = Math.max(0, y - 1)
      const y1 = Math.min(AY - 1, y + 1)
      const gx = (toa[y * AG + x1] - toa[y * AG + x0]) / (x1 - x0)
      const gy = (toa[y1 * AG + x] - toa[y0 * AG + x]) / (y1 - y0)
      const m = Math.hypot(gx, gy) + 1e-6
      logHiz[y * AG + x] = Math.log(Math.min(60, Math.max(0.25, 1 / m)))
      hiza[y * AG + x] = (gx * RUZGAR.x + gy * RUZGAR.y) / m
    }
  }
  logHiz = kutuBulanik(kutuBulanik(logHiz, AG, AY, 2), AG, AY, 2)
  hiza = kutuBulanik(kutuBulanik(hiza, AG, AY, 2), AG, AY, 2)
  const ornek: number[] = []
  for (let i = 0; i < N; i += 7) if (toa[i] < SON_SAAT) ornek.push(logHiz[i])
  ornek.sort((a, b) => a - b)
  const alt = ornek[Math.floor(ornek.length * 0.2)] ?? 0
  const ust = ornek[Math.floor(ornek.length * 0.95)] ?? 1
  const hiz = new Float32Array(N)
  const siddet = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    hiz[i] = Math.exp(logHiz[i])
    const rn = Math.min(1, Math.max(0, (logHiz[i] - alt) / (ust - alt)))
    const sd = Math.min(1, 0.62 * rn + 0.38 * Math.max(0, hiza[i]))
    siddet[i] = sd * sd * (3 - 2 * sd)
  }

  // Yanık içi: köz cepleri, soğuma süreleri, kül tonu
  const kor = new Float32Array(N)
  const korSure = new Float32Array(N)
  const faz = new Float32Array(N)
  const kul = new Float32Array(N)
  for (let y = 0; y < AY; y++) {
    for (let x = 0; x < AG; x++) {
      const i = y * AG + x
      const yk = Math.min(1, yakit[i])
      const kume = yumusak(0.74, 0.88, fbm(x / 5, y / 5, 131, 2))
      const tekil = karma(x, y, 9) < 0.012 ? 0.55 + 0.45 * karma(x, y, 10) : 0
      kor[i] = Math.max(kume, tekil) * (0.35 + 0.65 * yk)
      korSure[i] = 1.2 + 6 * karma(x, y, 11)
      faz[i] = karma(x, y, 12) * Math.PI * 2
      kul[i] = fbm(x / 9, y / 9, 151, 3) * yk
    }
  }

  // Döşenebilir türbülans dokusu (alev dilleri, kırık kanat ateşi)
  const doku = new Float32Array(GT * GT)
  let dAz = Infinity
  let dCok = -Infinity
  for (let y = 0; y < GT; y++) {
    for (let x = 0; x < GT; x++) {
      let v = 0
      let g = 0.5
      let n = 0
      for (let o = 0; o < 3; o++) {
        const P = 16 << o
        v += g * periyodikGurultu((x * P) / GT, (y * P) / GT, P, 200 + o)
        n += g
        g *= 0.5
      }
      v /= n
      doku[y * GT + x] = v
      if (v < dAz) dAz = v
      if (v > dCok) dCok = v
    }
  }
  for (let i = 0; i < doku.length; i++) doku[i] = (doku[i] - dAz) / (dCok - dAz)

  modelOnbellek = {
    yukseklik,
    golge,
    egriler,
    toa,
    toaKaba,
    hiz,
    siddet,
    yakit,
    kor,
    korSure,
    faz,
    kul,
    doku,
    sicrama: { x: sx * 2 + 1, y: sy * 2 + 1, saat: sicramaSaat },
  }
  return modelOnbellek
}

// ---------- Renk ve hazır görseller ----------

/** Sıcaklık rampası: koyu kızıl → yanık turuncu → amber → akkor beyaz-altın. */
const SICAKLIK = (() => {
  const duraklar: [number, number, number, number][] = [
    [0, 34, 3, 2],
    [0.18, 104, 16, 8],
    [0.32, 158, 42, 18],
    [0.46, 224, 79, 36],
    [0.62, 255, 140, 43],
    [0.8, 255, 198, 108],
    [1, 255, 242, 198],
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

function tuvalYap(g: number, y: number) {
  const t = document.createElement('canvas')
  t.width = g
  t.height = y
  return t
}

/** Duman bulutçukları: aynı fbm maskesi, iki ton (gri gövde, sıcak alt ışık). */
function dumanGorselleri() {
  const B = 128
  const gri: HTMLCanvasElement[] = []
  const sicak: HTMLCanvasElement[] = []
  for (let v = 0; v < 5; v++) {
    const maske = new Float32Array(B * B)
    for (let y = 0; y < B; y++) {
      for (let x = 0; x < B; x++) {
        const dx = (x - B / 2) / (B / 2)
        const dy = (y - B / 2) / (B / 2)
        const r = Math.hypot(dx, dy)
        if (r >= 1) continue
        const bulut = fbm(x / 22 + v * 7.3, y / 22 + v * 3.1, 400 + v, 4)
        const dus = Math.pow(1 - r * r, 1.6)
        maske[y * B + x] = Math.max(0, Math.min(1, (bulut - 0.28) * 2.1)) * dus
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
    gri.push(boya(112, 106, 102))
    sicak.push(boya(255, 112, 38))
  }
  return { gri, sicak }
}

function parlamaGorseli() {
  const B = 64
  const t = tuvalYap(B, B)
  const c = t.getContext('2d')!
  const g = c.createRadialGradient(B / 2, B / 2, 0, B / 2, B / 2, B / 2)
  g.addColorStop(0, 'rgba(255,242,198,1)')
  g.addColorStop(0.14, 'rgba(255,176,78,0.85)')
  g.addColorStop(0.4, 'rgba(224,79,36,0.32)')
  g.addColorStop(1, 'rgba(110,18,8,0)')
  c.fillStyle = g
  c.fillRect(0, 0, B, B)
  return t
}

/** Alev dili: tabanı solda, rüzgâra doğru sivrilen damla; akkor çekirdek → kızıl uç. */
function alevGorseli(enSicak: number) {
  const G = 96
  const Y = 40
  const tx = 16
  const t = tuvalYap(G, Y)
  const c = t.getContext('2d')!
  const veri = c.createImageData(G, Y)
  for (let y = 0; y < Y; y++) {
    for (let x = 0; x < G; x++) {
      const ileri = Math.max(0, (x - tx) / (G - tx - 2))
      const dx = x < tx ? (x - tx) / tx : ileri
      const yari = (Y / 2 - 2) * (x < tx ? 1 : Math.pow(1 - ileri, 0.8))
      const dy = yari > 0.01 ? (y - Y / 2 + 0.5) / yari : 9
      const r = Math.hypot(dx, dy)
      if (r >= 1) continue
      const k = Math.pow(1 - r, 1.4)
      const T = Math.min(1, enSicak * (0.25 + 0.85 * k) * (1 - 0.45 * ileri))
      const li = Math.min(255, (T * 255) | 0) * 3
      const o = (y * G + x) * 4
      veri.data[o] = SICAKLIK[li]
      veri.data[o + 1] = SICAKLIK[li + 1]
      veri.data[o + 2] = SICAKLIK[li + 2]
      veri.data[o + 3] = Math.min(255, k * 1.3 * 255)
    }
  }
  c.putImageData(veri, 0, 0)
  return { tuval: t, taban: tx / G }
}
// ---------- Parçacıklar ----------

interface Duman {
  x: number
  y: number
  vx: number
  vy: number
  yas: number
  omur: number
  boy: number
  buyume: number
  yog: number
  sicak: number
  tur: number
}

interface Kivilcim {
  x: number
  y: number
  vx: number
  vy: number
  yas: number
  omur: number
  boy: number
  sicaklik: number
  faz: number
  ates: boolean // düşünce küçük sıçrama odağı yakabilir
  hedefli: boolean
}

interface Odak {
  x: number
  y: number
  yas: number
  omur: number
  boy: number
  faz: number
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

// ---------- Noktalı kartografik görünüm ----------

/** Termal demir paleti: soğuk mor → macenta → turuncu → akkor beyaz. */
const DEMIR = (() => {
  const duraklar: [number, number, number, number][] = [
    [0, 0, 0, 10],
    [0.16, 26, 6, 78],
    [0.36, 112, 14, 138],
    [0.54, 205, 44, 78],
    [0.7, 244, 112, 26],
    [0.85, 255, 196, 66],
    [1, 255, 252, 232],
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

const NOKTA_SEVIYE = 12

/** Hücre içinde ortalanmış, kenarı yumuşatılmış nokta çekirdekleri (yarıçap parlaklıkla büyür). */
function noktaCekirdekleri(P: number) {
  const cekirdekler: Float32Array[] = []
  const ornek = 5
  for (let l = 0; l < NOKTA_SEVIYE; l++) {
    const r = P * (0.17 + (0.17 * l) / (NOKTA_SEVIYE - 1))
    const k = new Float32Array(P * P)
    for (let y = 0; y < P; y++) {
      for (let x = 0; x < P; x++) {
        let kap = 0
        for (let sy = 0; sy < ornek; sy++) {
          for (let sx = 0; sx < ornek; sx++) {
            const dx = x + (sx + 0.5) / ornek - P / 2
            const dy = y + (sy + 0.5) / ornek - P / 2
            if (dx * dx + dy * dy < r * r) kap++
          }
        }
        k[y * P + x] = kap / (ornek * ornek)
      }
    }
    cekirdekler.push(k)
  }
  return cekirdekler
}

// ---------- Bileşen ----------

export function HeroYayilimSahnesi({ kayitModu = false }: { kayitModu?: boolean } = {}) {
  const { t } = useTranslation()
  const tuvalRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const tuval = tuvalRef.current
    if (!tuval) return
    const ctx = tuval.getContext('2d')
    if (!ctx) return

    const model = modelKur()
    const rnd = mulberry(20260722)

    const komurTuval = tuvalYap(AG, AY)
    const atesTuval = tuvalYap(AG, AY)
    const hale1 = tuvalYap(120, 75)
    const hale2 = tuvalYap(40, 25)
    const komurCtx = komurTuval.getContext('2d')!
    const atesCtx = atesTuval.getContext('2d')!
    const hale1Ctx = hale1.getContext('2d')!
    const hale2Ctx = hale2.getContext('2d')!
    const komurVeri = komurCtx.createImageData(AG, AY)
    const atesVeri = atesCtx.createImageData(AG, AY)
    const duman = dumanGorselleri()
    const parlama = parlamaGorseli()
    const alevBas = alevGorseli(1)
    const alevKanat = alevGorseli(0.55)

    // Kabartma ve orman örtüsü (model ızgarasında, bir kez)
    const golgeTuval = tuvalYap(AG, AY)
    const ormanTuval = tuvalYap(AG, AY)
    {
      const g = golgeTuval.getContext('2d')!
      const gv = g.createImageData(AG, AY)
      const o = ormanTuval.getContext('2d')!
      const ov = o.createImageData(AG, AY)
      for (let i = 0; i < N; i++) {
        const v = 4 + 34 * Math.pow(model.golge[i], 1.5) + 10 * model.yukseklik[i]
        gv.data[i * 4] = v
        gv.data[i * 4 + 1] = v * 1.01
        gv.data[i * 4 + 2] = v * 1.05
        gv.data[i * 4 + 3] = 255
        ov.data[i * 4] = 70
        ov.data[i * 4 + 1] = 112
        ov.data[i * 4 + 2] = 78
        ov.data[i * 4 + 3] = 255 * yumusak(0.35, 0.95, model.yakit[i])
      }
      g.putImageData(gv, 0, 0)
      o.putImageData(ov, 0, 0)
    }

    // Boyutlar: P cihaz pikseli aralıklı nokta ızgarası; harita her hücreye 2 × 2 piksel düşecek çözünürlükte çizilir
    let DG = 1
    let DY = 1
    let P = 4
    let HG = 1
    let HY = 1
    let s = 1
    let ox = 0
    let oy = 0
    let cekirdekler: Float32Array[] = []
    let cikti: ImageData | null = null
    let hucreIndeks = new Int32Array(0)
    const harita = tuvalYap(1, 1)
    const hc = harita.getContext('2d')!
    const taban = tuvalYap(1, 1)
    const korKatman = tuvalYap(1, 1)
    const ara = tuvalYap(1, 1)
    const arac = ara.getContext('2d')!
    const kucuk = tuvalYap(1, 1)
    const kucukCtx = kucuk.getContext('2d', { willReadFrequently: true })!

    const katmanlariKur = () => {
      const k = 0.75 // çizgi kalınlıkları nokta hücresine göre (hücre başına 2 harita pikseli)

      taban.width = HG
      taban.height = HY
      const z = taban.getContext('2d')!
      z.fillStyle = '#0b0c0e'
      z.fillRect(0, 0, HG, HY)
      z.imageSmoothingEnabled = true
      z.imageSmoothingQuality = 'high'
      z.globalAlpha = 0.42
      z.drawImage(golgeTuval, ox, oy, AG * s, AY * s)
      z.globalAlpha = 0.1
      z.drawImage(ormanTuval, ox, oy, AG * s, AY * s)
      z.globalAlpha = 1
      z.lineJoin = 'round'
      z.lineCap = 'round'
      for (const ana of [false, true]) {
        z.beginPath()
        for (const e of model.egriler) if (e.ana === ana) egriYolu(z, e.egri, s, ox, oy)
        z.strokeStyle = ana ? 'rgba(225,230,238,0.34)' : 'rgba(225,230,238,0.14)'
        z.lineWidth = (ana ? 1.5 : 0.9) * k
        z.stroke()
      }
      const km = (1000 / (HUCRE_M / 2)) * s
      z.strokeStyle = 'rgba(255,255,255,0.3)'
      z.lineWidth = 1 * k
      z.beginPath()
      for (let x = ox + km / 2; x < HG; x += km) {
        for (let y = oy + km / 2; y < HY; y += km) {
          z.moveTo(x - 6 * k, y)
          z.lineTo(x + 6 * k, y)
          z.moveTo(x, y - 6 * k)
          z.lineTo(x, y + 6 * k)
        }
      }
      z.stroke()

      // yanık alan: kızıl tarama ve kızıl eş yükselti eğrileri (kömür maskesiyle kesilir)
      korKatman.width = HG
      korKatman.height = HY
      const kk = korKatman.getContext('2d')!
      kk.strokeStyle = 'rgba(236,90,58,0.24)'
      kk.lineWidth = 1.2 * k
      kk.beginPath()
      const adim = 9 * k
      for (let d = -HY; d < HG; d += adim) {
        kk.moveTo(d, HY)
        kk.lineTo(d + HY, 0)
      }
      kk.stroke()
      kk.lineJoin = 'round'
      for (const ana of [false, true]) {
        kk.beginPath()
        for (const e of model.egriler) if (e.ana === ana) egriYolu(kk, e.egri, s, ox, oy)
        kk.strokeStyle = ana ? 'rgba(242,138,94,0.88)' : 'rgba(236,90,58,0.6)'
        kk.lineWidth = (ana ? 1.6 : 1) * k
        kk.stroke()
      }
      ara.width = HG
      ara.height = HY
    }

    const boyutla = () => {
      if (kayitModu) {
        const r = tuval.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        DG = Math.round(r.width * dpr)
        DY = Math.round(r.height * dpr)
        P = Math.max(3, Math.round(2 * dpr))
      } else {
        const r = tuval.getBoundingClientRect()
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        DG = Math.max(1, Math.round(r.width * dpr))
        DY = Math.max(1, Math.round(r.height * dpr))
        P = Math.max(3, Math.round(2 * dpr))
      }
      tuval.width = DG
      tuval.height = DY
      const CG = Math.floor(DG / P)
      const CY = Math.floor(DY / P)
      HG = CG * 2
      HY = CY * 2
      harita.width = HG
      harita.height = HY
      kucuk.width = CG
      kucuk.height = CY
      s = Math.max(HG / AG, HY / AY)
      ox = (HG - AG * s) / 2
      oy = (HY - AY * s) / 2
      cekirdekler = noktaCekirdekleri(P)
      cikti = ctx.createImageData(DG, DY)
      hucreIndeks = new Int32Array(CG * CY)
      for (let cy = 0; cy < CY; cy++) {
        for (let cx = 0; cx < CG; cx++) {
          const fx = Math.floor((cx * 2 + 1 - ox) / s)
          const fy = Math.floor((cy * 2 + 1 - oy) / s)
          hucreIndeks[cy * CG + cx] = fx >= 0 && fy >= 0 && fx < AG && fy < AY ? fy * AG + fx : -1
        }
      }
      katmanlariKur()
    }

    // ---------- Ateş rasterı ----------

    const basSira = new Int32Array(BAS_KAPASITE)
    let basSay = 0
    const icSira = new Int32Array(IC_KAPASITE)
    let icSay = 0
    const kanatSira = new Int32Array(KANAT_KAPASITE)
    let kanatSay = 0

    const rasterGuncelle = (saat: number, atesAlfa: number, an: number) => {
      const kd = komurVeri.data
      const ad = atesVeri.data
      const { toa, hiz, siddet, yakit, kor, korSure, faz, kul, doku } = model
      basSay = 0
      icSay = 0
      kanatSay = 0
      const k1x = -RUZGAR.x * an * 11
      const k1y = -RUZGAR.y * an * 11
      const k2x = -RUZGAR.x * an * 4 + RUZGAR.y * an * 6 + 97
      const k2y = -RUZGAR.y * an * 4 - RUZGAR.x * an * 6 + 41
      const i1x = Math.floor(k1x)
      const i1y = Math.floor(k1y)
      const f1x = k1x - i1x
      const f1y = k1y - i1y
      const i2x = Math.floor(k2x)
      const i2y = Math.floor(k2y)
      const f2x = k2x - i2x
      const f2y = k2y - i2y

      for (let y = 0; y < AY; y++) {
        const r1a = ((y + i1y) & 255) * GT
        const r1b = ((y + i1y + 1) & 255) * GT
        const r2a = ((y + i2y) & 255) * GT
        const r2b = ((y + i2y + 1) & 255) * GT
        const r0 = ((y + 73) & 255) * GT
        for (let x = 0; x < AG; x++) {
          const i = y * AG + x
          const o = i * 4
          const fark = saat - toa[i]
          if (fark < -1.5) {
            kd[o + 3] = 0
            ad[o + 3] = 0
            continue
          }
          const sd = siddet[i]
          const hz = hiz[i]
          const yk = Math.min(1, yakit[i])
          const c1 = (x + i1x) & 255
          const c1b = (c1 + 1) & 255
          const n1 =
            (doku[r1a + c1] * (1 - f1x) + doku[r1a + c1b] * f1x) * (1 - f1y) +
            (doku[r1b + c1] * (1 - f1x) + doku[r1b + c1b] * f1x) * f1y
          const c2 = (x + i2x) & 255
          const c2b = (c2 + 1) & 255
          const n2 =
            (doku[r2a + c2] * (1 - f2x) + doku[r2a + c2b] * f2x) * (1 - f2y) +
            (doku[r2b + c2] * (1 - f2x) + doku[r2b + c2b] * f2x) * f2y
          const n0 = doku[r0 + ((x + 151) & 255)]

          const dYal = fark * hz
          const d = dYal + (n1 - 0.5) * (1.2 + 8 * sd)
          const D = 1.4 + 11 * sd

          const dk = dYal + (n0 - 0.5) * 1.6
          if (dk > -0.4) {
            const kapsama = Math.min(1, (dk + 0.4) / Math.min(D, 2.6))
            const taze = fark > 0 ? Math.exp(-fark / 2.2) : 1
            const kl = kul[i]
            kd[o] = 7 + kl * 9 + 42 * taze
            kd[o + 1] = 6 + kl * 8 + 13 * taze
            kd[o + 2] = 6 + kl * 7 + 6 * taze
            kd[o + 3] = 255 * kapsama * (0.52 + 0.26 * yk) * atesAlfa
          } else {
            kd[o + 3] = 0
          }

          let T = 0
          if (d >= 0 && d < D) {
            const u = d / D
            const sekil = u < 0.14 ? u / 0.14 : Math.pow(1 - (u - 0.14) / 0.86, 1.5)
            T = Math.min(1, (0.3 + 0.82 * sd) * sekil * (0.55 + 0.9 * n2))
            if (sd < 0.55) {
              const kir = yumusak(0.4, 0.6, n0 * 0.65 + n1 * 0.35)
              T *= kir + (1 - kir) * (sd / 0.55)
            }
            T *= (0.42 + 0.58 * yk) * (0.86 + 0.14 * Math.sin(an * 13 + faz[i]))
            if (sd > 0.5 && sekil > 0.45) {
              if (basSay < BAS_KAPASITE) basSira[basSay++] = i
            } else if (sekil > 0.5 && T > 0.12 && kanatSay < KANAT_KAPASITE) kanatSira[kanatSay++] = i
          } else if (d < 0) {
            const P0 = 0.6 + 4.5 * sd
            if (d > -P0) T = 0.22 * sd * (1 + d / P0) * (0.5 + n1)
          } else {
            const gecen = Math.max(0, fark - D / hz)
            T = 0.16 * Math.exp(-gecen / 0.35) * (0.55 + 0.45 * n0) * yk
            const kr = kor[i]
            if (kr > 0) {
              const tit = 0.66 + 0.34 * Math.sin(an * (1.6 + kr * 2.5) + faz[i]) * Math.sin(an * 0.7 + faz[i] * 2.3)
              T = Math.max(T, kr * 0.78 * Math.exp(-gecen / korSure[i]) * tit)
            }
            if (gecen < 2.5 && kr > 0.3 && icSay < IC_KAPASITE) icSira[icSay++] = i
          }
          T *= atesAlfa
          if (T < 0.012) {
            ad[o + 3] = 0
            continue
          }
          const li = Math.min(255, (T * 255) | 0) * 3
          ad[o] = SICAKLIK[li]
          ad[o + 1] = SICAKLIK[li + 1]
          ad[o + 2] = SICAKLIK[li + 2]
          ad[o + 3] = Math.min(255, T * 1.35 * 255)
        }
      }
      komurCtx.putImageData(komurVeri, 0, 0)
      atesCtx.putImageData(atesVeri, 0, 0)

      hale1Ctx.clearRect(0, 0, 120, 75)
      hale1Ctx.imageSmoothingQuality = 'high'
      hale1Ctx.drawImage(atesTuval, 0, 0, 120, 75)
      hale2Ctx.globalCompositeOperation = 'source-over'
      hale2Ctx.clearRect(0, 0, 40, 25)
      hale2Ctx.drawImage(hale1, 0, 0, 40, 25)
      hale2Ctx.globalCompositeOperation = 'source-atop'
      hale2Ctx.fillStyle = 'rgba(255,78,24,0.55)'
      hale2Ctx.fillRect(0, 0, 40, 25)
      hale2Ctx.globalCompositeOperation = 'source-over'
    }

    // ---------- Parçacıklar ----------

    const dumanlar: Duman[] = []
    const kivilcimlar: Kivilcim[] = []
    const odaklar: Odak[] = []
    let dumanBirikim = 0
    let kivilcimBirikim = 0
    let hedefBirikim = 0

    const hucreXY = (i: number) => [(i % AG) + 0.5 + (rnd() - 0.5) * 1.6, ((i / AG) | 0) + 0.5 + (rnd() - 0.5) * 1.6]

    const dumanDogur = (i: number, bas: boolean) => {
      const [x, y] = hucreXY(i)
      const sap = (rnd() - 0.5) * 0.5
      const c = Math.cos(sap)
      const sn = Math.sin(sap)
      const v = bas ? 20 + rnd() * 16 : 10 + rnd() * 8
      dumanlar.push({
        x,
        y,
        vx: (RUZGAR.x * c - RUZGAR.y * sn) * v,
        vy: (RUZGAR.x * sn + RUZGAR.y * c) * v,
        yas: 0,
        omur: bas ? 4.5 + rnd() * 3 : 2.5 + rnd() * 2,
        boy: bas ? 6 + rnd() * 5 : 3 + rnd() * 2,
        buyume: bas ? 8 + rnd() * 6 : 3 + rnd() * 2,
        yog: bas ? 0.38 + rnd() * 0.18 : 0.14 + rnd() * 0.08,
        sicak: bas ? 0.55 + rnd() * 0.45 : 0.15,
        tur: Math.floor(rnd() * duman.gri.length),
      })
    }

    const kivilcimDogur = (i: number, hedef: { x: number; y: number } | null) => {
      const [x, y] = hucreXY(i)
      const iri = !hedef && rnd() < 0.08
      let vx: number
      let vy: number
      let omur: number
      if (hedef) {
        omur = 1.1 + rnd() * 0.7
        vx = (hedef.x + (rnd() - 0.5) * 6 - x) / omur
        vy = (hedef.y + (rnd() - 0.5) * 6 - y) / omur
      } else {
        const sap = (rnd() - 0.5) * 1.1
        const c = Math.cos(sap)
        const sn = Math.sin(sap)
        const v = 22 + rnd() * 52
        vx = (RUZGAR.x * c - RUZGAR.y * sn) * v
        vy = (RUZGAR.x * sn + RUZGAR.y * c) * v
        omur = iri ? 1.5 + rnd() * 1.3 : 0.4 + rnd() * 1.4
      }
      kivilcimlar.push({
        x,
        y,
        vx,
        vy,
        yas: 0,
        omur,
        boy: iri || hedef ? 0.9 + rnd() * 0.5 : 0.35 + rnd() * 0.55,
        sicaklik: 0.7 + rnd() * 0.3,
        faz: rnd() * 10,
        ates: iri,
        hedefli: !!hedef,
      })
    }

    const parcacikGuncelle = (dt: number, an: number, saat: number, atesAlfa: number) => {
      const { toa, yakit, sicrama } = model
      if (atesAlfa > 0.05) {
        const yog = Math.min(1, basSay / 900)
        dumanBirikim += dt * (basSay ? 5 + 24 * yog : 0) * atesAlfa + dt * (icSay ? 4 : 0) * atesAlfa
        while (dumanBirikim >= 1) {
          dumanBirikim -= 1
          if (dumanlar.length >= 230) continue
          const basMi = basSay > 0 && (icSay === 0 || rnd() < 0.82)
          if (basMi) dumanDogur(basSira[Math.floor(rnd() * basSay)], true)
          else if (icSay) dumanDogur(icSira[Math.floor(rnd() * icSay)], false)
        }
        kivilcimBirikim += dt * (basSay ? 14 + 70 * yog : 0) * atesAlfa
        while (kivilcimBirikim >= 1) {
          kivilcimBirikim -= 1
          if (kivilcimlar.length < 280 && basSay) kivilcimDogur(basSira[Math.floor(rnd() * basSay)], null)
        }
        if (saat > sicrama.saat - 1.3 && saat < sicrama.saat + 0.1 && basSay) {
          hedefBirikim += dt * 3
          while (hedefBirikim >= 1) {
            hedefBirikim -= 1
            kivilcimDogur(basSira[Math.floor(rnd() * basSay)], sicrama)
          }
        }
      }

      for (let i = dumanlar.length - 1; i >= 0; i--) {
        const d = dumanlar[i]
        d.yas += dt
        if (d.yas > d.omur) {
          dumanlar[i] = dumanlar[dumanlar.length - 1]
          dumanlar.pop()
          continue
        }
        const sap = (degerGurultusu(d.x * 0.012, d.y * 0.012 - an * 0.05, 21) - 0.5) * 1.5 * dt
        const c = Math.cos(sap)
        const sn = Math.sin(sap)
        const vx = d.vx * c - d.vy * sn
        const vy = d.vx * sn + d.vy * c
        d.vx = vx
        d.vy = vy
        d.x += vx * dt
        d.y += vy * dt
        d.boy += d.buyume * dt
      }

      for (let i = kivilcimlar.length - 1; i >= 0; i--) {
        const k = kivilcimlar[i]
        k.yas += dt
        if (k.yas > k.omur) {
          if (k.ates && odaklar.length < 12) {
            const fx = Math.floor(k.x)
            const fy = Math.floor(k.y)
            if (fx >= 0 && fy >= 0 && fx < AG && fy < AY) {
              const j = fy * AG + fx
              if (toa[j] > saat + 0.4 && yakit[j] > 0.4) {
                odaklar.push({ x: k.x, y: k.y, yas: 0, omur: 1.6 + rnd() * 2.2, boy: 2.2 + rnd() * 2.2, faz: rnd() * 10 })
              }
            }
          }
          kivilcimlar[i] = kivilcimlar[kivilcimlar.length - 1]
          kivilcimlar.pop()
          continue
        }
        if (!k.hedefli) {
          const sap = (degerGurultusu(k.x * 0.035, k.y * 0.035 + an * 0.9, 13) - 0.5) * 3 * dt
          const c = Math.cos(sap)
          const sn = Math.sin(sap)
          const vx = k.vx * c - k.vy * sn
          const vy = k.vx * sn + k.vy * c
          const surt = 1 - 0.5 * dt
          k.vx = vx * surt + RUZGAR.x * 16 * dt
          k.vy = vy * surt + RUZGAR.y * 16 * dt
        }
        k.x += k.vx * dt
        k.y += k.vy * dt
      }

      for (let i = odaklar.length - 1; i >= 0; i--) {
        const o = odaklar[i]
        o.yas += dt
        const j = Math.min(AY - 1, Math.max(0, Math.floor(o.y))) * AG + Math.min(AG - 1, Math.max(0, Math.floor(o.x)))
        if (o.yas > o.omur || toa[j] <= saat) {
          odaklar[i] = odaklar[odaklar.length - 1]
          odaklar.pop()
        }
      }
    }

    // ---------- Harita karesi (kartografik dil, ara çözünürlükte) ----------

    const haritaCiz = (saat: number, atesAlfa: number, an: number) => {
      const k = 0.75
      const faz = (an / DONGU_SN) * Math.PI * 2 // döngüye kilitli: video dikişsiz döner
      const X = (fx: number) => ox + fx * s
      const Y = (fy: number) => oy + fy * s
      hc.setTransform(1, 0, 0, 1, 0, 0)
      hc.globalAlpha = 1
      hc.globalCompositeOperation = 'source-over'
      hc.imageSmoothingEnabled = true
      hc.imageSmoothingQuality = 'high'
      hc.drawImage(taban, 0, 0)

      // yanık alan
      arac.globalCompositeOperation = 'source-over'
      arac.clearRect(0, 0, HG, HY)
      arac.drawImage(korKatman, 0, 0)
      arac.globalCompositeOperation = 'destination-in'
      arac.imageSmoothingEnabled = true
      arac.drawImage(komurTuval, ox, oy, AG * s, AY * s)
      arac.globalCompositeOperation = 'source-over'
      hc.drawImage(ara, 0, 0)

      // ateş ışığı ve alev dilleri
      hc.globalCompositeOperation = 'lighter'
      hc.globalAlpha = 0.4
      hc.drawImage(hale2, ox, oy, AG * s, AY * s)
      hc.globalAlpha = 0.35
      hc.drawImage(hale1, ox, oy, AG * s, AY * s)
      hc.globalAlpha = 0.9
      hc.drawImage(atesTuval, ox, oy, AG * s, AY * s)
      const alevDili = (sira: Int32Array, say: number, hedef: number, bas: boolean) => {
        if (!say) return
        const sec = Math.min(1, hedef / say) * Math.PI * 2
        const gorsel = bas ? alevBas : alevKanat
        for (let j = 0; j < say; j++) {
          const i = sira[j]
          const f = model.faz[i]
          if (f > sec) continue
          const sd = model.siddet[i]
          const tit = 0.5 + 0.5 * Math.sin(an * (8 + 5 * model.kor[i]) + f * 3) * Math.sin(an * 3.1 + f * 1.7)
          const h1 = karma(i, 4, 4)
          const h2 = karma(i, 5, 4)
          const uzun = (bas ? 2.5 + 10 * sd * (0.35 + 0.9 * h2) : 1 + 3 * sd * h2) * s * (0.6 + 0.8 * tit)
          const gen = uzun * (0.32 + 0.3 * h1)
          const aci = RUZGAR_ACI + 0.45 * Math.sin(an * 2.3 + f * 5) * (0.5 + h2) + (h1 - 0.5) * 1.3
          const c = Math.cos(aci)
          const sn = Math.sin(aci)
          hc.setTransform(c, sn, -sn, c, X((i % AG) + 0.5), Y(((i / AG) | 0) + 0.5))
          hc.globalAlpha = Math.min(1, (bas ? 0.55 + 0.45 * tit : 0.3 + 0.4 * tit) * atesAlfa)
          hc.drawImage(gorsel.tuval, -uzun * gorsel.taban, -gen / 2, uzun, gen)
        }
        hc.setTransform(1, 0, 0, 1, 0, 0)
      }
      alevDili(kanatSira, kanatSay, 70, false)
      alevDili(basSira, basSay, 520, true)
      hc.globalAlpha = 1
      hc.globalCompositeOperation = 'source-over'

      // geçmiş saat çizgileri (her 3 saatte bir)
      hc.globalAlpha = atesAlfa
      hc.lineJoin = 'round'
      hc.lineCap = 'round'
      hc.strokeStyle = 'rgba(242,138,94,0.55)'
      hc.lineWidth = 1.1 * k
      hc.beginPath()
      for (let h = 3; h < saat - 0.5; h += 3) {
        for (const e of esDegerEgrileri(model.toaKaba, YG, YY, h)) if (e.length >= 8) egriYolu(hc, e, s, ox, oy, 2, 1)
      }
      hc.stroke()

      // gelecek tahmini: kesikli
      hc.setLineDash([6 * k, 6 * k])
      hc.lineDashOffset = -((an * 8) % 12) * k
      hc.strokeStyle = 'rgba(255,214,150,0.36)'
      hc.beginPath()
      for (const e of esDegerEgrileri(model.toaKaba, YG, YY, saat + 6)) if (e.length >= 12) egriYolu(hc, e, s, ox, oy, 2, 1)
      hc.stroke()
      hc.setLineDash([])

      // cephe ve alev çentikleri
      const cephe = esDegerEgrileri(model.toaKaba, YG, YY, saat)
      hc.shadowColor = 'rgba(255,140,60,0.9)'
      hc.shadowBlur = 14 * k
      hc.strokeStyle = 'rgb(255,214,140)'
      hc.lineWidth = 2.6 * k
      hc.beginPath()
      for (const e of cephe) if (e.length >= 6) egriYolu(hc, e, s, ox, oy, 2, 1)
      hc.stroke()
      hc.shadowBlur = 0
      hc.lineWidth = 1.6 * k
      for (const e of cephe) {
        if (e.length < 10) continue
        for (let i = 2; i < e.length - 2; i += 6) {
          const fx = e[i] * 2 + 1
          const fy = e[i + 1] * 2 + 1
          let tx = e[i + 2] - e[i - 2]
          let ty = e[i + 3] - e[i - 1]
          const l = Math.hypot(tx, ty) || 1
          tx /= l
          ty /= l
          let nx = -ty
          let ny = tx
          const qx = Math.min(YG - 1, Math.max(0, Math.round(e[i] + nx * 1.5)))
          const qy = Math.min(YY - 1, Math.max(0, Math.round(e[i + 1] + ny * 1.5)))
          if (model.toaKaba[qy * YG + qx] < saat) {
            nx = -nx
            ny = -ny
          }
          const fi = Math.min(AY - 1, Math.max(0, fy | 0)) * AG + Math.min(AG - 1, Math.max(0, fx | 0))
          const sd = model.siddet[fi]
          const tit = 0.7 + 0.3 * Math.sin(an * 9 + i)
          const L = (2 + 9 * sd) * s * tit
          hc.strokeStyle = sicaklikRengi(0.55 + 0.45 * sd)
          hc.beginPath()
          hc.moveTo(X(fx), Y(fy))
          hc.lineTo(X(fx) + nx * L, Y(fy) + ny * L)
          hc.stroke()
        }
      }
      hc.globalAlpha = 1

      // rüzgâr okları (döngüye kilitli sapma)
      hc.strokeStyle = 'rgba(220,225,235,0.34)'
      hc.lineWidth = 1.2 * k
      hc.beginPath()
      const aralik = 36 * s
      let satir = 0
      for (let y = oy + aralik / 2; y < HY; y += aralik, satir++) {
        for (let x = ox + aralik / 2 + (satir % 2) * (aralik / 2); x < HG; x += aralik) {
          const u = (x - ox) / s
          const v = (y - oy) / s
          const sap = (degerGurultusu(u * 0.011 + 0.35 * Math.cos(faz), v * 0.011 + 0.35 * Math.sin(faz), 5) - 0.5) * 1.1
          const c = Math.cos(sap)
          const sn = Math.sin(sap)
          const vx = RUZGAR.x * c - RUZGAR.y * sn
          const vy = RUZGAR.x * sn + RUZGAR.y * c
          const L = 7.5 * s
          const ux = x + vx * L
          const uy = y + vy * L
          const uc = 2.6 * s
          const ug = 1.5 * s
          hc.moveTo(x - vx * L, y - vy * L)
          hc.lineTo(ux, uy)
          hc.moveTo(ux, uy)
          hc.lineTo(ux - vx * uc - vy * ug, uy - vy * uc + vx * ug)
          hc.moveTo(ux, uy)
          hc.lineTo(ux - vx * uc + vy * ug, uy - vy * uc - vx * ug)
        }
      }
      hc.stroke()

      // duman: yumuşak bulutlar (nokta ızgarasında benekli dokuya dönüşür)
      for (const d of dumanlar) {
        const oran = d.yas / d.omur
        const a = yumusak(0.02, 0.3, oran) * Math.pow(1 - oran, 1.3) * d.yog * atesAlfa
        if (a < 0.004) continue
        const r = d.boy * s
        hc.globalAlpha = Math.min(1, a * 0.5)
        hc.drawImage(duman.gri[d.tur], X(d.x) - r, Y(d.y) - r, r * 2, r * 2)
      }
      hc.globalCompositeOperation = 'lighter'
      for (const d of dumanlar) {
        const oran = d.yas / d.omur
        const a = yumusak(0, 0.12, oran) * d.sicak * Math.exp(-d.yas / 0.9) * 0.22 * atesAlfa
        if (a < 0.004) continue
        const r = d.boy * s * 0.85
        hc.globalAlpha = a
        hc.drawImage(duman.sicak[d.tur], X(d.x) - r, Y(d.y) - r, r * 2, r * 2)
      }

      // sıçrama odakları: ışık ve halka işareti
      for (const o of odaklar) {
        const zarf = Math.min(1, o.yas / 0.35) * Math.pow(Math.max(0, 1 - o.yas / o.omur), 0.8)
        const tit = 0.7 + 0.3 * Math.sin(an * 17 + o.faz) * Math.sin(an * 6.1 + o.faz * 2)
        const r = o.boy * s * (0.7 + 0.5 * Math.min(1, (o.yas / o.omur) * 2))
        hc.globalAlpha = Math.min(1, zarf * tit * atesAlfa)
        hc.drawImage(parlama, X(o.x) - r, Y(o.y) - r, r * 2, r * 2)
      }
      hc.globalCompositeOperation = 'source-over'
      hc.strokeStyle = 'rgba(255,150,90,0.9)'
      hc.lineWidth = 1.4 * k
      for (const o of odaklar) {
        hc.globalAlpha = Math.min(1, (o.yas / 0.35) * atesAlfa)
        hc.beginPath()
        hc.arc(X(o.x), Y(o.y), (2.2 + 1.1 * Math.sin(an * 6 + o.faz)) * s, 0, Math.PI * 2)
        hc.stroke()
      }

      // kıvılcımlar
      hc.globalCompositeOperation = 'lighter'
      for (const kv of kivilcimlar) {
        const oran = kv.yas / kv.omur
        const a = Math.pow(1 - oran, 1.1) * (0.65 + 0.35 * Math.sin(an * 24 + kv.faz)) * atesAlfa
        if (a < 0.02) continue
        const iz = 0.05 * s
        hc.globalAlpha = a
        hc.strokeStyle = sicaklikRengi(kv.sicaklik * (1 - 0.55 * oran))
        hc.lineWidth = kv.boy * Math.max(1, s * 0.7)
        hc.beginPath()
        hc.moveTo(X(kv.x) - kv.vx * iz, Y(kv.y) - kv.vy * iz)
        hc.lineTo(X(kv.x), Y(kv.y))
        hc.stroke()
      }
      hc.globalCompositeOperation = 'source-over'

      // tutuşma noktası
      const ix = X(KOKEN.x * 2 + 1)
      const iy = Y(KOKEN.y * 2 + 1)
      hc.globalAlpha = 1
      hc.strokeStyle = 'rgba(255,255,255,0.85)'
      hc.lineWidth = 1.4 * k
      hc.beginPath()
      hc.arc(ix, iy, 3.4 * s, 0, Math.PI * 2)
      hc.stroke()
      hc.fillStyle = '#fff'
      hc.beginPath()
      hc.arc(ix, iy, 1.1 * s, 0, Math.PI * 2)
      hc.fill()
    }

    // ---------- Kare: harita → nokta ızgarası, sürgünün sağında termal ----------

    const ciz = (saat: number, atesAlfa: number, an: number) => {
      if (!cikti) return
      haritaCiz(saat, atesAlfa, an)
      const CG = kucuk.width
      const CY = kucuk.height
      kucukCtx.clearRect(0, 0, CG, CY)
      kucukCtx.imageSmoothingEnabled = true
      kucukCtx.imageSmoothingQuality = 'high'
      kucukCtx.drawImage(harita, 0, 0, CG, CY)
      const p = kucukCtx.getImageData(0, 0, CG, CY).data
      const ad = atesVeri.data
      const { toa, yakit, golge } = model
      const o8 = cikti.data
      o8.fill(0)
      for (let i = 3; i < o8.length; i += 4) o8[i] = 255

      const ayir = Math.round(CG * (0.56 + 0.28 * Math.sin((an / DONGU_SN) * Math.PI * 2)))
      for (let cy = 0; cy < CY; cy++) {
        for (let cx = 0; cx < CG; cx++) {
          const c = cy * CG + cx
          const o = c * 4
          const L = (0.3 * p[o] + 0.59 * p[o + 1] + 0.11 * p[o + 2]) / 255
          let r: number
          let g: number
          let b: number
          let parlak: number
          if (cx >= ayir) {
            // termal: aktif alev, soğuyan yanık, güneş almış yamaç + harita çizgileri
            const fi = hucreIndeks[c]
            let isi = 0.08
            if (fi >= 0) {
              const alev = ad[fi * 4 + 3] / 255
              const fark = saat - toa[fi]
              const kalan = fark > 0 ? 0.4 * Math.exp(-fark / 4) * Math.min(1, yakit[fi]) * atesAlfa : 0
              isi = Math.max(alev, kalan) + 0.07 + 0.12 * golge[fi]
            }
            const v = Math.min(1, isi + 1.25 * L)
            const k = ((v * 255) | 0) * 3
            r = DEMIR[k]
            g = DEMIR[k + 1]
            b = DEMIR[k + 2]
            parlak = v
          } else {
            r = Math.min(255, p[o] * 2.25 + 5)
            g = Math.min(255, p[o + 1] * 2.25 + 5)
            b = Math.min(255, p[o + 2] * 2.25 + 7)
            parlak = Math.min(1, L * 2.25)
          }
          const cek = cekirdekler[Math.min(NOKTA_SEVIYE - 1, (Math.sqrt(parlak) * 1.15 * (NOKTA_SEVIYE - 1)) | 0)]
          const x0 = cx * P
          const y0 = cy * P
          for (let yy = 0; yy < P; yy++) {
            let q = ((y0 + yy) * DG + x0) * 4
            const sat = yy * P
            for (let xx = 0; xx < P; xx++, q += 4) {
              const kap = cek[sat + xx]
              if (kap === 0) continue
              o8[q] = r * kap
              o8[q + 1] = g * kap
              o8[q + 2] = b * kap
            }
          }
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
      ctx.putImageData(cikti, 0, 0)

      // ışık saçılması: noktaların üstünde yumuşak akkor parıltı
      const sc = DG / HG
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.2
      ctx.drawImage(hale2, ox * sc, oy * sc, AG * s * sc, AY * s * sc)
      ctx.globalAlpha = 0.12
      ctx.drawImage(hale1, ox * sc, oy * sc, AG * s * sc, AY * s * sc)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'

      // sürgü çizgisi
      const sx = ayir * P - 0.5
      const gr = ctx.createLinearGradient(0, 0, 0, DY)
      gr.addColorStop(0, 'rgba(255,255,255,0)')
      gr.addColorStop(0.5, 'rgba(255,255,255,0.78)')
      gr.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = gr
      ctx.fillRect(sx - P / 4, 0, Math.max(1, P / 2), DY)
    }

    const dongu = (an: number) => {
      const p = (an % DONGU_SN) / DONGU_SN
      const ilerleme = Math.min(1, p / YAYILIM_PAYI)
      const saat = SON_SAAT * Math.pow(ilerleme, 1.08)
      const atesAlfa = p < 0.025 ? p / 0.025 : p > 0.9 ? Math.max(0, 1 - (p - 0.9) / 0.1) : 1
      return { saat, atesAlfa }
    }

    const temizle = () => {
      dumanlar.length = 0
      kivilcimlar.length = 0
      odaklar.length = 0
    }

    const adimAt = (an: number, dt: number) => {
      const { saat, atesAlfa } = dongu(an)
      rasterGuncelle(saat, atesAlfa, an)
      parcacikGuncelle(dt, an, saat, atesAlfa)
      if (atesAlfa === 0) temizle()
      ciz(saat, atesAlfa, an)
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
          adimAt(an, dt)
        },
        poster() {
          temizle()
          // ~%60 yayılım; duman ve kıvılcımlar ön koşturulur
          const hedef = DONGU_SN * YAYILIM_PAYI * 0.62
          for (let t = hedef - 5; t < hedef; t += 1 / 60) {
            const { saat, atesAlfa } = dongu(t)
            rasterGuncelle(saat, atesAlfa, t)
            parcacikGuncelle(1 / 60, t, saat, atesAlfa)
          }
          const { saat, atesAlfa } = dongu(hedef)
          ciz(saat, atesAlfa, hedef)
        },
      }
      return () => {
        delete w.__sahneKayit
      }
    }

    // Canlı önizleme (yalnız geliştirme; sayfada önceden kaydedilmiş video oynar)
    let kare = 0
    let onceki = 0
    let an = 0
    const adim = (simdi: number) => {
      const dt = onceki ? Math.min(0.05, (simdi - onceki) / 1000) : 1 / 60
      onceki = simdi
      an += dt
      adimAt(an, dt)
      kare = requestAnimationFrame(adim)
    }
    kare = requestAnimationFrame(adim)
    const ro = new ResizeObserver(() => boyutla())
    ro.observe(tuval)
    return () => {
      cancelAnimationFrame(kare)
      ro.disconnect()
    }
  }, [kayitModu])

  return (
    <canvas
      ref={tuvalRef}
      role="img"
      aria-label={t('giris.hero.sahne.etiket')}
      className="absolute inset-0 block h-full w-full"
    />
  )
}
