import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  BufferGeometry,
  DynamicDrawUsage,
  Euler,
  Fog,
  Group,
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
import { diziyiBirak } from './Arazi'
import type { Cevre } from './cevre'
import { agacGolgeDerinligi, agacGolgelendirici, YANMADI_SAAT } from './yanginMalzemesi'

/** Gölge geçişi de yanma ve 2B basıklığını uygulasın (yoksa yanmış ağaçlar tam boy gölge düşürür). */
const AGAC_DERINLIK = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
AGAC_DERINLIK.onBeforeCompile = agacGolgeDerinligi
AGAC_DERINLIK.customProgramCacheKey = () => 'agac-derinlik'

/**
 * WorldCover orman ve maki hücrelerine serpilmiş ağaçlar (örneklenmiş çizim): kızılçam,
 * yükseklerde servi/göknar, makilikte çalı. Ölçek stilize: ağaçlar görünür olsun diye
 * gerçeğinden büyüktür; konumları gerçek örtüden gelir. Karenin dışındaki çevre şeridine de
 * sahte örtü yoğunluğuna göre ağaç dikilir (onlar hiç yanmaz).
 *
 * Ağaçlar eşit serpilmez, araziyi izler (`agacYerlesimi`): vadilerde ve gölgeli yamaçlarda sık,
 * birbirine değen bir taç örtüsü; sırtta ve dik kayalıkta seyrek; makilikte dağınık. Küçük
 * gürültü yalnızca koruluk ve açıklık açar. Vadideki ve gölgedeki ağaçlar daha koyu tondadır.
 *
 * Kameranın baktığı yerin çevresine ayrıca sık bir katman dikilir (`YakinAgaclar`): ormanın yeşilini
 * zemin boyası değil ağaçlar versin. Bu katman 1 km'lik karolardan, kamera kaydıkça yeniden kurulur.
 *
 * Ağaçlar karolara bölünür: görüş alanı dışındaki ve sisin ötesindeki karolar hiç çizilmez,
 * uzak karolar basit modelle çizilir (ayrıntı düzeyi).
 */

/**
 * Karede km² başına ağaç yeri denemesi (örtü yoğunluğuyla elenir) ve çevre şeridinde km² başına
 * ağaç. Sabit toplam değil: küçük bir karede ağaçlar sıklaşıp halı gibi görünüyordu. Kare içi
 * yoğunluk 2026-11-29'da ikiye katlandı: zemin yeşile boyanmıyor, ormanı ağaçlar gösteriyor.
 */
const ICERI_DENEME_KM2 = 95
const DISARI_AGAC_KM2 = 11
/** Çevrede ağaç dikilen şeridin genişliği (km); ötesini sis ve zemin benekleri taşır. */
const DISARI_SERIT_KM = 14
/** Karo kenarı (km). */
const KARO_KM = 10
/** Bu uzaklıktan (km, karonun en yakın noktası) ötedeki karolar basit modelle çizilir. */
const AYRINTI_KM = 3

/**
 * Bir karonun bir türdeki ağaçları, düz dizilerde (ağaç başına nesne yok: Manavgat'ta yüz binlerce
 * Matrix4 ve Color nesnesi JS belleğinde ~150 MB tutuyordu). Ayrıntılı ve basit model aynı örnek
 * tamponlarını paylaşır.
 */
interface Ornekler {
  n: number
  matris: InstancedBufferAttribute
  renk: InstancedBufferAttribute
  toa: InstancedBufferAttribute
}

