import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { gunAySaat, sayi } from '../../bicim'
import { useSayfa } from '../../durum/sayfa'
import * as api from '../../olay/api'
import { CanliArama } from './CanliArama'
import {
  BOYLAM_MAX,
  BOYLAM_MIN,
  CanliHarita,
  ENLEM_MAX,
  ENLEM_MIN,
  KALIBRE_BOYLAM_UST,
  KALIBRE_ENLEM_UST,
  type HaritaOdakIstegi,
} from './CanliHarita'
import { DURUM_RENGI, type NoktaDurumu } from './sabitler'

const SURELER = [12, 24, 48] as const
/** Sağdaki yüzen panelin genişliği (px) ve haritanın kenarına boşluğu. */
const PANEL_GENISLIGI = 340
const PANEL_BOSLUGU = 12

const sinirla = (v: number, alt: number, ust: number) => Math.min(Math.max(v, alt), ust)
const yuvarla4 = (v: number) => Math.round(v * 10_000) / 10_000
const ondalik2 = (v: number) => v.toFixed(2).replace('.', ',')
const kalibreMi = (enlem: number, boylam: number) => enlem <= KALIBRE_ENLEM_UST && boylam <= KALIBRE_BOYLAM_UST

/**
 * Türkiye Canlı Simülasyon konum seçici: tam ekran uydu / topoğrafik harita adası; üstüne
 * yüzen cam katmanlar biner. Sol üstte yer arama ve hızlı konumlar, sağda seçili nokta, süre,
 * aktif FIRMS listesi ve Simüle Et; sol altta altlık, yakınlaştırma ve lejant.
 */
