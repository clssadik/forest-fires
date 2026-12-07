import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { gunAySaat, sayi } from '../../bicim'
import { useOlay } from '../../durum/olay'
import * as api from '../../olay/api'
import { IkonKapat, IkonRadar } from '../ikonlar'
import { RayDugmesi } from '../RayDugmesi'

const ENLEM_MIN = 35.5
const ENLEM_MAX = 42.5
const BOYLAM_MIN = 25.5
const BOYLAM_MAX = 45.0
const KALIBRE_ENLEM_UST = 40.6
const KALIBRE_BOYLAM_UST = 37.0

const HARITA_GEN = 325
const HARITA_YUK = 150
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

type Sekme = 'konum' | 'firms'

/**
 * Türkiye Canlı Simülasyon penceresi: haritadan ya da aktif NASA FIRMS tespitlerinden
 * nokta seçip 12/24/48 saatlik yayılım simülasyonu başlatır.
 */
export function CanliSimulasyon({ gorunum = 'ustBar' }: { gorunum?: 'ustBar' | 'ray' }) {
  const { t } = useTranslation()
  const yukle = useOlay((d) => d.yukle)
  const canliAktif = useOlay((d) => Boolean(d.veri?.bilgi.canli))

  const [konum, setKonum] = useState<{ sol: number; ust: number } | null>(null)
  const acik = konum !== null
  const [sekme, setSekme] = useState<Sekme>('konum')
  const [enlem, setEnlem] = useState(36.85)
  const [boylam, setBoylam] = useState(28.27)
  const [saat, setSaat] = useState<(typeof SURELER)[number]>(24)
  const [calisiyor, setCalisiyor] = useState(false)
  const [hata, setHata] = useState<string | null>(null)

  const [firms, setFirms] = useState<api.CanliFirmsYaniti | null>(null)
  const [firmsYukleniyor, setFirmsYukleniyor] = useState(false)
  const [firmsHata, setFirmsHata] = useState<string | null>(null)

  const kap = useRef<HTMLDivElement>(null)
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
    if (!acik) return
    const disari = (e: PointerEvent) => {
      if (!kap.current?.contains(e.target as Node)) setKonum(null)
    }
    const kacis = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setKonum(null)
    }
    document.addEventListener('pointerdown', disari)
    document.addEventListener('keydown', kacis)
    return () => {
      document.removeEventListener('pointerdown', disari)
      document.removeEventListener('keydown', kacis)
    }
  }, [acik])

  useEffect(() => {
    if (acik && sekme === 'firms' && firms === null && !firmsYukleniyor) {
      firmsGetir()
    }
  }, [acik, sekme])

  const acKapat = (e: MouseEvent<HTMLButtonElement>) => {
    if (acik) return setKonum(null)
    const k = e.currentTarget.getBoundingClientRect()
    const gen = 360
    const sol =
      gorunum === 'ray'
        ? Math.min(k.right + 10, window.innerWidth - gen - 12)
        : Math.min(Math.max(k.left, 12), window.innerWidth - gen - 12)
    const ust = gorunum === 'ray' ? Math.max(12, Math.min(k.top, window.innerHeight - 520)) : k.bottom + 8
    setKonum({ sol, ust })
    setHata(null)
  }

  const haritaTikla = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return
    const rx = (e.clientX - r.left) / r.width
    const ry = (e.clientY - r.top) / r.height
    setBoylam(yuvarla(sinirla(BOYLAM_MIN + rx * (BOYLAM_MAX - BOYLAM_MIN), BOYLAM_MIN, BOYLAM_MAX)))
    setEnlem(yuvarla(sinirla(ENLEM_MAX - ry * (ENLEM_MAX - ENLEM_MIN), ENLEM_MIN, ENLEM_MAX)))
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
      setKonum(null)
      void yukle(yanit.ad)
    } catch (e) {
      setHata(e instanceof Error ? e.message : String(e))
    } finally {
      setCalisiyor(false)
    }
  }

  const kalibre = kalibreMi(enlem, boylam)
  const isaretX = xOf(sinirla(boylam, BOYLAM_MIN, BOYLAM_MAX))
  const isaretY = yOf(sinirla(enlem, ENLEM_MIN, ENLEM_MAX))

  return (
    <div ref={kap}>
      {gorunum === 'ray' ? (
        <RayDugmesi
          ad={t('canli.dugme')}
          ikon={<IkonRadar boyut={18} />}
          ipucu="sag"
          secili={acik || canliAktif}
          aria-haspopup="dialog"
          aria-expanded={acik}
          onClick={acKapat}
        />
      ) : (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={acik}
          onClick={acKapat}
          className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-medium transition-colors ring-1 ${
            acik || canliAktif
              ? 'bg-ates/18 text-ates-acik ring-ates/35'
              : 'bg-white/[0.04] text-ikincil ring-white/[0.08] hover:bg-white/[0.08] hover:text-metin'
          }`}
        >
          <IkonRadar boyut={14} className={canliAktif ? 'text-ates-acik' : 'text-ates'} />
          <span>{t('canli.dugme')}</span>
        </button>
      )}

      {konum && (
        <div
          role="dialog"
          aria-label={t('canli.baslik')}
          className="fixed z-50 w-[360px] rounded-2xl border-0 bg-panel/92 p-3.5 text-metin shadow-[0_12px_36px_rgba(0,0,0,0.65)] ring-1 ring-white/[0.10] backdrop-blur-xl"
          style={{ left: konum.sol, top: konum.ust }}
        >
          {/* Başlık */}
          <div className="flex items-center justify-between gap-2 pb-2.5">
            <div className="flex items-center gap-2">
              <IkonRadar boyut={15} className="text-ates" />
              <h2 className="text-[13.5px] font-semibold text-metin">{t('canli.baslik')}</h2>
            </div>
            <button
              type="button"
              onClick={() => setKonum(null)}
              aria-label={t('olayDuzeni.kapat')}
              className="grid size-6 place-items-center rounded-lg text-soluk transition-colors hover:bg-white/[0.07] hover:text-metin"
            >
              <IkonKapat boyut={13} />
            </button>
          </div>

          {/* Sekmeler */}
          <div
            role="tablist"
            className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.04] p-0.5 ring-1 ring-white/[0.06]"
          >
            {(['konum', 'firms'] as const).map((s) => {
              const etkin = sekme === s
              return (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={etkin}
                  onClick={() => setSekme(s)}
                  className={`rounded-[10px] py-1.5 text-[12px] font-medium transition-colors ${
                    etkin ? 'bg-yuzey-acik text-metin shadow-sm' : 'text-soluk hover:text-metin'
                  }`}
                >
                  {t(`canli.sekmeler.${s}`)}
                </button>
              )
            })}
          </div>

          {sekme === 'konum' ? (
            <div>
              {/* Etkileşimli Türkiye SVG haritası */}
              <div className="relative overflow-hidden rounded-xl bg-zemin/80 ring-1 ring-white/[0.07]">
                <svg
                  viewBox={`0 0 ${HARITA_GEN} ${HARITA_YUK}`}
                  onClick={haritaTikla}
                  role="img"
                  aria-label={t('canli.haritaIpucu')}
                  className="block w-full cursor-crosshair select-none"
                >
                  <defs>
                    <clipPath id={kirpmaId}>
                      <polygon points={TRAKYA_N} />
                      <polygon points={ANADOLU_N} />
                    </clipPath>
                  </defs>
                  {/* İnce enlem/boylam ızgarası */}
                  {[36, 38, 40, 42].map((lat) => (
                    <line
                      key={`lat-${lat}`}
                      x1={0}
                      y1={yOf(lat)}
                      x2={HARITA_GEN}
                      y2={yOf(lat)}
                      stroke="rgba(255,255,255,0.04)"
                      strokeWidth={0.7}
                    />
                  ))}
                  {[28, 32, 36, 40, 44].map((lon) => (
                    <line
                      key={`lon-${lon}`}
                      x1={xOf(lon)}
                      y1={0}
                      x2={xOf(lon)}
                      y2={HARITA_YUK}
                      stroke="rgba(255,255,255,0.04)"
                      strokeWidth={0.7}
                    />
                  ))}
                  {/* Türkiye silueti */}
                  <polygon points={TRAKYA_N} fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.22)" strokeWidth={0.9} strokeLinejoin="round" />
                  <polygon points={ANADOLU_N} fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.22)" strokeWidth={0.9} strokeLinejoin="round" />
                  {/* Ege–Akdeniz kalibre kuşağı gölgelendirmesi */}
                  <rect
                    x={0}
                    y={yOf(KALIBRE_ENLEM_UST)}
                    width={xOf(KALIBRE_BOYLAM_UST)}
                    height={HARITA_YUK - yOf(KALIBRE_ENLEM_UST)}
                    fill="rgba(124,196,110,0.14)"
                    clipPath={`url(#${kirpmaId})`}
                  />
                  {/* Seçili nokta işaretçisi */}
                  <g className="pointer-events-none">
                    <circle cx={isaretX} cy={isaretY} r={8} fill="rgba(236,90,58,0.22)" />
                    <circle cx={isaretX} cy={isaretY} r={4.5} fill="rgba(236,90,58,0.45)" />
                    <circle cx={isaretX} cy={isaretY} r={2.4} fill="#ec5a3a" stroke="#f0eeec" strokeWidth={1} />
                  </g>
                </svg>
                <span className="pointer-events-none absolute right-2 bottom-1.5 text-[10px] text-soluk/75">
                  {t('canli.haritaIpucu')}
                </span>
              </div>

              {/* Hızlı şehir kısayolları */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {HAZIR_KONUMLAR.map((k) => {
                  const secili = Math.abs(enlem - k.enlem) < 0.02 && Math.abs(boylam - k.boylam) < 0.02
                  return (
                    <button
                      key={k.anahtar}
                      type="button"
                      onClick={() => {
                        setEnlem(k.enlem)
                        setBoylam(k.boylam)
                        setHata(null)
                      }}
                      className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition-colors ${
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

              {/* Enlem / Boylam sayısal girişleri */}
              <div className="mt-3 grid grid-cols-2 gap-2">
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
                    className="mt-1 w-full rounded-xl bg-white/[0.05] px-2.5 py-1.5 text-[12.5px] text-metin tabular-nums ring-1 ring-white/[0.08] focus:ring-ates/60 focus:outline-none"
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
                    className="mt-1 w-full rounded-xl bg-white/[0.05] px-2.5 py-1.5 text-[12.5px] text-metin tabular-nums ring-1 ring-white/[0.08] focus:ring-ates/60 focus:outline-none"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="min-h-[188px]">
              {firmsYukleniyor ? (
                <div className="grid h-[188px] place-items-center text-[12.5px] text-soluk">
                  {t('canli.firmsYukleniyor')}
                </div>
              ) : firmsHata ? (
                <div className="flex h-[188px] flex-col items-center justify-center gap-2 rounded-xl bg-white/[0.03] px-4 text-center">
                  <p className="text-[12.5px] text-ates-acik">{firmsHata}</p>
                  <button
                    type="button"
                    onClick={firmsGetir}
                    className="rounded-lg bg-white/[0.07] px-3 py-1 text-[12px] text-metin hover:bg-white/[0.12]"
                  >
                    {t('canli.yenile')}
                  </button>
                </div>
              ) : firms && firms.yanginlar.length > 0 ? (
                <div className="space-y-1.5">
                  {firms.uyari && (
                    <p className="rounded-lg bg-sari/10 px-2.5 py-1.5 text-[11px] leading-4 text-sari ring-1 ring-sari/20">
                      {firms.uyari}
                    </p>
                  )}
                  <ul className="max-h-[184px] space-y-1 overflow-y-auto pr-0.5">
                    {firms.yanginlar.map((y, i) => {
                      const secili = Math.abs(enlem - y.enlem) < 0.01 && Math.abs(boylam - y.boylam) < 0.01
                      const zamanMs = Date.parse(y.son_tespit_utc)
                      return (
                        <li key={`${y.enlem}-${y.boylam}-${i}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setEnlem(yuvarla(y.enlem))
                              setBoylam(yuvarla(y.boylam))
                              setHata(null)
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                              secili
                                ? 'bg-ates/15 ring-1 ring-ates/40'
                                : 'bg-white/[0.03] hover:bg-white/[0.07]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-metin tabular-nums">
                                <span>
                                  {y.enlem.toFixed(2)}° K, {y.boylam.toFixed(2)}° D
                                </span>
                                {secili && (
                                  <span className="rounded bg-ates/25 px-1.5 py-0.2 text-[10px] text-ates-acik">
                                    {t('canli.seciliKonum')}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-[11px] text-soluk tabular-nums">
                                {t('canli.tespitSayisi', { sayi: y.tespit_sayisi })}
                                {Number.isFinite(zamanMs) && ` · ${gunAySaat(zamanMs)}`}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-lg bg-ates/15 px-2 py-0.5 text-[11.5px] font-medium text-ates-acik tabular-nums">
                              {t('canli.frpBirim', { deger: sayi(y.en_yuksek_frp, 1) })}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ) : (
                <div className="flex h-[188px] flex-col items-center justify-center rounded-xl bg-white/[0.03] px-5 text-center">
                  <p className="text-[13px] font-medium text-metin">{t('canli.firmsBosBaslik')}</p>
                  <p className="mt-1 text-[11.5px] leading-4 text-soluk">
                    {firms?.uyari ?? t('canli.firmsBosAciklama')}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSekme('konum')}
                    className="mt-3 rounded-lg bg-white/[0.08] px-3 py-1 text-[12px] font-medium text-metin transition-colors hover:bg-white/[0.13]"
                  >
                    {t('canli.konumaDon')}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Süre seçimi + kalibrasyon rozeti */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="text-[11px] text-soluk">{t('canli.sure')}</span>
            <div className="flex gap-1">
              {SURELER.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSaat(s)}
                  className={`rounded-lg px-2.5 py-1 text-[11.5px] font-medium tabular-nums transition-colors ${
                    saat === s
                      ? 'bg-white/[0.14] text-metin'
                      : 'bg-white/[0.04] text-soluk hover:bg-white/[0.08] hover:text-metin'
                  }`}
                >
                  {t('canli.saatKisaltma', { saat: s })}
                </button>
              ))}
            </div>
          </div>

          <div
            className={`mt-2.5 flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11.5px] leading-4 ${
              kalibre
                ? 'bg-yesil/10 text-yesil ring-1 ring-yesil/20'
                : 'bg-sari/10 text-sari ring-1 ring-sari/20'
            }`}
          >
            <span
              aria-hidden
              className={`size-1.5 shrink-0 rounded-full ${kalibre ? 'bg-yesil' : 'bg-sari'}`}
            />
            <span>{kalibre ? t('canli.kalibreBolge') : t('canli.kalibrasyonDisi')}</span>
          </div>

          {hata && (
            <p
              role="alert"
              className="mt-2.5 rounded-xl bg-ates/12 px-2.5 py-2 text-[11.5px] leading-4 text-ates-acik ring-1 ring-ates/30"
            >
              {hata}
            </p>
          )}

          {/* Başlat düğmesi */}
          <button
            type="button"
            disabled={calisiyor}
            onClick={() => void baslat()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-ates px-3 py-2 text-[13px] font-semibold text-white shadow-[0_4px_16px_rgba(236,90,58,0.35)] transition-colors hover:bg-ates-acik disabled:opacity-60"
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

          {/* Güven notu */}
          <p className="mt-2.5 text-[10.5px] leading-[15px] text-soluk/85">{t('canli.guvenNotu')}</p>
        </div>
      )}
    </div>
  )
}
