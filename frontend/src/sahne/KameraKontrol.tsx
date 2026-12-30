import { MapControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { OrthographicCamera as OrtoKamera, PerspectiveCamera as PerspektifKamera, Spherical, Vector3 } from 'three'
import { useHarita } from '../durum/harita'
import { ihaKonumAl, useIha } from '../durum/iha'
import type { OlayVerisi } from '../olay/veri'
import { kadrajHesapla, yanginDikdortgeni, yanginKutusu, type Kutu } from './kadraj'

/**
 * 3B: eğik perspektif kamera. 2B: aynı sahneye tepeden ortografik bakış.
 * Fare, Google Haritalar'daki gibi: sol tuşla sürükleme zeminde kaydırır, sağ tuş (ya da
 * ⇧ Shift / ⌘ / Ctrl + sol tuş; trackpad için kolay yol) 3B'de döndürüp eğer, tekerlek ve
 * iki parmak imlecin olduğu yere yakınlaşır. Döndürme düğmeleri ve pusula `donme` isteği verir.
 * Açılışta yangının bitişteki kapsamı eğik açıyla ekrana sığdırılır (bkz. kadraj). Bakılan nokta karenin biraz dışına (sahte
 * çevre arazisine) çıkabilir, sonra görünmez bir duvara dayanır. "Tutuşmaya git" isteği yumuşak bir uçuşla uygulanır.
 * Her karede pusula yönü, yakınlaştırma ve ölçek harita durumuna yazılır
 * (yalnızca belirgin değişimde, gereksiz yeniden çizimi önlemek için).
 */

/** Zoom göstergesinin ve odak uzaklığının ölçüsü (km): eski açılış uzaklığı. */
const VARSAYILAN_UZAKLIK = Math.hypot(8.5, 5.8, 8.5)
const FOV = 38
/** Genel bakışın yataydan eğimi (derece). */
const GENEL_EGIM = 32
/** Genel bakış ana yayılım yönüne bu kadar (derece) açıyla bakar: eksen ekranda çapraz okunsun. */
const GENEL_YON_SAPMASI = 30
/** Eksen yoksa bakış yönü: kuzeybatıdan güneydoğuya. */
const VARSAYILAN_YON = { x: 1, z: 1 }
/** 2B genel bakışta kutunun kaplayacağı ekran oranı (en, boy). */
const ORTO_DOLULUK = [0.86, 0.74]
const EN_UZAK_KM = 45
const VARSAYILAN_ORTO_ZOOM = 14
/** Bakılan noktanın karenin (model ızgarası) en fazla ne kadar dışına çıkabileceği (km): görünmez duvar. */
const DISARI_KM = 3
/** 2B'de en uzak bakışta ekranın kenarı karenin en fazla bu kadar km dışını gösterir. */
const ORTO_DIS_PAY_KM = 6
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
  const kutu = useMemo(() => yanginKutusu(veri), [veri])
  // Bakış yönü: ana eksen, kuzeye doğru biraz döndürülmüş.
  const genelYon = useMemo(() => {
    const e = veri.bilgi.eksen
    const dx = e ? e.son.x - e.bas.x : 0
    const dz = e ? e.son.z - e.bas.z : 0
    if (Math.hypot(dx, dz) < 1e-3) return VARSAYILAN_YON
    const a = Math.atan2(dz, dx)
    const sapma = (GENEL_YON_SAPMASI * Math.PI) / 180
    // İki yandan kuzeyi (−z) ekranın üstüne daha yakın getireni seç.
    const b = Math.sin(a - sapma) < Math.sin(a + sapma) ? a - sapma : a + sapma
    return { x: Math.cos(b), z: Math.sin(b) }
  }, [veri])
  const ekran = useThree((d) => d.size)
  const getir = useThree((d) => d.get)
  const koseler = useMemo(() => yanginDikdortgeni(veri, genelYon), [veri, genelYon])
  // Açılış kadrajı yalnızca bağlanırken kurulur (ekran boyu değişince kamera yerinden oynamasın).
  const acilis = useMemo(() => {
    const boyut = getir().size
    return kadrajHesapla({
      koseler,
      y: veri.araziY((kutu.x0 + kutu.x1) / 2, (kutu.z0 + kutu.z1) / 2),
      fovDerece: FOV,
      enBoy: boyut.width / Math.max(boyut.height, 1),
      egimDerece: GENEL_EGIM,
      yon: genelYon,
      enYakin: EN_YAKIN_KM,
      enUzak: EN_UZAK_KM,
    })
  }, [veri, kutu, koseler, genelYon, getir])
  const acilisHedefi = acilis.hedef
  const kutuMerkezi = new Vector3((kutu.x0 + kutu.x1) / 2, 0, (kutu.z0 + kutu.z1) / 2)
  const acilisOrtoZoom = useMemo(() => ortoKadrajZoom(kutu, getir().size), [kutu, getir])
  const sinirX = veri.genislikKm / 2 + DISARI_KM
  const sinirZ = veri.yukseklikKm / 2 + DISARI_KM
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
      // Seçili İHA takibi: hedefi ve kamerayı İHA'nın konumuna yumuşakça kaydırır.
      const { etkin: ihaEtkin, takipId } = useIha.getState()
      const ihaK = ihaEtkin && takipId !== null ? ihaKonumAl(takipId) : undefined
      if (ihaK) {
        const dx = (ihaK.x - kontrol.target.x) * 0.12
        const dy = (ihaK.y * 0.65 - kontrol.target.y) * 0.12
        const dz = (ihaK.z - kontrol.target.z) * 0.12
        kontrol.target.x += dx
        kontrol.target.y += dy
        kontrol.target.z += dz
        camera.position.x += dx
        camera.position.y += dy
        camera.position.z += dz
        kontrol.update()
      }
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
      d.kameraGuncelle({ yon: pusula, pikselBasinaM })
    }
  })

  if (kip === '2B') {
    return (
      <>
        <OrthographicCamera
          makeDefault
          position={[kutuMerkezi.x, 200, kutuMerkezi.z + 0.001]}
          zoom={acilisOrtoZoom}
          near={1}
          far={600}
        />
        <MapControls
          makeDefault
          target={[kutuMerkezi.x, 0, kutuMerkezi.z]}
          enableRotate={false}
          screenSpacePanning
          zoomToCursor
          zoomSpeed={1.4}
          minZoom={ortoEnAzZoom}
          maxZoom={400}
        />
      </>
    )
  }
  return (
    <>
      <PerspectiveCamera makeDefault position={acilis.kamera.toArray()} fov={FOV} near={0.1} far={1200} />
      {/* MapControls: sol tuş kaydırır, sağ tuş döndürür; kaydırma zemin düzleminde. */}
      <MapControls
        makeDefault
        target={acilisHedefi.toArray()}
        enableDamping
        dampingFactor={0.12}
        screenSpacePanning={false}
        zoomToCursor
        zoomSpeed={1.4}
        maxPolarAngle={Math.PI * 0.46}
        minDistance={EN_YAKIN_KM}
        maxDistance={EN_UZAK_KM}
      />
    </>
  )
}

/** 2B'de kutuyu ekrana sığdıran ortografik zoom (km başına piksel). */
function ortoKadrajZoom(kutu: Kutu, ekran: { width: number; height: number }) {
  const en = Math.max(kutu.x1 - kutu.x0, 0.5)
  const boy = Math.max(kutu.z1 - kutu.z0, 0.5)
  return Math.min((ekran.width * ORTO_DOLULUK[0]) / en, (ekran.height * ORTO_DOLULUK[1]) / boy)
}
