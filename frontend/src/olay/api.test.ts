import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiHatasi, canliFirms, canliNoktaKontrol, canliSimulasyonBaslat, gercekAlanaUlasti } from './api'

describe('gercekAlanaUlasti', () => {
  it('alan eşitken yanlış alarm ile kaçırılan aynı', () => {
    expect(gercekAlanaUlasti({ yanlis_alarm_ha: 8000, kacirilan_ha: 8020 })).toBe(true)
  })
  it('model erken durduysa yanlış alarm küçük kalır', () => {
    expect(gercekAlanaUlasti({ yanlis_alarm_ha: 8058, kacirilan_ha: 25748 })).toBe(false)
  })
})

describe('canli API', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('canliFirms gun parametresiyle istek atar', async () => {
    const mockYanit = { guncelleme_utc: '2026-07-01T12:00:00Z', gun: 2, uyari: null, yanginlar: [] }
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(mockYanit), { status: 200 }))

    const sonuc = await canliFirms(2)
    expect(fetchSpy).toHaveBeenCalledWith('/api/canli/firms?gun=2', undefined)
    expect(sonuc).toEqual(mockYanit)
  })

  it('canliSimulasyonBaslat POST eder ve hata detayini ApiHatasi olarak firlatir', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Seçilen nokta yanıcı olmayan örtüde (su).' }), { status: 400 }),
    )

    await expect(canliSimulasyonBaslat({ enlem: 36.85, boylam: 28.27, saat: 24 })).rejects.toMatchObject({
      name: 'Error',
      durum: 400,
      message: 'Seçilen nokta yanıcı olmayan örtüde (su).',
    })
    await expect(canliSimulasyonBaslat({ enlem: 36.85, boylam: 28.27, saat: 24 })).rejects.toBeInstanceOf(ApiHatasi)
  })

  it('canliNoktaKontrol enlem ve boylam ile GET atar ve AbortSignal iletir', async () => {
    const mockNokta = {
      enlem: 36.85,
      boylam: 28.27,
      worldcover_kodu: 10,
      ortu_adi: 'Ağaç örtüsü',
      yakit_kodu: 185,
      yakit_adi: 'Orman',
      yanici: true,
      yukseklik_m: 245,
      kalibre_bolge: true,
      uyari: null,
    }
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(mockNokta), { status: 200 }))
    const controller = new AbortController()

    const sonuc = await canliNoktaKontrol(36.85, 28.27, controller.signal)
    expect(fetchSpy).toHaveBeenCalledWith('/api/canli/nokta?enlem=36.85&boylam=28.27', {
      signal: controller.signal,
    })
    expect(sonuc).toEqual(mockNokta)
  })
})
