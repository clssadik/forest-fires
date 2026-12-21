/** Olay ekranı uç noktaları (backend/src/orman/olay.py, api.py) ve yanıt tipleri. */
import { DataUtils } from 'three'

export class ApiHatasi extends Error {
  durum: number
  constructor(durum: number, mesaj: string) {
    super(mesaj)
    this.durum = durum
  }
}

/** `GET /api/yanginlar` satırı: tanımlı geçmiş yangınlar. */
export interface YanginOzeti {
  ad: string
  baslik: string
  konum: string
  tutusma_utc: string
  bitis_utc: string | null
  paket_hazir: boolean
  sonuc_var: boolean
}

export const yanginListesi = async (): Promise<YanginOzeti[]> => (await fetch('/api/yanginlar')).json()

/** Model gerçek alan kadar yaktı mı? Durduysa "alan eşitlenmiş" ölçüt yaktığı tüm alandır ve
 *  yanlış alarm kaçırılandan küçük kalır (alan eşitken ikisi aynıdır). */
export const gercekAlanaUlasti = (e: { yanlis_alarm_ha: number; kacirilan_ha: number }) =>
  e.yanlis_alarm_ha >= 0.99 * e.kacirilan_ha

export type OlayTuru = 'tutusma' | 'uyduGecisi' | 'hizliBuyume' | 'sirtaUlasma'

/** Arka ucun bulduğu olay; konum sahne koordinatı (km: +x doğu, +z güney). */
export interface HamOlay {
  tur: OlayTuru
  /** Tutuşmadan sonra saat. */
  saat: number
  x: number
  z: number
  firms_ha?: number
  model_ha?: number
  ha_sa?: number
  yukseklik_m?: number
}

export type IhaAlgoritma = 'optimize' | 'baseline'

export interface IhaOzet {
  kapsama_orani: number
  ort_tam_tarama_dk: number
  en_uzun_bosluk_dk: number
  toplam_mesafe_km: number
  sarj_sayisi: number
  tespit_sayisi: number
  pencere_sayisi: number
}

export interface IhaRota {
  id: number
  ad: string
  renk: string
  mesafe_km: number
  sure_dk: number
  batarya_son: number
  sarj_sayisi: number
  /** [x_km, z_km, dk, batarya_yuzde, durum_kodu] (0: görev, 1: dönüş, 2: şarj) */
  yol: [number, number, number, number, number][]
}

export interface IhaPencere {
  saat: number
  hedef_sayisi: number
  kapsama_orani: number
  tam_tarama_dk: number
  en_uzun_bosluk_dk: number
  ihalar: IhaRota[]
  /** [x_km, z_km, dk, iha_id] */
  sicak_noktalar: [number, number, number, number][]
}

export interface IhaPaketi {
  algoritma: IhaAlgoritma
  iha_sayisi: number
  us: { x: number; z: number }
  profil: {
    hiz_ms: number
    batarya_dk: number
    sarj_dk: number
    gorus_genisligi_m: number
    irtifa_m: number
    yeniden_planlama_dk: number
  }
  ozet: IhaOzet
  karsilastirma: Record<IhaAlgoritma, IhaOzet>
  pencereler: IhaPencere[]
}

export interface CanliSimulasyonYaniti {
  ad: string
  baslik: string
  konum: string
  kalibre_bolge: boolean
  uyari: string | null
  guven_notu: string
  sure_sn: number
}

export type CanliHavaModu = 'guncel' | 'yaz' | 'ozel'

export interface CanliHavaAyari {
  mod: CanliHavaModu
  sicaklik_c?: number
  bagil_nem?: number
  ruzgar_ms?: number
  ruzgar_yonu?: number
}

export interface CanliSimulasyonIstegi {
  enlem: number
  boylam: number
  saat: number
  baslik?: string
  hava?: CanliHavaAyari
}

export interface CanliNoktaBilgisi {
  enlem: number
  boylam: number
  worldcover_kodu: number
  ortu_adi: string
  yakit_kodu: number
  yakit_adi: string
  yanici: boolean
  yukseklik_m: number | null
  kalibre_bolge: boolean
  uyari: string | null
  /** Noktadaki şu anki hava (Open-Meteo); alınamadıysa null. Rüzgâr yönü geldiği yöndür (derece). */
  hava: { ruzgar_ms: number; ruzgar_yonu: number; bagil_nem: number } | null
  /** Nokta yanmıyorsa 1 km içindeki en yakın yanabilir piksel; yoksa ya da nokta yanıyorsa null. */
  en_yakin_yanabilir: { enlem: number; boylam: number; mesafe_m: number; ortu_adi: string } | null
}

