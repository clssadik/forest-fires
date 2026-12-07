import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { sayi } from '../../bicim'
import type * as api from '../../olay/api'
import { IkonHedef } from '../ikonlar'
import { DURUM_RENGI, type NoktaDurumu } from './sabitler'

export const ENLEM_MIN = 35.5
export const ENLEM_MAX = 42.5
export const BOYLAM_MIN = 25.5
export const BOYLAM_MAX = 45.0
export const KALIBRE_ENLEM_UST = 40.6
export const KALIBRE_BOYLAM_UST = 37.0

const TURKIYE_MERKEZ: [number, number] = [39.0, 35.1]
const TURKIYE_SINIR: L.LatLngBoundsExpression = [
  [34.5, 24.5],
  [43.2, 46.0],
]
const KALIBRE_SINIR: L.LatLngBoundsExpression = [
  [ENLEM_MIN, BOYLAM_MIN],
  [KALIBRE_ENLEM_UST, KALIBRE_BOYLAM_UST],
]
const TOPO_MAKS_ZOOM = 17

/** Tema metin rengi (index.css ile aynı); Leaflet işaretleri düz HTML olduğu için burada da durur. */
const RENK = {
  metin: '#f0eeec',
} as const

type KatmanTuru = 'uydu' | 'topo'

export interface HaritaOdakIstegi {
  enlem: number
  boylam: number
  zoom: number
  id: number
}

