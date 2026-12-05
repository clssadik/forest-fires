import { yumusakBasamak } from '../model/gurultu'
import { ORMAN_YOGUNLUGU, type OlayVerisi } from '../olay/veri'

/**
 * Model ızgarasının (kare) dışındaki görsel çevre; yalnızca görünüm için ve yapay (2026-12-05
 * kullanıcı kararı: çevrede gerçek çevre verisi yok). Çevre, karenin kendi arazisinin kenarlardan
 * aynalanıp bükülmüş halidir (`ayna`): kenarda yükseklik, örtü ve doku birebir sürer, sınır
 * görünmez; coğrafyası uydurmadır. Model, doğrulama ve sayılar bu araziyi hiç görmez.
 */

/** Çevrenin kare kenarından uzanımı (km). Ucu her zaman sisin ötesinde kalır. */
export const CEVRE_UZANIMI_KM = 260
/** Bu yükseklikten (m) alçak su deniz sayılır; üstündeki su göldür. */
export const DENIZ_M = 5
/** Yakın çevre: karenin bu kadar km yakınında ince ve eşit aralıklı örgü. */
const YAKIN_KM = 30
const YAKIN_ADIM_KM = 0.6
/** Uzak çevre: kaba örgü; aralık dışarı doğru her adımda büyür. */
const UZAK_ADIM_KM = 3
const UZAK_BUYUME = 1.03

export type CevreVerisi = Pick<
  OlayVerisi,
  'genislikKm' | 'yukseklikKm' | 'hucreKm' | 'satir' | 'sutun' | 'yukseklikM' | 'ortuKenetli'
>

/**
 * Bir çevre örgüsünün köşe çizgileri ve ortasındaki delik (yarı boyutlar, km): delikteki
 * dörtgenler çizilmez, yalnızca kenarındaki bir sıra içeri taşan etek olarak kalır.
 */
export interface CevreOrgusu {
  xs: number[]
  zs: number[]
  delikX: number
  delikZ: number
}

export interface CevreNoktasi {
  /** Yükseklik (m); su için deniz seviyesinin altı. */
  hM: number
  /** Su oranı 0–1 (0,5 kıyı çizgisi). */
  su: number
  /** Bitki örtüsü yoğunluğu 0–1 (ORMAN_YOGUNLUGU ölçeğinde). */
  orman: number
  /** Kareye uzaklık (km); içeride 0. */
  d: number
  /** Açık deniz 0–1 (kare dışında; aynalanmaz, kenardaki denizden sürer). */
  deniz: number
}

/** [-yari, yari] aralığını uçları dahil `adim`a en yakın eşit aralıkla böler. */
function esitBol(yari: number, adim: number) {
  const n = Math.max(1, Math.round((2 * yari) / adim))
  return Array.from({ length: n + 1 }, (_, i) => -yari + (2 * yari * i) / n)
}

/** Delik kenarından dışarı `uzanim` km boyunca adımlar (simetrik iki yan). */
function disaCizgiler(yari: number, adim: number, buyume: number, uzanim: number) {
  const dis: number[] = []
  let p = yari
  while (p < yari + uzanim - 1e-6) {
    p += adim
    adim *= buyume
    dis.push(p)
  }
  return dis
}

export class Cevre {
  /** Karenin hemen çevresi (ince örgü; iç çizgiler gerçek köşelere hizalı) ve uzak çevre. */
  readonly yakin: CevreOrgusu
  readonly uzak: CevreOrgusu
  /** Gerçek arazi örgüsünün yarı genişliği ve yarı yüksekliği (köşe merkezleri, km). */
  readonly ax: number
  readonly az: number
  private readonly veri: CevreVerisi

  constructor(veri: CevreVerisi, uzanimKm = CEVRE_UZANIMI_KM) {
    this.veri = veri
    const h = veri.hucreKm
    this.ax = veri.genislikKm / 2 - h / 2
    this.az = veri.yukseklikKm / 2 - h / 2
    const yakinUzanim = Math.min(YAKIN_KM, uzanimKm)
    const yakin = (n: number, yari: number) => {
      // İçeride gerçek köşelerin her k'ıncısı (+ son); dışarıda eşit adım
      const k = Math.max(1, Math.round(YAKIN_ADIM_KM / h))
      const ic: number[] = []
      for (let i = 0; i < n; i += k) ic.push(i * h - yari)
      if ((n - 1) % k) ic.push(yari)
      const dis = disaCizgiler(yari, k * h, 1, yakinUzanim)
      return [...dis.map((v) => -v).reverse(), ...ic, ...dis]
    }
    this.yakin = { xs: yakin(veri.sutun, this.ax), zs: yakin(veri.satir, this.az), delikX: this.ax, delikZ: this.az }
    const dx = this.yakin.xs[this.yakin.xs.length - 1]
    const dz = this.yakin.zs[this.yakin.zs.length - 1]
    const uzak = (yari: number) => {
      const dis = disaCizgiler(yari, UZAK_ADIM_KM, UZAK_BUYUME, uzanimKm - yakinUzanim)
      return [...dis.map((v) => -v).reverse(), ...esitBol(yari, UZAK_ADIM_KM), ...dis]
    }
    this.uzak = { xs: uzak(dx), zs: uzak(dz), delikX: dx, delikZ: dz }
  }

