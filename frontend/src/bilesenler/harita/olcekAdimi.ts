/** Ölçek çubuğunun adımı ve etiket yerleşimi (saf; bkz. OlcekCubugu). */

export const OLCEK_ADIMLARI = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 20000, 50000]
/** Çubuğun en fazla genişliği; alt ortadaki kontrol hapıyla dar haritada çakışmasın. */
export const OLCEK_HEDEF_PX = 110
/** 11,5 px yazıda bir karakterin yaklaşık genişliği (px) ve etiketler arası en az boşluk. */
const KARAKTER_PX = 7
const BOSLUK_PX = 8

export const etiketGenisligi = (metin: string) => metin.length * KARAKTER_PX

export interface OlcekSecimi {
  /** Çubuğun gösterdiği uzunluk (m). */
  toplamM: number
  /** Çubuğun ekrandaki genişliği (px). */
  genPx: number
}

/** Ekrana sığan en büyük adım; en küçük adım bile sığmıyorsa o. */
export function olcekSec(pikselBasinaM: number): OlcekSecimi {
  const toplamM = OLCEK_ADIMLARI.findLast((a) => a / pikselBasinaM <= OLCEK_HEDEF_PX) ?? OLCEK_ADIMLARI[0]
  return { toplamM, genPx: toplamM / pikselBasinaM }
}

/**
 * Etiketler uçlara ortalanır (0 solda, orta ortada, uç sağda). Orta etiket iki komşusuyla
 * arasında boşluk kalıyorsa yazılır; kalmıyorsa yalnızca 0 ve uç kalır.
 */
export function ortaEtiketSigar(genPx: number, sifir: string, orta: string, uc: string) {
  const [s, o, u] = [sifir, orta, uc].map(etiketGenisligi)
  const yari = genPx / 2
  return yari >= s / 2 + o / 2 + BOSLUK_PX && yari >= o / 2 + u / 2 + BOSLUK_PX
}
