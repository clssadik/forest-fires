import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { sayi } from '../../bicim'
import type * as api from '../../olay/api'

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

type KatmanTuru = 'uydu' | 'topo'

interface NominatimSonuc {
  place_id: number
  display_name: string
  lat: string
  lon: string
}

export interface HaritaOdakIstegi {
  enlem: number
  boylam: number
  zoom: number
  id: number
}

export interface CanliHaritaProps {
  enlem: number
  boylam: number
  nokta: api.CanliNoktaBilgisi | null
  noktaYukleniyor: boolean
  firms: api.CanliFirmsYangin[]
  odakIstegi: HaritaOdakIstegi | null
  onNoktaSec: (enlem: number, boylam: number) => void
}

const sinirla = (v: number, alt: number, ust: number) => Math.min(Math.max(v, alt), ust)
const yuvarla4 = (v: number) => Math.round(v * 10_000) / 10_000

function seciliNoktaIkonu(durum: 'kontrol' | 'yanici' | 'yaniciDegil'): L.DivIcon {
  const renk =
    durum === 'yanici' ? '#7cc46e' : durum === 'yaniciDegil' ? '#ec5a3a' : '#f2b84a'
  const halka =
    durum === 'yanici'
      ? 'rgba(124,196,110,0.32)'
      : durum === 'yaniciDegil'
        ? 'rgba(236,90,58,0.34)'
        : 'rgba(242,184,74,0.38)'
  const nabizSinifi = durum === 'kontrol' ? 'canli-nabiz-halka' : ''

  return L.divIcon({
    className: 'canli-secili-isaret',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `
      <div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;">
        <span class="${nabizSinifi}" style="position:absolute;inset:3px;border-radius:9999px;background:${halka};border:1.5px solid ${renk};"></span>
        <span style="position:absolute;left:2px;right:2px;top:50%;height:1px;background:rgba(240,238,236,0.75);transform:translateY(-0.5px);"></span>
        <span style="position:absolute;top:2px;bottom:2px;left:50%;width:1px;background:rgba(240,238,236,0.75);transform:translateX(-0.5px);"></span>
        <span style="position:relative;width:11px;height:11px;border-radius:9999px;background:${renk};border:2px solid #f0eeec;box-shadow:0 0 10px rgba(0,0,0,0.75);"></span>
      </div>
    `,
  })
}

function firmsIkonu(frp: number): L.DivIcon {
  const cap = Math.round(Math.min(Math.max(10 + Math.log10(Math.max(frp, 1)) * 4, 10), 18))
  const kutu = cap + 14
  return L.divIcon({
    className: 'canli-firms-isaret',
    iconSize: [kutu, kutu],
    iconAnchor: [kutu / 2, kutu / 2],
    html: `
      <div style="position:relative;width:${kutu}px;height:${kutu}px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
        <span class="canli-nabiz-halka" style="position:absolute;inset:2px;border-radius:9999px;background:rgba(242,148,58,0.45);"></span>
        <span style="position:relative;width:${cap}px;height:${cap}px;border-radius:9999px;background:#f59e0b;border:2px solid #141312;box-shadow:0 0 10px rgba(245,158,11,0.75);"></span>
      </div>
    `,
  })
}

/**
 * Etkileşimli uydu / topoğrafik Türkiye haritası (Leaflet), yer arama (Nominatim),
 * kalibre bölge sınırı ve canlı NASA FIRMS tespit katmanı.
 */
