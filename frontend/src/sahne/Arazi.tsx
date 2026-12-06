import { type ThreeEvent } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  FloatType,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  RedFormat,
  RGBAIntegerFormat,
  UnsignedByteType,
  UnsignedShortType,
  type Intersection,
  type Raycaster,
} from 'three'
import { useOlay } from '../durum/olay'
import { ORTU_SIRASI, sahneY, type OlayVerisi, type OrtuSinifi } from '../olay/veri'
import { araziGolgelendirici, yanginUniformlari as U } from './yanginMalzemesi'

/**
 * Örtü sınıfına göre zemin rengi. Ormanı ve makiyi yeşil boya değil üstündeki ağaçlar gösterir;
 * zemin örtüye göre değişen toprak tonudur: orman altı koyu zeytin kahve (tac gölgesi ve iğne
 * döküntüsü; ağaçların arası boşluk gibi değil kesintisiz örtü gibi okunsun), maki zeytin yeşili,
 * ot ve tarla soluk yeşil (2026-12-05: sarı alanlar harita ormanı bastırıyordu). Güneşe bakan yamacın
 * sıcak, gölgedekinin serin tonu gölgelendiricide eklenir.
 */
export const ORTU_RENGI: Record<OrtuSinifi, Color> = {
  diger: new Color('#8a8a6c'),
  orman: new Color('#4f5e36'),
  maki: new Color('#5e6838'),
  ot: new Color('#7c8250'),
  tarim: new Color('#6f7a46'),
  su: new Color('#2c4a4c'),
  yerlesim: new Color('#9d978e'),
}

// Gölgelendiricinin sınıf renkleri. Su hücresinin zemini maki: su yüzeyi ayrıca boyanır, kıyıdaki
// silinmiş küçük su lekeleri dere kenarı çalılığı gibi kalır.
ORTU_SIRASI.forEach((o, k) => U.uOrtuZemin.value[k].copy(ORTU_RENGI[o === 'su' ? 'maki' : o]))

/** Su hücrelerinin 8 komşulukla bağlı bileşenleri; `enAzHucre`'den küçükler atılır. */
function suBilesenleri(ortu: ArrayLike<number>, satir: number, sutun: number, suKodu: number, enAzHucre: number) {
  const n = satir * sutun
  const goruldu = new Uint8Array(n)
  const yigin: number[] = []
  const bilesenler: number[][] = []
  for (let k0 = 0; k0 < n; k0++) {
    if (ortu[k0] !== suKodu || goruldu[k0]) continue
    goruldu[k0] = 1
    yigin.push(k0)
    const bilesen: number[] = []
    while (yigin.length) {
      const k = yigin.pop()!
      bilesen.push(k)
      const i = Math.floor(k / sutun)
      const j = k - i * sutun
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const ii = i + di
          const jj = j + dj
          if (ii < 0 || jj < 0 || ii >= satir || jj >= sutun) continue
          const kk = ii * sutun + jj
          if (ortu[kk] === suKodu && !goruldu[kk]) {
            goruldu[kk] = 1
            yigin.push(kk)
          }
        }
      }
    }
    if (bilesen.length >= enAzHucre) bilesenler.push(bilesen)
  }
  return bilesenler
}

/**
 * Su maskesi (0–1, kaba ızgara): birkaç hücrelik su lekeleri (8 komşulukla `enAzHucre`'den küçük
 * bileşenler) silinir, kalan su 3 × 3 binom süzgeçle yumuşatılır. Gölgelendirici 0,5 eş çizgisini
 * doğrusal süzgeçli dokudan okur: kıyı piksel basamağı değil düzgün eğri olur. 30 m yükseklik
 * varsa kıyı bunun yerine su seviyesinden çizilir (`suSeviyesi`); maske o zaman renk içindir.
 */
export function suMaskesi(ortu: ArrayLike<number>, satir: number, sutun: number, suKodu: number, enAzHucre = 12) {
  const n = satir * sutun
  const ham = new Uint8Array(n)
  for (const b of suBilesenleri(ortu, satir, sutun, suKodu, enAzHucre)) for (const k of b) ham[k] = 1
  const maske = new Float32Array(n)
  const w = [1, 2, 1]
  for (let i = 0; i < satir; i++) {
    for (let j = 0; j < sutun; j++) {
      let t = 0
      for (let di = -1; di <= 1; di++) {
        const ii = Math.min(Math.max(i + di, 0), satir - 1)
        for (let dj = -1; dj <= 1; dj++) {
          const jj = Math.min(Math.max(j + dj, 0), sutun - 1)
          t += ham[ii * sutun + jj] * w[di + 1] * w[dj + 1]
        }
      }
      maske[i * sutun + j] = t / 16
    }
  }
  return maske
}

