import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial } from 'three'
import { useZaman } from '../durum/zaman'
import { rastgeleUreteci } from '../model/gurultu'
import type { OlayVerisi } from '../olay/veri'
import { yanginUniformlari } from './yanginMalzemesi'

/**
 * Rüzgâr katmanı: arazinin üzerinde rüzgâr yönünde yavaşça süzülen az sayıda uzun, yumuşak
 * akım şeridi. Yön ve hız global zamanda tutuşma noktasındaki saatlik rüzgârdan gelir
 * (hava verisi ~25 km çözünürlüklü; bölge içinde değişim küçük). Şeritler hafifçe kıvrılsın
 * diye yöne yavaş değişen küçük bir uzamsal sapma eklenir; bu yalnızca görseldir.
 *
 * Her şerit, başından geriye doğru alan boyunca izlenen bir izdir; her noktası araziden
 * yükseklik alır, böylece sırtları ve vadileri izler. WebGL çizgileri hep 1 piksel olduğu
 * için şerit, yatay düzlemde ince bir dörtgen dizisidir. İki ucu ve doğuşu ile ölümü
 * yumuşakça söner. Kısa, hızlı, parlak başlı çizgiler kıvrık kuyruklu bir şekle ve karada
 * yağmura benziyordu; bu yüzden şeritler uzun, yavaş ve seyrek.
 */

/** km² başına şerit. */
const KM2_BASINA = 0.022
/** Şerit başına nokta sayısı. */
const NOKTA = 64
/** Şerit uzunluğu (km). */
const UZUNLUK = 10
/** Arazinin üstündeki yükseklik (km); ağaç tepelerinin (görünür boy ~70-110 m) üstünde kalsın. */
const ZEMIN_USTU = 0.1
/** Şeridin en yüksek opaklığı. */
const OPAKLIK = 0.7
/** Hafif mavimsi beyaz. */
const RENK = [0.86, 0.92, 1] as const

interface Serit {
  x: number
  z: number
  omur: number
  yas: number
}

/** Rüzgâr yönüne eklenen yavaş uzamsal sapma (radyan); şeritleri yumuşakça kıvırır. */
function sapma(x: number, z: number, t: number) {
  return 0.3 * Math.sin(x * 0.22 + z * 0.1 + t * 0.02) + 0.12 * Math.cos(z * 0.27 - x * 0.09 - t * 0.015)
}

