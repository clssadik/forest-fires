import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { YOK } from '../olay/api'
import { kadrajHesapla, yanginDikdortgeni, yanginKutusu, type KapsamVerisi } from './kadraj'

function veri(yanan: number[]): KapsamVerisi {
  const satir = 10
  const sutun = 10
  const modelToa = new Uint16Array(satir * sutun).fill(YOK)
  for (const k of yanan) modelToa[k] = 60
  return {
    satir,
    sutun,
    hucreKm: 1,
    genislikKm: 10,
    yukseklikKm: 10,
    r: { modelToa, gercek: new Uint8Array(satir * sutun) },
    bilgi: { tutusma: { x: 0.5, z: 0.5 } },
  }
}

describe('yanginKutusu', () => {
  it('yanmış hücreleri ve tutuşmayı kapsar', () => {
    // (satır 2, sütun 3) ve (satır 7, sütun 8)
    const k = yanginKutusu(veri([2 * 10 + 3, 7 * 10 + 8]))
    expect(k).toEqual({ x0: -2, x1: 4, z0: -3, z1: 3 })
  })

  it('yanan yoksa tutuşmanın çevresi', () => {
    const k = yanginKutusu(veri([]))
    expect(k.x0).toBeLessThan(0.5)
    expect(k.x1).toBeGreaterThan(0.5)
  })
})

describe('yanginDikdortgeni', () => {
  it('çapraz yangında yöne hizalı dikdörtgen eksen kutusundan küçüktür', () => {
    // Köşegen boyunca yanan hücreler
    const v = veri([0, 11, 22, 33, 44, 55, 66, 77, 88, 99])
    const k = yanginDikdortgeni(v, { x: 1, z: 1 })
    const alan = (a: { x: number; z: number }, b: { x: number; z: number }, c: { x: number; z: number }) =>
      Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - a.x, c.z - a.z)
    expect(alan(k[0], k[1], k[2])).toBeLessThan(10 * 10 * 0.5)
  })
})

describe('kadrajHesapla', () => {
  const kutu = { x0: -10, x1: 25, z0: -5, z1: 15 }
  const koseler = [
    { x: kutu.x0, z: kutu.z0 },
    { x: kutu.x1, z: kutu.z0 },
    { x: kutu.x0, z: kutu.z1 },
    { x: kutu.x1, z: kutu.z1 },
  ]
  const istek = { koseler, y: 0, fovDerece: 38, enBoy: 1.8, egimDerece: 32, yon: { x: 1, z: 0.3 }, enYakin: 0.35, enUzak: 200 }

  it('kutunun bütün köşeleri ekranda kalır ve kadraj ortalanır', () => {
    const { hedef, kamera } = kadrajHesapla(istek)
    const k = new PerspectiveCamera(38, 1.8, 0.01, 1e4)
    k.position.copy(kamera)
    k.lookAt(hedef)
    k.updateMatrixWorld()
    const xs: number[] = []
    const ys: number[] = []
    for (const x of [kutu.x0, kutu.x1])
      for (const z of [kutu.z0, kutu.z1]) {
        const p = new Vector3(x, 0, z).project(k)
        xs.push(p.x)
        ys.push(p.y)
      }
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(0.9)
    expect(Math.max(...ys)).toBeLessThanOrEqual(0.72)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-0.76)
    // Ekranı gereksiz boş bırakmaz: en az bir eksende sınıra yakın
    expect(Math.max(...xs) - Math.min(...xs) > 1.6 || Math.max(...ys) - Math.min(...ys) > 1.3).toBe(true)
  })

  it('eğim açısını korur', () => {
    const { hedef, kamera } = kadrajHesapla(istek)
    const f = kamera.clone().sub(hedef)
    const egim = (Math.atan2(f.y, Math.hypot(f.x, f.z)) * 180) / Math.PI
    expect(egim).toBeCloseTo(32, 1)
  })

  it('küçük kutuda en yakın uzaklığın altına inmez', () => {
    const { hedef, kamera } = kadrajHesapla({ ...istek, koseler: [{ x: 0, z: 0 }, { x: 0.01, z: 0.01 }] })
    expect(kamera.distanceTo(hedef)).toBeGreaterThanOrEqual(0.35 - 1e-9)
  })
})
