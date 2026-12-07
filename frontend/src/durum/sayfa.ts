import { create } from 'zustand'
import { useOlay } from './olay'

export type Sayfa = 'olay' | 'canli'
export type CanliGorunum = 'secim' | 'sonuc'

export const VARSAYILAN_GECMIS = 'manavgat_2021'

function baslangicSayfasi(): Sayfa {
  if (typeof window === 'undefined') return 'olay'
  return window.location.hash === '#canli' ? 'canli' : 'olay'
}

function hashYaz(sayfa: Sayfa) {
  if (typeof window === 'undefined') return
  const hedef = `#${sayfa}`
  if (window.location.hash !== hedef) {
    window.history.replaceState(null, '', hedef)
  }
}

interface SayfaDurumu {
  sayfa: Sayfa
  canliGorunum: CanliGorunum
  sonGecmisAd: string
  sonCanliAd: string | null
  sayfaSec: (sayfa: Sayfa) => void
  gecmisSec: (ad: string) => void
  canliSonucAc: (ad: string) => void
  canliSecimeDon: () => void
}

export const useSayfa = create<SayfaDurumu>((set, get) => ({
  sayfa: baslangicSayfasi(),
  canliGorunum: 'secim',
  sonGecmisAd: VARSAYILAN_GECMIS,
  sonCanliAd: null,

  sayfaSec: (sayfa) => {
    set({ sayfa })
    hashYaz(sayfa)
    const olay = useOlay.getState()
    if (sayfa === 'olay') {
      if (!olay.ad || olay.ad.startsWith('canli_')) {
        void olay.yukle(get().sonGecmisAd)
      }
    } else if (get().canliGorunum === 'sonuc') {
      const sonCanli = get().sonCanliAd
      if (sonCanli && olay.ad !== sonCanli) {
        void olay.yukle(sonCanli)
      }
    }
  },

  gecmisSec: (ad) => {
    set({ sayfa: 'olay', sonGecmisAd: ad })
    hashYaz('olay')
    void useOlay.getState().yukle(ad)
  },

  canliSonucAc: (ad) => {
    set({ sayfa: 'canli', canliGorunum: 'sonuc', sonCanliAd: ad })
    hashYaz('canli')
    void useOlay.getState().yukle(ad)
  },

  canliSecimeDon: () => {
    set({ sayfa: 'canli', canliGorunum: 'secim' })
    hashYaz('canli')
  },
}))
