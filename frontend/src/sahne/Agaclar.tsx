import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  Color,
  DynamicDrawUsage,
  Fog,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three'
import { fbm, rastgeleUreteci, simplexOlustur, yumusakBasamak } from '../model/gurultu'
import { ORMAN_YOGUNLUGU, sahneY, type OlayVerisi } from '../olay/veri'
import { cukurluk } from './Arazi'
import { agacGeometrisi, basitAgacGeometrisi, type AgacTuru } from './agacGeometrisi'
import type { Cevre } from './cevre'
import { agacGolgelendirici, YANMADI_SAAT } from './yanginMalzemesi'

/**
 * WorldCover orman ve maki hücrelerine serpilmiş ağaçlar (örneklenmiş çizim): kızılçam,
 * yükseklerde servi/göknar, makilikte çalı. Ölçek stilize: ağaçlar görünür olsun diye
 * gerçeğinden büyüktür; konumları gerçek örtüden gelir. Karenin dışındaki çevre şeridine de
 * sahte örtü yoğunluğuna göre ağaç dikilir (onlar hiç yanmaz).
 *
 * Ağaçlar eşit serpilmez, kümelenir: geniş gürültü koruluklar ve açıklıklar açar, kuzeye bakan
 * gölgeli yamaçlar ve vadiler daha sık. Ortalama sayı aynı kalır, yalnızca yeri değişir.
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
const ICERI_DENEME_KM2 = 55
const DISARI_AGAC_KM2 = 7.17
/** Çevrede ağaç dikilen şeridin genişliği (km); ötesini sis ve zemin benekleri taşır. */
const DISARI_SERIT_KM = 14
/** Karo kenarı (km). */
const KARO_KM = 10
/** Bu uzaklıktan (km, karonun en yakın noktası) ötedeki karolar basit modelle çizilir. */
const AYRINTI_KM = 3

interface Ornekler {
  matrisler: Matrix4[]
  renkler: Color[]
  toa: number[]
}

const TURLER: AgacTuru[] = ['cam', 'servi', 'maki']
const TON = ['#ffffff', '#e8efe0', '#f4f0dc', '#d9e2cf', '#fff6e4'].map((c) => new Color(c))

/** Ağaç boyu çarpanı (stilize; gerçeğinden büyük). */
const BOY = 0.95

/**
 * Bir noktada ağaç sıklığı çarpanı (ortalaması yaklaşık 1): koruluk gürültüsü, ve `baki` verilirse
 * kuzey yamaç ile vadi tercihi.
 */
