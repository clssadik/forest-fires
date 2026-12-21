import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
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

const GEN = 480
const YUK = 270
const KARE_ARALIGI_MS = 42 // ~24 fps canlı İHA video akışı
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
    vec3 c0 = vec3(0.03, 0.01, 0.14);
    vec3 c1 = vec3(0.27, 0.05, 0.45);
    vec3 c2 = vec3(0.68, 0.11, 0.42);
    vec3 c3 = vec3(0.95, 0.42, 0.08);
    vec3 c4 = vec3(0.99, 0.85, 0.22);
    vec3 c5 = vec3(1.00, 1.00, 0.96);
    if (t < 0.20) return mix(c0, c1, t / 0.20);
    if (t < 0.42) return mix(c1, c2, (t - 0.20) / 0.22);
    if (t < 0.65) return mix(c2, c3, (t - 0.42) / 0.23);
    if (t < 0.86) return mix(c3, c4, (t - 0.65) / 0.21);
    return mix(c4, c5, (t - 0.86) / 0.14);
  }

  void main() {
    // WebGL readPixels alttan üste okur; Canvas2D üstten alta yazar -> Y eksenini çevir
    vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
    vec3 c = texture2D(uKaynak, uv).rgb;

    if (uMod == 0) {
      // EO gündüz: hafif kontrast + ince optik vinyet
      float d = length(vUv - 0.5);
      float vinyet = 1.0 - smoothstep(0.45, 0.85, d) * 0.22;
      vec3 eo = pow(max(c, 0.0), vec3(0.95)) * vinyet;
      gl_FragColor = vec4(eo, 1.0);
      return;
    }

    // Termal ısı tahmini: ateş pikselleri (kırmızı/turuncu parlak) en üst banda oturur
    float luma = dot(c, vec3(0.299, 0.587, 0.114));
    float sicakRenk = max(c.r - c.b, 0.0) * 1.15 + max(c.r - c.g, 0.0) * 0.55;
    float ates = smoothstep(0.16, 0.78, sicakRenk) * smoothstep(0.18, 0.72, c.r);
    float isi = clamp(luma * 0.36 + ates * 0.88, 0.0, 1.0);

    vec3 renk = (uMod == 1) ? ironbow(isi) : vec3(pow(isi, 0.85));
    gl_FragColor = vec4(renk, 1.0);
  }
`

/**
 * Seçili İHA'nın gimbal kamerasından gerçek 3B sahneyi render-to-texture ile çeker,
 * EO veya IR (Ironbow / White Hot) gölgelendiricisinden geçirip GCS kamera tuvaline yazar.
 * Kamera kapalıyken hiçbir GPU/CPU maliyeti oluşturmaz.
 */
export function IhaKameraAktarici({ veri }: { veri: OlayVerisi }) {
  const { gl, scene } = useThree()
  const sonKareRef = useRef(0)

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
    const droneKamera = new PerspectiveCamera(46, GEN / YUK, 0.04, 180)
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

  useFrame(() => {
    const { etkin, kameraAcik, takipId, kameraMod, termalPalet, kameraZoom, veri: paket } = useIha.getState()
    if (!etkin || !kameraAcik || takipId === null || !paket) return

    const simdi = performance.now()
    if (simdi - sonKareRef.current < KARE_ARALIGI_MS) return
    sonKareRef.current = simdi

    const tuval = ihaKameraTuvalAl()
    const konum = ihaKonumAl(takipId)
    if (!tuval || !konum) return

    const k = U.uKabartma.value
    const irtifaKm = Math.max(paket.profil.irtifa_m / 1000, 0.18)
    // Gimbal ileri-aşağı (~52° eğim) bakar: yatay öteleme ≈ irtifa * 0.78
    const ileriKm = irtifaKm * 0.82
    const spiX = konum.x + Math.sin(konum.yonRad) * ileriKm
    const spiZ = konum.z + Math.cos(konum.yonRad) * ileriKm
    const spiYukM = veri.araziY(spiX, spiZ) * 1000
    const spiY = veri.araziY(spiX, spiZ) * k

    const { rtHam, rtSon, droneKamera, quadSahne, quadKamera, malzeme, tampon } = kaynak
    droneKamera.fov = 48 / Math.max(kameraZoom, 1)
    droneKamera.updateProjectionMatrix()
    droneKamera.position.set(konum.x, konum.y - 0.015, konum.z)
    droneKamera.lookAt(spiX, spiY, spiZ)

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
      [spiX, spiZ],
      [spiX + 0.15, spiZ],
      [spiX - 0.15, spiZ],
      [spiX, spiZ + 0.15],
      [spiX, spiZ - 0.15],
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

    const mesafeM = Math.round(
      Math.hypot(spiX - konum.x, spiY - konum.y, spiZ - konum.z) * 1000,
    )
    const gimbalEgim = -Math.round((Math.atan2(Math.max(konum.y - spiY, 0.01), ileriKm) * 180) / Math.PI)
    const yonDerece = ((Math.round((konum.yonRad * 180) / Math.PI) % 360) + 360) % 360
    const ihaMeta = paket.pencereler[0]?.ihalar.find((x) => x.id === takipId)

    ihaKameraTelemetriYaz({
      ihaId: takipId,
      ad: ihaMeta?.ad ?? `İHA-${takipId + 1}`,
      renk: ihaMeta?.renk ?? '#38bdf8',
      irtifaM: Math.round(paket.profil.irtifa_m),
      hizKmSa: Math.round(paket.profil.hiz_ms * 3.6),
      yonDerece,
      batarya: Math.round(konum.batarya),
      durum: konum.durum,
      gimbalEgim,
      spiX,
      spiZ,
      spiYukseklikM: Math.round(spiYukM),
      mesafeM,
      maksSicaklikC: maksSicaklik,
      atesGorunuyor: atesVar,
    })
  })

  return null
}