/** Karo kurulurken büyüyen düz diziler. */
interface Toplayici {
  matris: number[]
  renk: number[]
  toa: number[]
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

const TURLER: AgacTuru[] = ['cam', 'servi', 'maki']
/** Ağaç boyu çarpanı (stilize; gerçeğinden büyük, ama genel görünümde araziyi ezmeyecek kadar). */
const BOY = 0.68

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

/** Çevre şeridinde arazi türevleri pahalı: yalnızca koruluk gürültüsü. */
const disariYer = (g: (x: number, y: number) => number, x: number, z: number): Yer => ({
  carpan: korulukCarpani(g, x, z),
  karanlik: 0.4,
})

const _q = new Quaternion()
const _e = new Euler()
const _m = new Matrix4()
const _p = new Vector3()
const _s = new Vector3()
/** Rastgele yönlü, hafif eğik, boyu ve eni değişken ağaç matrisi; `hedef`e `i`. sıradan yazılır. */
function agacMatrisi(r: () => number, x: number, y: number, z: number, s: number, hedef: number[] | Float32Array, i: number) {
  _e.set((r() - 0.5) * 0.12, r() * Math.PI * 2, (r() - 0.5) * 0.12, 'YXZ')
  _q.setFromEuler(_e)
  _m.compose(_p.set(x, y - 0.01, z), _q, _s.set(s, s * (0.75 + r() * 0.6), s))
  for (let k = 0; k < 16; k++) hedef[i + k] = _m.elements[k]
}

/** Yoğunluk ve yükseklikten tür seçimi. */
function turSec(yogunluk: number, hM: number, r: () => number): AgacTuru {
  if (yogunluk < 0.8) return r() < 0.68 ? 'maki' : 'cam'
  if (hM > 900 && r() < 0.55) return 'servi'
  return r() < 0.2 ? 'servi' : 'cam'
}

export function Agaclar({ veri, cevre, gorunur }: { veri: OlayVerisi; cevre: Cevre; gorunur: boolean }) {
  const geometriler = useMemo(() => Object.fromEntries(TURLER.map((t) => [t, agacGeometrisi(t)])), [])
  const basitler = useMemo(() => Object.fromEntries(TURLER.map((t) => [t, basitAgacGeometrisi(t)])), [])

  const ornekler = useMemo(() => {
    const r = rastgeleUreteci(2021)
    const g = simplexOlustur(77)
    const karolar = new Map<string, Toplayici>()
    const ekle = (x: number, y: number, z: number, yogunluk: number, hM: number, toa: number, karanlik: number) => {
      const tur = turSec(yogunluk, hM, r)
      const s = BOY * (0.6 + r() * 0.75) * (tur === 'maki' ? 1.3 : yogunluk < 1 ? 0.75 : 1)
      const anahtar = `${tur}:${Math.floor(x / KARO_KM)}:${Math.floor(z / KARO_KM)}`
      let o = karolar.get(anahtar)
      if (!o) karolar.set(anahtar, (o = { matris: [], renk: [], toa: [] }))
      agacMatrisi(r, x, y, z, s, o.matris, o.matris.length)
      const ton = TONLAR[tonIndeksi(karanlik, r())]
      o.renk.push(ton.r, ton.g, ton.b)
      o.toa.push(toa)
    }

    // Kare: gerçek örtü ve model varışı
    const { genislikKm: G, yukseklikKm: Y } = veri
    const iceriDeneme = Math.round(ICERI_DENEME_KM2 * G * Y)
    for (let deneme = 0; deneme < iceriDeneme; deneme++) {
      const x = (r() - 0.5) * G
      const z = (r() - 0.5) * Y
      const yogunluk = ORMAN_YOGUNLUGU[veri.ortu(x, z)]
      if (yogunluk <= 0) continue
      const yer = iceriYer(g, veri, x, z)
      if (r() > yogunluk * yogunluk * yer.carpan) continue
      const v = veri.toaSaat(x, z)
      ekle(x, veri.araziY(x, z), z, yogunluk, veri.yukseklikM(x, z), Number.isFinite(v) ? v : YANMADI_SAAT, yer.karanlik)
    }

    // Çevre şeridi: sahte örtü yoğunluğu
    const Gd = G + 2 * DISARI_SERIT_KM
    const Yd = Y + 2 * DISARI_SERIT_KM
    const disariAdet = Math.round(DISARI_AGAC_KM2 * (Gd * Yd - G * Y))
    let adet = 0
    for (let deneme = 0; adet < disariAdet && deneme < disariAdet * 30; deneme++) {
      const x = (r() - 0.5) * Gd
      const z = (r() - 0.5) * Yd
      const d = cevre.uzaklik(x, z)
      if (d <= 0.05) continue
      // Uzaklaştıkça seyrelir (uzak ağaçlar sisin içinde zaten görünmez)
      if (r() > 1 - (d / DISARI_SERIT_KM) * 0.6) continue
      const p = cevre.nokta(x, z)
      const yer = disariYer(g, x, z)
      if (p.su > 0.3 || r() > p.orman * p.orman * yer.carpan) continue
      ekle(x, sahneY(p.hM), z, p.orman > 0.75 ? 1 : 0.55, p.hM, YANMADI_SAAT, yer.karanlik)
      adet++
    }
    return [...karolar.entries()].map(([anahtar, o]) => ({
      anahtar,
      tur: anahtar.split(':')[0] as AgacTuru,
      o: {
        n: o.toa.length,
        matris: new InstancedBufferAttribute(new Float32Array(o.matris), 16),
        renk: new InstancedBufferAttribute(new Float32Array(o.renk), 3),
        toa: new InstancedBufferAttribute(new Float32Array(o.toa), 1),
      } satisfies Ornekler,
    }))
  }, [veri, cevre])

  // Sisin ötesindeki karoları gizle (ağaçlar orada zaten görünmez); uzaktakiler basit modelle.
  const grup = useRef<Group>(null)
  useFrame(({ camera, scene }) => {
    const g = grup.current
    if (!g) return
    const sinir = scene.fog instanceof Fog ? scene.fog.far + KARO_KM : Infinity
    for (const karo of g.children) {
      const [ayrintili, basit] = karo.children as InstancedMesh[]
      const k = ayrintili.boundingSphere
      if (!k) continue
      const d = camera.position.distanceTo(k.center) - k.radius
      ayrintili.visible = d < AYRINTI_KM
      basit.visible = d >= AYRINTI_KM && d < sinir
    }
  })

  return (
    <>
      <YakinAgaclar veri={veri} cevre={cevre} gorunur={gorunur} />
      <group ref={grup} visible={gorunur}>
        {ornekler.map(({ anahtar, tur, o }) => (
          <group key={anahtar}>
            <AgacKumesi geometri={geometriler[tur]} ornekler={o} golge />
            <AgacKumesi geometri={basitler[tur]} ornekler={o} />
          </group>
        ))}
      </group>
    </>
  )
}

/** Yakın katmanın karo kenarı (km), orman yoğunluğu 1'de km² başına ağaç denemesi ve tür başına üst sınır. */
const YAKIN_KARO_KM = 1
const YAKIN_SIKLIK_KM2 = 560
/** Tür başına örnek üst sınırı: ayrıntılı model en çok ~2 km içinde (birkaç bin), basit model geniş halkada. */
const YAKIN_EN_FAZLA: Record<'ayrinti' | 'basit', number> = { ayrinti: 20_000, basit: 70_000 }
/** Bellekte tutulan en çok yakın karo (1 km²); kamera gezdikçe en eskisi atılır. */
const YAKIN_KARO_SINIRI = 400
/** Sık katmanda ayrıntılı modelin çizildiği en büyük uzaklık (km, bakılan noktadan); ötesi basit model. */
const YAKIN_AYRINTI_KM = 2.2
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
      const t = turSec(yogunluk, hM, r)
      const s = BOY * 0.8 * (0.55 + r() * 0.8) * (t === 'maki' ? 1.3 : yogunluk < 1 ? 0.75 : 1)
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