export function RuzgarCizgileri({ veri, opaklik }: { veri: OlayVerisi; opaklik: number }) {
  const bolge = useMemo(
    () => ({ x0: -veri.genislikKm / 2, x1: veri.genislikKm / 2, z0: -veri.yukseklikKm / 2, z1: veri.yukseklikKm / 2 }),
    [veri],
  )
  const ADET = Math.max(Math.round(KM2_BASINA * veri.genislikKm * veri.yukseklikKm), 1)
  /** Şerit yarı genişliği (km); büyük karede uzaktan bakıldığı için biraz kalınlaşır. */
  const yariGenislik = Math.max(0.025, Math.max(veri.genislikKm, veri.yukseklikKm) * 0.0009)
  const ref = useRef<Mesh>(null)
  const r = useMemo(() => rastgeleUreteci(5), [])

  const { geometri, konum, renk } = useMemo(() => {
    const kose = ADET * NOKTA * 2
    const konum = new Float32Array(kose * 3)
    const renk = new Float32Array(kose * 4)
    const indeks = new Uint32Array(ADET * (NOKTA - 1) * 6)
    let n = 0
    for (let i = 0; i < ADET; i++) {
      for (let k = 0; k < NOKTA - 1; k++) {
        const a = (i * NOKTA + k) * 2
        indeks.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], n)
        n += 6
      }
    }
    const geometri = new BufferGeometry()
    geometri.setAttribute('position', new BufferAttribute(konum, 3).setUsage(DynamicDrawUsage))
    geometri.setAttribute('color', new BufferAttribute(renk, 4).setUsage(DynamicDrawUsage))
    geometri.setIndex(new BufferAttribute(indeks, 1))
    return { geometri, konum, renk }
  }, [ADET])

  const malzeme = useMemo(
    () =>
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      }),
    [],
  )

  useEffect(() => () => geometri.dispose(), [geometri])
  useEffect(() => () => malzeme.dispose(), [malzeme])

  // Parçacık durumu her karede değişir; React durumu değil, ref'te tutulur.
  const seritler = useRef<Serit[] | null>(null)
  const izX = useMemo(() => new Float32Array(NOKTA), [])
  const izZ = useMemo(() => new Float32Array(NOKTA), [])

  useFrame(({ clock }, dt) => {
    const mesh = ref.current
    if (!mesh || !mesh.visible) return
    const h = veri.hava(useZaman.getState().t)
    // Rüzgârın estiği yön = geldiği yön + 180°
    const yon = ((h.ruzgarYonu + 180) * Math.PI) / 180
    const hiz = 0.1 + h.ruzgarKmSa * 0.012 // km/s (sahne), görsel ölçek
    const kabartma = yanginUniformlari.uKabartma.value
    const t = clock.elapsedTime
    const adim = Math.min(dt, 0.05)
    const ds = UZUNLUK / (NOKTA - 1)
    const yeni = (p: Serit) => {
      p.x = bolge.x0 + r() * (bolge.x1 - bolge.x0)
      p.z = bolge.z0 + r() * (bolge.z1 - bolge.z0)
      p.yas = 0
      p.omur = 12 + r() * 8
    }
    seritler.current ??= Array.from({ length: ADET }, () => {
      const p = { x: 0, z: 0, omur: 0, yas: 0 }
      yeni(p)
      p.yas = r() * p.omur
      return p
    })
    let v = 0
    let c = 0
    for (let i = 0; i < ADET; i++) {
      const p = seritler.current[i]
      p.yas += adim
      if (p.yas > p.omur) yeni(p)
      const a0 = yon + sapma(p.x, p.z, t)
      p.x += Math.sin(a0) * hiz * adim
      p.z += -Math.cos(a0) * hiz * adim
      // Baştan geriye iz: alan boyunca ters yönde adımlar
      izX[0] = p.x
      izZ[0] = p.z
      for (let k = 1; k < NOKTA; k++) {
        const a = yon + sapma(izX[k - 1], izZ[k - 1], t)
        izX[k] = izX[k - 1] - Math.sin(a) * ds
        izZ[k] = izZ[k - 1] + Math.cos(a) * ds
      }
      const omurParlaklik = Math.sin((p.yas / p.omur) * Math.PI) * opaklik * OPAKLIK
      for (let k = 0; k < NOKTA; k++) {
        // Şeride dik yatay yön: komşu noktalar arasındaki doğrultudan
        const k0 = Math.max(k - 1, 0)
        const k1 = Math.min(k + 1, NOKTA - 1)
        const tx = izX[k1] - izX[k0]
        const tz = izZ[k1] - izZ[k0]
        const u = Math.hypot(tx, tz) || 1
        const s = Math.sin((k / (NOKTA - 1)) * Math.PI)
        // Uçlar hem sönük hem ince: şerit iğ biçiminde
        const w = yariGenislik * (0.35 + 0.65 * s)
        const nx = (-tz / u) * w
        const nz = (tx / u) * w
        const y = veri.araziY(izX[k], izZ[k]) * kabartma + ZEMIN_USTU
        konum[v++] = izX[k] + nx
        konum[v++] = y
        konum[v++] = izZ[k] + nz
        konum[v++] = izX[k] - nx
        konum[v++] = y
        konum[v++] = izZ[k] - nz
        const a = omurParlaklik * Math.pow(s, 0.6)
        for (let j = 0; j < 2; j++) {
          renk[c++] = RENK[0]
          renk[c++] = RENK[1]
          renk[c++] = RENK[2]
          renk[c++] = a
        }
      }
    }
    geometri.attributes.position.needsUpdate = true
    geometri.attributes.color.needsUpdate = true
  })

  return (
    <mesh
      ref={ref}
      geometry={geometri}
      material={malzeme}
      visible={opaklik > 0}
      frustumCulled={false}
      renderOrder={1}
      raycast={() => null}
    />
  )
}
