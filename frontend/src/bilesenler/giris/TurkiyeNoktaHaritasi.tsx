import { useEffect, useRef } from 'react'
import {
  egriYolu,
  esDegerEgrileri,
  fbm,
  kareMaskeleri,
  kutuBulanik,
  SEVIYE,
  sirtFbm,
  tuvalYap,
  yumusak,
  type Egri,
} from './sahneler/haritaMotoru'
import { HARITA_GENISLIK, HARITA_YUKSEKLIK, TURKIYE_YOLU, YANGIN_NOKTALARI } from './turkiyeIzdusum'

/*
 * Türkiye nokta haritası: hero sahnesinin kartografik motoruyla çizilir. Sınır maskesi
 * içinde prosedürel sırt arazisi, kabartma gölgesi ve eş yükselti eğrileri; her kare
 * parlaklıkla büyüyen keskin kare noktalara indirgenir. Yangınlar turuncu parıltı,
 * seçili yangın varış zamanı alanıyla açılan küçük bir yanık lekesi olarak görünür.
 */

// ---------- Model (bir kez hesaplanır) ----------

const MG = 400 // model ızgarası: görünüm kutusunun yarı çözünürlüğü
const MY = 185
const MN = MG * MY
const MO = MG / HARITA_GENISLIK
const LEKE = 72 // yanık lekesi dokusu
const LEKE_YARICAP = 20 // görünüm kutusu birimi

interface Model {
  golgeTuval: HTMLCanvasElement
  egriler: { egri: Egri; ana: boolean }[]
  kiyi: Egri[]
  lekeler: Float32Array[] // her yangın için LEKE × LEKE varış zamanı (0..1, 1 üstü yanmaz)
}

let modelOnbellek: Model | null = null

function modelKur(): Model {
  if (modelOnbellek) return modelOnbellek

  // Kara maskesi: sınır çokgeni model ızgarasına taranır
  const maskeTuval = tuvalYap(MG, MY)
  const mc = maskeTuval.getContext('2d', { willReadFrequently: true })!
  mc.scale(MO, MO)
  mc.fillStyle = '#fff'
  mc.fill(new Path2D(TURKIYE_YOLU), 'evenodd')
  const md = mc.getImageData(0, 0, MG, MY).data
  const kara = new Float32Array(MN)
  for (let i = 0; i < MN; i++) kara[i] = md[i * 4 + 3] / 255

  // Kıyıdan içeri rampa (yumuşak) ve iç plato (geniş)
  const kiyiRampa = kutuBulanik(kara, MG, MY, 3)
  const plato = kutuBulanik(kutuBulanik(kara, MG, MY, 9), MG, MY, 9)

  // Arazi: doğu-batı uzanan sırtlar + bükülmüş fbm, doğuya ve içeriye yükselen plato
  const yukseklik = new Float32Array(MN)
  let enCok = 0
  for (let y = 0; y < MY; y++) {
    for (let x = 0; x < MG; x++) {
      const i = y * MG + x
      const u = x / MY
      const v = y / MY
      const wx = fbm(u * 1.4 + 3.1, v * 1.4 + 7.7, 11, 3) - 0.5
      const wy = fbm(u * 1.4 + 9.4, v * 1.4 + 1.3, 23, 3) - 0.5
      const sirt = sirtFbm((u + wx * 0.5) * 2.2, (v + wy * 0.5) * 6.5, 41, 6)
      const tepe = fbm(u * 3.2, v * 3.2, 57, 5)
      const dogu = x / MG
      const z = (0.22 + 0.5 * dogu) * plato[i] + (0.48 * sirt + 0.26 * tepe) * Math.pow(kiyiRampa[i], 0.6)
      const k = z * yumusak(0.15, 0.6, kara[i])
      yukseklik[i] = k
      if (k > enCok) enCok = k
    }
  }
  for (let i = 0; i < MN; i++) yukseklik[i] /= enCok

  // Kabartma gölgesi (KB'dan), yalnız karada
  const golgeTuval = tuvalYap(MG, MY)
  {
    const g = golgeTuval.getContext('2d')!
    const gv = g.createImageData(MG, MY)
    const olcek = 26
    for (let y = 0; y < MY; y++) {
      for (let x = 0; x < MG; x++) {
        const i = y * MG + x
        const x0 = Math.max(0, x - 1)
        const x1 = Math.min(MG - 1, x + 1)
        const y0 = Math.max(0, y - 1)
        const y1 = Math.min(MY - 1, y + 1)
        const dzx = ((yukseklik[y * MG + x1] - yukseklik[y * MG + x0]) / (x1 - x0)) * olcek
        const dzy = ((yukseklik[y1 * MG + x] - yukseklik[y0 * MG + x]) / (y1 - y0)) * olcek
        const n = Math.hypot(dzx, dzy, 1)
        const isik = Math.max(0, (dzx * 0.55 + dzy * 0.55 + 0.63) / n)
        const v = 20 + 150 * Math.pow(isik, 1.6) + 30 * yukseklik[i]
        gv.data[i * 4] = v
        gv.data[i * 4 + 1] = v
        gv.data[i * 4 + 2] = v
        gv.data[i * 4 + 3] = 255 * kara[i]
      }
    }
    g.putImageData(gv, 0, 0)
  }

  const egriler: { egri: Egri; ana: boolean }[] = []
  for (let i = 1; i < 20; i++) {
    for (const egri of esDegerEgrileri(yukseklik, MG, MY, i * 0.05)) egriler.push({ egri, ana: i % 4 === 0 })
  }
  const kiyi = esDegerEgrileri(kutuBulanik(kara, MG, MY, 1), MG, MY, 0.5)

  // Yanık lekeleri: rüzgâra (KD) uzayan, gürültüyle bükülmüş varış zamanı alanı
  const lekeler = YANGIN_NOKTALARI.map((_, n) => {
    const a = new Float32Array(LEKE * LEKE)
    const aci = -0.75 + 0.5 * (fbm(n * 3.7, 1.3, 301, 1) - 0.5)
    const ca = Math.cos(aci)
    const sa = Math.sin(aci)
    for (let y = 0; y < LEKE; y++) {
      for (let x = 0; x < LEKE; x++) {
        const dx = (x + 0.5) / LEKE - 0.5
        const dy = (y + 0.5) / LEKE - 0.5
        const boy = dx * ca + dy * sa
        const en = -dx * sa + dy * ca
        // tutuşma noktası rüzgâr altına doğru uzun eksenin ucunda
        const r = Math.hypot((boy + 0.12) * (boy > -0.12 ? 0.85 : 2.2), en * 1.9) / 0.5
        const g = fbm(x / 11 + n * 13.1, y / 11 + n * 7.3, 211, 4) - 0.5
        a[y * LEKE + x] = r + 0.55 * g
      }
    }
    return a
  })

  modelOnbellek = { golgeTuval, egriler, kiyi, lekeler }
  return modelOnbellek
}

