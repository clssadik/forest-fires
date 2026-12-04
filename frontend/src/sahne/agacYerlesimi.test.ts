import { describe, expect, it } from 'vitest'
import { simplexOlustur } from '../model/gurultu'
import { araziSikligi, golgePayi, korulukCarpani, tonIndeksi, TONLAR, vadiDegeri } from './agacYerlesimi'

describe('ağaç yerleşimi', () => {
  // x yönünde V biçimli vadi: tabanı x = 0, yamaçlar 1 km'de 200 m yükselir
  const vadi = (x: number) => Math.abs(x) * 200

  it('vadi tabanı pozitif, sırt negatif, düz yamaç sıfır', () => {
    expect(vadiDegeri(vadi, 0, 0)).toBeGreaterThan(0.5)
    expect(vadiDegeri((x) => -vadi(x), 0, 0)).toBeLessThan(-0.5)
    expect(vadiDegeri((x) => x * 200, 0, 0)).toBeCloseTo(0, 6)
    expect(vadiDegeri(() => 1e6, 0, 0)).toBe(0)
  })

  it('kuzeydoğuya bakan yamaç gölgeli, güneybatı güneşli, düzlük etkisiz', () => {
    expect(golgePayi(25, 30)).toBeCloseTo(1, 2)
    expect(golgePayi(25, 210)).toBeCloseTo(0, 2)
    expect(golgePayi(0, 30)).toBe(0)
  })

  it('vadi ve gölgeli yamaç sık, sırt ve dik kayalık seyrek', () => {
    const duz = araziSikligi(0, 0, 0)
    expect(araziSikligi(20, 30, 1)).toBeGreaterThan(1.5 * duz)
    expect(araziSikligi(10, 0, -1)).toBeLessThan(0.5 * duz)
    expect(araziSikligi(50, 30, 0)).toBeLessThan(araziSikligi(20, 30, 0) * 0.5)
    expect(araziSikligi(20, 30, 0)).toBeGreaterThan(araziSikligi(20, 210, 0))
  })

  it('koruluk çarpanı ortalaması yaklaşık 1, sınırlı', () => {
    const g = simplexOlustur(77)
    let t = 0
    const n = 4000
    for (let i = 0; i < n; i++) {
      const c = korulukCarpani(g, (i % 63) * 0.137, Math.floor(i / 63) * 0.141)
      expect(c).toBeGreaterThanOrEqual(0.45)
      expect(c).toBeLessThanOrEqual(1.55)
      t += c
    }
    expect(t / n).toBeGreaterThan(0.8)
    expect(t / n).toBeLessThan(1.2)
  })

  it('ton indeksi geçerli; karanlık yerde ortalama daha koyu', () => {
    let koyu = 0
    let acik = 0
    for (let i = 0; i <= 100; i++) {
      const r = i / 100
      const a = tonIndeksi(1, r)
      const b = tonIndeksi(0, r)
      for (const k of [a, b]) {
        expect(k).toBeGreaterThanOrEqual(0)
        expect(k).toBeLessThan(TONLAR.length)
      }
      koyu += a
      acik += b
    }
    expect(koyu).toBeLessThan(acik)
  })
})
