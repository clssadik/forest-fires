import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, LineBasicMaterial, LineSegments } from 'three'
import { useZaman } from '../durum/zaman'
import { rastgeleUreteci } from '../model/gurultu'
import type { OlayVerisi } from '../olay/veri'
import { yanginUniformlari } from './yanginMalzemesi'

/**
 * Rüzgâr vektörleri katmanı: arazinin üzerine serilmiş, rüzgâr yönünde akan ince beyaz
 * akım çizgileri. Yön ve hız global zamanda tutuşma noktasındaki saatlik rüzgârdan gelir
 * (hava verisi ~25 km çözünürlüklü; bölge içinde değişim küçük). Çizgiler hafifçe kıvrılsın
 * diye yöne yavaş değişen küçük bir uzamsal sapma eklenir; bu yalnızca görseldir.
 * Her çizgi, başından geriye doğru alan boyunca izlenen bir izdir; her noktası araziden
 * yükseklik alır, böylece sırtları ve vadileri izler. İki ucu da saydamlaşarak söner;
 * yalnızca kuyruk sönerse çizgi parlak başlı, kıvrık kuyruklu bir şekle benziyordu.
 */

/** km² başına çizgi; sabit sayı küçük karede çizgileri sıklaştırıyordu. */
const KM2_BASINA = 0.22
/** Çizgi başına nokta sayısı. */
const NOKTA = 24
/** Çizgi uzunluğu (km). */
const UZUNLUK = 2.2
/** Arazinin üstündeki yükseklik (km); ağaç tepelerinin (görünür boy ~70-110 m) üstünde kalsın. */
const ZEMIN_USTU = 0.1

interface Cizgi {
  x: number
  z: number
  omur: number
  yas: number
}

/** Rüzgâr yönüne eklenen yavaş uzamsal sapma (radyan); çizgileri kıvrımlı akım gibi gösterir. */
function sapma(x: number, z: number, t: number) {
  return 0.12 * Math.sin(x * 0.18 + z * 0.06 + t * 0.03) + 0.06 * Math.cos(z * 0.2 - x * 0.08 - t * 0.02)
}

export function RuzgarCizgileri({ veri, opaklik }: { veri: OlayVerisi; opaklik: number }) {
  const bolge = useMemo(
    () => ({ x0: -veri.genislikKm / 2, x1: veri.genislikKm / 2, z0: -veri.yukseklikKm / 2, z1: veri.yukseklikKm / 2 }),
    [veri],
  )
  const ADET = Math.max(Math.round(KM2_BASINA * veri.genislikKm * veri.yukseklikKm), 1)
  const ref = useRef<LineSegments>(null)
  const r = useMemo(() => rastgeleUreteci(5), [])

  const { geometri, konum, renk } = useMemo(() => {
    const parca = NOKTA - 1
    const konum = new Float32Array(ADET * parca * 2 * 3)
    const renk = new Float32Array(ADET * parca * 2 * 4)
    const geometri = new BufferGeometry()
    geometri.setAttribute('position', new BufferAttribute(konum, 3).setUsage(DynamicDrawUsage))
    geometri.setAttribute('color', new BufferAttribute(renk, 4).setUsage(DynamicDrawUsage))
    return { geometri, konum, renk }
  }, [ADET])

  const malzeme = useMemo(
    () => new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }),
    [],
  )

  useEffect(() => () => geometri.dispose(), [geometri])
  useEffect(() => () => malzeme.dispose(), [malzeme])

  // Parçacık durumu her karede değişir; React durumu değil, ref'te tutulur.
  const cizgiler = useRef<Cizgi[] | null>(null)
  const izX = useMemo(() => new Float32Array(NOKTA), [])
  const izZ = useMemo(() => new Float32Array(NOKTA), [])

  useFrame(({ clock }, dt) => {
    const mesh = ref.current
    if (!mesh || !mesh.visible) return
    const h = veri.hava(useZaman.getState().t)
    // Rüzgârın estiği yön = geldiği yön + 180°
    const yon = ((h.ruzgarYonu + 180) * Math.PI) / 180
    const hiz = 0.2 + h.ruzgarKmSa * 0.025 // km/s (sahne), görsel ölçek
    const kabartma = yanginUniformlari.uKabartma.value
    const t = clock.elapsedTime
    const adim = Math.min(dt, 0.05)
    const ds = UZUNLUK / (NOKTA - 1)
    const yeni = (p: Cizgi) => {
      p.x = bolge.x0 + r() * (bolge.x1 - bolge.x0)
      p.z = bolge.z0 + r() * (bolge.z1 - bolge.z0)
      p.yas = 0
      p.omur = 4 + r() * 4
    }
    cizgiler.current ??= Array.from({ length: ADET }, () => {
      const p = { x: 0, z: 0, omur: 0, yas: 0 }
      yeni(p)
      p.yas = r() * p.omur
      return p
    })
    let v = 0
    let c = 0
    for (let i = 0; i < ADET; i++) {
      const p = cizgiler.current[i]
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
      // Doğuş ve ölüm yumuşak; çizgi boyunca iki uç saydam, orta parlak
      const omurParlaklik = Math.sin((p.yas / p.omur) * Math.PI) * opaklik * 0.9
      let onceY = veri.araziY(izX[0], izZ[0]) * kabartma + ZEMIN_USTU
      for (let k = 0; k < NOKTA - 1; k++) {
        const sonrakiY = veri.araziY(izX[k + 1], izZ[k + 1]) * kabartma + ZEMIN_USTU
        konum[v++] = izX[k]
        konum[v++] = onceY
        konum[v++] = izZ[k]
        konum[v++] = izX[k + 1]
        konum[v++] = sonrakiY
        konum[v++] = izZ[k + 1]
        const a1 = omurParlaklik * Math.sqrt(Math.sin((k / (NOKTA - 1)) * Math.PI))
        const a2 = omurParlaklik * Math.sqrt(Math.sin(((k + 1) / (NOKTA - 1)) * Math.PI))
        renk[c] = 1
        renk[c + 1] = 1
        renk[c + 2] = 1
        renk[c + 3] = a1
        renk[c + 4] = 1
        renk[c + 5] = 1
        renk[c + 6] = 1
        renk[c + 7] = a2
        c += 8
        onceY = sonrakiY
      }
    }
    geometri.attributes.position.needsUpdate = true
    geometri.attributes.color.needsUpdate = true
  })

  return (
    <lineSegments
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
