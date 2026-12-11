/*
 * Kartografik tuval motoru: hero sahnesi ve Türkiye nokta haritasının ortak parçaları
 * (gürültü, eş değer eğrileri, kare nokta maskeleri).
 */

// ---------- Gürültü ----------

export function karma(x: number, y: number, t: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(t, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export function degerGurultusu(x: number, y: number, t: number) {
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

export function periyodikGurultu(x: number, y: number, P: number, t: number) {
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

export function fbm(x: number, y: number, t: number, oktav: number) {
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

export function sirtFbm(x: number, y: number, t: number, oktav: number) {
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

export function yumusak(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function kutuBulanik(a: Float32Array, G: number, Y: number, r: number) {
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

export type Egri = number[] // x0, y0, x1, y1, ...

export function esDegerEgrileri(alan: Float32Array, G: number, Y: number, esik: number): Egri[] {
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

export function egriYolu(ctx: CanvasRenderingContext2D, e: Egri, s: number, ox: number, oy: number, carpan = 1, kayma = 0) {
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

export function tuvalYap(g: number, y: number) {
  const t = document.createElement('canvas')
  t.width = g
  t.height = y
  return t
}
export const SEVIYE = 10

/**
 * Kare nokta maskeleri: hücre ortasında, kenarları tam piksele oturan keskin kareler
 * (yarım piksel kenar yumuşatması bulanık gösterir); kenar uzunluğu parlaklıkla büyür.
 */
export function kareMaskeleri(P: number) {
  const maskeler: Uint8Array[] = []
  for (let l = 0; l < SEVIYE; l++) {
    const a = Math.max(1, Math.min(P - 1, Math.round(P * (0.3 + (0.45 * l) / (SEVIYE - 1)))))
    const b0 = Math.floor((P - a) / 2)
    const m = new Uint8Array(P * P)
    for (let y = b0; y < b0 + a; y++) for (let x = b0; x < b0 + a; x++) m[y * P + x] = 1
    maskeler.push(m)
  }
  return maskeler
}
