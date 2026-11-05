import { describe, expect, it } from 'vitest'
import { ddsDuzeyleri } from './doku'

function ddsYap(yukseklik: number, genislik: number, adet: number, govde: number) {
  const b = new ArrayBuffer(128 + govde)
  const v = new DataView(b)
  v.setUint32(12, yukseklik, true)
  v.setUint32(16, genislik, true)
  v.setUint32(28, adet, true)
  return b
}

describe('ddsDuzeyleri', () => {
  it('kenarı dörde bölünmeyen düzeylerde de blok sayısını yukarı yuvarlar', () => {
    const d = ddsDuzeyleri(ddsYap(10, 21, 5, (6 * 3 + 3 * 2 + 2 + 1 + 1) * 8))
    expect(d.map((m) => [m.width, m.height])).toEqual([[21, 10], [10, 5], [5, 2], [2, 1], [1, 1]])
    expect(d.map((m) => m.data.length)).toEqual([144, 48, 16, 8, 8])
  })
})
