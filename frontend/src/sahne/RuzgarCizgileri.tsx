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
  Vector3,
} from 'three'
import { useZaman } from '../durum/zaman'
import { rastgeleUreteci } from '../model/gurultu'
import type { OlayVerisi } from '../olay/veri'
import { yanginUniformlari } from './yanginMalzemesi'

/**
 * Rüzgâr katmanı: kuyruklu taneler (kullanıcının seçtiği taslak, 2026-12-07). Taneler
 * haritaya titreşimli bir ızgarayla dağılır; her biri kendi hücresinden rüzgâr yönünde
 * kısa bir yol alır, belirip söner ve başa döner. Parlak baştan geriye ince, düz bir kuyruk
 * saydamlaşarak uzanır. Yön ve hız global zamanda tutuşma noktasındaki saatlik rüzgârdan
 * gelir (hava verisi ~25 km çözünürlüklü; bölge içinde değişim küçük).
 *
 * Ölçüler taslaktan alındı ve haritanın uzun kenarına (L) oranlandı. Kalınlık ekranda
 * sabit piksel: her karede kameraya göre dünya genişliğine çevrilir. Kuyruk araziye
 * gömülmeyen düz bir çizgidir; taneler ağaç tepelerinin üstünde durur.
 */

/** Izgara aralığı (L cinsinden). */
const ARALIK_L = 0.085
/** Hücre içi rastgele kayma (aralık cinsinden). */
const TITRESIM = 0.7
/** Ömür boyunca alınan yol (L cinsinden), 20 km/sa rüzgârda. */
const YOL_L = 0.17
/** Kuyruk uzunluğu (L cinsinden). */
const KUYRUK_L = 0.042
/** Tane ömrü (sn). */
const OMUR = 2.5
/** Kuyruk başına nokta sayısı (araziyi izlemek için). */
const NOKTA = 6
/** Ekranda kalınlık (piksel). */
const KALINLIK_PX = 2
/** Arazinin üstündeki yükseklik (km); ağaç tepelerinin (görünür boy ~70-110 m) üstünde kalsın. */
const ZEMIN_USTU = 0.1
/** Derinlikte kameraya doğru öne çekme (km); ağaç boyunu (~110 m) rahatça aşar. */
const ONE_CEKME = 0.25
/** Başın en yüksek opaklığı. */
const OPAKLIK = 0.95

interface Tane {
  x: number
  z: number
  yas: number
}

