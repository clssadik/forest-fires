import { describe, expect, it } from 'vitest'
import { ISIN_EN_FAZLA, isinGeometrisi } from './Arazi'
import type { OlayVerisi } from '../olay/veri'

function sahteVeri(satir: number, sutun: number, genislikKm: number, yukseklikKm: number) {
  return {
    satir,
    sutun,
    genislikKm,
    yukseklikKm,
    araziY: (x: number, z: number) => 0.1 * x + 0.2 * z,
  } as unknown as OlayVerisi
}

describe('isinGeometrisi', () => {
  it('büyük ızgarayı seyreltir ve dış sınırları birebir korur', () => {
    const veri = sahteVeri(316, 361, 54.15, 47.4)
    const geo = isinGeometrisi(veri)
    const konum = geo.attributes.position
    const ucgenSayisi = geo.index!.count / 3

    expect(ucgenSayisi).toBeLessThanOrEqual(ISIN_EN_FAZLA * ISIN_EN_FAZLA * 2)
    expect(ucgenSayisi).toBeLessThan(15_000)

    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (let i = 0; i < konum.count; i++) {
      const x = konum.getX(i)
      const y = konum.getY(i)
      const z = konum.getZ(i)
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
      expect(y).toBeCloseTo(veri.araziY(x, z), 5)
    }

    expect(minX).toBeCloseTo(-veri.genislikKm / 2, 5)
    expect(maxX).toBeCloseTo(veri.genislikKm / 2, 5)
    expect(minZ).toBeCloseTo(-veri.yukseklikKm / 2, 5)
    expect(maxZ).toBeCloseTo(veri.yukseklikKm / 2, 5)
    geo.dispose()
  })

  it('küçük ızgarayı gereksiz seyreltmez', () => {
    const veri = sahteVeri(20, 30, 6, 4)
    const geo = isinGeometrisi(veri)

    expect(geo.attributes.position.count).toBe(20 * 30)
    expect(geo.index!.count / 3).toBe(19 * 29 * 2)
    geo.dispose()
  })
})
