import { PerspectiveCamera, Vector3 } from 'three'
import { YOK } from '../olay/api'

/**
 * Genel bakış kadrajı (saf): yangının bitişteki kapsamı ekrana ortalanarak, eğik bir açıyla sığdırılır.
 * Açılış görünümü ve "Tutuşma noktasına git" bunu kullanır.
 */

export interface Kutu {
  x0: number
  x1: number
  z0: number
  z1: number
}

/** Kapsamın hesaplandığı veri (OlayVerisi bunu sağlar). */
export interface KapsamVerisi {
  satir: number
  sutun: number
  hucreKm: number
  genislikKm: number
  yukseklikKm: number
  r: { modelToa: Uint16Array; gercek: Uint8Array }
  bilgi: { tutusma: { x: number; z: number } }
}

/** Uçtaki birkaç dağınık hücre kadrajı büyütmesin: her eksende bu kadarlık dilim atılır. */
const UC_DILIMI = 0.005
/** Hiç yanmış hücre yoksa tutuşmanın çevresinde gösterilen yarıçap (km). */
const BOS_YARICAP_KM = 2

/** Model (bitişte) ya da gerçek alanın yandığı hücre merkezleri (sahne km). */
export function yanginNoktalari(v: KapsamVerisi): { xs: number[]; zs: number[] } {
  const xs: number[] = []
  const zs: number[] = []
  for (let i = 0; i < v.satir; i++)
    for (let j = 0; j < v.sutun; j++) {
      const k = i * v.sutun + j
      if (v.r.modelToa[k] === YOK && !v.r.gercek[k]) continue
      xs.push((j + 0.5) * v.hucreKm - v.genislikKm / 2)
      zs.push((i + 0.5) * v.hucreKm - v.yukseklikKm / 2)
    }
  return { xs, zs }
}

/** Uçlardan `UC_DILIMI` atılmış aralık. */
function dilim(d: number[]): [number, number] {
  const s = Float64Array.from(d).sort()
  const n = Math.floor(s.length * UC_DILIMI)
  return [s[n], s[s.length - 1 - n]]
}

/**
 * Yangını saran, `yon` doğrultusuna hizalı dikdörtgenin dört köşesi (sahne km): eğik bakışta
 * eksene hizalı kutunun boş köşeleri kadrajı büyütmesin. Tutuşma her zaman içinde.
 */
export function yanginDikdortgeni(v: KapsamVerisi, yon: { x: number; z: number }): { x: number; z: number }[] {
  const { xs, zs } = yanginNoktalari(v)
  const t = v.bilgi.tutusma
  const u = Math.hypot(yon.x, yon.z) || 1
  const ix = yon.x / u
  const iz = yon.z / u
  // ileri = (ix, iz), sağ = (−iz, ix)
  const ileri = xs.map((x, k) => x * ix + zs[k] * iz)
  const sag = xs.map((x, k) => -x * iz + zs[k] * ix)
  const ti = t.x * ix + t.z * iz
  const ts = -t.x * iz + t.z * ix
  const yari = xs.length ? v.hucreKm / 2 : BOS_YARICAP_KM
  let [i0, i1] = xs.length ? dilim(ileri) : [ti, ti]
  let [s0, s1] = xs.length ? dilim(sag) : [ts, ts]
  i0 = Math.min(i0 - yari, ti)
  i1 = Math.max(i1 + yari, ti)
  s0 = Math.min(s0 - yari, ts)
  s1 = Math.max(s1 + yari, ts)
  const kose = (a: number, b: number) => ({ x: a * ix - b * iz, z: a * iz + b * ix })
  return [kose(i0, s0), kose(i0, s1), kose(i1, s0), kose(i1, s1)]
}

/** Yangını saran, eksenlere hizalı kutu (2B kadrajı). */
export function yanginKutusu(v: KapsamVerisi): Kutu {
  const k = yanginDikdortgeni(v, { x: 1, z: 0 })
  const xs = k.map((p) => p.x)
  const zs = k.map((p) => p.z)
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }
}

/** Kutunun ekranda kaplayacağı alan (NDC): üstte saat ve etiketler için daha geniş pay. */
const EKRAN = { solX: -0.86, sagX: 0.86, altY: -0.72, ustY: 0.68 }

