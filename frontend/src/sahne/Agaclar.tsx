import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  BufferGeometry,
  DynamicDrawUsage,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshDepthMaterial,
  Quaternion,
  RGBADepthPacking,
  Vector3,
} from 'three'
import { rastgeleUreteci, simplexOlustur, yumusakBasamak } from '../model/gurultu'
import { ORMAN_YOGUNLUGU, sahneY, type OlayVerisi } from '../olay/veri'
import { agacGeometrisi, basitAgacGeometrisi, type AgacTuru } from './agacGeometrisi'
import { araziSikligi, golgePayi, korulukCarpani, tonIndeksi, TONLAR, vadiDegeri } from './agacYerlesimi'
import type { Cevre } from './cevre'
import { agacGolgeDerinligi, agacGolgelendirici, YANMADI_SAAT, yanginUniformlari as U } from './yanginMalzemesi'

/** Gölge geçişi de yanma ve 2B basıklığını uygulasın (yoksa yanmış ağaçlar tam boy gölge düşürür). */
const AGAC_DERINLIK = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
AGAC_DERINLIK.onBeforeCompile = agacGolgeDerinligi
AGAC_DERINLIK.customProgramCacheKey = () => 'agac-derinlik'

/**
 * Orman ve maki: WorldCover orman hücrelerinde iğne yapraklı koniler, makilikte yuvarlak çalılar,
 * gerçek boyuta yakın (~25–30 m). Ağaçlar eşit serpilmez, araziyi izler (`agacYerlesimi`): vadilerde
 * ve gölgeli yamaçlarda sık kümeler, sırtta ve dik kayalıkta seyrek. Karenin dışındaki çevre
 * şeridinde sahte örtü yoğunluğu kullanılır (oradaki ağaçlar hiç yanmaz).
 *
 * Gerçek boyda ağaçlar birkaç km öteden piksel altına iner: ağaçlar yalnız bakılan noktanın
 * çevresine, her yerde aynı sıklıkla dikilir ve kenara doğru seyrelir; uzaktaki ormanı zemindeki
 * koyu ağaç benekleri gösterir (arazi gölgelendiricisi). Katman 1 km'lik karolardan kurulur,
 * kamera kaydıkça yeniden yazılır.
 */

const TURLER: AgacTuru[] = ['cam', 'maki']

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

/** Çevre şeridinde arazi türevleri pahalı: yalnız koruluk gürültüsü. */
const disariYer = (g: (x: number, y: number) => number, x: number, z: number): Yer => ({
  carpan: korulukCarpani(g, x, z),
  karanlik: 0.4,
})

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

export function Agaclar({ veri, cevre, gorunur }: { veri: OlayVerisi; cevre: Cevre; gorunur: boolean }) {
  return <YakinAgaclar veri={veri} cevre={cevre} gorunur={gorunur} />
}

/** Yakın katmanın karo kenarı (km), orman yoğunluğu 1'de km² başına ağaç denemesi ve tür başına üst sınır. */
const YAKIN_KARO_KM = 1
const YAKIN_SIKLIK_KM2 = 1700
/** Tür başına örnek üst sınırı: ayrıntılı model en çok ~2 km içinde (birkaç bin), basit model geniş halkada. */
const YAKIN_EN_FAZLA: Record<'ayrinti' | 'basit', number> = { ayrinti: 40_000, basit: 160_000 }
/** Bellekte tutulan en çok yakın karo (1 km²); kamera gezdikçe en eskisi atılır. */
const YAKIN_KARO_SINIRI = 400
/** Sık katmanda ayrıntılı modelin çizildiği en büyük uzaklık (km, bakılan noktadan); ötesi basit model. */
const YAKIN_AYRINTI_KM = 0.9
type Duzey = 'ayrinti' | 'basit'
const KUMELER: [AgacTuru, Duzey][] = TURLER.flatMap(
  (t) =>
    [
      [t, 'ayrinti'],
      [t, 'basit'],
    ] as [AgacTuru, Duzey][],
)

/** Bir yakın karonun ağaçları, düz dizilerde. */
interface YakinKaro {
  n: number
  /** TURLER indeksi. */
  tur: Uint8Array
  matris: Float32Array
  ton: Uint8Array
  toa: Float32Array
  /** Kenarda seyreltme eşiği (0–1). */
  p: Float32Array
}

/** Karo (i, j) için sabit tohum: aynı karo her seferinde aynı ağaçları verir. */
const karoTohumu = (i: number, j: number) => ((i * 73_856_093) ^ (j * 19_349_663) ^ 2021) >>> 0