function kumeCarpani(
  g: (x: number, y: number) => number,
  x: number,
  z: number,
  egim?: number,
  baki?: number,
  cukurM?: number,
) {
  const koru = yumusakBasamak(-0.35, 0.35, fbm(g, x / 1.3, z / 1.3, 3))
  let c = 0.25 + 1.5 * koru
  if (egim !== undefined && baki !== undefined)
    c *= 1 + 0.3 * Math.cos((baki * Math.PI) / 180) * yumusakBasamak(4, 18, egim)
  if (cukurM !== undefined) c *= 1 + Math.min(Math.max(cukurM / 60, -0.3), 0.4)
  return c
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
    const yM = (x: number, z: number) => veri.yukseklikM(x, z)
    const karolar = new Map<string, Ornekler>()
    const m = new Matrix4()
    const q = new Quaternion()
    const yukari = new Vector3(0, 1, 0)
    const ekle = (x: number, y: number, z: number, yogunluk: number, hM: number, toa: number) => {
      const tur = turSec(yogunluk, hM, r)
      const s = BOY * (0.6 + r() * 0.75) * (tur === 'maki' ? 1.3 : yogunluk < 1 ? 0.75 : 1)
      q.setFromAxisAngle(yukari, r() * Math.PI * 2)
      m.compose(new Vector3(x, y - 0.01, z), q, new Vector3(s, s * (0.85 + r() * 0.4), s))
      const anahtar = `${tur}:${Math.floor(x / KARO_KM)}:${Math.floor(z / KARO_KM)}`
      let o = karolar.get(anahtar)
      if (!o) karolar.set(anahtar, (o = { matrisler: [], renkler: [], toa: [] }))
      o.matrisler.push(m.clone())
      o.renkler.push(TON[Math.floor(r() * TON.length)])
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
      const { egim, baki } = veri.egimVeBaki(x, z)
      if (r() > yogunluk * yogunluk * kumeCarpani(g, x, z, egim, baki, cukurluk(yM, x, z))) continue
      const v = veri.toaSaat(x, z)
      ekle(x, veri.araziY(x, z), z, yogunluk, veri.yukseklikM(x, z), Number.isFinite(v) ? v : YANMADI_SAAT)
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
      if (p.su > 0.3 || r() > p.orman * p.orman * kumeCarpani(g, x, z)) continue
      ekle(x, sahneY(p.hM), z, p.orman > 0.75 ? 1 : 0.55, p.hM, YANMADI_SAAT)
      adet++
    }
    return [...karolar.entries()].map(([anahtar, o]) => ({
      anahtar,
      tur: anahtar.split(':')[0] as AgacTuru,
      o,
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
const YAKIN_SIKLIK_KM2 = 260
const YAKIN_EN_FAZLA = 45_000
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

interface YakinAgac {
  tur: AgacTuru
  m: Matrix4
  ton: Color
  toa: number
  /** Kenarda seyreltme eşiği (0–1). */
  p: number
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
        KUMELER.map(([t, d]) => [`${t}:${d}`, (d === 'ayrinti' ? agacGeometrisi(t) : basitAgacGeometrisi(t)).clone()]),
      ),
    [],
  )
  const refler = useRef<Partial<Record<string, InstancedMesh | null>>>({})
  const karolar = useRef(new Map<string, YakinAgac[]>())
  const son = useRef({ x: Infinity, z: Infinity, r: 0 })
  const g = useMemo(() => simplexOlustur(77), [])

  const karo = (ki: number, kj: number) => {
    const anahtar = `${ki}:${kj}`
    let liste = karolar.current.get(anahtar)
    if (liste) return liste
    liste = []
    const r = rastgeleUreteci(karoTohumu(ki, kj))
    const yM = (x: number, z: number) => veri.yukseklikM(x, z)
    const q = new Quaternion()
    const yukari = new Vector3(0, 1, 0)
    const deneme = Math.round(YAKIN_SIKLIK_KM2 * YAKIN_KARO_KM * YAKIN_KARO_KM)
    for (let n = 0; n < deneme; n++) {
      const x = (kj + r()) * YAKIN_KARO_KM
      const z = (ki + r()) * YAKIN_KARO_KM
      let yogunluk: number
      let hM: number
      let toa = YANMADI_SAAT
      let carpan: number
      if (veri.icinde(x, z)) {
        yogunluk = ORMAN_YOGUNLUGU[veri.ortu(x, z)]
        if (yogunluk <= 0) continue
        hM = veri.yukseklikM(x, z)
        const { egim, baki } = veri.egimVeBaki(x, z)
        carpan = kumeCarpani(g, x, z, egim, baki, cukurluk(yM, x, z))
        const v = veri.toaSaat(x, z)
        if (Number.isFinite(v)) toa = v
      } else {
        const p = cevre.nokta(x, z)
        if (p.su > 0.3) continue
        yogunluk = p.orman > 0.75 ? 1 : p.orman
        hM = p.hM
        carpan = kumeCarpani(g, x, z)
      }
      if (r() > yogunluk * yogunluk * carpan) continue
      const tur = turSec(yogunluk, hM, r)
      const s = BOY * 0.8 * (0.55 + r() * 0.8) * (tur === 'maki' ? 1.3 : yogunluk < 1 ? 0.75 : 1)
      q.setFromAxisAngle(yukari, r() * Math.PI * 2)
      const m = new Matrix4().compose(
        new Vector3(x, sahneY(hM) - 0.01, z),
        q,
        new Vector3(s, s * (0.85 + r() * 0.4), s),
      )
      liste.push({ tur, m, ton: TON[Math.floor(r() * TON.length)], toa, p: r() })
    }
    karolar.current.set(anahtar, liste)
    return liste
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
        for (const a of karo(ki0 + di, kj0 + dj)) {
          const d = Math.hypot(a.m.elements[12] - hedef.x, a.m.elements[14] - hedef.z)
          if (a.p > 1 - yumusakBasamak(yaricap * 0.5, yaricap, d)) continue
          const k = `${a.tur}:${d < ayrintiSiniri ? 'ayrinti' : 'basit'}`
          const mesh = refler.current[k]
          const i = sayac[k]
          if (!mesh || i >= YAKIN_EN_FAZLA) continue
          mesh.setMatrixAt(i, a.m)
          mesh.setColorAt(i, a.ton)
          toaDizileri[k][i] = a.toa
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
      const toa = new InstancedBufferAttribute(new Float32Array(YAKIN_EN_FAZLA).fill(YANMADI_SAAT), 1)
      toa.setUsage(DynamicDrawUsage)
      mesh.geometry.setAttribute('aToa', toa)
      // İlk boyamada renk tamponu oluşsun
      mesh.setColorAt(0, TON[0])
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
          args={[geometriler[`${tur}:${duzey}`], undefined, YAKIN_EN_FAZLA]}
          raycast={() => null}
          frustumCulled={false}
          castShadow={duzey === 'ayrinti'}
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
  geometri: ReturnType<typeof agacGeometrisi>
  ornekler: Ornekler
  golge?: boolean
}) {
  const ref = useRef<InstancedMesh>(null)
  const { matrisler, renkler, toa } = ornekler
  // Her karonun kendi varış niteliği var: geometri kopyalanır (köşe tamponları paylaşılır)
  const kopya = useMemo(() => geometri.clone(), [geometri])

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrisler.forEach((m, i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, renkler[i])
    })
    mesh.count = matrisler.length
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.geometry.setAttribute('aToa', new InstancedBufferAttribute(new Float32Array(toa), 1))
    mesh.computeBoundingSphere()
    // Salınım ve kabartma için pay
    mesh.boundingSphere?.expandByPoint(
      mesh.boundingSphere.center.clone().add(new Vector3(0, mesh.boundingSphere.radius * 0.1 + 0.3, 0)),
    )
  }, [matrisler, renkler, toa])

  return (
    <instancedMesh
      ref={ref}
      args={[kopya, undefined, Math.max(matrisler.length, 1)]}
      raycast={() => null}
      castShadow={golge}
    >
      <meshLambertMaterial
        vertexColors
        onBeforeCompile={agacGolgelendirici}
        customProgramCacheKey={() => 'agac-yangin'}
      />
    </instancedMesh>
  )
}
