import { create } from 'zustand'
import * as api from '../olay/api'
import type { IhaAlgoritma, IhaPaketi, IhaPencere, IhaRota } from '../olay/api'

/**
 * 3B sahnedeki İHA'ların anlık konumları (60 fps useFrame tarafından güncellenir;
 * React yeniden çizimi tetiklemesin diye Zustand state dışında tutulur).
 */
export interface IhaAnlikKonum {
  x: number
  y: number
  z: number
  yonRad: number
  batarya: number
  durum: number
}

const anlikKonumlar = new Map<number, IhaAnlikKonum>()

export function ihaKonumYaz(id: number, konum: IhaAnlikKonum) {
  anlikKonumlar.set(id, konum)
}

export function ihaKonumAl(id: number): IhaAnlikKonum | undefined {
  return anlikKonumlar.get(id)
}

export function ihaKonumlariTemizle() {
  anlikKonumlar.clear()
}

/** `saat` (tutuşmadan sonra) için en uygun yeniden planlama penceresini seçer. */
export function aktifPencere(paket: IhaPaketi, saat: number): IhaPencere | null {
  const liste = paket.pencereler
  if (!liste.length) return null
  let secilen = liste[0]
  for (const p of liste) {
    if (p.saat <= saat + 1e-6) secilen = p
    else break
  }
  return secilen
}

/** Bir İHA rotasında `dk` anındaki konumu, yönü, bataryayı ve durumu doğrusal aradeğerler. */
export function rotaAnlikDurum(rota: IhaRota, dk: number): {
  x: number
  z: number
  yonRad: number
  batarya: number
  durum: number
} {
  const yol = rota.yol
  if (!yol.length) return { x: 0, z: 0, yonRad: 0, batarya: 100, durum: 2 }
  if (yol.length === 1) {
    const [x, z, , batarya, durum] = yol[0]
    return { x, z, yonRad: 0, batarya, durum }
  }
  const son = yol[yol.length - 1]
  const toplam = son[2]
  if (toplam <= 1e-6) {
    return { x: son[0], z: son[1], yonRad: 0, batarya: son[3], durum: son[4] }
  }
  const t = ((dk % toplam) + toplam) % toplam
  for (let i = 0; i < yol.length - 1; i++) {
    const a = yol[i]
    const b = yol[i + 1]
    if (t >= a[2] && t <= b[2]) {
      const span = Math.max(b[2] - a[2], 1e-6)
      const u = (t - a[2]) / span
      const x = a[0] + (b[0] - a[0]) * u
      const z = a[1] + (b[1] - a[1]) * u
      const dx = b[0] - a[0]
      const dz = b[1] - a[1]
      const yonRad = Math.hypot(dx, dz) > 1e-5 ? Math.atan2(dx, dz) : 0
      const batarya = a[3] + (b[3] - a[3]) * u
      return { x, z, yonRad, batarya, durum: b[4] }
    }
  }
  return { x: son[0], z: son[1], yonRad: 0, batarya: son[3], durum: son[4] }
}

interface IhaDurumu {
  etkin: boolean
  ihaSayisi: number
  algoritma: IhaAlgoritma
  takipId: number | null
  yukleme: 'bos' | 'yukleniyor' | 'hazir' | 'hata'
  hata: string | null
  veri: IhaPaketi | null
  /** Son yüklenen (ad, ihaSayisi, algoritma) anahtarı. */
  anahtar: string | null
  etkinDegistir: () => void
  etkinAc: () => void
  ihaSayisiAyarla: (n: number) => void
  algoritmaAyarla: (a: IhaAlgoritma) => void
  takipDegistir: (id: number | null) => void
  yukle: (ad: string) => Promise<void>
  sifirla: () => void
}

let istekSayaci = 0

export const useIha = create<IhaDurumu>((set, get) => ({
  etkin: false,
  ihaSayisi: 3,
  algoritma: 'optimize',
  takipId: null,
  yukleme: 'bos',
  hata: null,
  veri: null,
  anahtar: null,

  etkinDegistir: () =>
    set((d) => {
      const yeni = !d.etkin
      if (!yeni) ihaKonumlariTemizle()
      return { etkin: yeni, takipId: yeni ? d.takipId : null }
    }),

  etkinAc: () => set({ etkin: true }),

  ihaSayisiAyarla: (ihaSayisi) => set({ ihaSayisi, takipId: null }),

  algoritmaAyarla: (algoritma) => set({ algoritma, takipId: null }),

  takipDegistir: (id) => set((d) => ({ takipId: d.takipId === id ? null : id })),

  yukle: async (ad) => {
    const { ihaSayisi, algoritma, anahtar, yukleme } = get()
    const yeniAnahtar = `${ad}:${ihaSayisi}:${algoritma}`
    if (anahtar === yeniAnahtar && (yukleme === 'hazir' || yukleme === 'yukleniyor')) return
    const no = ++istekSayaci
    set({ yukleme: 'yukleniyor', hata: null, anahtar: yeniAnahtar })
    try {
      const veri = await api.ihaVerisi(ad, ihaSayisi, algoritma)
      if (no !== istekSayaci) return
      set({ veri, yukleme: 'hazir', hata: null })
    } catch (e) {
      if (no !== istekSayaci) return
      set({ yukleme: 'hata', hata: e instanceof Error ? e.message : String(e) })
    }
  },

  sifirla: () => {
    istekSayaci += 1
    ihaKonumlariTemizle()
    set({ yukleme: 'bos', hata: null, veri: null, anahtar: null, takipId: null })
  },
}))