/**
 * Bakılan noktanın çevresinde sık ağaç katmanı. Yarıçap kameranın uzaklığıyla büyür (1,5–6 km); yakında ayrıntılı, ötede basit model;
 * dış yarıda yavaşça seyrelir, kenarı daire gibi görünmesin;
 * bakılan nokta yarım karo kayınca ya da yarıçap belirgin değişince örnekler yeniden yazılır.
 */
function YakinAgaclar({ veri, cevre, gorunur }: { veri: OlayVerisi; cevre: Cevre; gorunur: boolean }) {
  const geometriler = useMemo(
    () =>
      Object.fromEntries(
        KUMELER.map(([t, d]) => [`${t}:${d}`, paylasimliGeometri(d === 'ayrinti' ? agacGeometrisi(t) : basitAgacGeometrisi(t))]),
      ),
    [],
  )
  const refler = useRef<Partial<Record<string, InstancedMesh | null>>>({})
  const karolar = useRef(new Map<string, YakinKaro>())
  const son = useRef({ x: Infinity, z: Infinity, r: 0 })
  const g = useMemo(() => simplexOlustur(77), [])

  const karo = (ki: number, kj: number) => {
    const anahtar = `${ki}:${kj}`
    const onbellek = karolar.current
    const var_ = onbellek.get(anahtar)
    if (var_) {
      // En son kullanılan sona: atılacak olan baştaki en eskisi
      onbellek.delete(anahtar)
      onbellek.set(anahtar, var_)
      return var_
    }
    const tur: number[] = []
    const matris: number[] = []
    const ton: number[] = []
    const toaListe: number[] = []
    const pListe: number[] = []
    const r = rastgeleUreteci(karoTohumu(ki, kj))
    const deneme = Math.round(YAKIN_SIKLIK_KM2 * YAKIN_KARO_KM * YAKIN_KARO_KM)
    for (let n = 0; n < deneme; n++) {
      const x = (kj + r()) * YAKIN_KARO_KM
      const z = (ki + r()) * YAKIN_KARO_KM
      let yogunluk: number
      let hM: number
      let toa = YANMADI_SAAT
      let yer: Yer
      if (veri.icinde(x, z)) {
        yogunluk = ORMAN_YOGUNLUGU[veri.ortu(x, z)]
        if (yogunluk <= 0) continue
        hM = veri.yukseklikM(x, z)
        yer = iceriYer(g, veri, x, z)
        const v = veri.toaSaat(x, z)
        if (Number.isFinite(v)) toa = v
      } else {
        const p = cevre.nokta(x, z)
        if (p.su > 0.3) continue
        yogunluk = p.orman > 0.75 ? 1 : p.orman
        hM = p.hM
        yer = disariYer(g, x, z)
      }
      if (r() > yogunluk * yogunluk * yer.carpan) continue
      const t = turSec(yogunluk, r)
      // Videodaki gibi gerçeğinden ~2 kat büyük (~55 m): ağaçlar birkaç km'den tek tek koni olarak okunsun
      const s = 2 * (0.85 + r() * 0.35)
      agacMatrisi(r, x, sahneY(hM), z, s, matris, matris.length)
      tur.push(TURLER.indexOf(t))
      ton.push(tonIndeksi(yer.karanlik, r()))
      toaListe.push(toa)
      pListe.push(r())
    }
    const yeni: YakinKaro = {
      n: tur.length,
      tur: new Uint8Array(tur),
      matris: new Float32Array(matris),
      ton: new Uint8Array(ton),
      toa: new Float32Array(toaListe),
      p: new Float32Array(pListe),
    }
    onbellek.set(anahtar, yeni)
    if (onbellek.size > YAKIN_KARO_SINIRI) onbellek.delete(onbellek.keys().next().value!)
    return yeni
  }

  // Ağaçlar kapanınca zemin her yerde tac rengini alsın
  const gorunurRef = useRef(gorunur)
  useEffect(() => {
    gorunurRef.current = gorunur
    U.uAgacYaricap.value = gorunur ? son.current.r : 0
  }, [gorunur])

  useFrame(({ camera, controls }) => {
    const hedef = (controls as unknown as { target?: Vector3 } | null)?.target
    if (!hedef) return
    const yaricap = Math.min(Math.max(camera.position.distanceTo(hedef) * 0.9, 1.2), 4.5)
    const s = son.current
    if (Math.hypot(hedef.x - s.x, hedef.z - s.z) < YAKIN_KARO_KM / 2 && Math.abs(yaricap - s.r) / s.r < 0.25) return
    son.current = { x: hedef.x, z: hedef.z, r: yaricap }
    U.uAgacMerkez.value.set(hedef.x, hedef.z)
    U.uAgacYaricap.value = gorunurRef.current ? yaricap : 0

    const sayac: Record<string, number> = {}
    const toaDizileri: Record<string, Float32Array> = {}
    for (const [tur, duzey] of KUMELER) {
      const k = `${tur}:${duzey}`
      sayac[k] = 0
      const mesh = refler.current[k]
      if (mesh) toaDizileri[k] = (mesh.geometry.getAttribute('aToa') as InstancedBufferAttribute).array as Float32Array
    }
    const ayrintiSiniri = Math.min(YAKIN_AYRINTI_KM, yaricap * 0.4)
    const kenar = Math.ceil(yaricap / YAKIN_KARO_KM)
    const ki0 = Math.floor(hedef.z / YAKIN_KARO_KM)
    const kj0 = Math.floor(hedef.x / YAKIN_KARO_KM)
    for (let di = -kenar; di <= kenar; di++) {
      for (let dj = -kenar; dj <= kenar; dj++) {
        // Karo merkezi daireden uzaksa atla
        const cx = (kj0 + dj + 0.5) * YAKIN_KARO_KM - hedef.x
        const cz = (ki0 + di + 0.5) * YAKIN_KARO_KM - hedef.z
        if (Math.hypot(cx, cz) > yaricap + YAKIN_KARO_KM * 0.71) continue
        const kr = karo(ki0 + di, kj0 + dj)
        for (let a = 0; a < kr.n; a++) {
          const d = Math.hypot(kr.matris[a * 16 + 12] - hedef.x, kr.matris[a * 16 + 14] - hedef.z)
          if (kr.p[a] > 1 - yumusakBasamak(yaricap * 0.5, yaricap, d)) continue
          const duzey = d < ayrintiSiniri ? 'ayrinti' : 'basit'
          const k = `${TURLER[kr.tur[a]]}:${duzey}`
          const mesh = refler.current[k]
          const i = sayac[k]
          if (!mesh || i >= YAKIN_EN_FAZLA[duzey]) continue
          mesh.instanceMatrix.array.set(kr.matris.subarray(a * 16, a * 16 + 16), i * 16)
          TONLAR[kr.ton[a]].toArray(mesh.instanceColor!.array, i * 3)
          toaDizileri[k][i] = kr.toa[a]
          sayac[k] = i + 1
        }
      }
    }
    for (const [tur, duzey] of KUMELER) {
      const k = `${tur}:${duzey}`
      const mesh = refler.current[k]
      if (!mesh) continue
      mesh.count = sayac[k]
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.geometry.getAttribute('aToa').needsUpdate = true
    }
  })

  useLayoutEffect(() => {
    karolar.current = new Map()
    for (const [tur, duzey] of KUMELER) {
      const mesh = refler.current[`${tur}:${duzey}`]
      if (!mesh) continue
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      const toa = new InstancedBufferAttribute(new Float32Array(YAKIN_EN_FAZLA[duzey]).fill(YANMADI_SAAT), 1)
      toa.setUsage(DynamicDrawUsage)
      mesh.geometry.setAttribute('aToa', toa)
      // İlk boyamada renk tamponu oluşsun
      mesh.setColorAt(0, TONLAR[0])
      mesh.count = 0
    }
    son.current = { x: Infinity, z: Infinity, r: 1 }
  }, [geometriler, veri, cevre])

  return (
    <group visible={gorunur}>
      {KUMELER.map(([tur, duzey]) => (
        <instancedMesh
          key={`${tur}:${duzey}`}
          ref={(m) => {
            refler.current[`${tur}:${duzey}`] = m
          }}
          args={[geometriler[`${tur}:${duzey}`], undefined, YAKIN_EN_FAZLA[duzey]]}
          raycast={() => null}
          frustumCulled={false}
          castShadow={duzey === 'ayrinti'}
          customDepthMaterial={AGAC_DERINLIK}
        >
          <meshLambertMaterial
            vertexColors
            onBeforeCompile={agacGolgelendirici}
            customProgramCacheKey={() => 'agac-yangin'}
          />
        </instancedMesh>
      ))}
    </group>
  )
}
