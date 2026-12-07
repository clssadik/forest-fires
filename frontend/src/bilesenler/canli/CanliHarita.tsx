import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { sayi } from '../../bicim'
import type * as api from '../../olay/api'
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

/** Tema renkleri (index.css ile aynı); Leaflet katmanları düz HTML / SVG olduğu için burada da durur. */
const RENK = {
  metin: '#f0eeec',
  maske: '#11100e',
} as const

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

const turkiyeyeSigdir = (map: L.Map, animasyon: boolean) =>
  animasyon
    ? map.flyToBounds(TURKIYE_KARA, { padding: [12, 12], duration: 0.9 })
    : map.fitBounds(TURKIYE_KARA, { padding: [12, 12], animate: false })

/**
 * Etkileşimli Türkiye haritası (Leaflet) için çerçeveli ada: üstte ince araç şeridi (altlık,
 * lejant, yakınlaştırma), altında kesintisiz harita tuvali. Türkiye dışı koyu maskeyle örtülür ve
 * harita Türkiye kutusunun dışına kaydırılamaz. Döşemeler retina ekranda çift çözünürlüklüdür.
 */
export function CanliHarita({ enlem, boylam, durum, firms, firmsZamani, odakIstegi, onNoktaSec }: CanliHaritaProps) {
  const { t } = useTranslation()
  const kapsayiciRef = useRef<HTMLDivElement | null>(null)
  const haritaRef = useRef<L.Map | null>(null)
  const uyduGrubuRef = useRef<L.LayerGroup | null>(null)
  const topoKatmaniRef = useRef<L.TileLayer | null>(null)
  const seciliIsaretRef = useRef<L.Marker | null>(null)
  const firmsGrubuRef = useRef<L.LayerGroup | null>(null)
  const onNoktaSecRef = useRef(onNoktaSec)
  useEffect(() => {
    onNoktaSecRef.current = onNoktaSec
  })

  const [katman, setKatman] = useState<KatmanTuru>('uydu')
  const [zoom, setZoom] = useState(MIN_ZOOM)

  // Leaflet harita kurulumu (bir kez). Varsayılan yakınlaştırma ve künye kutuları kapalı;
  // yerlerine araç şeridindeki kontroller gelir.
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
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 90,
    })
    turkiyeyeSigdir(map, false)

    // Katman sırası: döşemeler (200) < kalibre çerçevesi (400) < yer adları (420) < maske (450)
    // < işaretler (600). Maske komşu ülkelerin adlarını da örter.
    map.createPane('canliEtiket').style.zIndex = '420'
    map.createPane('canliMaske').style.zIndex = '450'
    map.getPane('canliEtiket')!.style.pointerEvents = 'none'
    map.getPane('canliMaske')!.style.pointerEvents = 'none'

    const uyduKatmani = hdDosemeKatmani(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      18,
    )
    // Yer adları bilerek detectRetina'sız: retina döşemesi yazıyı yarı boya küçültüp okunmaz yapıyor.
    // (Anahtarsız @2x etiket döşemesi yok; CARTO artık anahtarsız isteklere filigran döndürüyor.)
    const etiketKatmani = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: MAKS_ZOOM, pane: 'canliEtiket', opacity: 0.9 },
    )
    const uyduGrubu = L.layerGroup([uyduKatmani, etiketKatmani]).addTo(map)
    const topoKatmani = hdDosemeKatmani('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', 17, { subdomains: 'abc' })

    // Kalibre Ege, Akdeniz ve Güney Marmara kuşağı: ince kesikli çerçeve, dolgusuz
    L.rectangle(KALIBRE_SINIR, {
      color: RENK.metin,
      weight: 1,
      opacity: 0.5,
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
      fillColor: RENK.maske,
      fillOpacity: 0.97,
      interactive: false,
    }).addTo(map)
    L.polygon(TURKIYE_HALKALARI, {
      pane: 'canliMaske',
      color: 'rgba(255,255,255,0.22)',
      weight: 1.2,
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
      const { lat, lng } = ev.latlng
      if (!turkiyeIcindeMi(lat, lng)) return
      onNoktaSecRef.current(yuvarla4(sinirla(lat, ENLEM_MIN, ENLEM_MAX)), yuvarla4(sinirla(lng, BOYLAM_MIN, BOYLAM_MAX)))
    })
    map.on('zoomend', () => setZoom(map.getZoom()))
    setZoom(map.getZoom())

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
    const [eski, yeni] = katman === 'uydu' ? [topo, uydu] : [uydu, topo]
    if (map.hasLayer(eski)) map.removeLayer(eski)
    if (!map.hasLayer(yeni)) yeni.addTo(map)
  }, [katman])

  // Seçili nokta işaretçisi: konum ve arazi örtüsü durumu
  useEffect(() => {
    const isaret = seciliIsaretRef.current
    if (!isaret) return
    isaret.setLatLng([sinirla(enlem, ENLEM_MIN, ENLEM_MAX), sinirla(boylam, BOYLAM_MIN, BOYLAM_MAX)])
    isaret.setIcon(seciliNoktaIkonu(durum))
  }, [enlem, boylam, durum])

  // Dışarıdan gelen odaklanma isteği (arama, hızlı konum, FIRMS listesi, koordinat girdisi)
  useEffect(() => {
    const map = haritaRef.current
    if (!odakIstegi || !map) return
    map.flyTo(
      [sinirla(odakIstegi.enlem, ENLEM_MIN, ENLEM_MAX), sinirla(odakIstegi.boylam, BOYLAM_MIN, BOYLAM_MAX)],
      Math.min(odakIstegi.zoom, MAKS_ZOOM),
      { duration: 0.9 },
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
        map.flyTo([lat, lng], 12, { duration: 0.9 })
        onNoktaSecRef.current(yuvarla4(lat), yuvarla4(lng))
      })
      marker.addTo(grup)
    }
  }, [firms, firmsZamani, t])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Araç şeridi: haritanın üstünde, tuvalin dışında */}
      <div className="flex h-12 shrink-0 items-center gap-3 px-3 select-none">
        <div role="group" aria-label={t('canli.katmanSecici')} className="flex rounded-full bg-white/[0.07] p-0.5">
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
              className={`h-[26px] rounded-full px-3 text-[12px] font-semibold transition-colors ${
                katman === kod ? 'bg-guclu text-zemin' : 'text-white/55 hover:text-white'
              }`}
            >
              {etiket}
            </button>
          ))}
        </div>

        <div className="hidden min-w-0 items-center gap-4 pl-1 text-[11.5px] text-soluk lg:flex">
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
            isaret={<span className="size-2.5 rounded-full border-[1.5px] bg-metin" style={{ borderColor: DURUM_RENGI[durum] }} />}
          >
            {t('canli.lejant.secili')}
          </LejantOgesi>
        </div>

        <div className="ml-auto flex items-center gap-0.5 text-ikincil">
          <Dugme etiket={t('canli.uzaklas')} disabled={zoom <= MIN_ZOOM} onClick={() => haritaRef.current?.zoomOut(1)}>
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
              <path d="M6 12h12" />
            </svg>
          </Dugme>
          <Dugme etiket={t('canli.yakinlas')} disabled={zoom >= MAKS_ZOOM} onClick={() => haritaRef.current?.zoomIn(1)}>
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
              <path d="M6 12h12M12 6v12" />
            </svg>
          </Dugme>
          <span aria-hidden className="mx-1.5 h-4 w-px bg-white/10" />
          <Dugme
            etiket={t('canli.noktayaGit')}
            onClick={() => haritaRef.current?.flyTo([enlem, boylam], Math.max(zoom, 12), { duration: 0.9 })}
          >
            <IkonHedef boyut={15} />
          </Dugme>
          <Dugme etiket={t('canli.turkiyeGeneli')} onClick={() => haritaRef.current && turkiyeyeSigdir(haritaRef.current, true)}>
            <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
            </svg>
          </Dugme>
        </div>
      </div>

      {/* Harita tuvali: hiçbir panel üstüne binmez */}
      <div className="relative mx-2 mb-2 min-h-0 flex-1 overflow-hidden rounded-xl bg-[#11100e]">
        <div ref={kapsayiciRef} aria-label={t('canli.haritaIpucu')} className="absolute inset-0 cursor-crosshair" />
        {/* Künye: tuvalin en altında, döşemelerin içine gömülü kadar küçük */}
        <div className="pointer-events-none absolute right-2 bottom-1.5 z-[500] text-[10px] text-white/35">
          {katman === 'uydu' ? 'Esri, Maxar, Earthstar Geographics' : 'OpenStreetMap, SRTM, OpenTopoMap'}
        </div>
        {/* Tuvalin ince kenarı: döşemelerin üstünde kalsın diye ayrı katman */}
        <div aria-hidden className="pointer-events-none absolute inset-0 z-[600] rounded-xl ring-1 ring-white/[0.06] ring-inset" />
      </div>
    </div>
  )
}

function LejantOgesi({ isaret, children }: { isaret: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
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
      className="grid size-8 place-items-center rounded-full transition-colors hover:bg-white/[0.07] hover:text-metin disabled:text-white/25 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}