export function CanliHarita({
  enlem,
  boylam,
  nokta,
  noktaYukleniyor,
  firms,
  odakIstegi,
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
  onNoktaSecRef.current = onNoktaSec

  const [katman, setKatman] = useState<KatmanTuru>('uydu')

  // Yer arama durumu (Nominatim)
  const [aramaMetni, setAramaMetni] = useState('')
  const [aramaSonuclari, setAramaSonuclari] = useState<NominatimSonuc[]>([])
  const [aramaYukleniyor, setAramaYukleniyor] = useState(false)
  const [aramaHata, setAramaHata] = useState<string | null>(null)
  const [aramaAcik, setAramaAcik] = useState(false)
  const aramaKutuRef = useRef<HTMLDivElement | null>(null)

  // Leaflet harita kurulumu (bir kez)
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
    })

    L.control.zoom({ position: 'bottomright' }).addTo(map)

    const uyduKatmani = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        attribution: 'Tiles &copy; Esri',
      },
    )
    const etiketKatmani = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 18,
        opacity: 0.85,
        pane: 'overlayPane',
      },
    )
    const uyduGrubu = L.layerGroup([uyduKatmani, etiketKatmani]).addTo(map)

    const topoKatmani = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      attribution: '&copy; OpenStreetMap, SRTM | OpenTopoMap',
    })

    // Kalibre Ege–Akdeniz–Güney Marmara sınırı
    L.rectangle(KALIBRE_SINIR, {
      color: '#7cc46e',
      weight: 1.5,
      opacity: 0.55,
      dashArray: '6 6',
      fillColor: '#7cc46e',
      fillOpacity: 0.04,
      interactive: false,
    }).addTo(map)

    const firmsGrubu = L.layerGroup().addTo(map)

    const seciliIsaret = L.marker([enlem, boylam], {
      icon: seciliNoktaIkonu('kontrol'),
      interactive: false,
      zIndexOffset: 500,
    }).addTo(map)

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const lat = yuvarla4(sinirla(ev.latlng.lat, ENLEM_MIN, ENLEM_MAX))
      const lng = yuvarla4(sinirla(ev.latlng.lng, BOYLAM_MIN, BOYLAM_MAX))
      onNoktaSecRef.current(lat, lng)
    })

    haritaRef.current = map
    uyduGrubuRef.current = uyduGrubu
    topoKatmaniRef.current = topoKatmani
    seciliIsaretRef.current = seciliIsaret
    firmsGrubuRef.current = firmsGrubu

    const gozlemci = new ResizeObserver(() => {
      map.invalidateSize()
    })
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
    } else {
      if (map.hasLayer(uydu)) map.removeLayer(uydu)
      if (!map.hasLayer(topo)) topo.addTo(map)
      if (map.getZoom() > 17) map.setZoom(17)
    }
  }, [katman])

  // Seçili nokta işaretçisini konum ve arazi örtüsü durumuna göre güncelle
  useEffect(() => {
    const isaret = seciliIsaretRef.current
    if (!isaret) return
    const lat = sinirla(enlem, ENLEM_MIN, ENLEM_MAX)
    const lng = sinirla(boylam, BOYLAM_MIN, BOYLAM_MAX)
    isaret.setLatLng([lat, lng])

    const durum = noktaYukleniyor
      ? 'kontrol'
      : nokta === null
        ? 'kontrol'
        : nokta.yanici
          ? 'yanici'
          : 'yaniciDegil'
    isaret.setIcon(seciliNoktaIkonu(durum))
  }, [enlem, boylam, nokta, noktaYukleniyor])

  // Dışarıdan gelen odaklanma isteği (hazır konum veya sağ panel FIRMS tıklaması)
  useEffect(() => {
    if (!odakIstegi || !haritaRef.current) return
    const lat = sinirla(odakIstegi.enlem, ENLEM_MIN, ENLEM_MAX)
    const lng = sinirla(odakIstegi.boylam, BOYLAM_MIN, BOYLAM_MAX)
    haritaRef.current.flyTo([lat, lng], odakIstegi.zoom, { duration: 0.9 })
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
      const marker = L.marker([lat, lng], {
        icon: firmsIkonu(y.en_yuksek_frp),
        zIndexOffset: 250,
      })
      marker.bindTooltip(
        `${y.enlem.toFixed(2)}° K, ${y.boylam.toFixed(2)}° D · ${t('canli.frpBirim', {
          deger: sayi(y.en_yuksek_frp, 1),
        })} · ${t('canli.tespitSayisi', { sayi: y.tespit_sayisi })}`,
        {
          direction: 'top',
          offset: [0, -8],
          className: 'canli-harita-ipucu',
        },
      )
      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev)
        map.flyTo([lat, lng], 12, { duration: 0.9 })
        onNoktaSecRef.current(yuvarla4(lat), yuvarla4(lng))
      })
      marker.addTo(grup)
    }
  }, [firms, t])

  // Nominatim yer arama (gecikmeli + iptal destekli)
  useEffect(() => {
    const sorgu = aramaMetni.trim()
    if (sorgu.length < 2) {
      setAramaSonuclari([])
      setAramaYukleniyor(false)
      setAramaHata(null)
      return
    }

    const controller = new AbortController()
    setAramaYukleniyor(true)
    setAramaHata(null)

    const zamanlayici = window.setTimeout(() => {
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=tr&limit=5&accept-language=tr&q=${encodeURIComponent(
        sorgu,
      )}`
      fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
        .then((yanit) => {
          if (!yanit.ok) throw new Error(t('canli.aramaHata'))
          return yanit.json() as Promise<NominatimSonuc[]>
        })
        .then((veri) => {
          setAramaSonuclari(Array.isArray(veri) ? veri : [])
          setAramaYukleniyor(false)
          setAramaAcik(true)
        })
        .catch((e) => {
          if (e instanceof DOMException && e.name === 'AbortError') return
          setAramaHata(t('canli.aramaHata'))
          setAramaYukleniyor(false)
        })
    }, 350)

    return () => {
      window.clearTimeout(zamanlayici)
      controller.abort()
    }
  }, [aramaMetni, t])

  // Arama açılır listesini dışarı tıklayınca kapat
  useEffect(() => {
    const disariTikla = (ev: MouseEvent) => {
      if (aramaKutuRef.current && !aramaKutuRef.current.contains(ev.target as Node)) {
        setAramaAcik(false)
      }
    }
    document.addEventListener('mousedown', disariTikla)
    return () => document.removeEventListener('mousedown', disariTikla)
  }, [])

  const sonucSec = (s: NominatimSonuc) => {
    const lat = yuvarla4(sinirla(Number.parseFloat(s.lat), ENLEM_MIN, ENLEM_MAX))
    const lon = yuvarla4(sinirla(Number.parseFloat(s.lon), BOYLAM_MIN, BOYLAM_MAX))
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    setAramaAcik(false)
    setAramaMetni(s.display_name.split(',')[0] ?? s.display_name)
    haritaRef.current?.flyTo([lat, lon], 13, { duration: 1.0 })
    onNoktaSec(lat, lon)
  }

  const aramaGonder = (e: FormEvent) => {
    e.preventDefault()
    if (aramaSonuclari.length > 0) {
      sonucSec(aramaSonuclari[0])
    } else if (aramaMetni.trim().length >= 2) {
      setAramaAcik(true)
    }
  }

  const durdur = (e: { stopPropagation: () => void }) => e.stopPropagation()

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      {/* Leaflet harita tuvali */}
      <div
        ref={kapsayiciRef}
        aria-label={t('canli.haritaIpucu')}
        className="h-full w-full cursor-crosshair"
      />

      {/* Sol üst: Yer arama çubuğu */}
      <div
        ref={aramaKutuRef}
        onClick={durdur}
        onDoubleClick={durdur}
        onWheel={durdur}
        className="pointer-events-auto absolute top-3 left-3 z-[1000] w-[min(340px,calc(100%-170px))]"
      >
        <form onSubmit={aramaGonder} className="relative">
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            fill="none"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-soluk"
          >
            <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.6" />
            <path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            type="text"
            value={aramaMetni}
            onFocus={() => {
              if (aramaSonuclari.length > 0 || aramaHata) setAramaAcik(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setAramaAcik(false)
            }}
            onChange={(e) => setAramaMetni(e.target.value)}
            placeholder={t('canli.aramaYerTutucu')}
            className="w-full rounded-xl bg-panel/90 py-2 pr-8 pl-9 text-[12.5px] text-metin placeholder-soluk shadow-[0_8px_24px_rgba(0,0,0,0.45)] ring-1 ring-white/[0.12] backdrop-blur-md focus:ring-ates/70 focus:outline-none"
          />
          {aramaMetni && (
            <button
              type="button"
              aria-label={t('canli.aramaTemizle')}
              onClick={() => {
                setAramaMetni('')
                setAramaSonuclari([])
                setAramaAcik(false)
              }}
              className="absolute top-1/2 right-2 flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-[13px] text-soluk hover:bg-white/[0.08] hover:text-metin"
            >
              ×
            </button>
          )}
        </form>

        {aramaAcik && (aramaYukleniyor || aramaHata || aramaMetni.trim().length >= 2) && (
          <div className="mt-1.5 overflow-hidden rounded-xl bg-panel/95 shadow-[0_12px_32px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.12] backdrop-blur-md">
            {aramaYukleniyor ? (
              <div className="px-3 py-2.5 text-[12px] text-soluk">{t('canli.aramaYukleniyor')}</div>
            ) : aramaHata ? (
              <div className="px-3 py-2.5 text-[12px] text-ates-acik">{aramaHata}</div>
            ) : aramaSonuclari.length === 0 ? (
              <div className="px-3 py-2.5 text-[12px] text-soluk">{t('canli.aramaSonucYok')}</div>
            ) : (
              <ul className="max-h-56 divide-y divide-white/[0.05] overflow-y-auto">
                {aramaSonuclari.map((s) => {
                  const parcalar = s.display_name.split(',')
                  const baslik = parcalar[0]?.trim() ?? s.display_name
                  const alt = parcalar.slice(1, 4).join(',').trim()
                  return (
                    <li key={s.place_id}>
                      <button
                        type="button"
                        onClick={() => sonucSec(s)}
                        className="flex w-full flex-col px-3 py-2 text-left transition-colors hover:bg-white/[0.08]"
                      >
                        <span className="truncate text-[12.5px] font-medium text-metin">{baslik}</span>
                        {alt && <span className="truncate text-[11px] text-soluk">{alt}</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Sağ üst: Uydu / Topoğrafik katman seçici */}
      <div
        onClick={durdur}
        onDoubleClick={durdur}
        onWheel={durdur}
        role="group"
        aria-label={t('katmanlar.harita')}
        className="pointer-events-auto absolute top-3 right-3 z-[1000] flex rounded-xl bg-panel/90 p-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)] ring-1 ring-white/[0.12] backdrop-blur-md"
      >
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
            className={`rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              katman === kod
                ? 'bg-white/[0.16] text-metin shadow-sm'
                : 'text-soluk hover:bg-white/[0.06] hover:text-metin'
            }`}
          >
            {etiket}
          </button>
        ))}
      </div>
    </div>
  )
}