/** Su seviyesi dokusunda su olmayan yer (m). */
export const SU_YOK = -1000

/**
 * Su seviyesi (m, kaba ızgara): korunan her su bileşeni hücre yüksekliklerinin medyanını alır (DEM
 * su yüzeyini düzler) ve `genisle` hücre dışarı yayılır; başka her yer `SU_YOK`. Gölgelendirici
 * kıyıyı 30 m yükseklikte bu seviyenin eş yükselti çizgisinden çizer: göl ve baraj vadiyi izler,
 * yamaca tırmanmaz, kaba hücrelerin yuvarlak lekeleri kalmaz.
 */
export function suSeviyesi(
  ortu: ArrayLike<number>,
  satir: number,
  sutun: number,
  suKodu: number,
  yukseklik: (k: number) => number,
  enAzHucre = 12,
  genisle = 2,
) {
  const n = satir * sutun
  const seviye = new Float32Array(n).fill(SU_YOK)
  let sinir: number[] = []
  for (const b of suBilesenleri(ortu, satir, sutun, suKodu, enAzHucre)) {
    const h = b.map(yukseklik).sort((p, q) => p - q)
    const s = h[Math.floor(h.length / 2)]
    for (const k of b) seviye[k] = s
    sinir.push(...b)
  }
  for (let adim = 0; adim < genisle; adim++) {
    const yeni: number[] = []
    for (const k of sinir) {
      const i = Math.floor(k / sutun)
      const j = k - i * sutun
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const ii = i + di
          const jj = j + dj
          if (ii < 0 || jj < 0 || ii >= satir || jj >= sutun) continue
          const kk = ii * sutun + jj
          if (seviye[kk] === SU_YOK) {
            seviye[kk] = seviye[k]
            yeni.push(kk)
          }
        }
      }
    }
    sinir = yeni
  }
  return seviye
}

const SU_KODU = ORTU_SIRASI.indexOf('su')

/** Arazi ve çevre örgüsünün ortak malzemesi (yangın ve su gölgelendiricisiyle). */
const IC_GOLGELENDIRICI = araziGolgelendirici(false)
const CEVRE_GOLGELENDIRICI = araziGolgelendirici(true)

export function AraziMalzemesi({ geri = false }: { geri?: boolean }) {
  return (
    <meshStandardMaterial
      roughness={1}
      metalness={0}
      polygonOffset={geri}
      polygonOffsetFactor={geri ? 2 : 0}
      polygonOffsetUnits={geri ? 4 : 0}
      onBeforeCompile={geri ? CEVRE_GOLGELENDIRICI : IC_GOLGELENDIRICI}
      // Ayrı anahtar şart: çevre ile gerçek arazi aynı programı paylaşınca gerçek arazinin katman
      // ve zaman uniform'ları ekrana yansımıyordu (anahtarlar haritayı değiştirmiyordu).
      customProgramCacheKey={() => (geri ? 'arazi-yangin-cevre' : 'arazi-yangin')}
    />
  )
}

/** Ham yükseklik dosyasından (float16, metre) doku. */
function yukseklikDokusu(dizi: Uint16Array, sutun: number, satir: number) {
  const doku = new DataTexture(dizi, sutun, satir, RedFormat, HalfFloatType)
  doku.magFilter = LinearFilter
  doku.minFilter = LinearMipmapLinearFilter
  doku.generateMipmaps = true
  doku.needsUpdate = true
  return doku
}

/**
 * Su maskesinden doğrusal süzgeçli doku (kıyı çizgisi parça başına buradan okunur). Mipmap'leri
 * kıyıdan uzaklığın yaklaşığı: kaba düzeyde ortalama 1'e yakınsa açık deniz (suyun derinlik rengi).
 */
function suDokusu(maske: Float32Array, sutun: number, satir: number) {
  const bayt = new Uint8Array(maske.length)
  for (let k = 0; k < maske.length; k++) bayt[k] = Math.round(maske[k] * 255)
  const doku = new DataTexture(bayt, sutun, satir, RedFormat, UnsignedByteType)
  doku.magFilter = LinearFilter
  doku.minFilter = LinearMipmapLinearFilter
  doku.generateMipmaps = true
  doku.needsUpdate = true
  return doku
}

