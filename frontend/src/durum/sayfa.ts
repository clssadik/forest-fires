import { create } from 'zustand'
import { useOlay } from './olay'

export type Sayfa = 'giris' | 'model' | 'olay' | 'canli'
export type CanliGorunum = 'secim' | 'sonuc'

export const VARSAYILAN_GECMIS = 'manavgat_2021'

const GECERLI_SAYFALAR: ReadonlySet<Sayfa> = new Set(['giris', 'model', 'olay', 'canli'])

/** URL hash değerinden geçerli sayfayı çözer; boş veya bilinmeyen hash varsayılan olarak 'giris' döner. */
export function hashdenSayfa(hash: string): Sayfa {
  const temiz = hash.replace(/^#/, '') as Sayfa
  return GECERLI_SAYFALAR.has(temiz) ? temiz : 'giris'
}

function baslangicSayfasi(): Sayfa {
  if (typeof window === 'undefined') return 'giris'
  return hashdenSayfa(window.location.hash)
}

function hashYaz(sayfa: Sayfa) {
  if (typeof window === 'undefined') return
  const hedef = `#${sayfa}`
  if (window.location.hash !== hedef) {
    window.history.pushState(null, '', hedef)
  }
}

function sayfaVerisiniHazirla(sayfa: Sayfa, sonGecmisAd: string, canliGorunum: CanliGorunum, sonCanliAd: string | null) {
  const olay = useOlay.getState()
  if (sayfa === 'olay') {
    if (!olay.ad || olay.ad.startsWith('canli_')) {
      void olay.yukle(sonGecmisAd)
    }
  } else if (sayfa === 'canli' && canliGorunum === 'sonuc') {
    if (sonCanliAd && olay.ad !== sonCanliAd) {
      void olay.yukle(sonCanliAd)
    }
  }
}

interface SayfaDurumu {
  sayfa: Sayfa
  canliGorunum: CanliGorunum
  sonGecmisAd: string
  sonCanliAd: string | null
  sayfaSec: (sayfa: Sayfa) => void
  hashdenEsitle: (hash: string) => void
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
    const { sonGecmisAd, canliGorunum, sonCanliAd } = get()
    sayfaVerisiniHazirla(sayfa, sonGecmisAd, canliGorunum, sonCanliAd)
  },

  hashdenEsitle: (hash) => {
    const hedef = hashdenSayfa(hash)
    if (get().sayfa === hedef) return
    set({ sayfa: hedef })
    const { sonGecmisAd, canliGorunum, sonCanliAd } = get()
    sayfaVerisiniHazirla(hedef, sonGecmisAd, canliGorunum, sonCanliAd)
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
