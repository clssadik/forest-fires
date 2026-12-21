import { create } from 'zustand'
import * as api from '../olay/api'
import { OlayVerisi, type OnemliOlay } from '../olay/veri'
import { useHarita } from './harita'
import { useIha } from './iha'
import { useZaman } from './zaman'

const SAAT = 3_600_000
/** Ekran açılınca imlecin durduğu an (tutuşmadan sonra, saat). */
const ACILIS_SAAT = 24
/** Uydu geçişi seçilince kameranın yakınlaştırması (geçişin alanı ekrana sığsın; küçük yangında yangın ölçeğiyle artar). */
const GECIS_ZOOM = 0.6

interface OlayDurumu {
  /** Yüklenen ya da yüklenmekte olan yangın (sol raydaki seçim). */
  ad: string | null
  yukleme: 'bos' | 'yukleniyor' | 'hazir' | 'hata'
  hata: string | null
  veri: OlayVerisi | null
  /** Fare altındaki sahne noktası (km); null = arazinin dışında. */
  imlec: { x: number; z: number } | null
  /** Özet radarında farenin üstünde durduğu ölçüt; haritanın sağında, saatin altında açıklanır. */
  radarEkseni: { ad: string; oran: number } | null
  radarEkseniAyarla: (eksen: { ad: string; oran: number } | null) => void
  /** Seçilen olay (zaman paneli ya da Özet listesi): haritada yeri işaretlenir. */
  seciliOlay: OnemliOlay | null
  /** Olayı seçer, zamanı o ana alır ve kamerayı yerine uçurur; seçili olana basmak seçimi kaldırır. */
  olayaGit: (olay: OnemliOlay) => void
  /** Yangını yükler; aynı yangın zaten yüklüyse yalnızca zaman aralığını kurar. */
  yukle: (ad: string) => Promise<void>
  zamaniKur: () => void
  imlecAyarla: (imlec: { x: number; z: number } | null) => void
}

export const useOlay = create<OlayDurumu>((set, get) => ({
  ad: null,
  yukleme: 'bos',
  hata: null,
  veri: null,
  imlec: null,
  radarEkseni: null,
  radarEkseniAyarla: (radarEkseni) => set({ radarEkseni }),
  seciliOlay: null,
  olayaGit: (olay) => {
    if (get().seciliOlay === olay) return set({ seciliOlay: null })
    set({ seciliOlay: olay })
    useZaman.getState().zamanaGit(olay.zaman)
    // Uydu geçişi km'lerce alana yayılır: yakından bakınca ekranın tamamı vurgunun içinde kalır.
    if (olay.x !== undefined && olay.z !== undefined)
      useHarita
        .getState()
        .odaklanIste(olay.x, olay.z, olay.tur === 'uyduGecisi' ? GECIS_ZOOM / (get().veri?.yanginOlcegi ?? 1) : undefined)
  },

  yukle: async (ad) => {
    if (get().ad === ad && get().yukleme !== 'hata') {
      if (get().yukleme === 'hazir') get().zamaniKur()
      return
    }
    // Yükleme sürerken başka yangın seçilirse bu yüklemenin yanıtları atılır.
    useIha.getState().sifirla()
    const guncel = () => get().ad === ad
    set({ ad, yukleme: 'yukleniyor', hata: null, veri: null, imlec: null, seciliOlay: null })
    try {
      // Bilgi uç noktası gerekirse simülasyonu çalıştırır; bantlar ondan sonra istenir.
      const bilgi = await api.olayBilgisi(ad)
      const [rasterlar, ince] = await Promise.all([
        api.olayRasterlari(ad),
        api.zeminYuksekligi(ad, bilgi.sahne),
      ])
      if (!guncel()) return
      set({ veri: new OlayVerisi(bilgi, rasterlar, ince), yukleme: 'hazir' })
      get().zamaniKur()
    } catch (e) {
      if (guncel()) set({ yukleme: 'hata', hata: e instanceof Error ? e.message : String(e) })
    }
  },

  zamaniKur: () => {
    const v = get().veri
    if (!v) return
    const canli = Boolean(v.bilgi.canli)
    const baslangic = canli ? v.tutusmaMs : v.tutusmaMs - 2 * SAAT
    const acilis = canli
      ? Math.min(v.tutusmaMs + 12 * SAAT, v.bitisMs)
      : Math.min(v.tutusmaMs + ACILIS_SAAT * SAAT, v.bitisMs)
    useZaman.getState().aralikAyarla(baslangic, v.bitisMs, acilis)
  },

  imlecAyarla: (imlec) => set({ imlec }),
}))