/** Su maskesini ve su seviyesini ortak uniform'lara yükler; yangın değişince bırakır. */
function useSuMaskesi(veri: OlayVerisi, maske: Float32Array) {
  useEffect(() => {
    const doku = suDokusu(maske, veri.sutun, veri.satir)
    const seviye = suSeviyesi(veri.r.ortu, veri.satir, veri.sutun, SU_KODU, (k) => {
      const i = Math.floor(k / veri.sutun)
      const j = k - i * veri.sutun
      return veri.yukseklikM((j + 0.5) * veri.hucreKm - veri.genislikKm / 2, (i + 0.5) * veri.hucreKm - veri.yukseklikKm / 2)
    })
    const seviyeDokusu = new DataTexture(seviye, veri.sutun, veri.satir, RedFormat, FloatType)
    seviyeDokusu.magFilter = seviyeDokusu.minFilter = NearestFilter
    seviyeDokusu.needsUpdate = true
    U.uSuDoku.value = doku
    U.uSuSeviye.value = seviyeDokusu
    U.uSuVar.value = 1
    return () => {
      U.uSuVar.value = 0
      U.uSuDoku.value = null
      U.uSuSeviye.value = null
      doku.dispose()
      seviyeDokusu.dispose()
    }
  }, [veri, maske])
}

/**
 * Kaba ızgara hücrelerini tek tamsayı dokusuna (RGBA16UI) koyar: model varışı, FIRMS varışı (dakika,
 * YOK = yanmadı), örtü | gerçek yanık << 8, olasılık | şiddet << 8. Gölgelendirici parça başına okur.
 */
export function hucreVerisi(veri: OlayVerisi) {
  const { r } = veri
  const n = veri.satir * veri.sutun
  const d = new Uint16Array(n * 4)
  for (let k = 0; k < n; k++) {
    d[k * 4] = r.modelToa[k]
    d[k * 4 + 1] = r.firmsToa[k]
    d[k * 4 + 2] = r.ortu[k] | (r.gercek[k] << 8)
    d[k * 4 + 3] = r.olasilik[k] | (r.siddet[k] << 8)
  }
  return d
}

function useHucreDokusu(veri: OlayVerisi) {
  useEffect(() => {
    const doku = new DataTexture(hucreVerisi(veri), veri.sutun, veri.satir, RGBAIntegerFormat, UnsignedShortType)
    doku.internalFormat = 'RGBA16UI'
    doku.magFilter = doku.minFilter = NearestFilter
    doku.generateMipmaps = false
    doku.needsUpdate = true
    U.uHucre.value = doku
    U.uHucreBoyut.value.set(veri.sutun, veri.satir)
    return () => {
      U.uHucre.value = null
      doku.dispose()
    }
  }, [veri])
}

/** Zeminin 30 m yükseklik dokusunu ortak uniform'a yükler (ışık ve eğim); yangın değişince bırakır. */
function useZeminYuksekligi(veri: OlayVerisi) {
  useEffect(() => {
    U.uSahneBoyu.value.set(veri.genislikKm, veri.yukseklikKm)
    const ince = veri.inceYukseklik
    if (!ince) return
    const doku = yukseklikDokusu(ince.ham, ince.sutun, ince.satir)
    U.uZeminH.value = doku
    U.uZeminAdim.value.set(1 / ince.sutun, 1 / ince.satir)
    U.uZeminVar.value = 1
    return () => {
      U.uZeminVar.value = 0
      U.uZeminH.value = null
      doku.dispose()
    }
  }, [veri])
}

/** Satır sırasıyla dizili köşe ızgarasının üçgen indisleri. */
function izgaraIndisi(satir: number, sutun: number) {
  const indis = new Uint32Array((satir - 1) * (sutun - 1) * 6)
  let p = 0
  for (let i = 0; i < satir - 1; i++) {
    for (let j = 0; j < sutun - 1; j++) {
      const a = i * sutun + j
      const b = a + 1
      const d = a + sutun
      const e = d + 1
      indis.set([a, d, b, b, d, e], p)
      p += 6
    }
  }
  return indis
}

/**
 * Görünen arazi örgüsü: yalnız konum ve normal. İnce (30 m) yükseklik varsa köşeler kaba hücrenin
 * yarısı aralıkla (Manavgat'ta 75 m) dizilir ve yükseklik ondan okunur; yoksa köşeler kaba hücre
 * merkezleridir. Renk ve hücre değerleri gölgelendiricide hücre dokusundan okunur.
 */
