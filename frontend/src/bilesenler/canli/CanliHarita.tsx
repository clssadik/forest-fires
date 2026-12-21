import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { IkonHedef } from '../ikonlar'
import { DURUM_RENGI, type NoktaDurumu } from './sabitler'
import { TURKIYE_HALKALARI, turkiyeIcindeMi } from './turkiyeSiniri'

export const ENLEM_MIN = 35.5
export const ENLEM_MAX = 42.4
export const BOYLAM_MIN = 25.5
export const BOYLAM_MAX = 45.0
export const KALIBRE_ENLEM_UST = 40.6
export const KALIBRE_BOYLAM_UST = 37.0

/** Haritanın dışına kaydırılamadığı kutu. */
const TURKIYE_SINIR = L.latLngBounds([ENLEM_MIN, BOYLAM_MIN], [ENLEM_MAX, BOYLAM_MAX])
/** Açılışta ve "Türkiye geneli" düğmesinde sığdırılan kara kutusu. */
const TURKIYE_KARA = L.latLngBounds([35.8, 25.9], [42.1, 44.8])
const KALIBRE_SINIR = L.latLngBounds([ENLEM_MIN, BOYLAM_MIN], [KALIBRE_ENLEM_UST, KALIBRE_BOYLAM_UST])
const MIN_ZOOM = 6
const MAKS_ZOOM = 18

const METIN = '#f0eeec'
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services'

/**
 * Retina ekranda Leaflet, `detectRetina` ile yarım boy döşemeleri bir üst yakınlaştırmadan ister.
 * Bu sırada katmanın `maxZoom` değerini bir azalttığı için katmana haritadan bir fazla `maxZoom`
 * verilir; `maxNativeZoom` da istenen en büyük döşeme seviyesi `dogalMaks` olacak şekilde ayarlanır.
 */
function hdDosemeKatmani(url: string, dogalMaks: number, secenekler: L.TileLayerOptions = {}): L.TileLayer {
  const retina = L.Browser.retina
  return L.tileLayer(url, {
    detectRetina: true,
    maxZoom: MAKS_ZOOM + 1,
    maxNativeZoom: retina ? dogalMaks - 1 : dogalMaks,
    keepBuffer: 4,
    ...secenekler,
  })
}

type Altlik = 'harita' | 'uydu'

export interface HaritaOdakIstegi {
  enlem: number
  boylam: number
  zoom: number
  id: number
}

export interface CanliHaritaProps {
  /** Seçilen başlangıç noktası; henüz seçilmediyse null. */
  nokta: { enlem: number; boylam: number } | null
  durum: NoktaDurumu
  odakIstegi: HaritaOdakIstegi | null
  onNoktaSec: (enlem: number, boylam: number) => void
}

const sinirla = (v: number, alt: number, ust: number) => Math.min(Math.max(v, alt), ust)
const yuvarla4 = (v: number) => Math.round(v * 10_000) / 10_000

/**
 * Seçili nokta: hassas nişangâh. Dış halka durum renginde, dört kısa çizgi halkanın dışına taşar,
 * ortada beyaz çekirdek. Kontrol sürerken halka nabız atar.
 */
function seciliNoktaIkonu(durum: NoktaDurumu): L.DivIcon {
  const renk = DURUM_RENGI[durum]
  const nabiz =
    durum === 'kontrol'
      ? `<span class="canli-nabiz-halka" style="position:absolute;inset:10px;border-radius:9999px;border:1.5px solid ${renk};"></span>`
      : ''
  return L.divIcon({
    className: 'canli-secili-isaret',
    iconSize: [48, 48],
    iconAnchor: [24, 24],
    html: `
      <div style="position:relative;width:48px;height:48px;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.85));">
        ${nabiz}
        <svg width="48" height="48" viewBox="0 0 48 48" fill="none" style="position:absolute;inset:0;">
          <circle cx="24" cy="24" r="11" stroke="${renk}" stroke-width="1.75" />
          <path d="M24 5v9M24 34v9M5 24h9M34 24h9" stroke="${METIN}" stroke-width="1.5" />
          <circle cx="24" cy="24" r="3" fill="${METIN}" stroke="${renk}" stroke-width="1.5" />
        </svg>
      </div>
    `,
  })
}

