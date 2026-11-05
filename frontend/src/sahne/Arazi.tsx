import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, Color, ImageBitmapLoader, SRGBColorSpace, Texture, type CompressedTexture } from 'three'
import { useOlay } from '../durum/olay'
import { YOK } from '../olay/api'
import { bc1Destegi, bc1Dokusu } from './doku'
import { ORTU_RENKLERI } from './tematikRenkler'
import { ORMAN_YOGUNLUGU, ORTU_SIRASI, sahneY, type OlayVerisi, type OrtuSinifi } from '../olay/veri'
import { araziGolgelendirici, YANMADI_SAAT, yanginUniformlari as U } from './yanginMalzemesi'

/** Örtü sınıfına göre zemin rengi (yangın katmanlarının önüne geçmeyecek kadar soluk). */
export const ORTU_RENGI: Record<OrtuSinifi, Color> = {
  diger: new Color('#b3a48a'),
  orman: new Color('#5d6a38'),
  maki: new Color('#858552'),
  ot: new Color('#c2b07c'),
  tarim: new Color('#c9b07e'),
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

/** Görüntüyü yükler: BC1 varsa doğrudan ekran kartına, yoksa JPEG ayrı iş parçacığında çözülür. */
async function uyduDokusu(ad: string, dosya: string, bc1: boolean, anizotropi: number) {
  const yol = `/api/yanginlar/${ad}/sahne/${dosya}`
  let doku: Texture
  if (bc1) {
    const yanit = await fetch(`${yol}.dds`)
    if (!yanit.ok) throw new Error(dosya)
    doku = bc1Dokusu(await yanit.arrayBuffer())
    // Ekran kartına geçince tarayıcıdaki kopya bırakılır.
    doku.onUpdate = () => {
      ;(doku as CompressedTexture).mipmaps = []
    }
  } else {
    const bitmap: ImageBitmap = await new ImageBitmapLoader().loadAsync(`${yol}.jpg`)
    doku = new Texture(bitmap)
    doku.flipY = false
    doku.onUpdate = () => bitmap.close()
  }
  doku.colorSpace = SRGBColorSpace
  doku.anisotropy = anizotropi
  doku.needsUpdate = true
  return doku
}

/**
 * Yangının iki uydu görüntüsünü (kare, çevre) ortak uniform'lara yükler; yangın değişince dokular
 * serbest kalır. Görüntü yoksa (paket eski) zemin sınıf renkleriyle kalır.
 */
function useUyduGoruntusu(veri: OlayVerisi) {
  const gl = useThree((d) => d.gl)
  useEffect(() => {
    let iptal = false
    const dokular: Texture[] = []
    const { ad, cevre } = veri.bilgi
    const bc1 = bc1Destegi(gl)
    const anizotropi = Math.min(gl.capabilities.getMaxAnisotropy(), 8)
    const yukle = (dosya: string, uygula: (d: Texture) => void) =>
      uyduDokusu(ad, dosya, bc1, anizotropi)
        .then((d) => {
          if (iptal) return d.dispose()
          dokular.push(d)
          uygula(d)
        })
        .catch(() => {})
    U.uSahneBoyu.value.set(veri.genislikKm, veri.yukseklikKm)
    yukle('uydu', (d) => {
      U.uUydu.value = d
      U.uUyduVar.value = 1
    })
    if (cevre) {
      U.uCevreBoyu.value.set(cevre.goruntu_genislik_km, cevre.goruntu_yukseklik_km)
      yukle('uydu_cevre', (d) => {
        U.uCevreUydu.value = d
        U.uCevreVar.value = 1
      })
    }
    return () => {
      iptal = true
      U.uUyduVar.value = 0
      U.uCevreVar.value = 0
      U.uUydu.value = null
      U.uCevreUydu.value = null
      dokular.forEach((d) => d.dispose())
    }
  }, [veri, gl])
}

/** Gerçek DEM'den arazi örgüsü; köşe başına model varışı, gerçek yanık, olasılık, FIRMS taşır. */
export function Arazi({ veri }: { veri: OlayVerisi }) {
  const imlecAyarla = useOlay((d) => d.imlecAyarla)
  useUyduGoruntusu(veri)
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