// ---------- Bileşen ----------

const BUYUME_SN = 2.4

export function TurkiyeNoktaHaritasi({ seciliAd }: { seciliAd: string }) {
  const tuvalRef = useRef<HTMLCanvasElement>(null)
  const seciliRef = useRef({ ad: seciliAd, an: 0 })
  const tekKareRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (seciliRef.current.ad === seciliAd) return
    seciliRef.current = { ad: seciliAd, an: performance.now() }
    tekKareRef.current?.()
  }, [seciliAd])

  useEffect(() => {
    const tuval = tuvalRef.current
    if (!tuval) return
    const ctx = tuval.getContext('2d')
    if (!ctx) return
    const model = modelKur()
    const azHareket = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let DG = 1
    let DY = 1
    let CW = 3
    let CG = 1
    let CY = 1
    let s = 1 // görünüm kutusu → harita pikseli
    let k = 1 // görünüm kutusu → cihaz pikseli
    let ox = 0 // görünüm kutusunun cihaz pikselinde konumu (ortalanmış, sığdırılmış)
    let oy = 0
    let maskeler: Uint8Array[] = []
    let cikti: ImageData | null = null
    const taban = tuvalYap(1, 1)
    const harita = tuvalYap(1, 1)
    const hc = harita.getContext('2d')!
    const kucuk = tuvalYap(1, 1)
    const kucukCtx = kucuk.getContext('2d', { willReadFrequently: true })!
    const leke = tuvalYap(LEKE, LEKE)
    const lekeCtx = leke.getContext('2d')!
    const lekeVeri = lekeCtx.createImageData(LEKE, LEKE)

    const tabanKur = () => {
      const HG = harita.width
      const HY = harita.height
      taban.width = HG
      taban.height = HY
      const z = taban.getContext('2d')!
      const ms = s / MO
      const hx = (ox * s) / k
      const hy = (oy * s) / k
      z.fillStyle = '#08080a'
      z.fillRect(0, 0, HG, HY)
      z.imageSmoothingEnabled = true
      z.imageSmoothingQuality = 'high'
      z.globalAlpha = 0.34
      z.drawImage(model.golgeTuval, hx, hy, HARITA_GENISLIK * s, HARITA_YUKSEKLIK * s)
      z.globalAlpha = 1
      z.lineJoin = 'round'
      z.lineCap = 'round'
      for (const ana of [false, true]) {
        z.beginPath()
        for (const e of model.egriler) if (e.ana === ana) egriYolu(z, e.egri, ms, hx, hy)
        z.strokeStyle = ana ? 'rgba(240,240,240,0.34)' : 'rgba(240,240,240,0.14)'
        z.lineWidth = ana ? 1.5 : 0.9
        z.stroke()
      }
      z.beginPath()
      for (const e of model.kiyi) egriYolu(z, e, ms, hx, hy)
      z.strokeStyle = 'rgba(255,255,255,0.75)'
      z.lineWidth = 1.6
      z.stroke()
    }

    const boyutla = () => {
      const r = tuval.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      DG = Math.max(1, Math.round(r.width * dpr))
      DY = Math.max(1, Math.round(r.height * dpr))
      CW = Math.max(3, Math.round(2.5 * dpr))
      tuval.width = DG
      tuval.height = DY
      CG = Math.ceil(DG / CW)
      CY = Math.ceil(DY / CW)
      harita.width = CG * 3
      harita.height = CY * 3
      kucuk.width = CG
      kucuk.height = CY
      k = Math.min(DG / HARITA_GENISLIK, DY / HARITA_YUKSEKLIK)
      ox = (DG - HARITA_GENISLIK * k) / 2
      oy = (DY - HARITA_YUKSEKLIK * k) / 2
      s = (3 * k) / CW
      maskeler = kareMaskeleri(CW)
      cikti = ctx.createImageData(DG, DY)
      tabanKur()
    }

    const lekeCiz = (n: number, ilerleme: number, an: number) => {
      const a = model.lekeler[n]
      const d = lekeVeri.data
      const cephe = 1.05 * ilerleme
      for (let i = 0; i < LEKE * LEKE; i++) {
        const v = a[i]
        const o = i * 4
        if (v > cephe) {
          d[o + 3] = 0
          continue
        }
        const fark = cephe - v
        // cephe: parlak turuncu-beyaz; geride soğuyan koyu kızıl yanık
        const titre = 0.85 + 0.15 * Math.sin(an * 9 + i * 0.37)
        const alev = Math.max(0, 1 - fark / 0.16) * titre
        d[o] = 150 + 105 * Math.min(1, 0.6 + alev)
        d[o + 1] = 40 + 120 * alev
        d[o + 2] = 22 + 70 * alev * alev
        d[o + 3] = 255 * Math.min(1, 0.42 + 0.58 * alev)
      }
      lekeCtx.putImageData(lekeVeri, 0, 0)
    }

    const ciz = (an: number) => {
      if (!cikti) return
      const HG = harita.width
      const HY = harita.height
      hc.globalCompositeOperation = 'source-over'
      hc.drawImage(taban, 0, 0)

      const secili = seciliRef.current
      const gecen = azHareket ? BUYUME_SN : (performance.now() - secili.an) / 1000
      const ilerleme = 1 - Math.pow(1 - Math.min(1, gecen / BUYUME_SN), 2.2)
      const nabiz = azHareket ? 0 : Math.sin(an * 2.2)

      hc.globalCompositeOperation = 'lighter'
      YANGIN_NOKTALARI.forEach((y, n) => {
        const aktif = y.ad === secili.ad
        const x = (y.x * k + ox) * (s / k)
        const yy = (y.y * k + oy) * (s / k)
        const r = (aktif ? 30 + 3 * nabiz : 11) * s
        const gr = hc.createRadialGradient(x, yy, 0, x, yy, r)
        gr.addColorStop(0, aktif ? 'rgba(242,110,64,0.85)' : 'rgba(236,96,58,0.7)')
        gr.addColorStop(0.35, aktif ? 'rgba(236,90,58,0.35)' : 'rgba(236,90,58,0.22)')
        gr.addColorStop(1, 'rgba(236,90,58,0)')
        hc.fillStyle = gr
        hc.fillRect(x - r, yy - r, 2 * r, 2 * r)
        if (aktif) {
          lekeCiz(n, ilerleme, an)
          const ls = LEKE_YARICAP * 2 * s
          hc.globalCompositeOperation = 'source-over'
          hc.imageSmoothingEnabled = true
          hc.drawImage(leke, x - ls / 2, yy - ls / 2, ls, ls)
          hc.globalCompositeOperation = 'lighter'
        }
      })
      hc.globalCompositeOperation = 'source-over'

      // Harita → kare nokta ızgarası
      kucukCtx.clearRect(0, 0, CG, CY)
      kucukCtx.imageSmoothingEnabled = true
      kucukCtx.imageSmoothingQuality = 'high'
      kucukCtx.drawImage(harita, 0, 0, HG, HY, 0, 0, CG, CY)
      const p = kucukCtx.getImageData(0, 0, CG, CY).data
      const o8 = cikti.data
      o8.fill(0)
      for (let i = 3; i < o8.length; i += 4) o8[i] = 255

      for (let cy = 0; cy < CY; cy++) {
        for (let cx = 0; cx < CG; cx++) {
          const o = (cy * CG + cx) * 4
          const L = (0.3 * p[o] + 0.59 * p[o + 1] + 0.11 * p[o + 2]) / 255
          let r: number
          let g: number
          let b: number
          let seviye: number
          if (L < 0.07) continue
          {
            const ort = (p[o] + p[o + 1] + p[o + 2]) / 3
            const doy = p[o] - p[o + 2] > 24 ? 2.2 : 0
            r = Math.max(0, ort + (p[o] - ort) * doy)
            g = Math.max(0, ort + (p[o + 1] - ort) * doy)
            b = Math.max(0, ort + (p[o + 2] - ort) * doy)
            const parlak = Math.min(1, L * 1.7)
            seviye = Math.min(SEVIYE - 1, (Math.pow(parlak, 1.1) * 1.2 * SEVIYE) | 0)
            const en = Math.max(r, g, b, 1)
            const ac = Math.min(255, 22 + 233 * Math.pow(Math.min(1, parlak * 1.1), 1.5)) / en
            r *= ac
            g *= ac
            b *= ac
          }
          const m = maskeler[seviye]
          const x0 = cx * CW
          const y0 = cy * CW
          const xS = Math.min(CW, DG - x0)
          const yS = Math.min(CW, DY - y0)
          for (let yy = 0; yy < yS; yy++) {
            let q = ((y0 + yy) * DG + x0) * 4
            const sat = yy * CW
            for (let xx = 0; xx < xS; xx++, q += 4) {
              if (m[sat + xx] === 0) continue
              o8[q] = r
              o8[q + 1] = g
              o8[q + 2] = b
            }
          }
        }
      }
      ctx.putImageData(cikti, 0, 0)

      // noktaların üstünde yumuşak akkor parıltı
      ctx.globalCompositeOperation = 'lighter'
      for (const y of YANGIN_NOKTALARI) {
        const aktif = y.ad === secili.ad
        const r = (aktif ? 46 + 4 * nabiz : 16) * k
        const gr = ctx.createRadialGradient(ox + y.x * k, oy + y.y * k, 0, ox + y.x * k, oy + y.y * k, r)
        gr.addColorStop(0, `rgba(236,90,58,${aktif ? 0.16 : 0.08})`)
        gr.addColorStop(1, 'rgba(236,90,58,0)')
        ctx.fillStyle = gr
        ctx.fillRect(ox + y.x * k - r, oy + y.y * k - r, 2 * r, 2 * r)
      }
      ctx.globalCompositeOperation = 'source-over'
    }

    boyutla()
    ciz(0)

    // Görünürken ~30 kare/sn; ekran dışında durur
    let kare = 0
    let onceki = 0
    let gorunur = false
    const adim = (simdi: number) => {
      kare = requestAnimationFrame(adim)
      if (simdi - onceki < 33) return
      onceki = simdi
      ciz(simdi / 1000)
    }
    const io = new IntersectionObserver(([g]) => {
      gorunur = g.isIntersecting
      cancelAnimationFrame(kare)
      if (gorunur && !azHareket) kare = requestAnimationFrame(adim)
    })
    io.observe(tuval)
    const ro = new ResizeObserver(() => {
      boyutla()
      ciz(performance.now() / 1000)
    })
    ro.observe(tuval)
    // azaltılmış harekette seçim değişince tek kare çizilir
    tekKareRef.current = azHareket ? () => ciz(0) : null
    return () => {
      cancelAnimationFrame(kare)
      io.disconnect()
      ro.disconnect()
      tekKareRef.current = null
    }
  }, [])

  return <canvas ref={tuvalRef} aria-hidden className="absolute inset-0 block h-full w-full" />
}
