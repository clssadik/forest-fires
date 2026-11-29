import { MapControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { OrthographicCamera as OrtoKamera, PerspectiveCamera as PerspektifKamera, Spherical, Vector3 } from 'three'
import { useHarita } from '../durum/harita'
import type { OlayVerisi } from '../olay/veri'

/**
 * 3B: eğik perspektif kamera. 2B: aynı sahneye tepeden ortografik bakış.
 * Fare, Google Haritalar'daki gibi: sol tuşla sürükleme zeminde kaydırır, sağ tuş (ya da
 * ⇧ Shift / ⌘ / Ctrl + sol tuş; trackpad için kolay yol) 3B'de döndürüp eğer, tekerlek ve
 * iki parmak imlecin olduğu yere yakınlaşır. Döndürme düğmeleri ve pusula `donme` isteği verir.
 * Açılışta tutuşma ile ana yayılım ekseni arasına bakılır. Bakılan nokta karenin biraz dışına (sahte
 * çevre arazisine) çıkabilir, sonra görünmez bir duvara dayanır. "Tutuşmaya git" isteği yumuşak bir uçuşla uygulanır.
 * Her karede pusula yönü, yakınlaştırma ve ölçek harita durumuna yazılır
 * (yalnızca belirgin değişimde, gereksiz yeniden çizimi önlemek için).
 */

/** Açılışta kameranın bakılan noktaya göre konumu (km): kuzeybatıdan, yangını ekrana dolduran yakın ve alçak açı. */
const BASLANGIC_KAYMA = new Vector3(-8.5, 5.8, -8.5)
const FOV = 38
const VARSAYILAN_UZAKLIK = BASLANGIC_KAYMA.length()
const VARSAYILAN_ORTO_ZOOM = 14
/** Bakılan noktanın karenin (model ızgarası) en fazla ne kadar dışına çıkabileceği (km): görünmez duvar. */
const DISARI_KM = 8
/** 2B'de en uzak bakışta ekranın kenarı karenin en fazla bu kadar km dışını gösterir. */
const ORTO_DIS_PAY_KM = 20
/** Odaklanınca yakınlaştırma (varsayılana oran) ve uçuş süresi. */
const ODAK_ZOOM = 1.8
const UCUS_MS = 1200
const DONUS_MS = 450
const EN_DIK = 0.12 // rad; tepeden bakışa en fazla bu kadar yaklaşılır
const EN_EGIK = Math.PI * 0.46 // MapControls'taki maxPolarAngle ile aynı
/** 3B'de bakılan noktaya en yakın uzaklık (km): ağaçlar tek tek seçilsin. */
const EN_YAKIN_KM = 0.35
/** Kameranın altındaki zeminden en az yüksekliği (sahne birimi): yamaçların içine girmesin. */
const ZEMIN_PAYI = 0.06

const yumusat = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/** Bakılan nokta çevresinde küresel koordinatta dönüş (konum doğrusal karışsa yarıçap kısalırdı). */
interface Donus {
  baslangic: number
  teta0: number
  teta1: number
  fi0: number
  fi1: number
}

interface Ucus {
  baslangic: number
  hedef0: Vector3
  hedef1: Vector3
  kamera0: Vector3
  kamera1: Vector3
  zoom0: number
  zoom1: number
}

interface ControlsBenzeri {
  target: Vector3
  update: () => void
}

export function KameraKontrol({ veri }: { veri: OlayVerisi }) {
  const kip = useHarita((d) => d.kip)
  const acilisHedefi = useMemo(() => {
    const t = veri.bilgi.tutusma
    const e = veri.bilgi.eksen?.son ?? t
    const x = t.x + (e.x - t.x) * 0.35
    const z = t.z + (e.z - t.z) * 0.35
    return new Vector3(x, veri.araziY(x, z), z)
  }, [veri])
  // Genel bakış küçük yangında yaklaşır (bkz. OlayVerisi.yanginOlcegi)
  const acilisKaymasi = useMemo(() => BASLANGIC_KAYMA.clone().multiplyScalar(veri.yanginOlcegi), [veri])
  const acilisOrtoZoom = VARSAYILAN_ORTO_ZOOM / veri.yanginOlcegi
  const sinirX = veri.genislikKm / 2 + DISARI_KM
  const sinirZ = veri.yukseklikKm / 2 + DISARI_KM
  const ekran = useThree((d) => d.size)
  const ortoEnAzZoom =
    Math.max(ekran.width, ekran.height) / 2 / (Math.max(veri.genislikKm, veri.yukseklikKm) / 2 + ORTO_DIS_PAY_KM)
  const son = useRef({ zoom: 0, yon: 0, pikselBasinaM: 0 })
  const yon = useRef(new Vector3())
  const ucus = useRef<Ucus | null>(null)
  const kayma = useRef(new Vector3())
  const donus = useRef<Donus | null>(null)
  // Uçuş o anki kameranın konum ve zoom'uyla kurulur; 2B/3B geçişinde yeni kamerada sürmesin.
  useEffect(() => {
    ucus.current = null
    donus.current = null
  }, [kip])
  const kure = useRef(new Spherical())

  useFrame(({ camera, size, controls }) => {
    const kontrol = controls as unknown as ControlsBenzeri | null
    const hedef = kontrol?.target ?? acilisHedefi
    const d = useHarita.getState()

    // "Tutuşmaya git": bakış yönü korunur, bakılan nokta ve uzaklık yumuşakça değişir.
    if (d.odak && kontrol) {
      const hedef1 = new Vector3(d.odak.x, veri.araziY(d.odak.x, d.odak.z), d.odak.z)
      const odakZoom = d.odak.zoom ?? ODAK_ZOOM
      const kamera1 = camera.position.clone().sub(hedef)
      if (camera instanceof PerspektifKamera) kamera1.setLength(VARSAYILAN_UZAKLIK / odakZoom)
      kamera1.add(hedef1)
      const zoom0 = camera instanceof OrtoKamera ? camera.zoom : 1
      ucus.current = {
        baslangic: performance.now(),
        hedef0: hedef.clone(),
        hedef1,
        kamera0: camera.position.clone(),
        kamera1,
        zoom0,
        zoom1: camera instanceof OrtoKamera ? VARSAYILAN_ORTO_ZOOM * odakZoom * 2 : 1,
      }
      d.odakTamamlandi()
    }
    if (d.donme && kontrol && camera instanceof PerspektifKamera) {
      const k0 = kure.current.setFromVector3(yon.current.subVectors(camera.position, hedef))
      // teta = 0: kamera hedefin güneyinde, kuzeye bakıyor. En kısa yönden dön.
      let teta1 = d.donme.kuzey ? 0 : k0.theta + (d.donme.yatay * Math.PI) / 180
      teta1 = k0.theta + Math.atan2(Math.sin(teta1 - k0.theta), Math.cos(teta1 - k0.theta))
      const fi1 = Math.min(Math.max(k0.phi + (d.donme.dikey * Math.PI) / 180, EN_DIK), EN_EGIK)
      donus.current = { baslangic: performance.now(), teta0: k0.theta, teta1, fi0: k0.phi, fi1 }
      d.donmeTamamlandi()
    } else if (d.donme) d.donmeTamamlandi()
    if (donus.current && kontrol) {
      const r = donus.current
      const e = yumusat(Math.min((performance.now() - r.baslangic) / DONUS_MS, 1))
      const k = kure.current.setFromVector3(yon.current.subVectors(camera.position, hedef))
      k.theta = r.teta0 + (r.teta1 - r.teta0) * e
      k.phi = r.fi0 + (r.fi1 - r.fi0) * e
      camera.position.setFromSpherical(k).add(hedef)
      kontrol.update()
      if (e >= 1) donus.current = null
    }
    if (ucus.current && kontrol) {
      const u = ucus.current
      const o = Math.min((performance.now() - u.baslangic) / UCUS_MS, 1)
      const e = yumusat(o)
      kontrol.target.lerpVectors(u.hedef0, u.hedef1, e)
      camera.position.lerpVectors(u.kamera0, u.kamera1, e)
      if (camera instanceof OrtoKamera) {
        camera.zoom = u.zoom0 + (u.zoom1 - u.zoom0) * e
        camera.updateProjectionMatrix()
      }
      kontrol.update()
      if (o >= 1) ucus.current = null
    } else if (kontrol) {
      // Arazi sınırı: bakılan nokta dışarı taşarsa kamera da aynı kadar geri alınır.
      const t = kontrol.target
      kayma.current.set(
        Math.min(Math.max(t.x, -sinirX), sinirX) - t.x,
        0,
        Math.min(Math.max(t.z, -sinirZ), sinirZ) - t.z,
      )
      if (kayma.current.lengthSq() > 0) {
        t.add(kayma.current)
        camera.position.add(kayma.current)
      }
    }

    // Yakın ve alçak bakışta kamera yamacın içine girmesin: zeminin üstüne itilir.
    if (camera instanceof PerspektifKamera) {
      const taban = veri.araziY(camera.position.x, camera.position.z) + ZEMIN_PAYI
      if (camera.position.y < taban) {
        camera.position.y = taban
        kontrol?.update()
      }
    }

    let zoom = 1
    let pikselBasinaM = 1
    if (camera instanceof PerspektifKamera) {
      const uzaklik = camera.position.distanceTo(hedef)
      zoom = VARSAYILAN_UZAKLIK / uzaklik
      pikselBasinaM = (2 * uzaklik * Math.tan((camera.fov * Math.PI) / 360) * 1000) / size.height
    } else if (camera instanceof OrtoKamera) {
      zoom = camera.zoom / VARSAYILAN_ORTO_ZOOM
      pikselBasinaM = 1000 / camera.zoom
    }
    // Ekranın "yukarı" yönünün yatay izdüşümü: hem eğik 3B hem tepeden 2B için kararlı.
    yon.current.set(0, 1, 0).applyQuaternion(camera.quaternion)
    const pusula = ((Math.atan2(yon.current.x, -yon.current.z) * 180) / Math.PI + 360) % 360

    const s = son.current
    if (
      Math.abs(s.zoom - zoom) > 0.01 ||
      Math.abs(s.yon - pusula) > 0.5 ||
      Math.abs(s.pikselBasinaM - pikselBasinaM) / pikselBasinaM > 0.01
    ) {
      son.current = { zoom, yon: pusula, pikselBasinaM }
      d.kameraGuncelle(son.current)
    }
  })

  if (kip === '2B') {
    return (
      <>
        <OrthographicCamera
          makeDefault
          position={[acilisHedefi.x, 200, acilisHedefi.z + 0.001]}
          zoom={acilisOrtoZoom}
          near={1}
          far={600}
        />
        <MapControls
          makeDefault
          target={[acilisHedefi.x, 0, acilisHedefi.z]}
          enableRotate={false}
          screenSpacePanning
          zoomToCursor
          minZoom={ortoEnAzZoom}
          maxZoom={400}
        />
      </>
    )
  }
  return (
    <>
      <PerspectiveCamera makeDefault position={acilisHedefi.clone().add(acilisKaymasi).toArray()} fov={FOV} near={0.1} far={1200} />
      {/* MapControls: sol tuş kaydırır, sağ tuş döndürür; kaydırma zemin düzleminde. */}
      <MapControls
        makeDefault
        target={acilisHedefi.toArray()}
        enableDamping
        dampingFactor={0.12}
        screenSpacePanning={false}
        zoomToCursor
        maxPolarAngle={Math.PI * 0.46}
        minDistance={EN_YAKIN_KM}
        maxDistance={70}
      />
    </>
  )
}