export interface OlayBilgisi {
  ad: string
  baslik: string
  konum: string
  tutusma_utc: string
  bitis_utc: string
  gercek_ha: number
  canli?: {
    kalibre_bolge: boolean
    uyari: string | null
    guven_notu: string
    enlem: number
    boylam: number
    saat: number
    hava_modu?: CanliHavaModu
    yayilmadi?: boolean
  } | null
  model: {
    ad: string
    aciklama: string
    calisma_sayisi: number
    esit_alan_iou: number
    esit_alan_iou_sapma: number | null
    daire_iou: number | null
    /** Ana ölçüt: bitişte Sørensen (yakalama ve isabetin harmonik ortalaması). */
    bitis_dice: number | null
    bitis_dice_sapma: number | null
    daire_dice: number | null
    /** Model alanı gerçek alana eşitlenince karışıklık matrisi (ha) ve ölçütler. */
    esit_alan: {
      dogru_ha: number
      yanlis_alarm_ha: number
      kacirilan_ha: number
      iou: number
      dice: number
      kappa: number
    }
    /** Alanın eşitlendiği an (tutuşmadan sonra dakika); hata katmanı buna göre çizilir. */
    esit_alan_esik_dk: number
    /** Modelin bitişte yaktığı alan ve ölçütleri; isabet: tahminin doğru oranı, duyarlılık: yakalama. */
    bitis: { model_ha: number; iou: number; dice: number; isabet: number; duyarlilik: number } | null
    /** Model − FIRMS varış farkı (saat); pozitif: model geç. */
    zaman: {
      ortanca_saat: number
      ceyrek_alt_saat: number
      ceyrek_ust_saat: number
      oran_12_saat_icinde: number
    } | null
    /** `orman-dogrula` deneyleri: eşit alanda IoU ve bitişte Sørensen. */
    deneyler: { ad: string; aciklama: string; iou: number; dice: number }[]
  }
  izgara: {
    satir: number
    sutun: number
    hucre_m: number
    genislik_km: number
    yukseklik_km: number
    /** [boylam, enlem]: sol üst, sağ üst, sağ alt, sol alt */
    koseler: [number, number][]
  }
  /** Zeminin doku boyutları; eski pakette yok. */
  sahne: {
    zemin: { satir: number; sutun: number }
  } | null
  ortu_siniflari: Record<string, string>
  tutusma: { x: number; z: number }
  /** Saatlik seriler; hepsi `saatler` ile aynı uzunlukta. */
  seriler: {
    saatler: number[]
    model_ha: number[]
    firms_ha: number[]
    cephe_m: number[]
    hiz_m_dk: number[]
    ruzgar_kmsa: number[]
    /** Rüzgârın geldiği yön (derece). */
    ruzgar_yon: number[]
    sicaklik_c: number[]
    bagil_nem: number[]
    /** Ölü ince yakıt nemi (%). */
    yakit_nemi: number[]
  }
  /** Ana yayılım ekseni: tutuşmadan, model alanı gerçek alana ulaştığında en uzak yanmış noktaya. */
  eksen: {
    bas: { x: number; z: number }
    son: { x: number; z: number }
    uzunluk_km: number
    saat: number
    yukseklik_m: number[]
    toa_saat: (number | null)[]
  } | null
  olaylar: HamOlay[]
  kanitlar: Kanitlar
}

interface SentinelDonemi {
  tarihler: string[]
  ana_tarih: string | null
  en_cok_bulut: number
}

/** Doğrulamanın dayandığı verilerin künyesi (Kanıtlar sekmesi). */
export interface Kanitlar {
  sentinel2: {
    once: SentinelDonemi
    sonra: SentinelDonemi
    esik: number
    yanmis_ha: number
    /** dNBR şiddet sınıflarına göre alan (ha). */
    siddet_ha: Record<string, number>
  } | null
  firms: { toplam: number; kaynaklar: Record<string, number>; gordugu_ha: number } | null
  hava: { nokta_sayisi: number; cozunurluk_km: number }
  dem: { cozunurluk_m: number }
  worldcover: { cozunurluk_m: number; yil: number }
  izgara: { cozunurluk_m: number; satir: number; sutun: number }
}

export interface OlayRasterlari {
  yukseklik: Float32Array
  ortu: Uint8Array
  /** Gerçek yanmış oran, 0–255. */
  gercek: Uint8Array
  /** Model yanma olasılığı, 0–255. */
  olasilik: Uint8Array
  /** Tutuşmadan sonra dakika; YOK = yanmadı. */
  modelToa: Uint16Array
  firmsToa: Uint16Array
  /** Gerçek yanıkta ortalama dNBR, 0..1 → 0..255; yanık dışı 0. */
  siddet: Uint8Array
}

/** uint16 zaman rasterlarında "yanmadı / veri yok". */
export const YOK = 65_535

