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
} from 'three'
import { useOlay } from '../durum/olay'
import * as api from '../olay/api'
import { YOK } from '../olay/api'
import { ORTU_RENKLERI } from './tematikRenkler'
import { ORMAN_YOGUNLUGU, ORTU_SIRASI, sahneY, type OlayVerisi, type OrtuSinifi } from '../olay/veri'
import { araziGolgelendirici, YANMADI_SAAT, yanginUniformlari as U } from './yanginMalzemesi'

/**
 * Örtü sınıfına göre zemin rengi. Ormanı ve makiyi yeşil boya değil üstündeki ağaçlar gösterir;
 * zemin örtüye göre değişen toprak tonudur: orman altı koyu kahve (iğne yaprak döküntüsü), maki
 * kızıl kahve (kireçtaşı üstünde terra rossa), ot soluk gri bej, tarla açık kahve.
 */
export const ORTU_RENGI: Record<OrtuSinifi, Color> = {
  diger: new Color('#a89c8a'),
  orman: new Color('#7b6a56'),
  maki: new Color('#9a7b62'),
  ot: new Color('#b2a487'),
  tarim: new Color('#a99272'),
  su: new Color('#3f6f80'),
  yerlesim: new Color('#a9a198'),
}
const kaya = new Color('#a39a8c')
const yuksek = new Color('#b19a7e')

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

/** Zeminin 30 m yükseklik dokusunu ortak uniform'a yükler (yalnız ışık ve eğim); yangın değişince bırakır. */
function useZeminYuksekligi(veri: OlayVerisi) {
  useEffect(() => {
    let iptal = false
    let doku: DataTexture | null = null
    const { ad, sahne } = veri.bilgi
    U.uSahneBoyu.value.set(veri.genislikKm, veri.yukseklikKm)
    if (sahne) {
      const { satir, sutun } = sahne.zemin
      api
        .sahneDosyasi(ad, 'zemin_yukseklik')
        .then((yukseklik) => {
          if (iptal) return
          doku = yukseklikDokusu(new Uint16Array(yukseklik), sutun, satir)
          U.uZeminH.value = doku
          U.uZeminAdim.value.set(1 / sutun, 1 / satir)
          U.uZeminVar.value = 1
        })
        .catch(() => {})
    }
    return () => {
      iptal = true
      U.uZeminVar.value = 0
      U.uZeminH.value = null
      doku?.dispose()
    }
  }, [veri])
}

/** Gerçek DEM'den arazi örgüsü; köşe başına model varışı, gerçek yanık, olasılık, FIRMS taşır. */
export function Arazi({ veri }: { veri: OlayVerisi }) {
  const imlecAyarla = useOlay((d) => d.imlecAyarla)
  useZeminYuksekligi(veri)
  const geometri = useMemo(() => {
    const { satir, sutun, r } = veri
    const n = satir * sutun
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
    const yM = (x: number, z: number) => veri.yukseklikM(x, z)
    for (let i = 0; i < satir; i++) {
      for (let j = 0; j < sutun; j++) {
        const k = i * sutun + j
        const { x, z } = veri.hucreKonumu(i, j)
        const h = r.yukseklik[k]
        const ortu = ORTU_SIRASI[r.ortu[k]] ?? 'diger'
        konum.set([x, ortu === 'su' ? Math.max(sahneY(h), 0) : sahneY(h), z], k * 3)
        const { egim } = veri.egimVeBaki(x, z)
        zeminRengi(c, ORTU_RENGI[ortu], h, egim, cukurluk(yM, x, z), ortu === 'su').toArray(renk, k * 3)
        su[k] = ortu === 'su' ? 1 : 0
        const model = r.modelToa[k]
        toa[k] = model === YOK ? YANMADI_SAAT : model / 60
        yandi[k] = model === YOK ? 0 : 1
        gercek[k] = r.gercek[k] / 255
        olasilik[k] = r.olasilik[k] / 255
        firms[k] = r.firmsToa[k] === YOK ? YANMADI_SAAT : r.firmsToa[k] / 60
        firmsVar[k] = r.firmsToa[k] === YOK ? 0 : 1
        siddet[k] = r.siddet[k] / 255
        const tema = ORTU_RENKLERI[ortu]
        if (tema) c.set(tema).toArray(ortuRengi, k * 3)
        orman[k] = ORMAN_YOGUNLUGU[ortu]
      }
    }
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
    const g = new BufferGeometry()
    g.setIndex(new BufferAttribute(indis, 1))
    g.setAttribute('position', new BufferAttribute(konum, 3))
    g.setAttribute('color', new BufferAttribute(renk, 3))
    g.setAttribute('aToa', new BufferAttribute(toa, 1))
    g.setAttribute('aYandi', new BufferAttribute(yandi, 1))
    g.setAttribute('aGercek', new BufferAttribute(gercek, 1))
    g.setAttribute('aOlasilik', new BufferAttribute(olasilik, 1))
    g.setAttribute('aFirms', new BufferAttribute(firms, 1))
    g.setAttribute('aFirmsVar', new BufferAttribute(firmsVar, 1))
    g.setAttribute('aSiddet', new BufferAttribute(siddet, 1))
    g.setAttribute('aOrtuRengi', new BufferAttribute(ortuRengi, 3))
    g.setAttribute('aOrman', new BufferAttribute(orman, 1))
    g.setAttribute('aSu', new BufferAttribute(su, 1))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }, [veri])

  const imlec = (e: ThreeEvent<PointerEvent>) => imlecAyarla({ x: e.point.x, z: e.point.z })

  return (
    <mesh geometry={geometri} receiveShadow onPointerMove={imlec} onPointerOut={() => imlecAyarla(null)}>
      <AraziMalzemesi />
    </mesh>
  )
}
