import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

/*
 * Giriş sayfasının sağ çerçevesi için yaşayan 2B yayılım sahnesi (yazısız).
 * Saf <canvas>: gece, yüksek irtifadan optik + termal görünüm.
 * Prosedürel sırt/vadi arazisi, mikro kabartma ve orman örtüsü dokusu;
 * eğim + rüzgâr + yakıtla anizotrop Dijkstra varış zamanı (TOA). Her karede:
 * baş/kanat/geri ateşe göre değişen alev cephesi, soğuyan yanık iç alan ve
 * közler, rüzgârla sürüklenen duman ve kıvılcımlar, ara sıra sıçrama odakları.
 * 18 sn'lik döngü, sonunda yumuşak sönüp yeniden başlar.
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

/** Ağaç tepesi dokusu: overlay ile karışan gri döşeme (128 nötr). */
function tacDokusu() {
  const T = 512
  const H = 6
  const kapsama = new Float32Array(T * T)
  const isik = new Float32Array(T * T)
  const kac = T / H
  for (let cy = 0; cy < kac; cy++) {
    for (let cx = 0; cx < kac; cx++) {
      const px = (cx + karma(cx, cy, 301)) * H
      const py = (cy + karma(cx, cy, 302)) * H
      const r = 2.1 + 2.1 * karma(cx, cy, 303)
      const R = Math.ceil(r)
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const q = Math.hypot(dx, dy) / r
          if (q >= 1) continue
          const xx = (((Math.floor(px) + dx) % T) + T) % T
          const yy = (((Math.floor(py) + dy) % T) + T) % T
          const j = yy * T + xx
          const kap = 1 - q * q
          if (kap > kapsama[j]) {
            kapsama[j] = kap
            isik[j] = Math.max(-1, Math.min(1, -(dx + dy) / (1.6 * r)))
          }
        }
      }
    }
  }
  const t = tuvalYap(T, T)
  const c = t.getContext('2d')!
  const veri = c.createImageData(T, T)
  for (let i = 0; i < T * T; i++) {
    const k = kapsama[i]
    const v = 128 - (1 - k) * 78 + k * isik[i] * 70
    veri.data[i * 4] = v
    veri.data[i * 4 + 1] = v
    veri.data[i * 4 + 2] = v
    veri.data[i * 4 + 3] = 255
  }
  c.putImageData(veri, 0, 0)
  return t
}

// ---------- Parçacıklar ----------

interface Akis {
  x: number
  y: number
  omur: number
  yas: number
  iz: number[]
}

function akisDogur(p: Akis | null, rnd: () => number, ilk: boolean): Akis {
  const a = p ?? { x: 0, y: 0, omur: 0, yas: 0, iz: [] }
  if (ilk || rnd() < 0.55) {
    a.x = rnd() * AG
    a.y = rnd() * AY
  } else if (rnd() < 0.5) {
    a.x = -4
    a.y = rnd() * AY
  } else {
    a.x = rnd() * AG
    a.y = AY + 4
  }
  a.omur = 3 + rnd() * 3.5
  a.yas = ilk ? rnd() * a.omur : 0
  a.iz.length = 0
  return a
}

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

// ---------- Bileşen ----------

