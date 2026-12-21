import { Html, Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, type Group, type InstancedMesh, Matrix4 } from 'three'
import {
  aktifPencere,
  ihaKonumlariTemizle,
  ihaKonumYaz,
  rotaAnlikDurum,
  useIha,
} from '../durum/iha'
import { useZaman } from '../durum/zaman'
import type { IhaPencere } from '../olay/api'
import type { OlayVerisi } from '../olay/veri'
import { yanginUniformlari as U } from './yanginMalzemesi'

const SAAT = 3_600_000
/** Duraklatılmışken devriye hızı: 1 gerçek saniyede kaç simülasyon dakikası ilerlenir. */
const DEVRIYE_DK_SN = 0.75

/**
 * 3B sahnedeki Sanal İHA filosu:
 * - Planlı rota çizgileri (İHA başına renk kodlu),
 * - Sabit kanatlı keşif İHA modelleri (tıklayınca 3B takip kamerası),
 * - Yerde sensör tarama konisi ve iz halkası,
 * - Tespit edilen sıcak noktalar ve güvenli üs işareti.
 */
export function IhaFilosu({ veri, kabartma }: { veri: OlayVerisi; kabartma: number }) {
  const etkin = useIha((d) => d.etkin)
  const paket = useIha((d) => d.veri)
  const ihaSayisi = useIha((d) => d.ihaSayisi)
  const algoritma = useIha((d) => d.algoritma)
  const takipId = useIha((d) => d.takipId)
  const yukle = useIha((d) => d.yukle)
  const takipDegistir = useIha((d) => d.takipDegistir)
  const zaman = useZaman((d) => d.t)

  const ad = veri.bilgi.ad
  useEffect(() => {
    if (etkin) void yukle(ad)
    else ihaKonumlariTemizle()
  }, [etkin, ad, ihaSayisi, algoritma, yukle])

  const gecenSaat = Math.max((zaman - veri.tutusmaMs) / SAAT, 0)
  const pencere = useMemo(
    () => (etkin && paket ? aktifPencere(paket, gecenSaat) : null),
    [etkin, paket, gecenSaat],
  )

  if (!etkin || !paket || !pencere) return null

  return (
    <IhaPencereSahnesi
      veri={veri}
      paket={paket}
      pencere={pencere}
      kabartma={kabartma}
      takipId={takipId}
      onTakip={takipDegistir}
    />
  )
}

