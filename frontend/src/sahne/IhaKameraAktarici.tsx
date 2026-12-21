import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  MathUtils,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import {
  ihaKameraTelemetriYaz,
  ihaKameraTuvalAl,
  ihaKonumAl,
  useIha,
} from '../durum/iha'
import { useZaman } from '../durum/zaman'
import type { OlayVerisi } from '../olay/veri'
import { yanginUniformlari as U } from './yanginMalzemesi'

const GEN = 960
const YUK = 540
const KARE_ARALIGI_MS = 45 // ~22 fps canlı HD İHA video akışı
const SAAT = 3_600_000

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  uniform sampler2D uKaynak;
  uniform int uMod; // 0: EO, 1: IR Ironbow, 2: IR White Hot
  varying vec2 vUv;

  vec3 ironbow(float t) {
    t = clamp(t, 0.0, 1.0);
    vec3 c0 = vec3(0.05, 0.02, 0.18);
    vec3 c1 = vec3(0.29, 0.06, 0.48);
    vec3 c2 = vec3(0.68, 0.12, 0.44);
    vec3 c3 = vec3(0.95, 0.40, 0.09);
    vec3 c4 = vec3(0.99, 0.84, 0.20);
    vec3 c5 = vec3(1.00, 1.00, 0.96);
    if (t < 0.22) return mix(c0, c1, t / 0.22);
    if (t < 0.46) return mix(c1, c2, (t - 0.22) / 0.24);
    if (t < 0.68) return mix(c2, c3, (t - 0.46) / 0.22);
    if (t < 0.87) return mix(c3, c4, (t - 0.68) / 0.19);
    return mix(c4, c5, (t - 0.87) / 0.13);
  }

  void main() {
    // WebGL readPixels alttan üste okur; Canvas2D üstten alta yazar -> Y eksenini çevir
    vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
    vec3 lin = max(texture2D(uKaynak, uv).rgb, 0.0);
    // WebGLRenderTarget lineer uzaydadır -> sRGB gama dönüşümü
    vec3 srgb = pow(lin, vec3(1.0 / 2.2));

    if (uMod == 0) {
      // EO gündüz: doğal parlaklık + ince optik vinyet
      float d = length(vUv - 0.5);
      float vinyet = 1.0 - smoothstep(0.48, 0.88, d) * 0.18;
      vec3 eo = clamp(srgb * 1.12, 0.0, 1.0) * vinyet;
      gl_FragColor = vec4(eo, 1.0);
      return;
    }

    // Termal ısı alanı: arazi kabartısı mor-eflatun bandında, aktif alev/kor turuncu-sarı-beyazda
    float luma = dot(srgb, vec3(0.299, 0.587, 0.114));
    float kirmiziFark = max(srgb.r - srgb.b, 0.0) + max(srgb.r - srgb.g, 0.0) * 0.65;
    float ates = smoothstep(0.18, 0.85, kirmiziFark) * smoothstep(0.22, 0.78, srgb.r);
    float araziIsi = smoothstep(0.03, 0.65, luma) * 0.36;
    float isi = clamp(0.05 + araziIsi + ates * 0.76, 0.0, 1.0);

    vec3 renk = (uMod == 1) ? ironbow(isi) : vec3(pow(isi, 0.9));
    gl_FragColor = vec4(renk, 1.0);
  }