const turkiyeyeSigdir = (map: L.Map, animasyon: boolean) =>
  animasyon
    ? map.flyToBounds(TURKIYE_KARA, { padding: [24, 24], duration: 0.9 })
    : map.fitBounds(TURKIYE_KARA, { padding: [24, 24], animate: false })

/**
 * Seçim haritası (Leaflet). Varsayılan altlık koyu gri zemin üstünde koyu kabartmadır (dağlar ve
 * vadiler okunur); isteyen uydu görüntüsüne geçer. Türkiye dışı siyah maskeyle örtülür ve harita
 * Türkiye kutusunun dışına kaydırılamaz. Tıklanan nokta Türkiye içindeyse seçilir.
 */
export function CanliHarita({ nokta, durum, odakIstegi, onNoktaSec }: CanliHaritaProps) {
  const { t } = useTranslation()
  const kapsayiciRef = useRef<HTMLDivElement | null>(null)
  const haritaRef = useRef<L.Map | null>(null)
  const altliklarRef = useRef<Record<Altlik, L.LayerGroup> | null>(null)
  const seciliIsaretRef = useRef<L.Marker | null>(null)
  const onNoktaSecRef = useRef(onNoktaSec)
  useEffect(() => {
    onNoktaSecRef.current = onNoktaSec
  })

  const [altlik, setAltlik] = useState<Altlik>('harita')
  const [zoom, setZoom] = useState(MIN_ZOOM)

  // Leaflet harita kurulumu (bir kez). Varsayılan yakınlaştırma ve künye kutuları kapalı;
  // yerlerine haritanın üstündeki kontroller gelir.
  useEffect(() => {
    const el = kapsayiciRef.current
    if (!el) return

    const map = L.map(el, {
      minZoom: MIN_ZOOM,
      maxZoom: MAKS_ZOOM,
      maxBounds: TURKIYE_SINIR,
      maxBoundsViscosity: 1.0,
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 45,
    })
    turkiyeyeSigdir(map, false)

    // Katman sırası: döşemeler (200) < kabartma (210) < kalibre çerçevesi (400) < yer adları (420)
    // < maske (450) < işaretler (600). Maske komşu ülkelerin adlarını da örter.
    const kabartmaPane = map.createPane('canliKabartma')
    kabartmaPane.style.zIndex = '210'
    // Kabartma döşemesinin düz alanları orta gri: "overlay" karışımında griler zemini değiştirmez,
    // yalnızca gölgeli ve ışıklı yamaçlar koyu zemini koyulaştırıp açar.
    kabartmaPane.style.mixBlendMode = 'overlay'
    kabartmaPane.style.pointerEvents = 'none'
    map.createPane('canliEtiket').style.zIndex = '420'
    map.createPane('canliMaske').style.zIndex = '450'
    map.getPane('canliEtiket')!.style.pointerEvents = 'none'
    map.getPane('canliMaske')!.style.pointerEvents = 'none'

    const haritaAltligi = L.layerGroup([
      hdDosemeKatmani(`${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, 16),
      hdDosemeKatmani(`${ESRI}/Elevation/World_Hillshade_Dark/MapServer/tile/{z}/{y}/{x}`, 16, {
        pane: 'canliKabartma',
        opacity: 0.9,
      }),
      // Yer adları bilerek detectRetina'sız: retina döşemesi yazıyı yarı boya küçültüp okunmaz yapıyor.
      L.tileLayer(`${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, {
        maxZoom: MAKS_ZOOM,
        maxNativeZoom: 16,
        pane: 'canliEtiket',
      }),
    ]).addTo(map)
    const uyduAltligi = L.layerGroup([
      hdDosemeKatmani(`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, 18),
      L.tileLayer(`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, {
        maxZoom: MAKS_ZOOM,
        pane: 'canliEtiket',
        opacity: 0.9,
      }),
    ])

    // Modelin doğrulandığı Ege, Akdeniz ve Güney Marmara kuşağı: ince kesikli çerçeve, dolgusuz
    L.rectangle(KALIBRE_SINIR, {
      color: METIN,
      weight: 1,
      opacity: 0.45,
      dashArray: '3 6',
      fill: false,
      interactive: false,
    }).addTo(map)

    // Türkiye dışı maske: büyük dış halka, içinde Türkiye halkaları (evenodd dolgu, delik).
    const disHalka: L.LatLngExpression[] = [
      [0, -30],
      [75, -30],
      [75, 100],
      [0, 100],
    ]
    L.polygon([disHalka, ...TURKIYE_HALKALARI], {
      pane: 'canliMaske',
      stroke: false,
      fillColor: '#000',
      fillOpacity: 1,
      interactive: false,
    }).addTo(map)
    L.polygon(TURKIYE_HALKALARI, {
      pane: 'canliMaske',
      color: 'rgba(255,255,255,0.28)',
      weight: 1,
      fill: false,
      interactive: false,
    }).addTo(map)

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const { lat, lng } = ev.latlng
      if (!turkiyeIcindeMi(lat, lng)) return
      onNoktaSecRef.current(yuvarla4(sinirla(lat, ENLEM_MIN, ENLEM_MAX)), yuvarla4(sinirla(lng, BOYLAM_MIN, BOYLAM_MAX)))
    })
    map.on('zoomend', () => setZoom(map.getZoom()))
    setZoom(map.getZoom())

    haritaRef.current = map
    altliklarRef.current = { harita: haritaAltligi, uydu: uyduAltligi }

    // Trackpad sıkıştırma (pinch): macOS tarayıcıları bunu küçük deltaY + ctrlKey wheel olarak verir.
    // Leaflet'in ScrollWheelZoom'u macOS'ta wheelPxFactor (6x) ile böldüğünden neredeyse hareket etmez;
    // burada doğrudan imleç etrafında akıcı yakınlaştırma yapılır.
    const kistir = (e: WheelEvent) => {
      if (!e.ctrlKey || e.deltaY === 0) return
      e.preventDefault()
      e.stopPropagation()
      const hedef = sinirla(map.getZoom() - e.deltaY * 0.018, MIN_ZOOM, MAKS_ZOOM)
      map.setZoomAround(map.mouseEventToContainerPoint(e), hedef, { animate: false })
    }
    el.addEventListener('wheel', kistir, { capture: true, passive: false })

    const gozlemci = new ResizeObserver(() => map.invalidateSize())
    gozlemci.observe(el)

    return () => {
      el.removeEventListener('wheel', kistir, { capture: true })
      gozlemci.disconnect()
      map.remove()
      haritaRef.current = null
      altliklarRef.current = null
      seciliIsaretRef.current = null
    }
  }, [])

  // Altlık değişimi (Harita <-> Uydu)
  useEffect(() => {
    const map = haritaRef.current
    const altliklar = altliklarRef.current
    if (!map || !altliklar) return
    const [eski, yeni] = altlik === 'harita' ? [altliklar.uydu, altliklar.harita] : [altliklar.harita, altliklar.uydu]
    if (map.hasLayer(eski)) map.removeLayer(eski)
    if (!map.hasLayer(yeni)) yeni.addTo(map)
  }, [altlik])

  // Seçili nokta işaretçisi: ilk seçimde oluşur, sonra konumu ve durum rengi güncellenir.
  useEffect(() => {
    const map = haritaRef.current
    if (!map) return
    if (!nokta) {
      seciliIsaretRef.current?.remove()
      seciliIsaretRef.current = null
      return
    }
    const konum: L.LatLngExpression = [nokta.enlem, nokta.boylam]
    if (!seciliIsaretRef.current) {
      seciliIsaretRef.current = L.marker(konum, {
        icon: seciliNoktaIkonu(durum),
        interactive: false,
        keyboard: false,
        zIndexOffset: 500,
      }).addTo(map)
    } else {
      seciliIsaretRef.current.setLatLng(konum)
      seciliIsaretRef.current.setIcon(seciliNoktaIkonu(durum))
    }
  }, [nokta, durum])

  // Dışarıdan gelen odaklanma isteği (en yakın yanabilir noktaya taşıma)
  useEffect(() => {
    const map = haritaRef.current
    if (!odakIstegi || !map) return
    map.flyTo([odakIstegi.enlem, odakIstegi.boylam], Math.min(Math.max(map.getZoom(), odakIstegi.zoom), MAKS_ZOOM), {
      duration: 0.9,
    })
  }, [odakIstegi])

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
      <div ref={kapsayiciRef} aria-label={t('canli.haritaIpucu')} className="absolute inset-0 cursor-crosshair bg-black" />

      {/* Sağ üst: altlık seçici ve görünüm düğmeleri */}
      <div className="absolute top-4 right-4 z-[700] flex items-center gap-2 select-none">
        <div
          role="group"
          aria-label={t('canli.katmanSecici')}
          className="font-baslik flex border border-white/[0.14] bg-black/80 p-0.5 text-[12.5px] font-semibold backdrop-blur-md"
        >
          {(['harita', 'uydu'] as const).map((kod) => (
            <button
              key={kod}
              type="button"
              onClick={() => setAltlik(kod)}
              aria-pressed={altlik === kod}
              className={`h-[28px] px-3 transition-colors ${
                altlik === kod ? 'bg-white text-black' : 'text-white/55 hover:text-white'
              }`}
            >
              {t(kod === 'harita' ? 'canli.katmanHarita' : 'canli.katmanUydu')}
            </button>
          ))}
        </div>
        <div className="flex items-center border border-white/[0.14] bg-black/80 p-0.5 text-white/75 backdrop-blur-md">
          <Dugme etiket={t('canli.uzaklas')} disabled={zoom <= MIN_ZOOM} onClick={() => haritaRef.current?.zoomOut(1)}>
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
              <path d="M6 12h12" />
            </svg>
          </Dugme>
          <Dugme etiket={t('canli.yakinlas')} disabled={zoom >= MAKS_ZOOM} onClick={() => haritaRef.current?.zoomIn(1)}>
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
              <path d="M6 12h12M12 6v12" />
            </svg>
          </Dugme>
          <span aria-hidden className="mx-1 h-4 w-px bg-white/15" />
          <Dugme
            etiket={t('canli.noktayaGit')}
            disabled={!nokta}
            onClick={() => nokta && haritaRef.current?.flyTo([nokta.enlem, nokta.boylam], Math.max(zoom, 12), { duration: 0.9 })}
          >
            <IkonHedef boyut={15} />
          </Dugme>
          <Dugme etiket={t('canli.turkiyeGeneli')} onClick={() => haritaRef.current && turkiyeyeSigdir(haritaRef.current, true)}>
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
              <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
            </svg>
          </Dugme>
        </div>
      </div>

      {/* Sol alt: lejant */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-[700] flex items-center gap-4 border border-white/[0.12] bg-black/80 px-3 py-2 text-[12px] text-white/70 backdrop-blur-md select-none">
        <LejantOgesi isaret={<span className="size-2.5 border border-dashed border-white/70" />}>
          {t('canli.lejant.dogrulanan')}
        </LejantOgesi>
        <LejantOgesi isaret={<span className="size-2.5 rounded-full border-[1.5px] bg-metin" style={{ borderColor: DURUM_RENGI[durum] }} />}>
          {t('canli.lejant.secili')}
        </LejantOgesi>
      </div>

      {/* Künye */}
      <div className="pointer-events-none absolute right-3 bottom-2 z-[700] text-[10px] text-white/35">
        {altlik === 'uydu' ? 'Esri, Maxar, Earthstar Geographics' : 'Esri, HERE, Garmin, OpenStreetMap'}
      </div>
    </div>
  )
}

function LejantOgesi({ isaret, children }: { isaret: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden className="grid size-3 place-items-center">
        {isaret}
      </span>
      {children}
    </span>
  )
}

function Dugme({
  etiket,
  onClick,
  disabled,
  children,
}: {
  etiket: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={etiket}
      aria-label={etiket}
      disabled={disabled}
      onClick={onClick}
      className="grid size-[28px] place-items-center transition-colors hover:bg-white/[0.1] hover:text-white disabled:text-white/25 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}