async function iste(yol: string): Promise<Response> {
  const yanit = await fetch(`/api/yanginlar/${yol}`)
  if (!yanit.ok) {
    const govde = await yanit.json().catch(() => null)
    throw new ApiHatasi(yanit.status, govde?.detail ?? yanit.statusText)
  }
  return yanit
}

/** İlk çağrıda simülasyon yoksa arka uç onu çalıştırır (~10 sn). */
export const olayBilgisi = async (ad: string): Promise<OlayBilgisi> => (await iste(`${ad}/olay`)).json()

const bant = async (ad: string, bantAdi: string) => (await iste(`${ad}/olay/${bantAdi}`)).arrayBuffer()

/** Zeminin ham dosyası (görünüm içindir). */
export async function sahneDosyasi(ad: string, dosya: string) {
  const yanit = await fetch(`/api/yanginlar/${ad}/sahne/${dosya}.bin`)
  if (!yanit.ok) throw new ApiHatasi(yanit.status, dosya)
  return yanit.arrayBuffer()
}

/** Karenin 30 m yüksekliği: ham float16 (doku için) ve çözülmüş metre (örgü ve yükseklik sorguları için). */
export interface ZeminYuksekligi {
  ham: Uint16Array
  veri: Float32Array
  satir: number
  sutun: number
}

/** Karenin ince yüksekliği: alınamazsa arazi kaba ızgarayla kalır. */
export async function zeminYuksekligi(ad: string, sahne: OlayBilgisi['sahne']): Promise<ZeminYuksekligi | null> {
  if (!sahne) return null
  try {
    const ham = new Uint16Array(await sahneDosyasi(ad, 'zemin_yukseklik'))
    const { satir, sutun } = sahne.zemin
    if (ham.length !== satir * sutun) return null
    const veri = new Float32Array(ham.length)
    for (let i = 0; i < ham.length; i++) veri[i] = DataUtils.fromHalfFloat(ham[i])
    return { ham, veri, satir, sutun }
  } catch {
    return null
  }
}

export async function olayRasterlari(ad: string): Promise<OlayRasterlari> {
  const [yukseklik, ortu, gercek, olasilik, modelToa, firmsToa, siddet] = await Promise.all(
    ['yukseklik', 'ortu', 'gercek', 'olasilik', 'model_toa', 'firms_toa', 'siddet'].map((b) => bant(ad, b)),
  )
  return {
    yukseklik: new Float32Array(yukseklik),
    ortu: new Uint8Array(ortu),
    gercek: new Uint8Array(gercek),
    olasilik: new Uint8Array(olasilik),
    modelToa: new Uint16Array(modelToa),
    firmsToa: new Uint16Array(firmsToa),
    siddet: new Uint8Array(siddet),
  }
}

async function canliIste(yol: string, secenek?: RequestInit): Promise<Response> {
  const yanit = await fetch(`/api/canli/${yol}`, secenek)
  if (!yanit.ok) {
    const govde = await yanit.json().catch(() => null)
    const detay = typeof govde?.detail === 'string' ? govde.detail : null
    throw new ApiHatasi(yanit.status, detay ?? yanit.statusText)
  }
  return yanit
}

/** Seçilen noktanın arazi örtüsü, yakıt, yükseklik ve şu anki hava bilgisini getirir. */
export const canliNoktaKontrol = async (
  enlem: number,
  boylam: number,
  signal?: AbortSignal,
): Promise<CanliNoktaBilgisi> =>
  (
    await canliIste(
      `nokta?enlem=${encodeURIComponent(enlem)}&boylam=${encodeURIComponent(boylam)}`,
      signal ? { signal } : undefined,
    )
  ).json()

/** Seçilen nokta için canlı yayılım simülasyonu çalıştırır (~10 sn). */
export const canliSimulasyonBaslat = async (istek: CanliSimulasyonIstegi): Promise<CanliSimulasyonYaniti> =>
  (
    await canliIste('simulasyon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(istek),
    })
  ).json()

/** Seçilen yangın için dinamik çoklu İHA keşif rotalarını ve karşılaştırma ölçütlerini getirir. */
export const ihaVerisi = async (
  ad: string,
  ihaSayisi: number,
  algoritma: IhaAlgoritma,
  signal?: AbortSignal,
): Promise<IhaPaketi> => {
  const qs = `iha_sayisi=${encodeURIComponent(ihaSayisi)}&algoritma=${encodeURIComponent(algoritma)}`
  const yanit = await fetch(`/api/yanginlar/${encodeURIComponent(ad)}/iha?${qs}`, signal ? { signal } : undefined)
  if (!yanit.ok) {
    const govde = await yanit.json().catch(() => null)
    const detay = typeof govde?.detail === 'string' ? govde.detail : null
    throw new ApiHatasi(yanit.status, detay ?? yanit.statusText)
  }
  return yanit.json()
}
