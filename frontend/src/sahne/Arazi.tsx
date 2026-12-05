import { type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RedFormat,
  RGBAIntegerFormat,
  UnsignedByteType,
  UnsignedShortType,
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
const kaya = new Color('#a39682')
const yuksek = new Color('#b39a72')

// Gölgelendiricinin sınıf renkleri. Su hücresinin zemini maki: su yüzeyi ayrıca boyanır, kıyıdaki
// silinmiş küçük su lekeleri dere kenarı çalılığı gibi kalır.
ORTU_SIRASI.forEach((o, k) => U.uOrtuZemin.value[k].copy(ORTU_RENGI[o === 'su' ? 'maki' : o]))

/**
 * Su maskesi (0–1, kaba ızgara): birkaç hücrelik su lekeleri (8 komşulukla `enAzHucre`'den küçük
 * bileşenler) silinir, kalan su 3 × 3 binom süzgeçle yumuşatılır. Gölgelendirici 0,5 eş çizgisini
 * doğrusal süzgeçli dokudan okur: kıyı piksel basamağı değil düzgün eğri olur.
 */
export function suMaskesi(ortu: ArrayLike<number>, satir: number, sutun: number, suKodu: number, enAzHucre = 12) {
  const n = satir * sutun
  const ham = new Uint8Array(n)
  const goruldu = new Uint8Array(n)
  const yigin: number[] = []
  const bilesen: number[] = []
  for (let k0 = 0; k0 < n; k0++) {
    if (ortu[k0] !== suKodu || goruldu[k0]) continue
    goruldu[k0] = 1
    yigin.push(k0)
    bilesen.length = 0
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
    if (bilesen.length >= enAzHucre) for (const k of bilesen) ham[k] = 1
  }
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

const SU_KODU = ORTU_SIRASI.indexOf('su')

/**
 * Köşe rengi: örtü, yükseklik ve eğim; vadiler biraz koyu, sırtlar biraz açık (eğrilikten
 * yaklaşık ortam kapanması). Çevre arazisi de aynı kuralla boyanır, dikiş görünmesin.
 */
export function zeminRengi(hedef: Color, ortu: Color, hM: number, egim: number, cukurlukM: number, su: boolean) {
  hedef.copy(ortu)
  if (su) return hedef
  hedef.lerp(yuksek, Math.min(Math.max((hM - 800) / 1200, 0), 1) * 0.5)
  hedef.lerp(kaya, Math.min(Math.max((egim - 25) / 20, 0), 1) * 0.5)
  return hedef.multiplyScalar(1 - Math.min(Math.max(cukurlukM / 120, -0.18), 0.3))
}

/** Çevresinin ortalamasına göre ne kadar çukurda (m; pozitif: vadi). */
export function cukurluk(yukseklikM: (x: number, z: number) => number, x: number, z: number, r = 0.45) {
  const h = yukseklikM(x, z)
  const ort = (yukseklikM(x + r, z) + yukseklikM(x - r, z) + yukseklikM(x, z + r) + yukseklikM(x, z - r)) / 4
  return ort - h
}

/** Arazi ve çevre örgüsünün ortak malzemesi (yangın ve su gölgelendiricisiyle). */
const IC_GOLGELENDIRICI = araziGolgelendirici(false)
const CEVRE_GOLGELENDIRICI = araziGolgelendirici(true)

export function AraziMalzemesi({ geri = false }: { geri?: boolean }) {
  return (
    <meshStandardMaterial
      vertexColors={geri}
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

/** Su maskesinden doğrusal süzgeçli doku (kıyı çizgisi parça başına buradan okunur). */
function suDokusu(maske: Float32Array, sutun: number, satir: number) {
  const bayt = new Uint8Array(maske.length)
  for (let k = 0; k < maske.length; k++) bayt[k] = Math.round(maske[k] * 255)
  const doku = new DataTexture(bayt, sutun, satir, RedFormat, UnsignedByteType)
  doku.magFilter = LinearFilter
  doku.minFilter = LinearFilter
  doku.needsUpdate = true
  return doku
}

/** Su maskesini ortak uniform'a yükler; yangın değişince bırakır. */
function useSuMaskesi(veri: OlayVerisi, maske: Float32Array) {
  useEffect(() => {
    const doku = suDokusu(maske, veri.sutun, veri.satir)
    U.uSuDoku.value = doku
    U.uSuVar.value = 1
    return () => {
      U.uSuVar.value = 0
      U.uSuDoku.value = null
      doku.dispose()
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
  for (const a of [geo.index!, geo.attributes.position, geo.attributes.normal]) a.onUpload(diziyiBirak)
  return geo
}

/** Yüklendikten sonra CPU kopyasını bırakan `onUpload` geri çağrısı (three.js örneklerindeki yöntem). */
export function diziyiBirak(this: { array: unknown }) {
  this.array = null
}

/** İmleç için kaba örgü (kaba hücre merkezleri): sık örgüde her fare hareketinde ışın atmak pahalı. */
function isinGeometrisi(veri: OlayVerisi) {
  const { satir, sutun } = veri
  const konum = new Float32Array(satir * sutun * 3)
  for (let i = 0; i < satir; i++) {
    for (let j = 0; j < sutun; j++) {
      const { x, z } = veri.hucreKonumu(i, j)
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

  const imlec = (e: ThreeEvent<PointerEvent>) => imlecAyarla({ x: e.point.x, z: e.point.z })

  return (
    <>
      <mesh geometry={geometri} receiveShadow raycast={() => null}>
        <AraziMalzemesi />
      </mesh>
      <mesh geometry={isin} onPointerMove={imlec} onPointerOut={() => imlecAyarla(null)}>
        <meshBasicMaterial visible={false} />
      </mesh>
    </>
  )
}
