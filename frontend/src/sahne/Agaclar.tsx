import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import {
  BufferGeometry,
  Euler,
  Fog,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshDepthMaterial,
  MeshLambertMaterial,
  Quaternion,
  RGBADepthPacking,
  Vector3,
} from 'three'
import { rastgeleUreteci, simplexOlustur, yumusakBasamak } from '../model/gurultu'
import { ORMAN_YOGUNLUGU, sahneY, type OlayVerisi } from '../olay/veri'
import { agacGeometrisi, basitAgacGeometrisi, type AgacTuru } from './agacGeometrisi'
import { araziSikligi, golgePayi, korulukCarpani, tonIndeksi, TONLAR, vadiDegeri } from './agacYerlesimi'
import type { Cevre } from './cevre'
import { agacGolgeDerinligi, agacGolgelendirici, YANMADI_SAAT } from './yanginMalzemesi'

/**
 * Orman ve maki: WorldCover orman hücrelerinde koniler, makilikte yuvarlak çalılar; görünür olsun
 * diye gerçeğinden büyük. Ağaçlar eşit serpilmez, araziyi izler (`agacYerlesimi`): vadilerde ve
 * gölgeli yamaçlarda sık kümeler, sırtta ve dik kayalıkta seyrek. Karenin dışındaki 14 km çevre
 * şeridinde gerçek örtü yoğunluğu kullanılır (oradaki ağaçlar hiç yanmaz), seyrek dikilir ve dışa doğru azalır.
 *
 * Bütün ağaçlar sahne açılırken **bir kez** dikilir ve bir daha yeniden kurulmaz (2026-11-29'daki
 * yöntem): kamera ya da bir ayar değişince ağaçlar yerinden oynamaz, titremez. Ağaçlar karolara
 * bölünür; her karede yalnızca hangi karonun görüneceği seçilir: yakın karolar ayrıntılı, uzaktakiler
 * basit modelle, sisin ötesi hiç çizilmez. İki model aynı örnek tamponlarını paylaşır.
 */

/** Gölge geçişi de yanma ve 2B basıklığını uygulasın (yoksa yanmış ağaçlar tam boy gölge düşürür). */
const AGAC_DERINLIK = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
AGAC_DERINLIK.onBeforeCompile = agacGolgeDerinligi

const TURLER: AgacTuru[] = ['cam', 'maki']

/** Orman yoğunluğu 1'de km² başına ağaç yeri denemesi (örtü ve arazi çarpanıyla elenir). */
const SIKLIK_KM2 = 500
/** Kare içi deneme üst sınırı: büyük bir karede sıklık buna göre düşer (bellek ve açılış süresi). */
const EN_FAZLA_DENEME = 1_400_000
/**
 * Karenin dışında ağaç dikilen şeridin genişliği (km) ve km² başına deneme (2026-11-05 yöntemi:
 * geniş şerit, seyrek ağaç, dışa doğru seyrelir; ötesini zemin boyası taşır).
 */
const DISARI_SERIT_KM = 14
const DISARI_SIKLIK_KM2 = 110
const DISARI_EN_FAZLA_DENEME = 500_000
/** Karo kenarı (km): görünürlük ve ayrıntı düzeyi karo başına seçilir. */
const KARO_KM = 5
/** Karonun kameraya en yakın noktası bundan (km) yakınsa ayrıntılı model. */
const AYRINTI_KM = 2
/** Yerleşim çarpanının hesaplandığı alt hücre (km): arazi türevleri pahalı, hücre başına bir kez. */
const HUCRE_KM = 0.1

interface Yer {
  /** Sıklık çarpanı (ortalama ~1). */
  carpan: number
  /** Ton için karanlık payı 0–1 (vadi ve gölge). */
  karanlik: number
}

/** Karedeki bir noktanın yerleşim çarpanı: arazi (vadi, bakı, eğim) ve küçük koruluklar. */
function iceriYer(g: (x: number, y: number) => number, veri: OlayVerisi, x: number, z: number): Yer {
  const { egim, baki } = veri.egimVeBaki(x, z)
  const vadi = vadiDegeri((a, b) => veri.yukseklikM(a, b), x, z)
  return {
    carpan: korulukCarpani(g, x, z) * araziSikligi(egim, baki, vadi),
    karanlik: Math.min(0.55 * golgePayi(egim, baki) + 0.6 * Math.max(vadi, 0), 1),
  }
}

