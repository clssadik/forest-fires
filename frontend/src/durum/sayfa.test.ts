import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useOlay } from './olay'
import { useSayfa, VARSAYILAN_GECMIS } from './sayfa'

describe('useSayfa', () => {
  beforeEach(() => {
    useSayfa.setState({
      sayfa: 'olay',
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

    useSayfa.getState().gecmisSec('marmaris_2021')
    expect(useSayfa.getState().sonGecmisAd).toBe('marmaris_2021')
    expect(yukle).toHaveBeenLastCalledWith('marmaris_2021')

    useSayfa.getState().canliSonucAc('canli_3685_2827_24s')
    useOlay.setState({ ad: 'canli_3685_2827_24s' })
    expect(useSayfa.getState().sayfa).toBe('canli')
    expect(useSayfa.getState().canliGorunum).toBe('sonuc')

    useSayfa.getState().sayfaSec('olay')
    expect(useSayfa.getState().sayfa).toBe('olay')
    expect(yukle).toHaveBeenLastCalledWith('marmaris_2021')
  })

  it('canliSecimeDon harita secicisine doner', () => {
    useSayfa.setState({ sayfa: 'canli', canliGorunum: 'sonuc', sonCanliAd: 'canli_3685_2827_24s' })
    useSayfa.getState().canliSecimeDon()
    expect(useSayfa.getState().sayfa).toBe('canli')
    expect(useSayfa.getState().canliGorunum).toBe('secim')
  })
})
