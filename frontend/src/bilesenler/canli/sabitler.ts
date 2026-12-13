/** Simülasyon sayfasının bileşenler arasında paylaşılan sabitleri. */

export type NoktaDurumu = 'kontrol' | 'yanici' | 'yaniciDegil'

/** Seçili noktanın durum rengi (index.css ile aynı: sarı, yeşil, ateş). */
export const DURUM_RENGI: Record<NoktaDurumu, string> = {
  kontrol: '#f2b84a',
  yanici: '#7cc46e',
  yaniciDegil: '#ec5a3a',
}