export function CanliSayfasi() {
  const { t } = useTranslation()
  const canliSonucAc = useSayfa((d) => d.canliSonucAc)

  const [enlem, setEnlem] = useState(36.85)
  const [boylam, setBoylam] = useState(28.27)
  const [saat, setSaat] = useState<(typeof SURELER)[number]>(24)
  const [calisiyor, setCalisiyor] = useState(false)
  const [hata, setHata] = useState<string | null>(null)

  const [nokta, setNokta] = useState<api.CanliNoktaBilgisi | null>(null)
  const [noktaYukleniyor, setNoktaYukleniyor] = useState(true)
  const [noktaHata, setNoktaHata] = useState<string | null>(null)

  const [odakIstegi, setOdakIstegi] = useState<HaritaOdakIstegi | null>(null)
  const odakSayacRef = useRef(0)

  const [firms, setFirms] = useState<api.CanliFirmsYaniti | null>(null)
  const [firmsYukleniyor, setFirmsYukleniyor] = useState(true)
  const [firmsHata, setFirmsHata] = useState<string | null>(null)
  const [firmsAcik, setFirmsAcik] = useState(true)
  const [simdi, setSimdi] = useState(() => Date.now())

  const firmsGetir = useCallback(() => {
    setFirmsYukleniyor(true)
    setFirmsHata(null)
    api
      .canliFirms(1)
      .then((yanit) => {
        setFirms(yanit)
        setSimdi(Date.now())
        setFirmsYukleniyor(false)
      })
      .catch((e) => {
        setFirmsHata(e instanceof Error ? e.message : t('canli.firmsHata'))
        setFirmsYukleniyor(false)
      })
  }, [t])

  useEffect(() => {
    firmsGetir()
  }, [firmsGetir])

  // Koordinat değiştikçe arazi örtüsü / yakıt / yükseklik doğrulaması (200 ms gecikmeli, iptal destekli)
  useEffect(() => {
    const controller = new AbortController()
    setNoktaYukleniyor(true)
    setNoktaHata(null)

    const zamanlayici = window.setTimeout(() => {
      api
        .canliNoktaKontrol(sinirla(enlem, ENLEM_MIN, ENLEM_MAX), sinirla(boylam, BOYLAM_MIN, BOYLAM_MAX), controller.signal)
        .then((bilgi) => {
          setNokta(bilgi)
          setNoktaYukleniyor(false)
        })
        .catch((e) => {
          if (e instanceof DOMException && e.name === 'AbortError') return
          setNokta(null)
          setNoktaHata(e instanceof Error ? e.message : t('canli.araziKontrolHata'))
          setNoktaYukleniyor(false)
        })
    }, 200)

    return () => {
      window.clearTimeout(zamanlayici)
      controller.abort()
    }
  }, [enlem, boylam, t])

  const noktaSec = useCallback((e: number, b: number) => {
    setEnlem(yuvarla4(sinirla(e, ENLEM_MIN, ENLEM_MAX)))
    setBoylam(yuvarla4(sinirla(b, BOYLAM_MIN, BOYLAM_MAX)))
    setHata(null)
  }, [])

  const noktaSecVeOdakla = useCallback(
    (e: number, b: number, zoom = 12) => {
      const lat = yuvarla4(sinirla(e, ENLEM_MIN, ENLEM_MAX))
      const lng = yuvarla4(sinirla(b, BOYLAM_MIN, BOYLAM_MAX))
      noktaSec(lat, lng)
      odakSayacRef.current += 1
      setOdakIstegi({ enlem: lat, boylam: lng, zoom, id: odakSayacRef.current })
    },
    [noktaSec],
  )

  const firmsZamani = useCallback(
    (iso: string) => {
      const ms = Date.parse(iso)
      if (!Number.isFinite(ms)) return ''
      const dakika = Math.round((simdi - ms) / 60_000)
      if (dakika < 1) return t('canli.simdi')
      if (dakika < 60) return t('canli.dakikaOnce', { sayi: dakika })
      return t('canli.saatOnce', { sayi: Math.round(dakika / 60) })
    },
    [simdi, t],
  )

  const simuleEngelli = calisiyor || noktaYukleniyor || (nokta !== null && !nokta.yanici)

  const baslat = async () => {
    if (simuleEngelli) return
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

  const durum: NoktaDurumu = noktaYukleniyor || nokta === null ? 'kontrol' : nokta.yanici ? 'yanici' : 'yaniciDegil'
  const kalibre = nokta ? nokta.kalibre_bolge : kalibreMi(enlem, boylam)
  const aktifFirms = firms?.yanginlar ?? []
  const uyari = !noktaYukleniyor && nokta && !nokta.yanici ? (nokta.uyari ?? t('canli.araziYaniciDegil')) : null

  return (
    <div className="flex min-h-0 flex-1 px-2 pb-2">
      <main className="relative min-w-0 flex-1 overflow-hidden rounded-2xl bg-[#0d0d0e]">
        <CanliHarita
          enlem={enlem}
          boylam={boylam}
          durum={durum}
          firms={aktifFirms}
          firmsZamani={firmsZamani}
          odakIstegi={odakIstegi}
          sagBosluk={PANEL_GENISLIGI + PANEL_BOSLUGU}
          onNoktaSec={noktaSec}
        />

        <CanliArama enlem={enlem} boylam={boylam} onSec={noktaSecVeOdakla} />

        {/* Sağ cam panel */}
        <aside
          className="absolute top-3 right-3 z-20 flex max-h-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl bg-panel/85 shadow-[-12px_0_32px_rgba(0,0,0,0.45)] ring-1 ring-inset ring-white/[0.08] backdrop-blur-xl"
          style={{ width: PANEL_GENISLIGI }}
        >
          {/* Seçili nokta */}
          <section className="shrink-0 px-5 pt-4 pb-4">
            <h2 className="text-[11.5px] font-medium text-soluk">{t('canli.noktaBaslik')}</h2>
            <div className="mt-1.5 flex items-baseline gap-3">
              <KoordinatGirdisi
                etiket={t('canli.enlem')}
                deger={enlem}
                yon={t('canli.yonKuzey')}
                min={ENLEM_MIN}
                max={ENLEM_MAX}
                onKaydet={(v) => noktaSecVeOdakla(v, boylam, 12)}
              />
              <KoordinatGirdisi
                etiket={t('canli.boylam')}
                deger={boylam}
                yon={t('canli.yonDogu')}
                min={BOYLAM_MIN}
                max={BOYLAM_MAX}
                onKaydet={(v) => noktaSecVeOdakla(enlem, v, 12)}
              />
            </div>

            <dl className="mt-3.5 space-y-2 text-[12.5px]">
              <Satir ad={t('canli.ortu')}>
                {noktaYukleniyor ? (
                  <span className="inline-flex items-center gap-2 text-soluk">
                    <span
                      aria-hidden
                      className="size-3 animate-spin rounded-full border-[1.5px] border-white/15 border-t-sari"
                    />
                    {t('canli.araziKontrolEdiliyor')}
                  </span>
                ) : noktaHata ? (
                  <span className="text-ates-acik">{noktaHata}</span>
                ) : nokta ? (
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: DURUM_RENGI[durum] }} />
                    <span className={`truncate ${nokta.yanici ? 'text-metin' : 'text-ates-acik'}`}>{nokta.ortu_adi}</span>
                  </span>
                ) : (
                  <Tire />
                )}
              </Satir>
              <Satir ad={t('canli.yukseklik')}>
                {!noktaYukleniyor && nokta && nokta.yukseklik_m !== null ? (
                  <span className="text-metin tabular-nums">
                    {t('canli.yukseklikBirim', { deger: sayi(Math.round(nokta.yukseklik_m)) })}
                  </span>
                ) : (
                  <Tire />
                )}
              </Satir>
              <Satir ad={t('canli.bolge')}>
                <span
                  title={!kalibre ? (nokta?.uyari ?? undefined) : undefined}
                  className={kalibre ? 'text-metin' : 'text-sari'}
                >
                  {kalibre ? t('canli.kalibreBolge') : t('canli.kalibrasyonDisi')}
                </span>
              </Satir>
            </dl>

            {uyari && (
              <p role="alert" className="mt-3 text-[12px] leading-4 text-ates-acik">
                {uyari}
              </p>
            )}
          </section>

          {/* Süre */}
          <section className="flex shrink-0 items-center justify-between gap-4 border-t border-white/[0.05] px-5 py-3">
            <h3 className="text-[12.5px] font-medium text-ikincil">{t('canli.sure')}</h3>
            <SureSecici deger={saat} onDegis={setSaat} />
          </section>

          {/* Aktif FIRMS */}
          <section className="flex min-h-0 flex-col border-t border-white/[0.05]">
            <header className="flex shrink-0 items-center gap-2 py-2.5 pr-3 pl-5">
              <button
                type="button"
                aria-expanded={firmsAcik}
                aria-controls="canli-firms-listesi"
                title={t(firmsAcik ? 'canli.daralt' : 'canli.genislet')}
                onClick={() => setFirmsAcik((a) => !a)}
                className="-ml-1 flex min-w-0 flex-1 items-center gap-2 rounded-lg py-0.5 pl-1 text-left"
              >
                <h3 className="text-[12.5px] font-medium text-ikincil">{t('canli.firmsBaslik')}</h3>
                {!firmsYukleniyor && !firmsHata && (
                  <span
                    className={`rounded-full px-1.5 text-[11px] leading-[17px] font-semibold tabular-nums ${
                      aktifFirms.length > 0 ? 'bg-ates/15 text-ates-acik' : 'bg-white/[0.06] text-soluk'
                    }`}
                  >
                    {aktifFirms.length}
                  </span>
                )}
                <span className="ml-auto text-[11px] text-soluk">{t('canli.firmsSon24')}</span>
                <svg
                  aria-hidden
                  viewBox="0 0 16 16"
                  fill="none"
                  className={`size-3.5 shrink-0 text-soluk transition-transform duration-150 ${firmsAcik ? 'rotate-180' : ''}`}
                >
                  <path d="M4.5 6.25L8 9.75l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                type="button"
                disabled={firmsYukleniyor}
                title={t('canli.yenile')}
                aria-label={t('canli.yenile')}
                onClick={firmsGetir}
                className="grid size-7 shrink-0 place-items-center rounded-full text-soluk transition-colors hover:bg-white/[0.07] hover:text-metin disabled:hover:bg-transparent"
              >
                <svg
                  aria-hidden
                  width={14}
                  height={14}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={firmsYukleniyor ? 'animate-spin' : ''}
                >
                  <path d="M20 12a8 8 0 1 1-2.34-5.66" />
                  <path d="M20 4v4.5h-4.5" />
                </svg>
              </button>
            </header>

            {firmsAcik && (
              <div id="canli-firms-listesi" className="min-h-0 overflow-y-auto px-2.5 pb-2.5">
                {firmsYukleniyor && aktifFirms.length === 0 ? (
                  <div aria-label={t('canli.firmsYukleniyor')} className="space-y-1 px-2.5 py-1">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-[26px] animate-pulse rounded-lg bg-white/[0.04]" />
                    ))}
                  </div>
                ) : firmsHata ? (
                  <p className="px-2.5 pt-0.5 pb-1.5 text-[12px] text-ates-acik">{firmsHata}</p>
                ) : aktifFirms.length === 0 ? (
                  <p className="px-2.5 pt-0.5 pb-1.5 text-[12px] text-soluk">{firms?.uyari ?? t('canli.firmsBosBaslik')}</p>
                ) : (
                  <>
                    {firms?.uyari && <p className="px-2.5 pb-1.5 text-[11.5px] leading-4 text-sari">{firms.uyari}</p>}
                    <ul>
                      {aktifFirms.map((y, i) => {
                        const secili = Math.abs(enlem - y.enlem) < 0.01 && Math.abs(boylam - y.boylam) < 0.01
                        const zamanMs = Date.parse(y.son_tespit_utc)
                        return (
                          <li key={`${y.enlem}-${y.boylam}-${i}`}>
                            <button
                              type="button"
                              aria-pressed={secili}
                              title={`${t('canli.tespitSayisi', { sayi: y.tespit_sayisi })}${
                                Number.isFinite(zamanMs) ? `, ${gunAySaat(zamanMs)}` : ''
                              }`}
                              onClick={() => noktaSecVeOdakla(y.enlem, y.boylam, 12)}
                              className={`relative grid w-full grid-cols-[1fr_auto_76px] items-center gap-3 rounded-lg px-2.5 py-[5px] text-left text-[12px] tabular-nums transition-colors ${
                                secili ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                              }`}
                            >
                              {secili && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-ates" />}
                              <span className="truncate text-metin">
                                {t('harita.enlem', { deger: ondalik2(y.enlem) })} {t('harita.boylam', { deger: ondalik2(y.boylam) })}
                              </span>
                              <span className="text-right font-medium text-ates-acik">
                                {t('canli.frpBirim', { deger: sayi(y.en_yuksek_frp, 1) })}
                              </span>
                              <span className="truncate text-right text-soluk">{firmsZamani(y.son_tespit_utc)}</span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Eylem */}
          <footer className="shrink-0 border-t border-white/[0.05] px-5 pt-4 pb-4">
            {hata && (
              <p role="alert" className="mb-2.5 text-[12px] leading-4 text-ates-acik">
                {hata}
              </p>
            )}
            <button
              type="button"
              disabled={simuleEngelli}
              aria-busy={calisiyor}
              onClick={() => void baslat()}
              className={`flex h-10 w-full items-center justify-center gap-2.5 rounded-xl px-4 text-[13.5px] font-semibold transition-colors ${
                calisiyor
                  ? 'bg-ates/80 text-white'
                  : simuleEngelli
                    ? 'bg-white/[0.06] text-silik'
                    : 'bg-ates text-white shadow-[0_6px_20px_rgba(236,90,58,0.28)] hover:bg-ates-acik'
              }`}
            >
              {calisiyor ? (
                <>
                  <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  <span>{t('canli.calisiyor')}</span>
                  <span className="text-[12px] font-normal text-white/70">{t('canli.tahminiSure')}</span>
                </>
              ) : (
                <span>{t('canli.simuleEt')}</span>
              )}
            </button>
            <p className="mt-2.5 text-[11px] leading-[15px] text-soluk/80">{t('canli.guvenNotu')}</p>
          </footer>
        </aside>

        {/* Adanın ince kenarı: harita döşemelerinin üstünde kalsın diye ayrı katman */}
        <div aria-hidden className="pointer-events-none absolute inset-0 z-30 rounded-2xl ring-1 ring-white/[0.07] ring-inset" />
      </main>
    </div>
  )
}

function Satir({ ad, children }: { ad: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="shrink-0 text-soluk">{ad}</dt>
      <dd className="flex min-w-0 justify-end">{children}</dd>
    </div>
  )
}

function Tire() {
  return <span className="text-silik">—</span>
}

/**
 * Düz yazı gibi duran koordinat girdisi: odaklanınca düzenlenir, Enter ya da odak kaybıyla
 * kaydedilir (virgül de kabul), Escape vazgeçer.
 */
function KoordinatGirdisi({
  etiket,
  deger,
  yon,
  min,
  max,
  onKaydet,
}: {
  etiket: string
  deger: number
  yon: string
  min: number
  max: number
  onKaydet: (v: number) => void
}) {
  const bicimli = deger.toFixed(4).replace('.', ',')
  const [taslak, setTaslak] = useState<string | null>(null)

  const kaydet = () => {
    if (taslak === null) return
    const v = Number.parseFloat(taslak.replace(',', '.'))
    setTaslak(null)
    if (Number.isFinite(v) && v !== deger) onKaydet(sinirla(v, min, max))
  }

  return (
    <label className="group flex items-baseline gap-0.5">
      <span className="sr-only">{etiket}</span>
      <input
        type="text"
        inputMode="decimal"
        spellCheck={false}
        value={taslak ?? bicimli}
        onFocus={(e) => {
          setTaslak(bicimli)
          e.currentTarget.select()
        }}
        onChange={(e) => setTaslak(e.target.value)}
        onBlur={kaydet}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          else if (e.key === 'Escape') {
            setTaslak(null)
            requestAnimationFrame(() => (e.target as HTMLInputElement).blur())
          }
        }}
        style={{ width: `calc(${(taslak ?? bicimli).length}ch + 8px)` }}
        className="-mx-1 min-w-[4ch] rounded-md bg-transparent px-1 text-[19px] leading-7 font-light text-metin tabular-nums transition-colors group-hover:bg-white/[0.04] focus:bg-white/[0.06] focus:outline-none focus-visible:outline-none"
      />
      <span className="text-[12px] text-soluk">{yon}</span>
    </label>
  )
}

/** 12 / 24 / 48 saat bölmeli seçici; etkin hap yumuşakça kayar. */
function SureSecici({
  deger,
  onDegis,
}: {
  deger: (typeof SURELER)[number]
  onDegis: (s: (typeof SURELER)[number]) => void
}) {
  const { t } = useTranslation()
  const sira = SURELER.indexOf(deger)
  return (
    <div role="radiogroup" aria-label={t('canli.sure')} className="relative grid grid-cols-3 rounded-full bg-white/[0.08] p-0.5">
      <span
        aria-hidden
        className="absolute top-0.5 bottom-0.5 left-0.5 rounded-full bg-guclu transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ width: 'calc((100% - 4px) / 3)', transform: `translateX(${sira * 100}%)` }}
      />
      {SURELER.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={deger === s}
          onClick={() => onDegis(s)}
          className={`relative h-[26px] px-3 text-[12px] font-semibold whitespace-nowrap tabular-nums transition-colors duration-200 ${
            deger === s ? 'text-zemin' : 'text-white/55 hover:text-white'
          }`}
        >
          {t('canli.saatKisaltma', { saat: s })}
        </button>
      ))}
    </div>
  )
}
