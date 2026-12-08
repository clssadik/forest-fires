import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useOlay } from './olay'
import { hashdenSayfa, useSayfa, VARSAYILAN_GECMIS } from './sayfa'

describe('hashdenSayfa', () => {
  it('bos veya gecersiz hash icin varsayilan olarak giris doner', () => {
    expect(hashdenSayfa('')).toBe('giris')
    expect(hashdenSayfa('#')).toBe('giris')
    expect(hashdenSayfa('#bilinmeyen')).toBe('giris')
  })

  it('gecerli hashleri ilgili sayfaya esler', () => {
    expect(hashdenSayfa('#giris')).toBe('giris')
    expect(hashdenSayfa('#model')).toBe('model')
    expect(hashdenSayfa('#olay')).toBe('olay')
    expect(hashdenSayfa('#canli')).toBe('canli')
  })
})

describe('useSayfa', () => {
  beforeEach(() => {
    useSayfa.setState({
      sayfa: 'giris',
      canliGorunum: 'secim',
      sonGecmisAd: VARSAYILAN_GECMIS,
      sonCanliAd: null,
    })
    useOlay.setState({ ad: VARSAYILAN_GECMIS, yukleme: 'bos', veri: null, hata: null })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('canli sonuctan gecmis olaylara donunce son gecmis yangini yukler', () => {
    const yukle = vi.fn().mockResolvedValue(undefined)
    useOlay.setState({ yukle })

    useSayfa.getState().gecmisSec('marmaris_2022')
    expect(useSayfa.getState().sonGecmisAd).toBe('marmaris_2022')
    expect(yukle).toHaveBeenLastCalledWith('marmaris_2022')

    useSayfa.getState().canliSonucAc('canli_3685_2827_24s')
    useOlay.setState({ ad: 'canli_3685_2827_24s' })
    expect(useSayfa.getState().sayfa).toBe('canli')
    expect(useSayfa.getState().canliGorunum).toBe('sonuc')

    useSayfa.getState().sayfaSec('olay')
    expect(useSayfa.getState().sayfa).toBe('olay')
    expect(yukle).toHaveBeenLastCalledWith('marmaris_2022')
  })

  it('canliSecimeDon harita secicisine doner', () => {
    useSayfa.setState({ sayfa: 'canli', canliGorunum: 'sonuc', sonCanliAd: 'canli_3685_2827_24s' })
    useSayfa.getState().canliSecimeDon()
    expect(useSayfa.getState().sayfa).toBe('canli')
    expect(useSayfa.getState().canliGorunum).toBe('secim')
  })

  it('giris ve model sayfalarina geciste olay verisi yuklemez', () => {
    const yukle = vi.fn().mockResolvedValue(undefined)
    useOlay.setState({ ad: '', yukle })

    useSayfa.getState().sayfaSec('model')
    expect(useSayfa.getState().sayfa).toBe('model')
    expect(yukle).not.toHaveBeenCalled()

    useSayfa.getState().sayfaSec('giris')
    expect(useSayfa.getState().sayfa).toBe('giris')
    expect(yukle).not.toHaveBeenCalled()
  })

  it('hashdenEsitle hash degisiminde sayfayi ve gerekirse olay verisini gunceller', () => {
    const yukle = vi.fn().mockResolvedValue(undefined)
    useOlay.setState({ ad: '', yukle })

    useSayfa.getState().hashdenEsitle('#model')
    expect(useSayfa.getState().sayfa).toBe('model')
    expect(yukle).not.toHaveBeenCalled()

    useSayfa.getState().hashdenEsitle('#olay')
    expect(useSayfa.getState().sayfa).toBe('olay')
    expect(yukle).toHaveBeenCalledWith(VARSAYILAN_GECMIS)
  })
})
