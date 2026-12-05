import { describe, expect, it } from 'vitest'
import { hucreVerisi } from './Arazi'
import type { OlayVerisi } from '../olay/veri'

describe('hucreVerisi', () => {
  it('hücre değerlerini dört kanala paketler', () => {
    const veri = {
      satir: 1,
      sutun: 2,
      r: {
        modelToa: new Uint16Array([90, 65535]),
        firmsToa: new Uint16Array([120, 65535]),
        ortu: new Uint8Array([1, 3]),
        gercek: new Uint8Array([255, 0]),
        olasilik: new Uint8Array([200, 7]),
        siddet: new Uint8Array([10, 0]),
      },
    } as unknown as OlayVerisi
    const d = hucreVerisi(veri)
    expect([...d.slice(0, 4)]).toEqual([90, 120, 1 | (255 << 8), 200 | (10 << 8)])
    expect([...d.slice(4, 8)]).toEqual([65535, 65535, 3, 7])
  })
})
