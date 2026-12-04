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
  RedFormat,
  UnsignedByteType,
} from 'three'
import { useOlay } from '../durum/olay'
import { YOK } from '../olay/api'
import { ORTU_RENKLERI } from './tematikRenkler'
import { ORMAN_YOGUNLUGU, ORTU_SIRASI, sahneY, type OlayVerisi, type OrtuSinifi } from '../olay/veri'
import { araziGolgelendirici, YANMADI_SAAT, yanginUniformlari as U } from './yanginMalzemesi'

/**
 * Örtü sınıfına göre zemin rengi. Ormanı ve makiyi yeşil boya değil üstündeki ağaçlar gösterir;
 * zemin örtüye göre değişen toprak tonudur: orman altı koyu zeytin kahve (tac gölgesi ve iğne
 * döküntüsü; ağaçların arası boşluk gibi değil kesintisiz örtü gibi okunsun), maki kızıl kahve
 * (kireçtaşı üstünde terra rossa), ot kuru altın sarısı, tarla açık kahve. Güneşe bakan yamacın
 * sıcak, gölgedekinin serin tonu gölgelendiricide eklenir.
 */
export const ORTU_RENGI: Record<OrtuSinifi, Color> = {
  diger: new Color('#a48f6c'),
  orman: new Color('#5a5236'),
  maki: new Color('#86673f'),
  ot: new Color('#b8985a'),
  tarim: new Color('#b08a57'),
  su: new Color('#2c4a4c'),
  yerlesim: new Color('#a29a8e'),
}
const kaya = new Color('#a39682')
const yuksek = new Color('#b39a72')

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
export function AraziMalzemesi({ geri = false }: { geri?: boolean }) {
  return (
    <meshStandardMaterial
      vertexColors
      roughness={1}
      metalness={0}
      polygonOffset={geri}
      polygonOffsetFactor={geri ? 2 : 0}
      polygonOffsetUnits={geri ? 4 : 0}
      onBeforeCompile={araziGolgelendirici}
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
 * Görünen arazi örgüsü. İnce (30 m) yükseklik varsa köşeler kaba hücrenin yarısı aralıkla (Manavgat'ta
 * 75 m) dizilir ve yükseklik ondan okunur; yoksa köşeler kaba hücre merkezleridir. Model ve gözlem
 * değerleri kaba ızgaradan bilineer okunur. Yanmayan komşusu olan köşede varış zamanı
 * karıştırılmaz (en yakın hücre), yoksa cephe yanmayan hücreye doğru yayılırdı.
 */
function araziGeometrisi(veri: OlayVerisi, suMaske: Float32Array) {
  const bol = veri.inceYukseklik ? 2 : 1
  const adim = veri.hucreKm / bol
  const satir = veri.satir * bol
  const sutun = veri.sutun * bol
  const n = satir * sutun
  const { r } = veri
  const konum = new Float32Array(n * 3)
  const renk = new Float32Array(n * 3)
  const toa = new Float32Array(n)
  const yandi = new Float32Array(n)
  const gercek = new Float32Array(n)
  const olasilik = new Float32Array(n)
  const firms = new Float32Array(n)
  const firmsVar = new Float32Array(n)
  const siddet = new Float32Array(n)
  const ortuRengi = new Float32Array(n * 3)
  const orman = new Float32Array(n)
  const su = new Float32Array(n)
  const c = new Color()
  const tema = new Color()
  const gecici = new Color()
  const yM = (x: number, z: number) => veri.yukseklikM(x, z)
  const agirlik = [0, 0, 0, 0]
  const komsu = [0, 0, 0, 0]
  const zaman = (dizi: Uint16Array, en: number) => {
    let toplam = 0
    for (let q = 0; q < 4; q++) {
      if (dizi[komsu[q]] === YOK) return dizi[en] === YOK ? -1 : dizi[en] / 60
      toplam += (dizi[komsu[q]] / 60) * agirlik[q]
    }
    return toplam
  }
  for (let i = 0; i < satir; i++) {
    for (let j = 0; j < sutun; j++) {
      const k = i * sutun + j
      const x = (j + 0.5) * adim - veri.genislikKm / 2
      const z = (i + 0.5) * adim - veri.yukseklikKm / 2
      const { k00, k01, k10, k11, a, b } = veri.komsular(x, z)
      komsu[0] = k00
      komsu[1] = k01
      komsu[2] = k10
      komsu[3] = k11
      agirlik[0] = (1 - a) * (1 - b)
      agirlik[1] = (1 - a) * b
      agirlik[2] = a * (1 - b)
      agirlik[3] = a * b
      const en = komsu[agirlik.indexOf(Math.max(...agirlik))]
      c.setRGB(0, 0, 0)
      tema.setRGB(0, 0, 0)
      let suOran = 0
      let ormanOran = 0
      let g = 0
      let o = 0
      let sd = 0
      for (let q = 0; q < 4; q++) {
        const kq = komsu[q]
        const w = agirlik[q]
        const ortu = ORTU_SIRASI[r.ortu[kq]] ?? 'diger'
        // Maskeden silinen küçük su lekesi zemine karışır (dere kenarı çalılık rengi)
        const renkOrtu = ortu === 'su' && suMaske[kq] < 0.5 ? 'maki' : ortu
        c.add(gecici.copy(ORTU_RENGI[renkOrtu]).multiplyScalar(w))
        const t = ORTU_RENKLERI[ortu]
        if (t) tema.add(gecici.set(t).multiplyScalar(w))
        suOran += suMaske[kq] * w
        ormanOran += ORMAN_YOGUNLUGU[ortu] * w
        g += r.gercek[kq] * w
        o += r.olasilik[kq] * w
        sd += r.siddet[kq] * w
      }
      const h = veri.yukseklikM(x, z)
      const suMu = suOran > 0.5
      konum.set([x, suMu ? Math.max(sahneY(h), 0) : sahneY(h), z], k * 3)
      const { egim } = veri.egimVeBaki(x, z)
      zeminRengi(c, c, h, egim, cukurluk(yM, x, z), suMu).toArray(renk, k * 3)
      tema.toArray(ortuRengi, k * 3)
      su[k] = suOran
      orman[k] = ormanOran
      gercek[k] = g / 255
      olasilik[k] = o / 255
      siddet[k] = sd / 255
      const model = zaman(r.modelToa, en)
      toa[k] = model < 0 ? YANMADI_SAAT : model
      yandi[k] = model < 0 ? 0 : 1
      const f = zaman(r.firmsToa, en)
      firms[k] = f < 0 ? YANMADI_SAAT : f
      firmsVar[k] = f < 0 ? 0 : 1
    }
  }
  const geo = new BufferGeometry()
  geo.setIndex(new BufferAttribute(izgaraIndisi(satir, sutun), 1))
  geo.setAttribute('position', new BufferAttribute(konum, 3))
  geo.setAttribute('color', new BufferAttribute(renk, 3))
  geo.setAttribute('aToa', new BufferAttribute(toa, 1))
  geo.setAttribute('aYandi', new BufferAttribute(yandi, 1))
  geo.setAttribute('aGercek', new BufferAttribute(gercek, 1))
  geo.setAttribute('aOlasilik', new BufferAttribute(olasilik, 1))
  geo.setAttribute('aFirms', new BufferAttribute(firms, 1))
  geo.setAttribute('aFirmsVar', new BufferAttribute(firmsVar, 1))
  geo.setAttribute('aSiddet', new BufferAttribute(siddet, 1))
  geo.setAttribute('aOrtuRengi', new BufferAttribute(ortuRengi, 3))
  geo.setAttribute('aOrman', new BufferAttribute(orman, 1))
  geo.setAttribute('aSu', new BufferAttribute(su, 1))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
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