function IhaPencereSahnesi({
  veri,
  paket,
  pencere,
  kabartma,
  takipId,
  onTakip,
}: {
  veri: OlayVerisi
  paket: NonNullable<ReturnType<typeof useIha.getState>['veri']>
  pencere: IhaPencere
  kabartma: number
  takipId: number | null
  onTakip: (id: number) => void
}) {
  const irtifaKm = Math.max(paket.profil.irtifa_m / 1000, 0.18)
  const taramaYaricapKm = Math.max(paket.profil.gorus_genisligi_m / 2000, 0.15)
  const olcek = Math.max(0.22, Math.min(veri.yanginOlcegi * 0.42, 0.55))

  const ihaRefs = useRef<(Group | null)[]>([])
  const izRefs = useRef<(Group | null)[]>([])
  const sicakRef = useRef<InstancedMesh | null>(null)
  const devriyeDkRef = useRef(0)

  // Rota çizgileri: pencere değişince bir kez kurulur
  const rotaCizgileri = useMemo(
    () =>
      pencere.ihalar.map((iha) =>
        iha.yol.map(([x, z]): [number, number, number] => [
          x,
          veri.araziY(x, z) * kabartma + irtifaKm,
          z,
        ]),
      ),
    [pencere, veri, kabartma, irtifaKm],
  )

  // Sıcak nokta tespitleri (InstancedMesh)
  useEffect(() => {
    const mesh = sicakRef.current
    if (!mesh) return
    const m = new Matrix4()
    const renk = new Color('#fbbf24')
    const r = Math.max(0.055, olcek * 0.16)
    pencere.sicak_noktalar.forEach(([x, z], i) => {
      const y = veri.araziY(x, z) * kabartma + 0.03
      m.makeTranslation(x, y, z).multiply(new Matrix4().makeScale(r, r, r))
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, renk)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [pencere, veri, kabartma, olcek])

  useFrame((_, dt) => {
    const { oynatiliyor, t } = useZaman.getState()
    const k = U.uKabartma.value
    if (oynatiliyor) {
      const pencereBasMs = veri.tutusmaMs + pencere.saat * SAAT
      devriyeDkRef.current = Math.max((t - pencereBasMs) / 60_000, 0)
    } else {
      devriyeDkRef.current += Math.min(dt, 0.1) * DEVRIYE_DK_SN
    }

    pencere.ihalar.forEach((iha, i) => {
      // Her İHA faz kaydırması olmadan kendi gerçek görev zamanında uçar
      const durum = rotaAnlikDurum(iha, devriyeDkRef.current)
      const zeminY = veri.araziY(durum.x, durum.z) * k
      const y = zeminY + irtifaKm

      const grp = ihaRefs.current[i]
      if (grp) {
        grp.position.set(durum.x, y, durum.z)
        grp.rotation.set(0, durum.yonRad, 0)
      }
      const iz = izRefs.current[i]
      if (iz) {
        iz.position.set(durum.x, zeminY + 0.025, durum.z)
      }
      ihaKonumYaz(iha.id, {
        x: durum.x,
        y,
        z: durum.z,
        yonRad: durum.yonRad,
        batarya: durum.batarya,
        durum: durum.durum,
      })
    })
  })

  const usY = veri.araziY(paket.us.x, paket.us.z) * kabartma

  return (
    <group name="iha-filosu">
      {/* Güvenli İHA üssü işareti */}
      <group position={[paket.us.x, usY + 0.04, paket.us.z]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[olcek * 0.45, olcek * 0.65, 24]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.85} depthWrite={false} />
        </mesh>
        <mesh position={[0, olcek * 0.4, 0]}>
          <cylinderGeometry args={[olcek * 0.06, olcek * 0.06, olcek * 0.8, 8]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.7} />
        </mesh>
      </group>

      {/* Planlı rotalar */}
      {pencere.ihalar.map((iha, i) =>
        rotaCizgileri[i].length >= 2 ? (
          <Line
            key={`rota-${iha.id}`}
            points={rotaCizgileri[i]}
            color={iha.renk}
            lineWidth={takipId === iha.id ? 2.4 : 1.3}
            transparent
            opacity={takipId === null || takipId === iha.id ? 0.78 : 0.28}
          />
        ) : null,
      )}

      {/* İHA 3B gövdeleri + sensör tarama konileri */}
      {pencere.ihalar.map((iha, i) => {
        const secili = takipId === iha.id
        return (
          <group key={`iha-${iha.id}`}>
            <group
              ref={(el) => {
                ihaRefs.current[i] = el
              }}
              onClick={(e) => {
                e.stopPropagation()
                onTakip(iha.id)
              }}
            >
              {/* Sabit kanatlı keşif İHA silüeti (+z ileri) */}
              <group scale={olcek}>
                {/* Gövde */}
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <coneGeometry args={[0.16, 0.95, 6]} />
                  <meshStandardMaterial color="#ffffff" emissive={iha.renk} emissiveIntensity={secili ? 1.4 : 0.7} />
                </mesh>
                {/* Ana kanat */}
                <mesh position={[0, 0, -0.05]}>
                  <boxGeometry args={[1.35, 0.04, 0.24]} />
                  <meshStandardMaterial color={iha.renk} emissive={iha.renk} emissiveIntensity={0.45} />
                </mesh>
                {/* Kuyruk kanadı */}
                <mesh position={[0, 0.06, -0.4]}>
                  <boxGeometry args={[0.45, 0.04, 0.12]} />
                  <meshStandardMaterial color="#e5e7eb" emissive={iha.renk} emissiveIntensity={0.35} />
                </mesh>
                {/* Parlayan konum ışığı */}
                <mesh position={[0, 0.14, 0]}>
                  <sphereGeometry args={[0.1, 8, 8]} />
                  <meshBasicMaterial color={iha.renk} toneMapped={false} />
                </mesh>
              </group>

              {/* Harita üstü çağrı adı ve irtifa etiketi (FireTrace stili) */}
              <Html
                position={[0, olcek * 0.45, 0]}
                center
                distanceFactor={14}
                zIndexRange={[10, 0]}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onTakip(iha.id)
                  }}
                  className={`pointer-events-auto flex items-center gap-1.5 border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap backdrop-blur-sm transition-colors ${
                    secili
                      ? 'border-ates bg-black/90 text-white'
                      : 'border-white/20 bg-black/75 text-white/90 hover:border-white/50'
                  }`}
                >
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: iha.renk }} />
                  <span className="font-baslik font-semibold">{iha.ad}</span>
                  <span className="text-white/55 tabular-nums">{paket.profil.irtifa_m} m</span>
                </button>
              </Html>

              {/* Aşağı bakan saydam sensör tarama konisi */}
              <mesh position={[0, -irtifaKm * 0.5, 0]}>
                <coneGeometry args={[taramaYaricapKm, irtifaKm, 20, 1, true]} />
                <meshBasicMaterial
                  color={iha.renk}
                  transparent
                  opacity={secili ? 0.18 : 0.09}
                  depthWrite={false}
                />
              </mesh>
            </group>

            {/* Yerdeki sensör tarama izi halkası */}
            <group
              ref={(el) => {
                izRefs.current[i] = el
              }}
            >
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[taramaYaricapKm * 0.88, taramaYaricapKm, 28]} />
                <meshBasicMaterial
                  color={iha.renk}
                  transparent
                  opacity={secili ? 0.75 : 0.4}
                  depthWrite={false}
                />
              </mesh>
            </group>
          </group>
        )
      })}

      {/* Tespit edilen sıcak noktalar */}
      {pencere.sicak_noktalar.length > 0 && (
        <instancedMesh
          ref={sicakRef}
          args={[undefined, undefined, pencere.sicak_noktalar.length]}
          frustumCulled={false}
        >
          <sphereGeometry args={[1, 8, 8]} />
          <meshBasicMaterial color="#fbbf24" toneMapped={false} transparent opacity={0.85} />
        </instancedMesh>
      )}
    </group>
  )
}