export interface KadrajIstegi {
  /** Ekrana sığacak noktalar (sahne km; genelde bir dikdörtgenin köşeleri). */
  koseler: { x: number; z: number }[]
  /** Bakılan noktanın sahne yüksekliği. */
  y: number
  fovDerece: number
  enBoy: number
  /** Bakışın yataydan eğimi (derece). */
  egimDerece: number
  /** Kameranın yataydaki bakış yönü (birim değil de olur): (x, z). */
  yon: { x: number; z: number }
  enYakin: number
  enUzak: number
}

export interface Kadraj {
  hedef: Vector3
  kamera: Vector3
}

const kam = new PerspectiveCamera()
const p = new Vector3()

/** Kutunun köşelerinin NDC sınırları; kameranın arkasında kalan köşe varsa null. */
function izdusum(koseler: { x: number; z: number }[], y: number) {
  let solX = Infinity
  let sagX = -Infinity
  let altY = Infinity
  let ustY = -Infinity
  for (const k of koseler) {
    p.set(k.x, y, k.z).applyMatrix4(kam.matrixWorldInverse)
    if (p.z > -kam.near) return null
    p.applyMatrix4(kam.projectionMatrix)
    solX = Math.min(solX, p.x)
    sagX = Math.max(sagX, p.x)
    altY = Math.min(altY, p.y)
    ustY = Math.max(ustY, p.y)
  }
  return { solX, sagX, altY, ustY }
}

/** Köşeleri ekrana sığdıran kamera: uzaklık ikili aramayla, merkez birkaç düzeltme adımıyla bulunur. */
export function kadrajHesapla(k: KadrajIstegi): Kadraj {
  kam.fov = k.fovDerece
  kam.aspect = k.enBoy
  kam.near = 0.01
  kam.far = 1e4
  kam.updateProjectionMatrix()
  const e = (k.egimDerece * Math.PI) / 180
  const yatay = Math.hypot(k.yon.x, k.yon.z) || 1
  const ileri = new Vector3(k.yon.x / yatay, 0, k.yon.z / yatay)
  const sag = new Vector3(-ileri.z, 0, ileri.x)
  const bakis = new Vector3(ileri.x * Math.cos(e), -Math.sin(e), ileri.z * Math.cos(e))
  const n = Math.max(k.koseler.length, 1)
  const hedef = new Vector3(
    k.koseler.reduce((a, c) => a + c.x, 0) / n,
    k.y,
    k.koseler.reduce((a, c) => a + c.z, 0) / n,
  )
  const yerlestir = (d: number) => {
    kam.position.copy(hedef).addScaledVector(bakis, -d)
    kam.lookAt(hedef)
    kam.updateMatrixWorld()
    return izdusum(k.koseler, k.y)
  }
  const sigar = (d: number) => {
    const s = yerlestir(d)
    return !!s && s.solX >= EKRAN.solX && s.sagX <= EKRAN.sagX && s.altY >= EKRAN.altY && s.ustY <= EKRAN.ustY
  }
  const tanY = Math.tan((k.fovDerece * Math.PI) / 360)
  let d = k.enUzak
  for (let tur = 0; tur < 4; tur++) {
    let alt = k.enYakin
    let ust = k.enUzak
    if (sigar(alt)) ust = alt
    else
      for (let i = 0; i < 40; i++) {
        const orta = (alt + ust) / 2
        if (sigar(orta)) ust = orta
        else alt = orta
      }
    d = ust
    // Kutunun izdüşümünü istenen alanın ortasına kaydır.
    const s = yerlestir(d)
    if (!s) break
    const kx = (s.solX + s.sagX) / 2 - (EKRAN.solX + EKRAN.sagX) / 2
    const ky = (s.altY + s.ustY) / 2 - (EKRAN.altY + EKRAN.ustY) / 2
    hedef.addScaledVector(sag, kx * d * tanY * k.enBoy)
    hedef.addScaledVector(ileri, (ky * d * tanY) / Math.max(Math.sin(e), 0.2))
  }
  yerlestir(d)
  return { hedef, kamera: kam.position.clone() }
}