export interface CanliHaritaProps {
  enlem: number
  boylam: number
  durum: NoktaDurumu
  firms: api.CanliFirmsYangin[]
  /** FIRMS ipucundaki "x saat önce" yazısı için (ms). */
  firmsZamani: (iso: string) => string
  odakIstegi: HaritaOdakIstegi | null
  /** Sağdaki yüzen panelin kapladığı genişlik (px); odaklanınca nokta görünen alanın ortasına gelir. */
  sagBosluk: number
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
          <path d="M24 5v9M24 34v9M5 24h9M34 24h9" stroke="${RENK.metin}" stroke-width="1.5" stroke-linecap="round" />
          <circle cx="24" cy="24" r="3" fill="${RENK.metin}" stroke="${renk}" stroke-width="1.5" />
        </svg>
      </div>
    `,
  })
}

/** FIRMS sıcak noktası: FRP ile büyüyen kor; tek ince halka yavaşça dışarı yayılır. */
function firmsIkonu(frp: number): L.DivIcon {
  const cap = Math.round(sinirla(7 + Math.log10(Math.max(frp, 1)) * 3, 7, 14))
  const kutu = cap + 18
  return L.divIcon({
    className: 'canli-firms-isaret',
    iconSize: [kutu, kutu],
    iconAnchor: [kutu / 2, kutu / 2],
    html: `
      <div style="position:relative;width:${kutu}px;height:${kutu}px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
        <span class="canli-nabiz-halka" style="position:absolute;inset:4px;border-radius:9999px;border:1px solid rgba(242,138,94,0.75);"></span>
        <span style="position:relative;width:${cap}px;height:${cap}px;border-radius:9999px;background:radial-gradient(circle at 50% 45%,#ffe2b0 0%,#f28a5e 55%,#ec5a3a 100%);box-shadow:0 0 0 1.5px rgba(9,9,10,0.85),0 0 12px rgba(236,90,58,0.7);"></span>
      </div>
    `,
  })
}

/** Haritayı, nokta sağdaki panelin dışında kalan alanın ortasına gelecek şekilde uçurur. */
function odakla(map: L.Map, lat: number, lng: number, zoom: number, sagBosluk: number) {
  const hedef = map.unproject(map.project([lat, lng], zoom).add([sagBosluk / 2, 0]), zoom)
  map.flyTo(hedef, zoom, { duration: 0.9 })
}

/**
 * Etkileşimli uydu / topoğrafik Türkiye haritası (Leaflet): kalibre bölge sınırı, canlı NASA FIRMS
 * tespitleri ve seçili nokta. Sol altta altlık seçici, yakınlaştırma ve lejant; sağ altta künye.
 */
export function CanliHarita({
  enlem,
  boylam,
  durum,
  firms,
  firmsZamani,
  odakIstegi,
  sagBosluk,
  onNoktaSec,
}: CanliHaritaProps) {
  const { t } = useTranslation()
  const kapsayiciRef = useRef<HTMLDivElement | null>(null)
  const haritaRef = useRef<L.Map | null>(null)
  const uyduGrubuRef = useRef<L.LayerGroup | null>(null)
  const topoKatmaniRef = useRef<L.TileLayer | null>(null)
  const seciliIsaretRef = useRef<L.Marker | null>(null)
  const firmsGrubuRef = useRef<L.LayerGroup | null>(null)
  const onNoktaSecRef = useRef(onNoktaSec)
  const sagBoslukRef = useRef(sagBosluk)
  useEffect(() => {
    onNoktaSecRef.current = onNoktaSec
    sagBoslukRef.current = sagBosluk
  })

  const [katman, setKatman] = useState<KatmanTuru>('uydu')
  const [zoom, setZoom] = useState(6)

  // Leaflet harita kurulumu (bir kez). Varsayılan yakınlaştırma ve künye kutuları kapalı;
  // yerlerine temaya uyan yüzen kontroller gelir.
  useEffect(() => {
    const el = kapsayiciRef.current
    if (!el) return

    const map = L.map(el, {
      center: TURKIYE_MERKEZ,
      zoom: 6,
      minZoom: 5,
      maxZoom: 18,
      maxBounds: TURKIYE_SINIR,
      maxBoundsViscosity: 0.7,
      zoomControl: false,
      attributionControl: false,
    })

    const uyduKatmani = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 18 },
    )
    const etiketKatmani = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 18, opacity: 0.85, pane: 'overlayPane' },
    )
    const uyduGrubu = L.layerGroup([uyduKatmani, etiketKatmani]).addTo(map)
    const topoKatmani = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: TOPO_MAKS_ZOOM,
    })

    // Kalibre Ege, Akdeniz ve Güney Marmara kuşağı: ince kesikli çerçeve, dolgusuz
    L.rectangle(KALIBRE_SINIR, {
      color: RENK.metin,
      weight: 1,
      opacity: 0.45,
      dashArray: '3 6',
      fill: false,
      interactive: false,
    }).addTo(map)

    const firmsGrubu = L.layerGroup().addTo(map)
    const seciliIsaret = L.marker([enlem, boylam], {
      icon: seciliNoktaIkonu('kontrol'),
      interactive: false,
      keyboard: false,
      zIndexOffset: 500,
    }).addTo(map)

    map.on('click', (ev: L.LeafletMouseEvent) => {
      onNoktaSecRef.current(
        yuvarla4(sinirla(ev.latlng.lat, ENLEM_MIN, ENLEM_MAX)),
        yuvarla4(sinirla(ev.latlng.lng, BOYLAM_MIN, BOYLAM_MAX)),
      )
    })
    map.on('zoomend', () => setZoom(map.getZoom()))

    haritaRef.current = map
    uyduGrubuRef.current = uyduGrubu
    topoKatmaniRef.current = topoKatmani
    seciliIsaretRef.current = seciliIsaret
    firmsGrubuRef.current = firmsGrubu

    const gozlemci = new ResizeObserver(() => map.invalidateSize())
    gozlemci.observe(el)

    return () => {
      gozlemci.disconnect()
      map.remove()
      haritaRef.current = null
      uyduGrubuRef.current = null
      topoKatmaniRef.current = null
      seciliIsaretRef.current = null
      firmsGrubuRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Altlık katman değişimi (Uydu <-> Topoğrafik)
  useEffect(() => {
    const map = haritaRef.current
    const uydu = uyduGrubuRef.current
    const topo = topoKatmaniRef.current
    if (!map || !uydu || !topo) return

    if (katman === 'uydu') {
      if (map.hasLayer(topo)) map.removeLayer(topo)
      if (!map.hasLayer(uydu)) uydu.addTo(map)
      map.setMaxZoom(18)
    } else {
      if (map.hasLayer(uydu)) map.removeLayer(uydu)
      if (!map.hasLayer(topo)) topo.addTo(map)
      map.setMaxZoom(TOPO_MAKS_ZOOM)
      if (map.getZoom() > TOPO_MAKS_ZOOM) map.setZoom(TOPO_MAKS_ZOOM)
    }
  }, [katman])

  // Seçili nokta işaretçisi: konum ve arazi örtüsü durumu
  useEffect(() => {
    const isaret = seciliIsaretRef.current
    if (!isaret) return
    isaret.setLatLng([sinirla(enlem, ENLEM_MIN, ENLEM_MAX), sinirla(boylam, BOYLAM_MIN, BOYLAM_MAX)])
    isaret.setIcon(seciliNoktaIkonu(durum))
  }, [enlem, boylam, durum])

  // Dışarıdan gelen odaklanma isteği (arama, hızlı konum, FIRMS listesi)
  useEffect(() => {
    const map = haritaRef.current
    if (!odakIstegi || !map) return
    odakla(
      map,
      sinirla(odakIstegi.enlem, ENLEM_MIN, ENLEM_MAX),
      sinirla(odakIstegi.boylam, BOYLAM_MIN, BOYLAM_MAX),
      Math.min(odakIstegi.zoom, map.getMaxZoom()),
      sagBoslukRef.current,
    )
  }, [odakIstegi])

  // Canlı NASA FIRMS işaretçileri
  useEffect(() => {
    const grup = firmsGrubuRef.current
    const map = haritaRef.current
    if (!grup || !map) return

    grup.clearLayers()
    for (const y of firms) {
      const lat = sinirla(y.enlem, ENLEM_MIN, ENLEM_MAX)
      const lng = sinirla(y.boylam, BOYLAM_MIN, BOYLAM_MAX)
      const marker = L.marker([lat, lng], { icon: firmsIkonu(y.en_yuksek_frp), zIndexOffset: 250 })
      const zaman = firmsZamani(y.son_tespit_utc)
      marker.bindTooltip(
        `<div class="canli-ipucu-deger">${t('canli.frpBirim', { deger: sayi(y.en_yuksek_frp, 1) })}</div>` +
          `<div class="canli-ipucu-alt">${t('canli.tespitSayisi', { sayi: y.tespit_sayisi })}${zaman ? `, ${zaman.toLocaleLowerCase('tr')}` : ''}</div>`,
        { direction: 'top', offset: [0, -10], className: 'canli-harita-ipucu' },
      )
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev)
        odakla(map, lat, lng, Math.min(12, map.getMaxZoom()), sagBoslukRef.current)
        onNoktaSecRef.current(yuvarla4(lat), yuvarla4(lng))
      })
      marker.addTo(grup)
    }
  }, [firms, firmsZamani, t])

  const maksZoom = katman === 'topo' ? TOPO_MAKS_ZOOM : 18

  return (
    <div className="absolute inset-0 isolate">
      <div ref={kapsayiciRef} aria-label={t('canli.haritaIpucu')} className="h-full w-full cursor-crosshair" />

      {/* Sol alt: lejant ve harita kontrolleri */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[1000] flex flex-col items-start gap-2">
        <div className="pointer-events-auto flex items-center gap-3.5 rounded-full bg-panel/80 px-3.5 py-1.5 text-[11.5px] text-ikincil shadow-[0_8px_24px_rgba(0,0,0,0.45)] ring-1 ring-white/[0.10] backdrop-blur-xl select-none">
          <LejantOgesi isaret={<span className="size-2.5 rounded-[3px] border border-dashed border-white/60" />}>
            {t('canli.lejant.kalibre')}
          </LejantOgesi>
          <LejantOgesi
            isaret={
              <span className="size-2 rounded-full bg-[radial-gradient(circle,#ffe2b0_0%,#f28a5e_55%,#ec5a3a_100%)] shadow-[0_0_6px_rgba(236,90,58,0.8)]" />
            }
          >
            {t('canli.lejant.firms')}
          </LejantOgesi>
          <LejantOgesi
            isaret={
              <span
                className="size-2.5 rounded-full border-[1.5px] bg-metin"
                style={{ borderColor: DURUM_RENGI[durum] }}
              />
            }
          >
            {t('canli.lejant.secili')}
          </LejantOgesi>
        </div>

        <div className="pointer-events-auto flex items-center gap-0.5 rounded-full bg-panel/80 p-1 text-[13px] whitespace-nowrap text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] ring-1 ring-white/[0.10] backdrop-blur-xl select-none">
          <div role="group" aria-label={t('canli.katmanSecici')} className="flex rounded-full bg-white/[0.08] p-0.5 font-semibold">
            {(
              [
                ['uydu', t('canli.katmanUydu')],
                ['topo', t('canli.katmanTopo')],
              ] as const
            ).map(([kod, etiket]) => (
              <button
                key={kod}
                type="button"
                onClick={() => setKatman(kod)}
                aria-pressed={katman === kod}
                className={`h-[24px] rounded-full px-2.5 text-[12px] transition-colors ${
                  katman === kod ? 'bg-guclu text-zemin' : 'text-white/55 hover:text-white'
                }`}
              >
                {etiket}
              </button>
            ))}
          </div>
          <Ayrac />
          <Dugme etiket={t('canli.uzaklas')} disabled={zoom <= 5} onClick={() => haritaRef.current?.zoomOut()}>
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
              <path d="M6 12h12" />
            </svg>
          </Dugme>
          <Dugme etiket={t('canli.yakinlas')} disabled={zoom >= maksZoom} onClick={() => haritaRef.current?.zoomIn()}>
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
              <path d="M6 12h12M12 6v12" />
            </svg>
          </Dugme>
          <Ayrac />
          <Dugme
            etiket={t('canli.noktayaGit')}
            onClick={() => {
              const map = haritaRef.current
              if (map) odakla(map, enlem, boylam, Math.min(Math.max(zoom, 12), maksZoom), sagBosluk)
            }}
          >
            <IkonHedef boyut={15} />
          </Dugme>
          <Dugme
            etiket={t('canli.turkiyeGeneli')}
            onClick={() => haritaRef.current?.flyTo(TURKIYE_MERKEZ, 6, { duration: 0.9 })}
          >
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
            </svg>
          </Dugme>
        </div>
      </div>

      {/* Sağ alt (panelin solunda): sade künye */}
      <div
        className="pointer-events-auto absolute bottom-3 z-[1000] rounded-full bg-panel/60 px-2.5 py-0.5 text-[10px] text-white/45 backdrop-blur-md"
        style={{ right: sagBosluk + 12 }}
      >
        {katman === 'uydu' ? 'Esri, Maxar, Earthstar Geographics' : 'OpenStreetMap, SRTM, OpenTopoMap'}
      </div>
    </div>
  )
}

function LejantOgesi({ isaret, children }: { isaret: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="grid size-3 place-items-center">
        {isaret}
      </span>
      {children}
    </span>
  )
}

function Ayrac() {
  return <span aria-hidden className="mx-1 h-4 w-px bg-white/15" />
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
      className="grid size-[28px] place-items-center rounded-full transition-colors hover:bg-white/10 disabled:text-white/30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}
