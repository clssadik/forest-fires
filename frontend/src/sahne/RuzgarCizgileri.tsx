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
 * Ölçüler taslaktan alındı ve haritanın uzun kenarına (L) oranlandı. Taneler yumuşak bir
 * tavanda (`tavanOlustur`) yatay uçar: araziyi izleyen, yamaca eğilen ya da araziyle inip
 * çıkan kuyruklar eğimli yerlerde kırık görünüyor, öndeki ağaç ve sırtlar onları kesip
 * titretiyordu. Şerit kameraya bakar ve ekranda sabit
 * piksel genişliğindedir; ortası dolu, kenarları saydam olduğu için hareket ederken
 * pikseller arasında atlamaz.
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
/** Ekranda toplam kalınlık (piksel); kenarlara doğru saydamlaşır. */
const KALINLIK_PX = 3
/** Tavanın üstündeki pay (km); ağaç tepelerini (~110 m) aşar. */
const TEPE_USTU = 0.15
/** Başın en yüksek opaklığı. */
const OPAKLIK = 0.95
/** Kesit başına köşe: sol kenar, orta, sağ kenar. */
const KESIT = 3

interface Tane {
  x: number
  z: number
  yas: number
}

/** Tavan ızgarasının uzun kenarındaki hücre sayısı. */
const TAVAN_HUCRE = 96
/** Tavanın baktığı çevre yarıçapı (km): bu yarıçaptaki en yüksek noktanın üstünden geçer. */
const TAVAN_YARICAP_KM = 3

export interface Tavan {
  /** Kabartmasız sahne yüksekliği (x, z) noktasında; bilineer. */
  y(x: number, z: number): number
}

/**
 * Yumuşak tavan: her hücrede çevredeki `TAVAN_YARICAP_KM` içindeki en yüksek arazi, sonra
 * iki kez aynı yarıçapta kutu süzgeci. Yalnız büyük ölçekli dağ yapısını izler; yamaç,
 * sırt ve vadi ayrıntısı yoktur, bu yüzden üstünde uçan taneler eğimden etkilenmez.
 * Tek sabit yükseklik olmaz: yakından 3B bakışta kamera en yüksek tepenin altına iniyor,
 * taneler kameranın üstünde kalıp kayboluyordu.
 */
export function tavanOlustur(veri: OlayVerisi): Tavan {
  const enUzun = Math.max(veri.genislikKm, veri.yukseklikKm)
  const adim = enUzun / TAVAN_HUCRE
  const nx = Math.max(Math.round(veri.genislikKm / adim), 1) + 1
  const nz = Math.max(Math.round(veri.yukseklikKm / adim), 1) + 1
  const ham = new Float32Array(nx * nz)
  for (let i = 0; i < nz; i++) {
    const z = (i / (nz - 1) - 0.5) * veri.yukseklikKm
    for (let j = 0; j < nx; j++) ham[i * nx + j] = veri.araziY((j / (nx - 1) - 0.5) * veri.genislikKm, z)
  }
  const r = Math.max(Math.round(TAVAN_YARICAP_KM / adim), 1)
  // Ayrılabilir süzgeç: önce satır, sonra sütun boyunca
  const suz = (kaynak: Float32Array, birlestir: 'max' | 'ort') => {
    const ara = new Float32Array(kaynak.length)
    const son = new Float32Array(kaynak.length)
    const uygula = (girdi: Float32Array, cikti: Float32Array, yatay: boolean) => {
      const dis = yatay ? nz : nx
      const ic = yatay ? nx : nz
      for (let a = 0; a < dis; a++) {
        for (let b = 0; b < ic; b++) {
          let deger = birlestir === 'max' ? -Infinity : 0
          let sayi = 0
          for (let d = Math.max(b - r, 0); d <= Math.min(b + r, ic - 1); d++) {
            const h = girdi[yatay ? a * nx + d : d * nx + a]
            if (birlestir === 'max') deger = Math.max(deger, h)
            else deger += h
            sayi++
          }
          cikti[yatay ? a * nx + b : b * nx + a] = birlestir === 'max' ? deger : deger / sayi
        }
      }
    }
    uygula(kaynak, ara, true)
    uygula(ara, son, false)
    return son
  }
  let alan = suz(ham, 'max')
  alan = suz(alan, 'ort')
  alan = suz(alan, 'ort')
  // Süzgeç tepeleri biraz bastırır; hiçbir yerde arazinin altına inmesin
  for (let k = 0; k < alan.length; k++) alan[k] = Math.max(alan[k], ham[k])
  return {
    y(x, z) {
      const j = Math.min(Math.max((x / veri.genislikKm + 0.5) * (nx - 1), 0), nx - 1)
      const i = Math.min(Math.max((z / veri.yukseklikKm + 0.5) * (nz - 1), 0), nz - 1)
      const j0 = Math.min(Math.floor(j), Math.max(nx - 2, 0))
      const i0 = Math.min(Math.floor(i), Math.max(nz - 2, 0))
      const j1 = Math.min(j0 + 1, nx - 1)
      const i1 = Math.min(i0 + 1, nz - 1)
      const a = i - i0
      const b = j - j0
      const ust = alan[i0 * nx + j0] * (1 - b) + alan[i0 * nx + j1] * b
      const alt = alan[i1 * nx + j0] * (1 - b) + alan[i1 * nx + j1] * b
      return ust * (1 - a) + alt * a
    },
  }
}