const _q = new Quaternion()
const _e = new Euler()
const _m = new Matrix4()
const _p = new Vector3()
const _s = new Vector3()
/** Rastgele yönlü, çok hafif eğik ağaç matrisi; `hedef`e `i`. sıradan yazılır. */
function agacMatrisi(r: () => number, x: number, y: number, z: number, s: number, hedef: number[], i: number) {
  _e.set((r() - 0.5) * 0.08, r() * Math.PI * 2, (r() - 0.5) * 0.08, 'YXZ')
  _q.setFromEuler(_e)
  _m.compose(_p.set(x, y - 0.001, z), _q, _s.set(s, s * (0.9 + r() * 0.25), s))
  for (let k = 0; k < 16; k++) hedef[i + k] = _m.elements[k]
}

/** Orman hücresinde koni, makilikte çoğunlukla çalı. */
function turSec(yogunluk: number, r: () => number): AgacTuru {
  if (yogunluk < 0.8) return r() < 0.75 ? 'maki' : 'cam'
  return r() < 0.12 ? 'maki' : 'cam'
}

/** Kaynak geometrinin köşe tamponlarını paylaşan kopya (örnek başı nitelik ayrı eklenebilsin diye). */
function paylasimliGeometri(kaynak: BufferGeometry) {
  const g = new BufferGeometry()
  g.setIndex(kaynak.index)
  for (const [ad, a] of Object.entries(kaynak.attributes)) g.setAttribute(ad, a)
  g.boundingSphere = kaynak.boundingSphere
  g.boundingBox = kaynak.boundingBox
  return g
}

/** Bir karo ve türün ağaçları, düz dizilerde. */
interface Kume {
  tur: AgacTuru
  matris: number[]
  renk: number[]
  toa: number[]
}

/** Bütün ağaçları bir kez diker; karo ve tür başına gruplar. */
function agaclariDik(veri: OlayVerisi, cevre: Cevre): Kume[] {
  const r = rastgeleUreteci(2021)
  const g = simplexOlustur(77)
  const G = veri.genislikKm + 2 * DISARI_SERIT_KM
  const Y = veri.yukseklikKm + 2 * DISARI_SERIT_KM
  const icAlan = veri.genislikKm * veri.yukseklikKm
  const icDeneme = Math.min(Math.round(SIKLIK_KM2 * icAlan), EN_FAZLA_DENEME)
  const disDeneme = Math.min(Math.round(DISARI_SIKLIK_KM2 * (G * Y - icAlan)), DISARI_EN_FAZLA_DENEME)
  // Ağaç boyu sıklıkla birlikte ayarlanır: seyrek dikilen büyük karede ağaçlar biraz iri
  const boy = 2.2 * Math.min(Math.sqrt(SIKLIK_KM2 / (icDeneme / icAlan)), 1.4)

  // Alt hücre önbelleği (yerleşim çarpanı, karanlık; çevre şeridinde örtü ve yükseklik)
  const sutun = Math.ceil(G / HUCRE_KM)
  const satir = Math.ceil(Y / HUCRE_KM)
  const carpan = new Float32Array(sutun * satir).fill(NaN)
  const karanlik = new Float32Array(sutun * satir)
  const disOrman = new Float32Array(sutun * satir)
  const disHM = new Float32Array(sutun * satir)

  const kumeler = new Map<string, Kume>()
  const renk = TONLAR[0].clone()
  for (let n = 0; n < icDeneme + disDeneme; n++) {
    // Önce kare içi, sonra çevre şeridi (şerit denemesi karenin içine düşerse atlanır)
    const ic = n < icDeneme
    const x = (r() - 0.5) * (ic ? veri.genislikKm : G)
    const z = (r() - 0.5) * (ic ? veri.yukseklikKm : Y)
    if (!ic && veri.icinde(x, z)) continue
    const hj = Math.min(Math.floor((x + G / 2) / HUCRE_KM), sutun - 1)
    const hi = Math.min(Math.floor((z + Y / 2) / HUCRE_KM), satir - 1)
    const h = hi * sutun + hj
    const mx = (hj + 0.5) * HUCRE_KM - G / 2
    const mz = (hi + 0.5) * HUCRE_KM - Y / 2
    let yogunluk: number
    let hM: number
    let toa = YANMADI_SAAT
    if (veri.icinde(x, z)) {
      yogunluk = ORMAN_YOGUNLUGU[veri.ortu(x, z)]
      if (yogunluk <= 0) continue
      if (Number.isNaN(carpan[h])) {
        const yer = iceriYer(g, veri, mx, mz)
        carpan[h] = yer.carpan
        karanlik[h] = yer.karanlik
      }
      if (r() > yogunluk * yogunluk * carpan[h]) continue
      hM = veri.yukseklikM(x, z)
      const v = veri.toaSaat(x, z)
      if (Number.isFinite(v)) toa = v
    } else {
      if (Number.isNaN(carpan[h])) {
        const p = cevre.nokta(mx, mz)
        // Su hücresi: ağaç yok. Dışa doğru seyrelir, şeridin dış kenarında biter
        const kenar = (1 - (p.d / DISARI_SERIT_KM) * 0.6) * (1 - yumusakBasamak(DISARI_SERIT_KM * 0.85, DISARI_SERIT_KM, p.d))
        carpan[h] = p.su > 0.3 ? 0 : korulukCarpani(g, mx, mz) * kenar
        karanlik[h] = 0.4
        disOrman[h] = p.orman > 0.75 ? 1 : p.orman
        disHM[h] = p.hM
      }
      yogunluk = disOrman[h]
      if (carpan[h] <= 0 || r() > yogunluk * yogunluk * carpan[h]) continue
      hM = disHM[h]
    }
    const tur = turSec(yogunluk, r)
    const anahtar = `${tur}:${Math.floor(x / KARO_KM)}:${Math.floor(z / KARO_KM)}`
    let k = kumeler.get(anahtar)
    if (!k) kumeler.set(anahtar, (k = { tur, matris: [], renk: [], toa: [] }))
    const s = boy * (0.82 + r() * 0.42)
    agacMatrisi(r, x, sahneY(hM), z, s, k.matris, k.matris.length)
    renk.copy(TONLAR[tonIndeksi(karanlik[h], r())]).toArray(k.renk, k.renk.length)
    k.toa.push(toa)
  }
  return [...kumeler.values()]
}

