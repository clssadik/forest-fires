import { describe, expect, it } from 'vitest'
import { etiketGenisligi, olcekSec, ortaEtiketSigar, OLCEK_HEDEF_PX } from './olcekAdimi'

describe('olcekSec', () => {
  it('hedef genişliği aşmayan en büyük adımı seçer', () => {
    expect(olcekSec(10)).toEqual({ toplamM: 1000, genPx: 100 })
    expect(olcekSec(5).toplamM).toBe(500)
  })

  it('çok yakın bakışta en küçük adıma düşer', () => {
    expect(olcekSec(0.1).toplamM).toBe(50)
  })

  it('her ölçekte 0 ile uç etiketi çakışmaz', () => {
    for (let p = 0.5; p < 500; p *= 1.07) {
      const { genPx } = olcekSec(p)
      if (genPx > OLCEK_HEDEF_PX) continue
      // 0 ile en uzun uç etiketi ("2,5 km") arasında boşluk kalır
      expect(genPx).toBeGreaterThanOrEqual(etiketGenisligi('0') / 2 + etiketGenisligi('2,5 km') / 2)
    }
  })
})

describe('ortaEtiketSigar', () => {
  it('geniş çubukta orta etiket yazılır', () => {
    expect(ortaEtiketSigar(110, '0', '0,5', '1 km')).toBe(true)
  })

  it('dar çubukta orta etiket düşer', () => {
    expect(ortaEtiketSigar(50, '0', '1,25', '2,5 km')).toBe(false)
  })
})