export function HeroYayilimSahnesi({ kayitModu = false }: { kayitModu?: boolean } = {}) {
  const { t } = useTranslation()
  const tuvalRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const tuval = tuvalRef.current
    if (!tuval) return
    const ctx = tuval.getContext('2d')
    if (!ctx) return

    const azalt = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const model = modelKur()
    const rnd = mulberry(20260722)

    // Ekran dışı katmanlar
    const zemin = tuvalYap(1, 1)
    const ortuTuval = tuvalYap(1, 1)
    const golgeTuval = tuvalYap(AG, AY)
    const maskeTuval = tuvalYap(AG, AY)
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
    const tac = tacDokusu()

    // Gece kabartması (ay ışığı serinliğinde) ve orman maskesi (bir kez)
    {
      const g = golgeTuval.getContext('2d')!
      const veri = g.createImageData(AG, AY)
      const m = maskeTuval.getContext('2d')!
      const mv = m.createImageData(AG, AY)
      for (let i = 0; i < N; i++) {
        const s = model.golge[i]
        const z = model.yukseklik[i]
        const v = 4 + 30 * Math.pow(s, 1.5) + 9 * z
        veri.data[i * 4] = v * 1.02
        veri.data[i * 4 + 1] = v
        veri.data[i * 4 + 2] = v * 1.04
        veri.data[i * 4 + 3] = 255
        mv.data[i * 4] = 46
        mv.data[i * 4 + 1] = 74
        mv.data[i * 4 + 2] = 44
        mv.data[i * 4 + 3] = 255 * yumusak(0.3, 0.85, model.yakit[i])
      }
      g.putImageData(veri, 0, 0)
      m.putImageData(mv, 0, 0)
    }

    let G = 0 // css genişlik
    let Y = 0
    let dpr = 1
    let s = 1 // ince hücre → css px
    let ox = 0
    let oy = 0

    const zeminKur = () => {
      zemin.width = tuval.width
      zemin.height = tuval.height
      const z = zemin.getContext('2d')!
      z.setTransform(dpr, 0, 0, dpr, 0, 0)
      z.fillStyle = '#040405'
      z.fillRect(0, 0, G, Y)
      z.imageSmoothingEnabled = true
      z.imageSmoothingQuality = 'high'
      z.drawImage(golgeTuval, ox, oy, AG * s, AY * s)

      // orman örtüsü: ağaç tepesi dokusu yalnız yakıtlı yamaçlarda
      ortuTuval.width = tuval.width
      ortuTuval.height = tuval.height
      const o = ortuTuval.getContext('2d')!
      o.setTransform(dpr, 0, 0, dpr, 0, 0)
      const desen = o.createPattern(tac, 'repeat')
      if (desen) {
        desen.setTransform(new DOMMatrix().scale(0.5))
        o.fillStyle = desen
        o.fillRect(0, 0, G, Y)
        o.globalCompositeOperation = 'destination-in'
        o.imageSmoothingEnabled = true
        o.drawImage(maskeTuval, ox, oy, AG * s, AY * s)
        z.setTransform(1, 0, 0, 1, 0, 0)
        z.globalCompositeOperation = 'overlay'
        z.globalAlpha = 0.45
        z.drawImage(ortuTuval, 0, 0)
        z.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
      z.globalCompositeOperation = 'source-over'
      z.globalAlpha = 1

      // eş yükselti eğrileri
      z.lineJoin = 'round'
      z.lineCap = 'round'
      for (const ana of [false, true]) {
        z.beginPath()
        for (const e of model.egriler) if (e.ana === ana) egriYolu(z, e.egri, s, ox, oy)
        z.strokeStyle = ana ? 'rgba(236,236,240,0.17)' : 'rgba(236,236,240,0.065)'
        z.lineWidth = ana ? 0.9 : Math.max(0.5, 1 / dpr)
        z.stroke()
      }

      // koordinat ızgarası (1 km) ve kenar çentikleri
      const km = (1000 / (HUCRE_M / 2)) * s
      z.strokeStyle = 'rgba(255,255,255,0.03)'
      z.lineWidth = 1 / dpr
      z.beginPath()
      for (let x = ox % km; x < G; x += km) {
        const px = Math.round(x * dpr) / dpr + 0.5 / dpr
        z.moveTo(px, 0)
        z.lineTo(px, Y)
      }
      for (let y = oy % km; y < Y; y += km) {
        const py = Math.round(y * dpr) / dpr + 0.5 / dpr
        z.moveTo(0, py)
        z.lineTo(G, py)
      }
      z.stroke()
      z.strokeStyle = 'rgba(255,255,255,0.28)'
      z.beginPath()
      for (let x = ox % (km / 5); x < G; x += km / 5) {
        const k = Math.abs(((x - (ox % km)) / km) % 1)
        const u = k < 0.01 || k > 0.99 ? 6 : 3
        z.moveTo(x, 0)
        z.lineTo(x, u)
        z.moveTo(x, Y)
        z.lineTo(x, Y - u)
      }
      for (let y = oy % (km / 5); y < Y; y += km / 5) {
        const k = Math.abs(((y - (oy % km)) / km) % 1)
        const u = k < 0.01 || k > 0.99 ? 6 : 3
        z.moveTo(0, y)
        z.lineTo(u, y)
        z.moveTo(G, y)
        z.lineTo(G - u, y)
      }
      z.stroke()

      // kenar kararması
      const vin = z.createRadialGradient(G / 2, Y / 2, Math.min(G, Y) * 0.35, G / 2, Y / 2, Math.hypot(G, Y) * 0.6)
      vin.addColorStop(0, 'rgba(0,0,0,0)')
      vin.addColorStop(1, 'rgba(0,0,0,0.55)')
      z.fillStyle = vin
      z.fillRect(0, 0, G, Y)
    }

    const boyutla = () => {
      const r = tuval.getBoundingClientRect()
      G = Math.max(1, r.width)
      Y = Math.max(1, r.height)
      dpr = kayitModu ? 1 : Math.min(window.devicePixelRatio || 1, 2.5)
      tuval.width = Math.round(G * dpr)
      tuval.height = Math.round(Y * dpr)
      s = Math.max(G / AG, Y / AY)
      ox = (G - AG * s) / 2
      oy = (Y - AY * s) / 2
      zeminKur()
    }

    // ---------- Ateş rasterı ----------

    const basSira = new Int32Array(BAS_KAPASITE) // şiddetli baş ateşi hücreleri
    let basSay = 0
    const icSira = new Int32Array(IC_KAPASITE) // tüten taze yanık
    let icSay = 0
    const kanatSira = new Int32Array(KANAT_KAPASITE) // kanat ve geri ateşi hücreleri
    let kanatSay = 0

    const rasterGuncelle = (saat: number, atesAlfa: number, an: number) => {
      const kd = komurVeri.data
      const ad = atesVeri.data
      const { toa, hiz, siddet, yakit, kor, korSure, faz, kul, doku } = model
      basSay = 0
      icSay = 0
      kanatSay = 0

      // iki kayan türbülans katmanı: biri rüzgârla akar, biri yana kıvrılır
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

          // cephenin gerisindeki uzaklık (ince hücre); baş ateşinde dilli ve kaynayan kenar
          const dYal = fark * hz
          const d = dYal + (n1 - 0.5) * (1.2 + 8 * sd)
          const D = 1.4 + 11 * sd

          // Kömür: taze yanık koyu kızıl-kahve, soğudukça mat kül-siyah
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

          // Termal ışıma
          let T = 0
          if (d >= 0 && d < D) {
            const u = d / D
            const sekil = u < 0.14 ? u / 0.14 : Math.pow(1 - (u - 0.14) / 0.86, 1.5)
            T = Math.min(1, (0.3 + 0.82 * sd) * sekil * (0.55 + 0.9 * n2))
            if (sd < 0.55) {
              // kanat ve geri ateşi: kesik kesik için için yanan kenar
              const kir = yumusak(0.4, 0.6, n0 * 0.65 + n1 * 0.35)
              T *= kir + (1 - kir) * (sd / 0.55)
            }
            T *= (0.42 + 0.58 * yk) * (0.86 + 0.14 * Math.sin(an * 13 + faz[i]))
            if (sd > 0.5 && sekil > 0.45) {
              if (basSay < BAS_KAPASITE) basSira[basSay++] = i
            } else if (sekil > 0.5 && T > 0.12 && kanatSay < KANAT_KAPASITE) kanatSira[kanatSay++] = i
          } else if (d < 0) {
            // önden ısınma: yalnız baş ateşinin önünde silik kızıl
            const P = 0.6 + 4.5 * sd
            if (d > -P) T = 0.22 * sd * (1 + d / P) * (0.5 + n1)
          } else {
            // yanık iç: soğuyan zemin ve dağınık közler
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

      // ışık saçılması: iki kademe küçültme; geniş olan araziyi kızıla boyar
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

    const akislar: Akis[] = []
    for (let i = 0; i < 64; i++) akislar.push(akisDogur(null, rnd, true))
    const akisGuncelle = (dt: number, an: number) => {
      for (const a of akislar) {
        a.yas += dt
        const sap = (degerGurultusu(a.x * 0.012, a.y * 0.012 + an * 0.06, 5) - 0.5) * 1.1
        const c = Math.cos(sap)
        const sn = Math.sin(sap)
        const vx = RUZGAR.x * c - RUZGAR.y * sn
        const vy = RUZGAR.x * sn + RUZGAR.y * c
        const hz = 62 + 22 * degerGurultusu(a.x * 0.02, a.y * 0.02, 9)
        a.x += vx * hz * dt
        a.y += vy * hz * dt
        a.iz.push(a.x, a.y)
        if (a.iz.length > 44) a.iz.splice(0, 2)
        if (a.yas > a.omur || a.x > AG + 30 || a.y < -30) akisDogur(a, rnd, false)
      }
    }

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
      akisGuncelle(dt, an)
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
        // ana sıçrama odağından hemen önce rüzgârla taşınan iri kıvılcımlar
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

    // ---------- Kare çizimi ----------

    const ciz = (saat: number, atesAlfa: number, an: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
      ctx.drawImage(zemin, 0, 0)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      const W = AG * s
      const H = AY * s

      // 1) Yanık zemin (örtü dokusunu düz, mat bir kömüre çevirir)
      ctx.drawImage(komurTuval, ox, oy, W, H)

      // 2) Ateş ışığı: geniş kızıl saçılma → yakın hale → alev ve közler
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.55
      ctx.drawImage(hale2, ox, oy, W, H)
      ctx.globalAlpha = 0.45
      ctx.drawImage(hale1, ox, oy, W, H)
      ctx.globalAlpha = 1
      ctx.drawImage(atesTuval, ox, oy, W, H)

      // Alev dilleri: rüzgâra yatan, titreşen dil demetleri (hücre başına sabit seçim, titreme fazı)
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
          const x = ox + ((i % AG) + 0.5) * s
          const y = oy + (((i / AG) | 0) + 0.5) * s
          const c = Math.cos(aci)
          const sn = Math.sin(aci)
          ctx.setTransform(c * dpr, sn * dpr, -sn * dpr, c * dpr, x * dpr, y * dpr)
          ctx.globalAlpha = Math.min(1, (bas ? 0.55 + 0.45 * tit : 0.3 + 0.4 * tit) * atesAlfa)
          ctx.drawImage(gorsel.tuval, -uzun * gorsel.taban, -gen / 2, uzun, gen)
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
      // baş ateşinin altında geniş, nefes alan ışık havuzu
      if (basSay) {
        const sec = Math.min(1, 70 / basSay) * Math.PI * 2
        for (let j = 0; j < basSay; j++) {
          const i = basSira[j]
          const f = model.faz[i]
          if (f > sec) continue
          const r = (6 + 10 * model.siddet[i]) * s * (0.85 + 0.15 * Math.sin(an * 1.7 + f))
          ctx.globalAlpha = 0.16 * atesAlfa
          ctx.drawImage(parlama, ox + ((i % AG) + 0.5) * s - r, oy + (((i / AG) | 0) + 0.5) * s - r, r * 2, r * 2)
        }
      }
      alevDili(kanatSira, kanatSay, 70, false)
      alevDili(basSira, basSay, 520, true)
      ctx.globalAlpha = 1

      // Rüzgâr akış çizgileri
      ctx.globalCompositeOperation = 'source-over'
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 0.8
      for (const a of akislar) {
        const n = a.iz.length
        if (n < 6) continue
        const omurOran = a.yas / a.omur
        const sol = Math.min(1, omurOran * 5, (1 - omurOran) * 4)
        if (sol <= 0) continue
        const x0 = ox + a.iz[0] * s
        const y0 = oy + a.iz[1] * s
        const x1 = ox + a.iz[n - 2] * s
        const y1 = oy + a.iz[n - 1] * s
        const gr = ctx.createLinearGradient(x0, y0, x1, y1)
        gr.addColorStop(0, 'rgba(230,232,238,0)')
        gr.addColorStop(1, `rgba(230,232,238,${0.26 * sol})`)
        ctx.strokeStyle = gr
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        for (let i = 2; i < n; i += 2) ctx.lineTo(ox + a.iz[i] * s, oy + a.iz[i + 1] * s)
        ctx.stroke()
      }

      // Tahmini varış çizgileri (+6, +12, +18 sa; yazısız)
      ctx.globalAlpha = atesAlfa
      ctx.lineWidth = 0.8
      ;[6, 12, 18].forEach((ek, j) => {
        ctx.strokeStyle = `rgba(255,214,150,${[0.42, 0.28, 0.18][j]})`
        ctx.setLineDash(j === 0 ? [4, 3] : j === 1 ? [2, 4] : [1, 4])
        ctx.lineDashOffset = -an * 6
        ctx.beginPath()
        for (const e of esDegerEgrileri(model.toaKaba, YG, YY, saat + ek)) {
          if (e.length >= 12) egriYolu(ctx, e, s, ox, oy, 2, 1)
        }
        ctx.stroke()
      })
      ctx.setLineDash([])
      ctx.globalAlpha = 1

      // 3) Duman: gri gövde, alevlerin üstünde sıcak alt ışık
      ctx.globalCompositeOperation = 'source-over'
      for (const d of dumanlar) {
        const oran = d.yas / d.omur
        const zarf = yumusak(0.02, 0.3, oran) * Math.pow(1 - oran, 1.3)
        const a = zarf * d.yog * atesAlfa
        if (a < 0.004) continue
        const r = d.boy * s
        ctx.globalAlpha = a
        ctx.drawImage(duman.gri[d.tur], ox + d.x * s - r, oy + d.y * s - r, r * 2, r * 2)
      }
      ctx.globalCompositeOperation = 'lighter'
      for (const d of dumanlar) {
        const oran = d.yas / d.omur
        const a = yumusak(0, 0.12, oran) * d.sicak * Math.exp(-d.yas / 0.9) * 0.5 * atesAlfa
        if (a < 0.004) continue
        const r = d.boy * s * 0.85
        ctx.globalAlpha = a
        ctx.drawImage(duman.sicak[d.tur], ox + d.x * s - r, oy + d.y * s - r, r * 2, r * 2)
      }

      // 4) Sıçrama odakları: kısa ömürlü, titreşen küçük yangınlar
      for (const o of odaklar) {
        const zarf = Math.min(1, o.yas / 0.35) * Math.pow(Math.max(0, 1 - o.yas / o.omur), 0.8)
        const tit = 0.7 + 0.3 * Math.sin(an * 17 + o.faz) * Math.sin(an * 6.1 + o.faz * 2)
        const r = o.boy * s * (0.7 + 0.5 * Math.min(1, o.yas / o.omur * 2))
        ctx.globalAlpha = Math.min(1, zarf * tit * atesAlfa)
        ctx.drawImage(parlama, ox + o.x * s - r, oy + o.y * s - r, r * 2, r * 2)
      }

      // 5) Kıvılcımlar: hareket bulanıklığıyla kısa izler
      ctx.lineCap = 'round'
      for (const k of kivilcimlar) {
        const oran = k.yas / k.omur
        const a = Math.pow(1 - oran, 1.1) * (0.65 + 0.35 * Math.sin(an * 24 + k.faz)) * atesAlfa
        if (a < 0.02) continue
        const x = ox + k.x * s
        const y = oy + k.y * s
        const iz = 0.05 * s
        ctx.globalAlpha = a
        ctx.strokeStyle = sicaklikRengi(k.sicaklik * (1 - 0.55 * oran))
        ctx.lineWidth = k.boy * Math.max(1, s * 0.7)
        ctx.beginPath()
        ctx.moveTo(x - k.vx * iz, y - k.vy * iz)
        ctx.lineTo(x, y)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }

    // Döngü
    const dongu = (an: number) => {
      const p = (an % DONGU_SN) / DONGU_SN
      const ilerleme = Math.min(1, p / YAYILIM_PAYI)
      const saat = SON_SAAT * Math.pow(ilerleme, 1.08)
      const atesAlfa = p < 0.025 ? p / 0.025 : p > 0.9 ? Math.max(0, 1 - (p - 0.9) / 0.1) : 1
      return { saat, atesAlfa }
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
          const { saat, atesAlfa } = dongu(an)
          rasterGuncelle(saat, atesAlfa, an)
          parcacikGuncelle(dt, an, saat, atesAlfa)
          if (atesAlfa === 0) {
            dumanlar.length = 0
            kivilcimlar.length = 0
            odaklar.length = 0
          }
          ciz(saat, atesAlfa, an)
        },
        poster() {
          dumanlar.length = 0
          kivilcimlar.length = 0
          odaklar.length = 0
          const saat = SON_SAAT * 0.6
          rasterGuncelle(saat, 1, 0)
          for (let i = 0; i < 300; i++) parcacikGuncelle(1 / 60, i / 60, saat, 1)
          rasterGuncelle(saat, 1, 5)
          ciz(saat, 1, 5)
        },
      }
      return () => {
        delete w.__sahneKayit
      }
    }

    if (azalt) {
      // Durağan kare: ~%60 yayılım; duman ve kıvılcımlar ön koşturulur
      const saat = SON_SAAT * 0.6
      rasterGuncelle(saat, 1, 0)
      for (let i = 0; i < 300; i++) parcacikGuncelle(1 / 60, i / 60, saat, 1)
      rasterGuncelle(saat, 1, 5)
      ciz(SON_SAAT * 0.6, 1, 5)
      const ro = new ResizeObserver(() => {
        boyutla()
        ciz(SON_SAAT * 0.6, 1, 5)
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
      const { saat, atesAlfa } = dongu(an)
      rasterGuncelle(saat, atesAlfa, an)
      parcacikGuncelle(dt, an, saat, atesAlfa)
      if (atesAlfa === 0) {
        dumanlar.length = 0
        kivilcimlar.length = 0
        odaklar.length = 0
      }
      ciz(saat, atesAlfa, an)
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
        const { saat, atesAlfa } = dongu(an)
        rasterGuncelle(saat, atesAlfa, an)
        ciz(saat, atesAlfa, an)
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
      aria-label={t('giris.hero.sahne.etiket')}
      className="absolute inset-0 block h-full w-full"
    />
  )
}
