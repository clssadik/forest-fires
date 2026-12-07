import { useEffect, useId, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { gunAySaat, sayi } from '../../bicim'
import { useSayfa } from '../../durum/sayfa'
import * as api from '../../olay/api'
import { IkonRadar } from '../ikonlar'

const ENLEM_MIN = 35.5
const ENLEM_MAX = 42.5
const BOYLAM_MIN = 25.5
const BOYLAM_MAX = 45.0
const KALIBRE_ENLEM_UST = 40.6
const KALIBRE_BOYLAM_UST = 37.0

const HARITA_GEN = 650
const HARITA_YUK = 300
const SURELER = [12, 24, 48] as const

interface HazirKonum {
  anahtar: 'marmaris' | 'manavgat' | 'izmir' | 'canakkale' | 'bolu'
  enlem: number
  boylam: number
}

const HAZIR_KONUMLAR: HazirKonum[] = [
  { anahtar: 'marmaris', enlem: 36.85, boylam: 28.27 },
  { anahtar: 'manavgat', enlem: 36.79, boylam: 31.44 },
  { anahtar: 'izmir', enlem: 38.42, boylam: 27.14 },
  { anahtar: 'canakkale', enlem: 40.15, boylam: 26.41 },
  { anahtar: 'bolu', enlem: 40.73, boylam: 31.61 },
]

/** Haritada yön duygusu veren referans şehir noktaları. */
const REFERANS_SEHIRLER: { ad: string; enlem: number; boylam: number; dy?: number }[] = [
  { ad: 'İstanbul', enlem: 41.01, boylam: 28.98, dy: -8 },
  { ad: 'Ankara', enlem: 39.93, boylam: 32.86, dy: -8 },
  { ad: 'İzmir', enlem: 38.42, boylam: 27.14, dy: -8 },
  { ad: 'Antalya', enlem: 36.89, boylam: 30.71, dy: 14 },
  { ad: 'Adana', enlem: 37.0, boylam: 35.32, dy: -8 },
  { ad: 'Trabzon', enlem: 41.0, boylam: 39.72, dy: -8 },
  { ad: 'Erzurum', enlem: 39.9, boylam: 41.27, dy: -8 },
  { ad: 'Diyarbakır', enlem: 37.91, boylam: 40.23, dy: 14 },
]

/** Basitleştirilmiş Türkiye sınır çokgenleri ([boylam, enlem]). */
const TRAKYA: [number, number][] = [
  [26.35, 41.72],
  [27.18, 41.98],
  [28.0, 41.98],
  [28.98, 41.22],
  [28.95, 41.0],
  [27.95, 41.02],
  [26.9, 40.62],
  [26.2, 40.05],
  [26.05, 40.6],
  [26.35, 41.15],
]

const ANADOLU: [number, number][] = [
  [29.1, 41.22],
  [30.35, 41.15],
  [31.45, 41.3],
  [32.35, 41.75],
  [33.65, 42.0],
  [35.15, 42.03],
  [36.35, 41.32],
  [37.88, 41.0],
  [39.72, 41.0],
  [41.55, 41.52],
  [42.75, 41.52],
  [43.65, 40.75],
  [44.8, 39.65],
  [44.35, 38.45],
  [44.78, 37.15],
  [43.25, 37.3],
  [42.35, 37.15],
  [40.7, 37.05],
  [38.8, 36.7],
  [36.6, 36.82],
  [36.2, 35.82],
  [35.95, 36.3],
  [36.15, 36.65],
  [35.35, 36.55],
  [34.62, 36.78],
  [33.9, 36.28],
  [32.85, 36.02],
  [32.0, 36.54],
  [30.7, 36.88],
  [30.4, 36.22],
  [29.1, 36.62],
  [28.25, 36.75],
  [27.42, 36.68],
  [27.4, 37.05],
  [27.25, 37.85],
  [26.35, 38.3],
  [27.05, 38.45],
  [26.7, 39.32],
  [26.15, 39.5],
  [26.35, 40.15],
  [27.3, 40.42],
  [28.85, 40.4],
  [29.4, 40.72],
  [29.02, 40.98],
]

const sinirla = (v: number, alt: number, ust: number) => Math.min(Math.max(v, alt), ust)
const yuvarla = (v: number) => Math.round(v * 100) / 100
const xOf = (boylam: number) => ((boylam - BOYLAM_MIN) / (BOYLAM_MAX - BOYLAM_MIN)) * HARITA_GEN
const yOf = (enlem: number) => ((ENLEM_MAX - enlem) / (ENLEM_MAX - ENLEM_MIN)) * HARITA_YUK
const cokgenNoktalari = (noktalar: [number, number][]) =>
  noktalar.map(([b, e]) => `${xOf(b).toFixed(1)},${yOf(e).toFixed(1)}`).join(' ')

const TRAKYA_N = cokgenNoktalari(TRAKYA)
const ANADOLU_N = cokgenNoktalari(ANADOLU)

const kalibreMi = (enlem: number, boylam: number) => enlem <= KALIBRE_ENLEM_UST && boylam <= KALIBRE_BOYLAM_UST
const dereceBicim = (v: number) => v.toFixed(2).replace('.', ',')

/**
 * Türkiye Canlı Simülasyon tam sayfa konum seçici: solda büyük etkileşimli Türkiye
 * haritası (aktif NASA FIRMS tespitleri dahil), sağda kontroller ve canlı FIRMS listesi.
 */
export function CanliSayfasi() {
  const { t } = useTranslation()
  const canliSonucAc = useSayfa((d) => d.canliSonucAc)

  const [enlem, setEnlem] = useState(36.85)
  const [boylam, setBoylam] = useState(28.27)
  const [saat, setSaat] = useState<(typeof SURELER)[number]>(24)
  const [calisiyor, setCalisiyor] = useState(false)
  const [hata, setHata] = useState<string | null>(null)

  const [firms, setFirms] = useState<api.CanliFirmsYaniti | null>(null)
  const [firmsYukleniyor, setFirmsYukleniyor] = useState(true)
  const [firmsHata, setFirmsHata] = useState<string | null>(null)

  const kirpmaId = useId()

  const firmsGetir = () => {
    setFirmsYukleniyor(true)
    setFirmsHata(null)
    api
      .canliFirms(1)
      .then((yanit) => {
        setFirms(yanit)
        setFirmsYukleniyor(false)
      })
      .catch((e) => {
        setFirmsHata(e instanceof Error ? e.message : t('canli.firmsHata'))
        setFirmsYukleniyor(false)
      })
  }

  useEffect(() => {
    firmsGetir()
  }, [])

  const haritaTikla = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return
    const rx = (e.clientX - r.left) / r.width
    const ry = (e.clientY - r.top) / r.height
    setBoylam(yuvarla(sinirla(BOYLAM_MIN + rx * (BOYLAM_MAX - BOYLAM_MIN), BOYLAM_MIN, BOYLAM_MAX)))
    setEnlem(yuvarla(sinirla(ENLEM_MAX - ry * (ENLEM_MAX - ENLEM_MIN), ENLEM_MIN, ENLEM_MAX)))
    setHata(null)
  }

  const noktaSec = (e: number, b: number) => {
    setEnlem(yuvarla(sinirla(e, ENLEM_MIN, ENLEM_MAX)))
    setBoylam(yuvarla(sinirla(b, BOYLAM_MIN, BOYLAM_MAX)))
    setHata(null)
  }

  const baslat = async () => {
    if (calisiyor) return
    setCalisiyor(true)
    setHata(null)
    try {
      const yanit = await api.canliSimulasyonBaslat({
        enlem: sinirla(enlem, ENLEM_MIN, ENLEM_MAX),
        boylam: sinirla(boylam, BOYLAM_MIN, BOYLAM_MAX),
        saat,
      })
      canliSonucAc(yanit.ad)
    } catch (e) {
      setHata(e instanceof Error ? e.message : String(e))
    } finally {
      setCalisiyor(false)
    }
  }

  const kalibre = kalibreMi(enlem, boylam)
  const isaretX = xOf(sinirla(boylam, BOYLAM_MIN, BOYLAM_MAX))
  const isaretY = yOf(sinirla(enlem, ENLEM_MIN, ENLEM_MAX))
  const aktifFirms = firms?.yanginlar ?? []

  return (
    <div className="flex min-h-0 flex-1 gap-2 px-2 pb-2">
      {/* Sol sütun: Büyük etkileşimli Türkiye Haritası */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-panel ring-1 ring-white/[0.07]">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.06] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="text-[14.5px] font-semibold text-metin">{t('canli.haritaBaslik')}</h2>
            <p className="mt-0.5 truncate text-[12px] text-soluk">{t('canli.haritaAltBaslik')}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!firmsYukleniyor && !firmsHata && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] px-2.5 py-1 text-[11.5px] text-ikincil tabular-nums ring-1 ring-white/[0.07]">
                <span
                  aria-hidden
                  className={`size-1.5 rounded-full ${aktifFirms.length > 0 ? 'bg-ates' : 'bg-soluk/60'}`}
                />
                {t('canli.firmsAktifSayi', { sayi: aktifFirms.length })}
              </span>
            )}
          </div>
        </header>

        {/* Harita tuvali */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.025)_0%,transparent_70%)] p-5 sm:p-8">
          <svg
            viewBox={`0 0 ${HARITA_GEN} ${HARITA_YUK}`}
            onClick={haritaTikla}
            role="img"
            aria-label={t('canli.haritaIpucu')}
            className="max-h-full w-full max-w-[920px] cursor-crosshair select-none drop-shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
          >
            <defs>
              <clipPath id={kirpmaId}>
                <polygon points={TRAKYA_N} />
                <polygon points={ANADOLU_N} />
              </clipPath>
            </defs>

            {/* Enlem / boylam kılavuz çizgileri */}
            {[36, 38, 40, 42].map((lat) => (
              <g key={`lat-${lat}`}>
                <line
                  x1={0}
                  y1={yOf(lat)}
                  x2={HARITA_GEN}
                  y2={yOf(lat)}
                  stroke="rgba(255,255,255,0.045)"
                  strokeWidth={1}
                />
                <text x={8} y={yOf(lat) - 4} className="fill-silik/70 text-[9px] tabular-nums">
                  {lat}°K
                </text>
              </g>
            ))}
            {[28, 32, 36, 40, 44].map((lon) => (
              <g key={`lon-${lon}`}>
                <line
                  x1={xOf(lon)}
                  y1={0}
                  x2={xOf(lon)}
                  y2={HARITA_YUK}
                  stroke="rgba(255,255,255,0.045)"
                  strokeWidth={1}
                />
                <text x={xOf(lon) + 4} y={HARITA_YUK - 6} className="fill-silik/70 text-[9px] tabular-nums">
                  {lon}°D
                </text>
              </g>
            ))}

            {/* Türkiye silueti */}
            <polygon
              points={TRAKYA_N}
              fill="rgba(255,255,255,0.065)"
              stroke="rgba(255,255,255,0.24)"
              strokeWidth={1.25}
              strokeLinejoin="round"
            />
            <polygon
              points={ANADOLU_N}
              fill="rgba(255,255,255,0.065)"
              stroke="rgba(255,255,255,0.24)"
              strokeWidth={1.25}
              strokeLinejoin="round"
            />

            {/* Ege–Akdeniz–Güney Marmara kalibre kuşağı */}
            <rect
              x={0}
              y={yOf(KALIBRE_ENLEM_UST)}
              width={xOf(KALIBRE_BOYLAM_UST)}
              height={HARITA_YUK - yOf(KALIBRE_ENLEM_UST)}
              fill="rgba(124,196,110,0.13)"
              clipPath={`url(#${kirpmaId})`}
            />

            {/* Referans şehir etiketleri */}
            <g className="pointer-events-none">
              {REFERANS_SEHIRLER.map((s) => (
                <g key={s.ad}>
                  <circle cx={xOf(s.boylam)} cy={yOf(s.enlem)} r={1.8} fill="rgba(240,238,236,0.32)" />
                  <text
                    x={xOf(s.boylam)}
                    y={yOf(s.enlem) + (s.dy ?? -8)}
                    textAnchor="middle"
                    className="fill-soluk/65 text-[9.5px] font-medium"
                  >
                    {s.ad}
                  </text>
                </g>
              ))}
            </g>

            {/* Aktif NASA FIRMS tespitleri (tıklanabilir) */}
            {aktifFirms.map((y, i) => {
              const fx = xOf(sinirla(y.boylam, BOYLAM_MIN, BOYLAM_MAX))
              const fy = yOf(sinirla(y.enlem, ENLEM_MIN, ENLEM_MAX))
              const r = Math.min(Math.max(3.5 + Math.log10(Math.max(y.en_yuksek_frp, 1)) * 1.8, 3.5), 7.5)
              return (
                <g
                  key={`firms-${y.enlem}-${y.boylam}-${i}`}
                  onClick={(ev) => {
                    ev.stopPropagation()
                    noktaSec(y.enlem, y.boylam)
                  }}
                  className="cursor-pointer"
                >
                  <title>
                    {`${y.enlem.toFixed(2)}° K, ${y.boylam.toFixed(2)}° D · ${t('canli.frpBirim', { deger: sayi(y.en_yuksek_frp, 1) })} · ${t('canli.tespitSayisi', { sayi: y.tespit_sayisi })}`}
                  </title>
                  <circle cx={fx} cy={fy} r={r + 5} fill="rgba(242,184,74,0.18)" />
                  <circle cx={fx} cy={fy} r={r} fill="#f2b84a" stroke="#09090a" strokeWidth={1} />
                </g>
              )
            })}

            {/* Seçili tutuşma noktası işaretçisi */}
            <g className="pointer-events-none">
              <circle cx={isaretX} cy={isaretY} r={16} fill="rgba(236,90,58,0.16)" />
              <circle cx={isaretX} cy={isaretY} r={9} fill="rgba(236,90,58,0.35)" />
              <line
                x1={isaretX - 13}
                y1={isaretY}
                x2={isaretX + 13}
                y2={isaretY}
                stroke="rgba(240,238,236,0.55)"
                strokeWidth={0.9}
              />
              <line
                x1={isaretX}
                y1={isaretY - 13}
                x2={isaretX}
                y2={isaretY + 13}
                stroke="rgba(240,238,236,0.55)"
                strokeWidth={0.9}
              />
              <circle cx={isaretX} cy={isaretY} r={4} fill="#ec5a3a" stroke="#f0eeec" strokeWidth={1.5} />
            </g>
          </svg>
        </div>

        {/* Alt koordinat okuması ve lejant */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] bg-panel-baslik/35 px-5 py-2.5 text-[12px]">
          <div className="flex items-center gap-2.5 tabular-nums">
            <span className="font-medium text-metin">
              {t('harita.enlem', { deger: dereceBicim(enlem) })} · {t('harita.boylam', { deger: dereceBicim(boylam) })}
            </span>
            <span aria-hidden className="text-silik">
              |
            </span>
            <span className={`inline-flex items-center gap-1.5 ${kalibre ? 'text-yesil' : 'text-sari'}`}>
              <span aria-hidden className={`size-1.5 rounded-full ${kalibre ? 'bg-yesil' : 'bg-sari'}`} />
              {kalibre ? t('canli.kalibreBolge') : t('canli.kalibrasyonDisi')}
            </span>
          </div>
          <div className="flex items-center gap-4 text-[11.5px] text-soluk">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-[3px] bg-yesil/25 ring-1 ring-yesil/50" />
              {t('canli.lejant.kalibre')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-sari" />
              {t('canli.lejant.firms')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-ates ring-2 ring-ates/35" />
              {t('canli.lejant.secili')}
            </span>
          </div>
        </footer>
      </section>

      {/* Sağ sütun: Kontroller, Canlı FIRMS listesi ve Başlat */}
      <aside className="flex w-[380px] shrink-0 flex-col overflow-hidden rounded-2xl bg-panel ring-1 ring-white/[0.07]">
        <header className="flex shrink-0 items-center gap-2 border-b border-white/[0.06] px-5 py-3.5">
          <IkonRadar boyut={16} className="text-ates" />
          <h2 className="text-[14.5px] font-semibold text-metin">{t('canli.baslik')}</h2>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {/* Hızlı konum kısayolları */}
          <div>
            <div className="mb-2 text-[11.5px] font-medium text-soluk">{t('canli.hazirKonumBaslik')}</div>
            <div className="flex flex-wrap gap-1.5">
              {HAZIR_KONUMLAR.map((k) => {
                const secili = Math.abs(enlem - k.enlem) < 0.02 && Math.abs(boylam - k.boylam) < 0.02
                return (
                  <button
                    key={k.anahtar}
                    type="button"
                    onClick={() => noktaSec(k.enlem, k.boylam)}
                    className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
                      secili
                        ? 'bg-ates/20 text-ates-acik ring-1 ring-ates/40'
                        : 'bg-white/[0.05] text-ikincil hover:bg-white/[0.09] hover:text-metin'
                    }`}
                  >
                    {t(`canli.hazirKonumlar.${k.anahtar}`)}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Enlem / Boylam */}
          <div>
            <div className="mb-2 text-[11.5px] font-medium text-soluk">{t('canli.koordinatlar')}</div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[11px] text-soluk">{t('canli.enlem')}</span>
                <input
                  type="number"
                  step="0.01"
                  min={ENLEM_MIN}
                  max={ENLEM_MAX}
                  value={enlem}
                  onChange={(e) => {
                    const v = Number.parseFloat(e.target.value)
                    if (Number.isFinite(v)) setEnlem(v)
                  }}
                  className="mt-1 w-full rounded-xl bg-white/[0.05] px-3 py-1.5 text-[13px] text-metin tabular-nums ring-1 ring-white/[0.08] focus:ring-ates/60 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-soluk">{t('canli.boylam')}</span>
                <input
                  type="number"
                  step="0.01"
                  min={BOYLAM_MIN}
                  max={BOYLAM_MAX}
                  value={boylam}
                  onChange={(e) => {
                    const v = Number.parseFloat(e.target.value)
                    if (Number.isFinite(v)) setBoylam(v)
                  }}
                  className="mt-1 w-full rounded-xl bg-white/[0.05] px-3 py-1.5 text-[13px] text-metin tabular-nums ring-1 ring-white/[0.08] focus:ring-ates/60 focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* Süre seçimi */}
          <div>
            <div className="mb-2 text-[11.5px] font-medium text-soluk">{t('canli.sure')}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {SURELER.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSaat(s)}
                  className={`rounded-xl py-1.5 text-[12.5px] font-medium tabular-nums transition-colors ${
                    saat === s
                      ? 'bg-white/[0.14] text-metin ring-1 ring-white/[0.16]'
                      : 'bg-white/[0.04] text-soluk hover:bg-white/[0.08] hover:text-metin'
                  }`}
                >
                  {t('canli.saatKisaltma', { saat: s })}
                </button>
              ))}
            </div>
          </div>

          {/* Ekosistem kalibrasyon rozeti */}
          <div
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[12px] leading-4 ${
              kalibre
                ? 'bg-yesil/10 text-yesil ring-1 ring-yesil/20'
                : 'bg-sari/10 text-sari ring-1 ring-sari/20'
            }`}
          >
            <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${kalibre ? 'bg-yesil' : 'bg-sari'}`} />
            <span>{kalibre ? t('canli.kalibreBolge') : t('canli.kalibrasyonDisi')}</span>
          </div>

          {/* Canlı FIRMS (Son 24 sa) */}
          <div className="border-t border-white/[0.06] pt-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold text-metin">{t('canli.firmsBaslik')}</h3>
              <button
                type="button"
                disabled={firmsYukleniyor}
                onClick={firmsGetir}
                className="rounded-lg px-2 py-0.5 text-[11px] text-soluk transition-colors hover:bg-white/[0.06] hover:text-metin disabled:opacity-50"
              >
                {t('canli.yenile')}
              </button>
            </div>

            {firmsYukleniyor ? (
              <div className="rounded-xl bg-white/[0.03] px-3 py-5 text-center text-[12px] text-soluk">
                {t('canli.firmsYukleniyor')}
              </div>
            ) : firmsHata ? (
              <div className="rounded-xl bg-white/[0.03] px-3 py-4 text-center">
                <p className="text-[12px] text-ates-acik">{firmsHata}</p>
                <button
                  type="button"
                  onClick={firmsGetir}
                  className="mt-2 rounded-lg bg-white/[0.07] px-2.5 py-1 text-[11.5px] text-metin hover:bg-white/[0.12]"
                >
                  {t('canli.yenile')}
                </button>
              </div>
            ) : aktifFirms.length > 0 ? (
              <div className="space-y-1.5">
                {firms?.uyari && (
                  <p className="rounded-lg bg-sari/10 px-2.5 py-1.5 text-[11px] leading-4 text-sari ring-1 ring-sari/20">
                    {firms.uyari}
                  </p>
                )}
                <ul className="max-h-[196px] space-y-1 overflow-y-auto pr-0.5">
                  {aktifFirms.map((y, i) => {
                    const secili = Math.abs(enlem - y.enlem) < 0.01 && Math.abs(boylam - y.boylam) < 0.01
                    const zamanMs = Date.parse(y.son_tespit_utc)
                    return (
                      <li key={`${y.enlem}-${y.boylam}-${i}`}>
                        <button
                          type="button"
                          onClick={() => noktaSec(y.enlem, y.boylam)}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                            secili ? 'bg-ates/15 ring-1 ring-ates/40' : 'bg-white/[0.03] hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-metin tabular-nums">
                              <span>
                                {y.enlem.toFixed(2)}° K, {y.boylam.toFixed(2)}° D
                              </span>
                              {secili && (
                                <span className="rounded bg-ates/25 px-1.5 text-[10px] text-ates-acik">
                                  {t('canli.seciliKonum')}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-[11px] text-soluk tabular-nums">
                              {t('canli.tespitSayisi', { sayi: y.tespit_sayisi })}
                              {Number.isFinite(zamanMs) && ` · ${gunAySaat(zamanMs)}`}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-lg bg-sari/15 px-2 py-0.5 text-[11.5px] font-medium text-sari tabular-nums">
                            {t('canli.frpBirim', { deger: sayi(y.en_yuksek_frp, 1) })}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : (
              <div className="rounded-xl bg-white/[0.03] px-3.5 py-4 text-center">
                <p className="text-[12.5px] font-medium text-ikincil">{t('canli.firmsBosBaslik')}</p>
                <p className="mt-1 text-[11.5px] leading-4 text-soluk">
                  {firms?.uyari ?? t('canli.firmsBosAciklama')}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Alt eylem alanı */}
        <footer className="shrink-0 space-y-2.5 border-t border-white/[0.06] bg-panel-baslik/35 p-4">
          {hata && (
            <p
              role="alert"
              className="rounded-xl bg-ates/12 px-3 py-2 text-[12px] leading-4 text-ates-acik ring-1 ring-ates/30"
            >
              {hata}
            </p>
          )}
          <button
            type="button"
            disabled={calisiyor}
            onClick={() => void baslat()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-ates px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_4px_18px_rgba(236,90,58,0.35)] transition-colors hover:bg-ates-acik disabled:opacity-60"
          >
            {calisiyor ? (
              <>
                <span
                  aria-hidden
                  className="size-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white"
                />
                <span>{t('canli.calisiyor')}</span>
                <span className="text-[11.5px] font-normal text-white/80">{t('canli.tahminiSure')}</span>
              </>
            ) : (
              <span>{t('canli.simuleEt')}</span>
            )}
          </button>
          <p className="text-[11px] leading-[15.5px] text-soluk/85">{t('canli.guvenNotu')}</p>
        </footer>
      </aside>
    </div>
  )
}
