import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BufferAttribute, BufferGeometry, Group, MeshBasicMaterial, Vector3 } from 'three'
import { gunAySaat } from '../bicim'
import { useZaman } from '../durum/zaman'
import type { OlayVerisi } from '../olay/veri'
import { Etiket } from './Etiket'
import { sonGecilenSaat, yazilacakEtiketler } from './etiketYerlesimi'

/**
 * Ana yayılım ekseni (tutuşmadan, model alanı gerçek alana eşitlendiğinde en uzak yanmış noktaya):
 * cephenin geçtiği kısım araziye serili kalın turuncu çizgi ve yön okları, kalan kısım soluk kesikli
 * çizgi. Eksen üzerinde izokron duraklarında tarihli işaretler, tutuşmada başlangıç işareti
 * (docs/02 §4.4). Hepsi global zamana göre görünür/gizlenir.
 */

/** Çizginin araziden yüksekliği (sahne birimi). */
const YUKSELTI = 0.06
/** Etiket bağlantı noktasının araziden yüksekliği. */
const ETIKET_YUKSELTI = 0.12
const SAAT = 3_600_000
/** Etiketlenen izokronlar (tutuşmadan sonra saat). */
const IZOKRON_SAATLERI = [6, 12, 24, 48, 96]
const RENK = '#ff7a1a'
const GOLGE = '#2b0f04'
/** Eksen boyunca ok sayısı (eşit aralıklı). */
const OK_SAYISI = 5
/** Okun boyu, kameraya uzaklığın oranı: ekranda hep aynı büyüklükte okunur. */
const OK_ORANI = 0.024
const A = new Vector3()

/** Yerel +x yönünü gösteren düz ok başı (xz düzleminde, boyu 1). */
function okGeometrisi() {
  const g = new BufferGeometry()
  // prettier-ignore
  const v = new Float32Array([
    0.6, 0, 0,   -0.4, 0, -0.5,   -0.15, 0, 0,
    0.6, 0, 0,   -0.15, 0, 0,     -0.4, 0, 0.5,
  ])
  g.setAttribute('position', new BufferAttribute(v, 3))
  return g
}

