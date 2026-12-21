import { describe, expect, it } from 'vitest'
import type { IhaPaketi, IhaRota } from '../olay/api'
import { aktifPencere, rotaAnlikDurum } from './iha'

const ornekRota: IhaRota = {
  id: 0,
  ad: 'İHA-1',
  renk: '#38bdf8',
  mesafe_km: 10,
  sure_dk: 10,
  batarya_son: 80,
  sarj_sayisi: 0,
  yol: [
    [0, 0, 0, 100, 0],
    [4, 0, 5, 90, 0],
    [0, 0, 10, 80, 1],
  ],
}

describe('iha yardımcıları', () => {
  it('aktifPencere saate göre en son geçilmiş pencereyi seçer', () => {
    const paket = {
      pencereler: [
        { saat: 1, hedef_sayisi: 5, kapsama_orani: 1, tam_tarama_dk: 10, en_uzun_bosluk_dk: 10, ihalar: [], sicak_noktalar: [] },
        { saat: 4, hedef_sayisi: 12, kapsama_orani: 1, tam_tarama_dk: 18, en_uzun_bosluk_dk: 18, ihalar: [], sicak_noktalar: [] },
        { saat: 8, hedef_sayisi: 20, kapsama_orani: 1, tam_tarama_dk: 25, en_uzun_bosluk_dk: 25, ihalar: [], sicak_noktalar: [] },
      ],
    } as unknown as IhaPaketi

    expect(aktifPencere(paket, 0.5)?.saat).toBe(1)
    expect(aktifPencere(paket, 4)?.saat).toBe(4)
    expect(aktifPencere(paket, 6.5)?.saat).toBe(4)
    expect(aktifPencere(paket, 12)?.saat).toBe(8)
  })

  it('rotaAnlikDurum konumu, bataryayı ve döngüyü doğru aradeğerler', () => {
    const yari = rotaAnlikDurum(ornekRota, 2.5)
    expect(yari.x).toBeCloseTo(2)
    expect(yari.z).toBeCloseTo(0)
    expect(yari.batarya).toBeCloseTo(95)
    expect(yari.durum).toBe(0)

    const donus = rotaAnlikDurum(ornekRota, 7.5)
    expect(donus.x).toBeCloseTo(2)
    expect(donus.batarya).toBeCloseTo(85)
    expect(donus.durum).toBe(1)

    // Döngü sarma: 12.5 dk == 2.5 dk
    const sarma = rotaAnlikDurum(ornekRota, 12.5)
    expect(sarma.x).toBeCloseTo(2)
  })
})