function araziGeometrisi(veri: OlayVerisi, suMaske: Float32Array) {
  const bol = veri.inceYukseklik ? 2 : 1
  const adim = veri.hucreKm / bol
  const satir = veri.satir * bol
  const sutun = veri.sutun * bol
  const konum = new Float32Array(satir * sutun * 3)
  for (let i = 0; i < satir; i++) {
    for (let j = 0; j < sutun; j++) {
      const x = (j + 0.5) * adim - veri.genislikKm / 2
      const z = (i + 0.5) * adim - veri.yukseklikKm / 2
      const { k00, k01, k10, k11, a, b } = veri.komsular(x, z)
      const suOran =
        suMaske[k00] * (1 - a) * (1 - b) + suMaske[k01] * (1 - a) * b + suMaske[k10] * a * (1 - b) + suMaske[k11] * a * b
      const h = sahneY(veri.yukseklikM(x, z))
      // Su yüzeyi deniz düzeyinin altına inmez
      konum.set([x, suOran > 0.5 ? Math.max(h, 0) : h, z], (i * sutun + j) * 3)
    }
  }
  const geo = new BufferGeometry()
  geo.setIndex(new BufferAttribute(izgaraIndisi(satir, sutun), 1))
  geo.setAttribute('position', new BufferAttribute(konum, 3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  // Örgü bir daha değişmez: ekran kartına yüklenince JS kopyası bırakılır (~22 MB)
  for (const a of [geo.index!, geo.attributes.position, geo.attributes.normal]) {
    if (a instanceof BufferAttribute) a.onUpload(diziyiBirak)
  }
  return geo
}

/** Yüklendikten sonra CPU kopyasını bırakan `onUpload` geri çağrısı (three.js örneklerindeki yöntem). */
export function diziyiBirak(this: { array: unknown }) {
  this.array = null
}

/** Işın tarama örgüsünün en uzun kenarındaki azami hücre sayısı. */
export const ISIN_EN_FAZLA = 80

/** İmleç için seyreltilmiş örgü: en uzun kenar en çok `ISIN_EN_FAZLA` hücre, dış sınırlar birebir korunur. */
export function isinGeometrisi(veri: OlayVerisi) {
  const enUzun = Math.max(veri.satir, veri.sutun)
  const olcek = enUzun > ISIN_EN_FAZLA ? ISIN_EN_FAZLA / enUzun : 1
  const satir = Math.max(2, Math.round(veri.satir * olcek))
  const sutun = Math.max(2, Math.round(veri.sutun * olcek))
  const konum = new Float32Array(satir * sutun * 3)
  for (let i = 0; i < satir; i++) {
    const z = (i / (satir - 1) - 0.5) * veri.yukseklikKm
    for (let j = 0; j < sutun; j++) {
      const x = (j / (sutun - 1) - 0.5) * veri.genislikKm
      konum.set([x, veri.araziY(x, z), z], (i * sutun + j) * 3)
    }
  }
  const geo = new BufferGeometry()
  geo.setIndex(new BufferAttribute(izgaraIndisi(satir, sutun), 1))
  geo.setAttribute('position', new BufferAttribute(konum, 3))
  geo.computeBoundingSphere()
  return geo
}

/** Gerçek DEM'den arazi örgüsü; köşe başına model varışı, gerçek yanık, olasılık, FIRMS taşır. */
export function Arazi({ veri }: { veri: OlayVerisi }) {
  const imlecAyarla = useOlay((d) => d.imlecAyarla)
  useZeminYuksekligi(veri)
  const suMaske = useMemo(() => suMaskesi(veri.r.ortu, veri.satir, veri.sutun, SU_KODU), [veri])
  useSuMaskesi(veri, suMaske)
  useHucreDokusu(veri)
  const geometri = useMemo(() => araziGeometrisi(veri, suMaske), [veri, suMaske])
  const isin = useMemo(() => isinGeometrisi(veri), [veri])
  useEffect(
    () => () => {
      geometri.dispose()
      isin.dispose()
    },
    [geometri, isin],
  )

  const surukleniyorRef = useRef(false)
  useEffect(() => {
    const baslat = () => {
      surukleniyorRef.current = true
    }
    const bitir = (e: PointerEvent) => {
      surukleniyorRef.current = e.buttons !== 0
    }
    const iptal = () => {
      surukleniyorRef.current = false
    }
    window.addEventListener('pointerdown', baslat, true)
    window.addEventListener('pointerup', bitir, true)
    window.addEventListener('pointercancel', iptal, true)
    window.addEventListener('blur', iptal)
    return () => {
      window.removeEventListener('pointerdown', baslat, true)
      window.removeEventListener('pointerup', bitir, true)
      window.removeEventListener('pointercancel', iptal, true)
      window.removeEventListener('blur', iptal)
    }
  }, [])

  const isinTara = useCallback(function (this: Mesh, raycaster: Raycaster, intersects: Intersection[]) {
    if (surukleniyorRef.current) return
    Mesh.prototype.raycast.call(this, raycaster, intersects)
  }, [])

  const imlec = (e: ThreeEvent<PointerEvent>) => {
    if (e.buttons !== 0) return
    imlecAyarla({ x: e.point.x, z: e.point.z })
  }

  return (
    <>
      <mesh geometry={geometri} receiveShadow raycast={() => null}>
        <AraziMalzemesi />
      </mesh>
      <mesh geometry={isin} raycast={isinTara} onPointerMove={imlec} onPointerOut={() => imlecAyarla(null)}>
        <meshBasicMaterial visible={false} />
      </mesh>
    </>
  )
}