  /** Kareye (gerçek örgüye) dışarıdan uzaklık (km); içeride 0. */
  uzaklik(x: number, z: number) {
    return Math.hypot(Math.max(Math.abs(x) - this.ax, 0), Math.max(Math.abs(z) - this.az, 0))
  }

  /**
   * Çevre noktasının karede karşılık geldiği yer (km) ve aynalama işareti: kare kenarlarından
   * aynalanır, dışarı çıktıkça hafifçe bükülür (tekrar eden simetri okunmasın). Kenarda bükülme
   * sıfırdır: yükseklik, örtü ve doku kenarda birebir sürer, dikiş çıkmaz.
   */
  ayna(x: number, z: number): [number, number, number, number] {
    const d = this.uzaklik(x, z)
    const b = yumusakBasamak(0, 25, d)
    const xw = x + b * (2.5 * Math.sin(z * 0.17 + 1.1) + 1.2 * Math.sin(z * 0.41 + x * 0.13))
    const zw = z + b * (2.5 * Math.sin(x * 0.15 + 2.3) + 1.2 * Math.sin(x * 0.37 - z * 0.11))
    const [ax, sx] = aynala(xw, this.ax)
    const [az, sz] = aynala(zw, this.az)
    return [ax, az, sx, sz]
  }

  /**
   * Kare dışında açık deniz mi (0–1): deniz aynalanmaz, yoksa karşı kıyı aynalanıp denizi kapalı bir
   * göle çevirir. Noktanın kareye en yakın kenar noktasının (dışarı çıktıkça hafifçe kaydırılmış)
   * çevresindeki deniz hücresi oranı; kıyı kenardan yana doğru kıvrılarak sürer.
   */
  deniz(x: number, z: number) {
    const v = this.veri
    const b = yumusakBasamak(0, 20, this.uzaklik(x, z))
    const kx = x + b * (1.6 * Math.sin(z * 0.21 + 0.4) + 0.7 * Math.sin(z * 0.57 + 2.1))
    const kz = z + b * (1.6 * Math.sin(x * 0.19 + 1.7) + 0.7 * Math.sin(x * 0.61 + 0.3))
    let t = 0
    for (let a = -1; a <= 1; a++) {
      for (let c = -1; c <= 1; c++) {
        const px = Math.min(Math.max(kx + a * 0.2, -this.ax), this.ax)
        const pz = Math.min(Math.max(kz + c * 0.2, -this.az), this.az)
        if (v.ortuKenetli(px, pz) === 'su' && v.yukseklikM(px, pz) < DENIZ_M) t++
      }
    }
    return t / 9
  }

  nokta(x: number, z: number): CevreNoktasi {
    const v = this.veri
    const d = this.uzaklik(x, z)
    if (d === 0) {
      const o = v.ortuKenetli(x, z)
      return { hM: v.yukseklikM(x, z), su: o === 'su' ? 1 : 0, orman: ORMAN_YOGUNLUGU[o], d, deniz: this.deniz(x, z) }
    }
    const deniz = this.deniz(x, z)
    if (deniz > 0.5) return { hM: 0, su: 1, orman: 0, d, deniz }
    const [ax, az] = this.ayna(x, z)
    const o = v.ortuKenetli(ax, az)
    const h = v.yukseklikM(ax, az)
    // Aynalanan deniz hücresi burada kara (alçak kıyı düzlüğü); yalnızca göller aynalanır
    const gol = o === 'su' && h >= DENIZ_M
    return { hM: Math.max(h, 2), su: gol ? 1 : 0, orman: o === 'su' ? 0.1 : ORMAN_YOGUNLUGU[o], d, deniz }
  }
}

/** [-a, a] aralığına kenarlardan aynalama (üçgen dalga) ve türevin işareti. */
function aynala(x: number, a: number): [number, number] {
  const p = 4 * a
  const t = (((x + a) % p) + p) % p
  return t > 2 * a ? [3 * a - t, -1] : [t - a, 1]
}