export function YayilimIsaretleri({ veri, kabartma }: { veri: OlayVerisi; kabartma: number }) {
  const { t } = useTranslation()
  const uzunluk = veri.bilgi.eksen?.uzunluk_km ?? 0
  // Çizgiyi her karede değil, cephe ~150 m ilerledikçe yeniden kur.
  const cephe = useZaman((d) => Math.round(veri.eksendeCepheKm(d.t) / 0.15) * 0.15)
  const zaman = useZaman((d) => d.t)
  const y = (x: number, z: number) => veri.araziY(x, z) * kabartma

  // Çizgi araziye serilir: yarım hücrede bir örnek, sırtları kesmesin.
  const { gecmis, gelecek } = useMemo(() => {
    const adim = veri.hucreKm / 2
    const noktalar = (km0: number, km1: number) => {
      const adet = Math.max(Math.ceil((km1 - km0) / adim), 1)
      return Array.from({ length: adet + 1 }, (_, i) => {
        const p = veri.eksenNoktasi(km0 + ((km1 - km0) * i) / adet)
        return [p.x, veri.araziY(p.x, p.z) * kabartma + YUKSELTI, p.z] as [number, number, number]
      })
    }
    return {
      gecmis: cephe > 0 ? noktalar(0, cephe) : null,
      gelecek: cephe < uzunluk - 0.2 ? noktalar(cephe, uzunluk) : null,
    }
  }, [cephe, kabartma, veri, uzunluk])

  // Yön okları: eksen boyunca, yamaç eğimine yatırılmış.
  const oklar = useMemo(() => {
    const e = veri.bilgi.eksen
    if (!e || uzunluk <= 0) return []
    const yon = -Math.atan2(e.son.z - e.bas.z, e.son.x - e.bas.x)
    const d = Math.min(0.3, uzunluk / 40)
    return Array.from({ length: OK_SAYISI }, (_, i) => {
      const km = (uzunluk * (i + 1)) / (OK_SAYISI + 1)
      const p = veri.eksenNoktasi(km)
      const p0 = veri.eksenNoktasi(km - d)
      const p1 = veri.eksenNoktasi(km + d)
      const egim = Math.atan2(veri.araziY(p1.x, p1.z) * kabartma - veri.araziY(p0.x, p0.z) * kabartma, 2 * d)
      const konum: [number, number, number] = [p.x, veri.araziY(p.x, p.z) * kabartma + YUKSELTI * 2, p.z]
      return { km, konum, yon, egim }
    })
  }, [veri, uzunluk, kabartma])
  const ok = useMemo(() => {
    const geometri = okGeometrisi()
    const ortak = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false }
    return {
      geometri,
      ic: new MeshBasicMaterial({ color: RENK, ...ortak }),
      dis: new MeshBasicMaterial({ color: GOLGE, opacity: 0.55, ...ortak }),
    }
  }, [])
  useEffect(
    () => () => {
      ok.geometri.dispose()
      ok.ic.dispose()
      ok.dis.dispose()
    },
    [ok],
  )
  const okGruplari = useRef<(Group | null)[]>([])

  const izokronlar = useMemo(
    () =>
      IZOKRON_SAATLERI.filter((s) => s < veri.bitisSaat).flatMap((saat) => {
        const p = veri.eksenIzokronu(saat)
        return p ? [{ saat, p }] : []
      }),
    [veri],
  )
  const gecen = (zaman - veri.tutusmaMs) / SAAT
  const sonSaat = sonGecilenSaat(
    izokronlar.map((k) => k.saat),
    gecen,
  )
  const tutusma = veri.bilgi.tutusma
  const basladi = zaman >= veri.tutusmaMs

  // Etiketler ekranda çakışırsa önceliği düşük olan yazılmaz: tutuşma, son durak, sonra geriye doğru.
  const [yazilan, setYazilan] = useState<boolean[]>([])
  const sonYazilan = useRef('')
  useFrame(({ camera, size }) => {
    // Ok boyu kameraya uzaklıkla ölçeklenir.
    for (let i = 0; i < oklar.length; i++) {
      const g = okGruplari.current[i]
      if (!g) continue
      const o = oklar[i]
      g.visible = o.km + 0.3 < cephe
      const olcek = Math.min(Math.max(camera.position.distanceTo(g.position) * OK_ORANI, 0.04), uzunluk / 12)
      g.scale.setScalar(olcek)
    }

    const ekran = (x: number, z: number) => {
      A.set(x, y(x, z) + ETIKET_YUKSELTI, z).project(camera)
      return A.z > 1 ? null : { x: ((A.x + 1) / 2) * size.width, y: ((1 - A.y) / 2) * size.height }
    }
    const sira = [...izokronlar].reverse()
    const konumlar = [
      basladi ? ekran(tutusma.x, tutusma.z) : null,
      ...sira.map((k) => (k.saat <= gecen ? ekran(k.p.x, k.p.z) : null)),
    ]
    const sonuc = yazilacakEtiketler(konumlar)
    const anahtar = sonuc.map(Number).join('')
    if (anahtar !== sonYazilan.current) {
      sonYazilan.current = anahtar
      setYazilan(sonuc)
    }
  })
  const izokronYazilir = (saat: number) => {
    const i = izokronlar.length - 1 - izokronlar.findIndex((k) => k.saat === saat)
    return yazilan[i + 1] ?? false
  }
  const tutusmaYazilir = yazilan[0] ?? true

  return (
    <group>
      {gelecek && (
        <Line
          points={gelecek}
          color="#ffc27a"
          lineWidth={2.5}
          dashed
          dashSize={Math.max(uzunluk / 90, 0.08)}
          gapSize={Math.max(uzunluk / 130, 0.06)}
          transparent
          opacity={0.6}
        />
      )}
      {gecmis && (
        <>
          <Line points={gecmis} color={GOLGE} lineWidth={8} transparent opacity={0.45} />
          <Line points={gecmis} color={RENK} lineWidth={4.5} />
        </>
      )}
      {oklar.map((o, i) => (
        <group
          key={o.km}
          ref={(g) => {
            okGruplari.current[i] = g
          }}
          position={o.konum}
          rotation={[0, o.yon, o.egim]}
          visible={false}
        >
          <mesh geometry={ok.geometri} material={ok.dis} scale={1.45} renderOrder={6} />
          <mesh geometry={ok.geometri} material={ok.ic} position={[0.05, 0, 0]} renderOrder={7} />
        </group>
      ))}

      {/* Hepsi sürekli bağlı kalır, yalnızca görünürlük değişir (drei Html'in yeniden bağlanma yarışından kaçınmak için). */}
      {izokronlar.map(({ saat, p }) => {
        const an = veri.tutusmaMs + saat * SAAT
        return (
          <Etiket key={saat} position={[p.x, y(p.x, p.z) + ETIKET_YUKSELTI, p.z]} zIndexRange={[19, 0]}>
            <div className={`pointer-events-none relative ${an <= zaman ? '' : 'invisible'}`}>
              <span className="absolute -top-[6px] -left-[6px] size-[12px] rotate-45 rounded-[2px] border-2 border-white bg-[#ff7a1a] shadow-[0_1px_4px_rgba(0,0,0,0.6)]" />
              {izokronYazilir(saat) && (
                <div
                  className={`absolute top-[-10px] left-[12px] rounded-[4px] bg-black/70 px-1.5 py-[1px] whitespace-nowrap text-white ring-1 ring-white/10 tabular-nums ${saat === sonSaat ? 'text-[12.5px]' : 'text-[11px] opacity-85'}`}
                >
                  {saat === sonSaat ? `${t('harita.izokron', { saat })}, ${gunAySaat(an)}` : gunAySaat(an)}
                </div>
              )}
            </div>
          </Etiket>
        )
      })}
      <Etiket
        key="tutusma"
        position={[tutusma.x, y(tutusma.x, tutusma.z) + ETIKET_YUKSELTI, tutusma.z]}
        zIndexRange={[20, 0]}
      >
        <div className={`pointer-events-none relative ${basladi ? '' : 'invisible'}`}>
          <span className="absolute -top-[7px] -left-[7px] size-[14px] rounded-full border-2 border-white bg-ates shadow-[0_0_14px_6px_rgba(255,170,60,0.75)]" />
          {tutusmaYazilir && (
            <div className="absolute top-[-14px] left-[14px] rounded-[4px] bg-black/75 ring-1 ring-white/10 px-2 py-1 text-[14px] leading-[18px] whitespace-nowrap text-white">
              {t('harita.tutusma')}
              <br />
              {gunAySaat(veri.tutusmaMs)}
            </div>
          )}
        </div>
      </Etiket>
    </group>
  )
}
