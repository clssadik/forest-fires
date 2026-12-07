/** Canlı Simülasyon sayfasının bileşenler arasında paylaşılan sabitleri. */

export type NoktaDurumu = 'kontrol' | 'yanici' | 'yaniciDegil'

/** Seçili noktanın durum rengi (index.css ile aynı: sarı, yeşil, ateş). */
export const DURUM_RENGI: Record<NoktaDurumu, string> = {
  kontrol: '#f2b84a',
  yanici: '#7cc46e',
  yaniciDegil: '#ec5a3a',
}

export interface HazirKonum {
  anahtar: 'marmaris' | 'manavgat' | 'izmir' | 'canakkale' | 'bolu'
  enlem: number
  boylam: number
}

export const HAZIR_KONUMLAR: HazirKonum[] = [
  { anahtar: 'marmaris', enlem: 36.8529, boylam: 28.0941 },
  { anahtar: 'manavgat', enlem: 36.9313, boylam: 31.3838 },
  { anahtar: 'izmir', enlem: 38.5274, boylam: 27.1805 },
  { anahtar: 'canakkale', enlem: 40.1409, boylam: 26.5641 },
  { anahtar: 'bolu', enlem: 40.3761, boylam: 30.9658 },
]