  useFrame(({ camera, controls }) => {
    const hedef = (controls as unknown as { target?: Vector3 } | null)?.target
    if (!hedef) return
    const yaricap = Math.min(Math.max(camera.position.distanceTo(hedef) * 0.9, 1.5), 6)
    const s = son.current
    if (Math.hypot(hedef.x - s.x, hedef.z - s.z) < YAKIN_KARO_KM / 2 && Math.abs(yaricap - s.r) / s.r < 0.25) return
    son.current = { x: hedef.x, z: hedef.z, r: yaricap }

    const sayac: Record<string, number> = {}
    const toaDizileri: Record<string, Float32Array> = {}
    for (const [tur, duzey] of KUMELER) {
      const k = `${tur}:${duzey}`
      sayac[k] = 0
      const mesh = refler.current[k]
      if (mesh) toaDizileri[k] = (mesh.geometry.getAttribute('aToa') as InstancedBufferAttribute).array as Float32Array
    }
    const ayrintiSiniri = Math.min(YAKIN_AYRINTI_KM, yaricap * 0.5)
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

function AgacKumesi({
  geometri,
  ornekler,
  golge = false,
}: {
  geometri: BufferGeometry
  ornekler: Ornekler
  golge?: boolean
}) {
  const ref = useRef<InstancedMesh>(null)
  // Her karonun kendi varış niteliği var: köşe tamponları paylaşılır, yalnız aToa eklenir
  const kopya = useMemo(() => {
    const g = paylasimliGeometri(geometri)
    g.setAttribute('aToa', ornekler.toa)
    return g
  }, [geometri, ornekler])

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    mesh.instanceMatrix = ornekler.matris
    mesh.instanceColor = ornekler.renk
    mesh.count = ornekler.n
    mesh.computeBoundingSphere()
    // Kabartma için pay
    mesh.boundingSphere?.expandByPoint(
      mesh.boundingSphere.center.clone().add(new Vector3(0, mesh.boundingSphere.radius * 0.1 + 0.3, 0)),
    )
    // Karo ağaçları değişmez: ekran kartına yüklenince JS kopyası bırakılır
    for (const a of [ornekler.matris, ornekler.renk, ornekler.toa]) a.onUpload(diziyiBirak)
  }, [ornekler])
  useLayoutEffect(() => () => kopya.dispose(), [kopya])

  return (
    <instancedMesh
      ref={ref}
      // Örnek tamponu sonradan paylaşılan diziyle değiştirilir; burada boşuna büyük dizi ayrılmasın
      args={[kopya, undefined, 1]}
      raycast={() => null}
      castShadow={golge}
      customDepthMaterial={AGAC_DERINLIK}
    >
      <meshLambertMaterial
        vertexColors
        onBeforeCompile={agacGolgelendirici}
        customProgramCacheKey={() => 'agac-yangin'}
      />
    </instancedMesh>
  )
}
