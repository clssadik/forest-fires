/** Eksen etiketlerinin ekrandaki yerleşim kuralları. */

/** İki etiketin bağlantı noktaları bu kadar yakınsa (px) etiketler çakışır: kutu boyları + pay. */
const YATAY_PAY_PX = 170
const DIKEY_PAY_PX = 44

/** Geçilmiş son izokron saati; hiçbiri geçilmediyse null. */
export function sonGecilenSaat(saatler: number[], gecen: number): number | null {
  const gecilen = saatler.filter((s) => s <= gecen)
  return gecilen.length ? Math.max(...gecilen) : null
}

/** dx, dy: iki etiketin ekrandaki bağlantı noktaları arasındaki fark (px). */
export const etiketlerCakisir = (dx: number, dy: number) => Math.abs(dx) < YATAY_PAY_PX && Math.abs(dy) < DIKEY_PAY_PX

/**
 * Öncelik sırasıyla verilen etiketlerden hangilerinin yazılacağı: her etiket, daha önce yazılmaya
 * karar verilen hiçbir etiketle çakışmıyorsa yazılır. null = gösterilmeyen etiket (yer tutmaz).
 */
export function yazilacakEtiketler(konumlar: ({ x: number; y: number } | null)[]): boolean[] {
  const secilen: { x: number; y: number }[] = []
  return konumlar.map((k) => {
    if (!k || secilen.some((s) => etiketlerCakisir(k.x - s.x, k.y - s.y))) return false
    secilen.push(k)
    return true
  })
}
