import { describe, expect, it } from 'vitest'
import { suMaskesi } from './Arazi'

const SU = 5

/** Satır dizgilerinden ızgara: 's' su, '.' kara. */
function izgara(satirlar: string[]) {
  const sutun = satirlar[0].length
  const ortu = new Uint8Array(satirlar.length * sutun)
  satirlar.forEach((s, i) => [...s].forEach((c, j) => (ortu[i * sutun + j] = c === 's' ? SU : 1)))
  return { ortu, satir: satirlar.length, sutun }
}

describe('suMaskesi', () => {
  it('küçük su lekelerini siler, büyük gölü tutar', () => {
    const { ortu, satir, sutun } = izgara([
      's.......',
      '........',
      '....ssss',
      '....ssss',
      '....ssss',
    ])
    const m = suMaskesi(ortu, satir, sutun, SU, 6)
    expect(m[0]).toBe(0)
    expect(m[3 * sutun + 6]).toBe(1)
  })

  it('kıyıyı yumuşatır: kenar hücresi 0 ile 1 arasında, köşegen komşular aynı bileşen', () => {
    const { ortu, satir, sutun } = izgara(['s...', '.s..', '..s.', '...s'])
    const m = suMaskesi(ortu, satir, sutun, SU, 4)
    expect(m[1 * sutun + 1]).toBeGreaterThan(0.3)
    expect(m[1 * sutun + 1]).toBeLessThan(1)
    expect(m[0 * sutun + 3]).toBe(0)
  })
})
