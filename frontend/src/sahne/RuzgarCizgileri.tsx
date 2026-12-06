import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
} from 'three'
import { useZaman } from '../durum/zaman'
import { rastgeleUreteci } from '../model/gurultu'
import type { OlayVerisi } from '../olay/veri'
import { yanginUniformlari } from './yanginMalzemesi'

/**
 * Rüzgâr katmanı: arazinin üzerinde rüzgâr yönünde akan, uzun ve yumuşak akım şeritleri
 * (kullanıcının seçtiği taslak, 2026-12-07). Yön ve hız global zamanda tutuşma noktasındaki
 * saatlik rüzgârdan gelir (hava verisi ~25 km çözünürlüklü; bölge içinde değişim küçük).
 * Şeritler kıvrılsın diye yöne yavaş değişen bir uzamsal sapma eklenir; yalnızca görseldir.
 *
 * Bütün ölçüler taslaktan alındı ve haritanın kısa kenarına (L) oranlandı: şerit L'nin
 * üçte biri uzunluğunda, saniyede L'nin ~%4,5'i kadar akıyor, ~3,5 sn yaşıyor. Kalınlık
 * ekranda sabit piksel: her karede kameraya göre dünya genişliğine çevrilir; yoksa
 * yakınlaşınca şeritler kalın bantlara dönüyordu.
 *
 * Her şerit, başından geriye doğru alan boyunca izlenen bir izdir; her noktası araziden
 * yükseklik alır, böylece sırtları ve vadileri izler. İki ucu ve doğuşu ile ölümü söner.
 */

/** Haritanın L × L alanı başına şerit sayısı. */
const L2_BASINA = 36
/** Şerit başına nokta sayısı. */
const NOKTA = 40
/** Şerit uzunluğu (L cinsinden). */
const UZUNLUK_L = 0.36
/** Akış hızı (L/sn), 20 km/sa rüzgârda. */
const HIZ_L = 0.045
/** Şerit ömrü (sn). */
const OMUR = 3.3
/** Ekranda şerit kalınlığı (piksel). */
const KALINLIK_PX = 1.6
/** Arazinin üstündeki yükseklik (km); ağaç tepelerinin (görünür boy ~70-110 m) üstünde kalsın. */
const ZEMIN_USTU = 0.1
/** Şeridin en yüksek opaklığı. */
const OPAKLIK = 0.6
/** Hafif mavimsi beyaz. */
const RENK = [0.86, 0.92, 1] as const

interface Serit {
  x: number
  z: number
  yas: number
}

export function RuzgarCizgileri({ veri, opaklik }: { veri: OlayVerisi; opaklik: number }) {
  const bolge = useMemo(
    () => ({ x0: -veri.genislikKm / 2, x1: veri.genislikKm / 2, z0: -veri.yukseklikKm / 2, z1: veri.yukseklikKm / 2 }),
    [veri],
  )
  const L = Math.min(veri.genislikKm, veri.yukseklikKm)
  const ADET = Math.max(Math.round((L2_BASINA * veri.genislikKm * veri.yukseklikKm) / (L * L)), 1)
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
  const izY = useMemo(() => new Float32Array(NOKTA), [])

  useFrame(({ clock, camera, size }, dt) => {
    const mesh = ref.current
    if (!mesh || !mesh.visible) return
    const h = veri.hava(useZaman.getState().t)
    // Rüzgârın estiği yön = geldiği yön + 180°
    const yon = ((h.ruzgarYonu + 180) * Math.PI) / 180
    const hiz = HIZ_L * L * Math.min(Math.max(h.ruzgarKmSa / 20, 0.5), 2) // km/sn (sahne)
    const kabartma = yanginUniformlari.uKabartma.value
    const t = clock.elapsedTime
    const adim = Math.min(dt, 0.05)
    const ds = (UZUNLUK_L * L) / (NOKTA - 1)
    // Taslaktaki kıvrım: dalga boyu L'ye oranlı, zamanla yavaşça kayar
    const f = 4 / L
    const alan = (x: number, z: number) => yon + 0.25 * Math.sin(x * f + z * f * 0.66 + t * 0.4)

    // Ekranda sabit kalınlık için piksel başına dünya uzunluğu (km)
    const orto = camera instanceof OrthographicCamera
    const ortoKmPx = orto ? 1 / camera.zoom : 0
    const tanYari = camera instanceof PerspectiveCamera ? Math.tan((camera.fov * Math.PI) / 360) : 0
    const kx = camera.position.x
    const ky = camera.position.y
    const kz = camera.position.z

    const yeni = (p: Serit) => {
      p.x = bolge.x0 + r() * (bolge.x1 - bolge.x0)
      p.z = bolge.z0 + r() * (bolge.z1 - bolge.z0)
      p.yas = 0
    }
    seritler.current ??= Array.from({ length: ADET }, () => {
      const p = { x: 0, z: 0, yas: 0 }
      yeni(p)
      p.yas = r() * OMUR
      return p
    })
    let v = 0
    let c = 0
    for (let i = 0; i < ADET; i++) {
      const p = seritler.current[i]
      p.yas += adim
      if (p.yas > OMUR) yeni(p)
      const a0 = alan(p.x, p.z)
      p.x += Math.sin(a0) * hiz * adim
      p.z += -Math.cos(a0) * hiz * adim
      // Baştan geriye iz: alan boyunca ters yönde adımlar
      izX[0] = p.x
      izZ[0] = p.z
      for (let k = 1; k < NOKTA; k++) {
        const a = alan(izX[k - 1], izZ[k - 1])
        izX[k] = izX[k - 1] - Math.sin(a) * ds
        izZ[k] = izZ[k - 1] + Math.cos(a) * ds
      }
      for (let k = 0; k < NOKTA; k++) izY[k] = veri.araziY(izX[k], izZ[k]) * kabartma + ZEMIN_USTU
      const omurParlaklik = Math.sin((p.yas / OMUR) * Math.PI) * opaklik * OPAKLIK
      for (let k = 0; k < NOKTA; k++) {
        // Şeride dik yatay yön: komşu noktalar arasındaki doğrultudan
        const k0 = Math.max(k - 1, 0)
        const k1 = Math.min(k + 1, NOKTA - 1)
        const tx = izX[k1] - izX[k0]
        const tz = izZ[k1] - izZ[k0]
        const u = Math.hypot(tx, tz) || 1
        const kmPx = orto
          ? ortoKmPx
          : (2 * Math.hypot(izX[k] - kx, izY[k] - ky, izZ[k] - kz) * tanYari) / size.height
        const w = (KALINLIK_PX / 2) * kmPx
        const nx = (-tz / u) * w
        const nz = (tx / u) * w
        konum[v++] = izX[k] + nx
        konum[v++] = izY[k]
        konum[v++] = izZ[k] + nz
        konum[v++] = izX[k] - nx
        konum[v++] = izY[k]
        konum[v++] = izZ[k] - nz
        const a = omurParlaklik * Math.sin((k / (NOKTA - 1)) * Math.PI)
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