/** Bir karo: iki model (ayrıntılı, basit) aynı örnek tamponlarını paylaşır. */
interface Karo {
  ayrintili: InstancedMesh
  basit: InstancedMesh
}

export function Agaclar({ veri, cevre, gorunur }: { veri: OlayVerisi; cevre: Cevre; gorunur: boolean }) {
  const malzeme = useMemo(() => {
    const m = new MeshLambertMaterial({ vertexColors: true })
    m.onBeforeCompile = agacGolgelendirici
    m.customProgramCacheKey = () => 'agac-yangin'
    return m
  }, [])
  const kaynaklar = useMemo(
    () =>
      Object.fromEntries(TURLER.map((t) => [t, { ayrinti: agacGeometrisi(t), basit: basitAgacGeometrisi(t) }])) as Record<
        AgacTuru,
        { ayrinti: BufferGeometry; basit: BufferGeometry }
      >,
    [],
  )

  const { grup, karolar } = useMemo(() => {
    const grup = new Group()
    const karolar: Karo[] = []
    for (const k of agaclariDik(veri, cevre)) {
      const n = k.toa.length
      const matris = new InstancedBufferAttribute(new Float32Array(k.matris), 16)
      const renk = new InstancedBufferAttribute(new Float32Array(k.renk), 3)
      const toa = new InstancedBufferAttribute(new Float32Array(k.toa), 1)
      const yap = (kaynak: BufferGeometry, golge: boolean) => {
        const geo = paylasimliGeometri(kaynak)
        geo.setAttribute('aToa', toa)
        const mesh = new InstancedMesh(geo, malzeme, n)
        mesh.instanceMatrix = matris
        mesh.instanceColor = renk
        mesh.count = n
        mesh.castShadow = golge
        mesh.customDepthMaterial = AGAC_DERINLIK
        mesh.raycast = () => {}
        mesh.matrixAutoUpdate = false
        return mesh
      }
      const ayrintili = yap(kaynaklar[k.tur].ayrinti, true)
      const basit = yap(kaynaklar[k.tur].basit, false)
      ayrintili.computeBoundingSphere()
      basit.boundingSphere = ayrintili.boundingSphere
      ayrintili.visible = basit.visible = false
      grup.add(ayrintili, basit)
      karolar.push({ ayrintili, basit })
    }
    return { grup, karolar }
  }, [veri, cevre, kaynaklar, malzeme])

  useEffect(
    () => () => {
      for (const { ayrintili, basit } of karolar) {
        ayrintili.geometry.dispose()
        basit.geometry.dispose()
      }
    },
    [karolar],
  )
  useEffect(() => () => malzeme.dispose(), [malzeme])

  // Her karede yalnız görünürlük: yakında ayrıntılı, uzakta basit model, sisin ötesi gizli.
  useFrame(({ camera, scene }) => {
    const sinir = scene.fog instanceof Fog ? scene.fog.far : Infinity
    for (const { ayrintili, basit } of karolar) {
      const k = ayrintili.boundingSphere
      if (!k) continue
      const d = camera.position.distanceTo(k.center) - k.radius
      ayrintili.visible = d < AYRINTI_KM
      basit.visible = d >= AYRINTI_KM && d < sinir
    }
  })

  return <primitive object={grup} visible={gorunur} />
}