export function RuzgarCizgileri({ veri, opaklik }: { veri: OlayVerisi; opaklik: number }) {
  const L = Math.max(veri.genislikKm, veri.yukseklikKm)
  const ref = useRef<Mesh>(null)

  /** Titreşimli ızgara üzerinde başlangıç noktaları ve rastgele evreler. */
  const taneler = useMemo<Tane[]>(() => {
    const r = rastgeleUreteci(11)
    const aralik = ARALIK_L * L
    const nx = Math.max(Math.round(veri.genislikKm / aralik), 1)
    const nz = Math.max(Math.round(veri.yukseklikKm / aralik), 1)
    const liste: Tane[] = []
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        liste.push({
          x: -veri.genislikKm / 2 + (i + 0.5 + (r() - 0.5) * TITRESIM) * (veri.genislikKm / nx),
          z: -veri.yukseklikKm / 2 + (j + 0.5 + (r() - 0.5) * TITRESIM) * (veri.yukseklikKm / nz),
          yas: r() * OMUR,
        })
      }
    }
    return liste
  }, [veri, L])
  const ADET = taneler.length

  const { geometri, konum, renk } = useMemo(() => {
    const kose = ADET * NOKTA * 2
    const konum = new Float32Array(kose * 3)
    const renk = new Float32Array(kose * 4).fill(1)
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

  const malzeme = useMemo(() => {
    const m = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    })
    // Derinlikte kameraya doğru öne çekme: bakış ışını boyunca kaydırıldığı için ekrandaki
    // yer değişmez. Yamaçta öndeki ağaçlar ve küçük tümsekler kuyruğu parça parça kesiyordu;
    // büyük sırtlar yine gizler.
    m.onBeforeCompile = (gs) => {
      gs.vertexShader = gs.vertexShader.replace(
        '#include project_vertex',
        `#include project_vertex
        if (projectionMatrix[2][3] == 0.0) {
          mvPosition.z += ${ONE_CEKME.toFixed(3)};
        } else {
          float uzak = length(mvPosition.xyz);
          mvPosition.xyz *= max(uzak - ${ONE_CEKME.toFixed(3)}, 0.01) / uzak;
        }
        gl_Position = projectionMatrix * mvPosition;`,
      )
    }
    m.customProgramCacheKey = () => 'ruzgar-one-cekme'
    return m
  }, [])

  useEffect(() => () => geometri.dispose(), [geometri])
  useEffect(() => () => malzeme.dispose(), [malzeme])

  const izY = useMemo(() => new Float32Array(NOKTA), [])
  const bakis = useMemo(() => new Vector3(), [])

  useFrame(({ camera, size }, dt) => {
    const mesh = ref.current
    if (!mesh || !mesh.visible) return
    const h = veri.hava(useZaman.getState().t)
    // Rüzgârın estiği yön = geldiği yön + 180°; sahnede x doğu, -z kuzey
    const yon = ((h.ruzgarYonu + 180) * Math.PI) / 180
    const yx = Math.sin(yon)
    const yz = -Math.cos(yon)
    const yol = YOL_L * L * Math.min(Math.max(h.ruzgarKmSa / 20, 0.5), 2)
    const kuyruk = KUYRUK_L * L
    const kabartma = yanginUniformlari.uKabartma.value
    const adim = Math.min(dt, 0.05)

    // Ekranda sabit kalınlık için piksel başına dünya uzunluğu (km)
    const orto = camera instanceof OrthographicCamera
    const ortoKmPx = orto ? 1 / camera.zoom : 0
    const tanYari = camera instanceof PerspectiveCamera ? Math.tan((camera.fov * Math.PI) / 360) : 0
    const { x: kx, y: ky, z: kz } = camera.position
    camera.getWorldDirection(bakis)

    let v = 0
    let c = 0
    for (let i = 0; i < ADET; i++) {
      const p = taneler[i]
      p.yas = (p.yas + adim) % OMUR
      const e = p.yas / OMUR
      const parlaklik = Math.sin(e * Math.PI) * opaklik * OPAKLIK
      const bx = p.x + yx * yol * e
      const bz = p.z + yz * yol * e
      // Kuyruk 3B'de düz bir çizgi: uçlardaki arazi yüksekliğinden doğrusal, ara noktalarda
      // arazi çizgiyi aşıyorsa bütün çizgi o kadar yükselir. Her nokta kendi yüksekliğini
      // alınca eğimli yerlerde kuyruk girintilerde kırılıyordu.
      for (let k = 0; k < NOKTA; k++) {
        const s = k / (NOKTA - 1)
        izY[k] = veri.araziY(bx - yx * kuyruk * s, bz - yz * kuyruk * s) * kabartma
      }
      const y0 = izY[0]
      const y1 = izY[NOKTA - 1]
      let kaldir = 0
      for (let k = 1; k < NOKTA - 1; k++) kaldir = Math.max(kaldir, izY[k] - (y0 + (y1 - y0) * (k / (NOKTA - 1))))
      // Şerit kameraya bakar: genişlik yönü kuyruk doğrultusu ile bakış yönünün dik çarpımı.
      // Yere yatık şerit eğik bakışta ve kameradan öteye eğilen yamaçta 1 pikselin altına
      // inip noktalı, kırık görünüyordu.
      const tx = -yx * kuyruk
      const ty = y1 - y0
      const tz = -yz * kuyruk
      let vx = bakis.x
      let vy = bakis.y
      let vz = bakis.z
      if (!orto) {
        vx = bx - kx
        vy = y0 + kaldir + ZEMIN_USTU - ky
        vz = bz - kz
      }
      let dx = ty * vz - tz * vy
      let dy = tz * vx - tx * vz
      let dz = tx * vy - ty * vx
      const dl = Math.hypot(dx, dy, dz)
      if (dl < 1e-9) {
        // Kuyruk tam kameraya doğru: yatay dik yöne dön
        dx = -yz
        dy = 0
        dz = yx
      } else {
        dx /= dl
        dy /= dl
        dz /= dl
      }
      for (let k = 0; k < NOKTA; k++) {
        const s = k / (NOKTA - 1)
        const x = bx - yx * kuyruk * s
        const z = bz - yz * kuyruk * s
        const y = y0 + (y1 - y0) * s + kaldir + ZEMIN_USTU
        const kmPx = orto ? ortoKmPx : (2 * Math.hypot(x - kx, y - ky, z - kz) * tanYari) / size.height
        // Baş tam kalınlıkta, kuyruk ucu biraz incelir (1 pikselin altına inmeden)
        const w = (KALINLIK_PX / 2) * kmPx * (1 - 0.3 * s)
        konum[v++] = x + dx * w
        konum[v++] = y + dy * w
        konum[v++] = z + dz * w
        konum[v++] = x - dx * w
        konum[v++] = y - dy * w
        konum[v++] = z - dz * w
        const a = parlaklik * (1 - s)
        renk[c + 3] = a
        renk[c + 7] = a
        c += 8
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