export function RuzgarCizgileri({ veri, opaklik }: { veri: OlayVerisi; opaklik: number }) {
  const L = Math.max(veri.genislikKm, veri.yukseklikKm)
  const ref = useRef<Mesh>(null)
  const tavan = useMemo(() => tavanOlustur(veri), [veri])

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

  // Her tane: baş ve kuyruk ucu, ikisinde de üç köşeli kesit; iki dörtgen şerit
  const { geometri, konum, renk } = useMemo(() => {
    const kose = ADET * 2 * KESIT
    const konum = new Float32Array(kose * 3)
    const renk = new Float32Array(kose * 4).fill(1)
    const indeks = new Uint32Array(ADET * 12)
    for (let i = 0; i < ADET; i++) {
      const b = i * 2 * KESIT
      const u = b + KESIT
      indeks.set([b, u, b + 1, b + 1, u, u + 1, b + 1, u + 1, b + 2, b + 2, u + 1, u + 2], i * 12)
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
      // Kuyruk yatay: yükseklik kuyruğun ortasındaki tavandan
      const y = tavan.y(bx - yx * kuyruk * 0.5, bz - yz * kuyruk * 0.5) * kabartma + TEPE_USTU
      // Şerit kameraya bakar: genişlik yönü kuyruk doğrultusu (yatay) ile bakış yönünün dik çarpımı
      let vx = bakis.x
      let vy = bakis.y
      let vz = bakis.z
      if (!orto) {
        vx = bx - kx
        vy = y - ky
        vz = bz - kz
      }
      let dx = -yz * vy
      let dy = yz * vx - yx * vz
      let dz = yx * vy
      const dl = Math.hypot(dx, dy, dz)
      if (dl < 1e-9) {
        dx = -yz
        dy = 0
        dz = yx
      } else {
        dx /= dl
        dy /= dl
        dz /= dl
      }
      for (let k = 0; k < 2; k++) {
        const x = bx - yx * kuyruk * k
        const z = bz - yz * kuyruk * k
        const kmPx = orto ? ortoKmPx : (2 * Math.hypot(x - kx, y - ky, z - kz) * tanYari) / size.height
        // Baş tam kalınlıkta, kuyruk ucu biraz incelir
        const w = (KALINLIK_PX / 2) * kmPx * (1 - 0.3 * k)
        const a = parlaklik * (1 - k)
        for (let q = -1; q <= 1; q++) {
          konum[v++] = x + dx * w * q
          konum[v++] = y + dy * w * q
          konum[v++] = z + dz * w * q
          renk[c + 3] = q === 0 ? a : 0
          c += 4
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