`

/**
 * Seçili İHA'nın stabilize gimbal kamerasından gerçek 3B sahneyi render-to-texture ile çeker,
 * sRGB / EO veya IR (Ironbow / White Hot) gölgelendiricisinden geçirip GCS kamera tuvaline yazar.
 * Kamera kapalıyken hiçbir GPU/CPU maliyeti oluşturmaz.
 */
export function IhaKameraAktarici({ veri }: { veri: OlayVerisi }) {
  const { gl, scene } = useThree()
  const sonKareRef = useRef(0)
  const sonIdRef = useRef<number | null>(null)
  const yumusakPozRef = useRef(new Vector3())
  const yumusakHedefRef = useRef(new Vector3())

  const kaynak = useMemo(() => {
    const rtHam = new WebGLRenderTarget(GEN, YUK, {
      format: RGBAFormat,
      type: UnsignedByteType,
      depthBuffer: true,
    })
    const rtSon = new WebGLRenderTarget(GEN, YUK, {
      format: RGBAFormat,
      type: UnsignedByteType,
      depthBuffer: false,
    })
    const droneKamera = new PerspectiveCamera(46, GEN / YUK, 0.05, 220)
    const quadSahne = new Scene()
    const quadKamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const malzeme = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: {
        uKaynak: { value: rtHam.texture },
        uMod: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    })
    const geometri = new PlaneGeometry(2, 2)
    quadSahne.add(new Mesh(geometri, malzeme))
    const tampon = new Uint8Array(GEN * YUK * 4)
    return { rtHam, rtSon, droneKamera, quadSahne, quadKamera, malzeme, geometri, tampon }
  }, [])

  useEffect(
    () => () => {
      kaynak.rtHam.dispose()
      kaynak.rtSon.dispose()
      kaynak.malzeme.dispose()
      kaynak.geometri.dispose()
    },
    [kaynak],
  )

  useFrame((_, dt) => {
    const { etkin, kameraAcik, takipId, kameraMod, termalPalet, kameraZoom, veri: paket } = useIha.getState()
    if (!etkin || !kameraAcik || takipId === null || !paket) {
      sonIdRef.current = null
      return
    }

    const konum = ihaKonumAl(takipId)
    if (!konum) return

    const k = U.uKabartma.value
    // Keşif kamerası ağaçların ve sırtların rahatça üstünde (~750 m AGL), 1,6 km ileriye eğik bakar
    const ileriKm = 1.6
    const hedefX = konum.x + Math.sin(konum.yonRad) * ileriKm
    const hedefZ = konum.z + Math.cos(konum.yonRad) * ileriKm
    const hedefY = veri.araziY(hedefX, hedefZ) * k
    const zeminY = veri.araziY(konum.x, konum.z) * k
    const ortaY = veri.araziY((konum.x + hedefX) * 0.5, (konum.z + hedefZ) * 0.5) * k
    const kameraY = Math.max(zeminY + 0.78, ortaY + 0.55, hedefY + 0.65)

    // 3 eksenli stabilize gimbal: dönüşlerde sert sıçrama yerine akıcı takip
    if (sonIdRef.current !== takipId) {
      sonIdRef.current = takipId
      yumusakPozRef.current.set(konum.x, kameraY, konum.z)
      yumusakHedefRef.current.set(hedefX, hedefY, hedefZ)
    } else {
      const adim = Math.min(dt, 0.1)
      yumusakPozRef.current.x = MathUtils.damp(yumusakPozRef.current.x, konum.x, 4.5, adim)
      yumusakPozRef.current.y = MathUtils.damp(yumusakPozRef.current.y, kameraY, 3.5, adim)
      yumusakPozRef.current.z = MathUtils.damp(yumusakPozRef.current.z, konum.z, 4.5, adim)
      yumusakHedefRef.current.x = MathUtils.damp(yumusakHedefRef.current.x, hedefX, 3.2, adim)
      yumusakHedefRef.current.y = MathUtils.damp(yumusakHedefRef.current.y, hedefY, 3.2, adim)
      yumusakHedefRef.current.z = MathUtils.damp(yumusakHedefRef.current.z, hedefZ, 3.2, adim)
    }

    const simdi = performance.now()
    if (simdi - sonKareRef.current < KARE_ARALIGI_MS) return
    sonKareRef.current = simdi

    const tuval = ihaKameraTuvalAl()
    if (!tuval) return

    const poz = yumusakPozRef.current
    const spi = yumusakHedefRef.current
    const { rtHam, rtSon, droneKamera, quadSahne, quadKamera, malzeme, tampon } = kaynak
    droneKamera.fov = 48 / Math.max(kameraZoom, 1)
    droneKamera.updateProjectionMatrix()
    droneKamera.position.copy(poz)
    droneKamera.lookAt(spi)

    // Kendi İHA gövdeleri/rotaları kamera görüntüsünü kapatmasın
    const filo = scene.getObjectByName('iha-filosu')
    const oncekiGorunur = filo ? filo.visible : true
    if (filo) filo.visible = false

    const oncekiHedef = gl.getRenderTarget()
    gl.setRenderTarget(rtHam)
    gl.render(scene, droneKamera)

    malzeme.uniforms.uMod.value =
      kameraMod === 'eo' ? 0 : termalPalet === 'ironbow' ? 1 : 2
    gl.setRenderTarget(rtSon)
    gl.render(quadSahne, quadKamera)
    gl.readRenderTargetPixels(rtSon, 0, 0, GEN, YUK, tampon)
    gl.setRenderTarget(oncekiHedef)

    if (filo) filo.visible = oncekiGorunur

    if (tuval.width !== GEN || tuval.height !== YUK) {
      tuval.width = GEN
      tuval.height = YUK
    }
    const ctx = tuval.getContext('2d')
    if (ctx) {
      const img = new ImageData(new Uint8ClampedArray(tampon.buffer), GEN, YUK)
      ctx.putImageData(img, 0, 0)
    }

    // SPI ve yakın çevresindeki gerçek model varış zamanından sıcaklık tahmini
    const gecenSaat = Math.max((useZaman.getState().t - veri.tutusmaMs) / SAAT, 0)
    const ornekler = [
      [spi.x, spi.z],
      [spi.x + 0.2, spi.z],
      [spi.x - 0.2, spi.z],
      [spi.x, spi.z + 0.2],
      [spi.x, spi.z - 0.2],
    ]
    let maksSicaklik = 32
    let atesVar = false
    for (const [ox, oz] of ornekler) {
      const toa = veri.toaSaat(ox, oz)
      if (!Number.isFinite(toa) || toa > gecenSaat) continue
      const yas = gecenSaat - toa
      if (yas <= 2.2) {
        const t = Math.round(980 - yas * 140)
        if (t > maksSicaklik) maksSicaklik = t
        atesVar = true
      } else if (yas <= 12) {
        const t = Math.round(420 - (yas - 2.2) * 32)
        if (t > maksSicaklik) maksSicaklik = t
      }
    }

    const yatayMesafeKm = Math.hypot(spi.x - poz.x, spi.z - poz.z)
    const mesafeM = Math.round(poz.distanceTo(spi) * 1000)
    const gimbalEgim = -Math.round((Math.atan2(Math.max(poz.y - spi.y, 0.01), Math.max(yatayMesafeKm, 0.01)) * 180) / Math.PI)
    const yonDerece = ((Math.round((Math.atan2(spi.x - poz.x, spi.z - poz.z) * 180) / Math.PI) % 360) + 360) % 360
    const ihaMeta = paket.pencereler[0]?.ihalar.find((x) => x.id === takipId)

    ihaKameraTelemetriYaz({
      ihaId: takipId,
      ad: ihaMeta?.ad ?? `İHA-${takipId + 1}`,
      renk: ihaMeta?.renk ?? '#38bdf8',
      irtifaM: Math.round((poz.y - zeminY) * 1000),
      hizKmSa: Math.round(paket.profil.hiz_ms * 3.6),
      yonDerece,
      batarya: Math.round(konum.batarya),
      durum: konum.durum,
      gimbalEgim,
      spiX: spi.x,
      spiZ: spi.z,
      spiYukseklikM: Math.round(veri.araziY(spi.x, spi.z) * 1000),
      mesafeM,
      maksSicaklikC: maksSicaklik,
      atesGorunuyor: atesVar,
    })
  })

  return null
}
