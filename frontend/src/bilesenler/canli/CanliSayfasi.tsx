import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { gunAySaat, sayi } from '../../bicim'
import { useSayfa } from '../../durum/sayfa'
import * as api from '../../olay/api'
import { IkonRadar } from '../ikonlar'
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

const sinirla = (v: number, alt: number, ust: number) => Math.min(Math.max(v, alt), ust)
const yuvarla4 = (v: number) => Math.round(v * 10_000) / 10_000
const kalibreMi = (enlem: number, boylam: number) => enlem <= KALIBRE_ENLEM_UST && boylam <= KALIBRE_BOYLAM_UST
const dereceBicim = (v: number) => v.toFixed(4).replace('.', ',')

/**
 * Türkiye Canlı Simülasyon tam sayfa konum seçici: solda uydu/topoğrafik Leaflet
 * haritası (yer arama ve aktif NASA FIRMS tespitleri dahil), sağda arazi örtüsü
 * doğrulaması, kontroller ve canlı FIRMS listesi.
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

  const firmsGetir = useCallback(() => {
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
  }, [t])

  useEffect(() => {
    firmsGetir()
  }, [firmsGetir])

  // Koordinat değiştikçe arazi örtüsü / yakıt / yükseklik doğrulaması (200ms gecikmeli)
  useEffect(() => {
    const gecerliEnlem = sinirla(enlem, ENLEM_MIN, ENLEM_MAX)
    const gecerliBoylam = sinirla(boylam, BOYLAM_MIN, BOYLAM_MAX)
    const controller = new AbortController()

    setNoktaYukleniyor(true)
    setNoktaHata(null)

    const zamanlayici = window.setTimeout(() => {
      api
        .canliNoktaKontrol(gecerliEnlem, gecerliBoylam, controller.signal)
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

  const kalibre = nokta ? nokta.kalibre_bolge : kalibreMi(enlem, boylam)
  const aktifFirms = firms?.yanginlar ?? []

  return (
    <div className="flex min-h-0 flex-1 gap-2 px-2 pb-2">
      {/* Sol sütun: Uydu / Topoğrafik Leaflet Haritası */}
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

        <CanliHarita
          enlem={enlem}
          boylam={boylam}
          nokta={nokta}
          noktaYukleniyor={noktaYukleniyor}
          firms={aktifFirms}
          odakIstegi={odakIstegi}
          onNoktaSec={noktaSec}
        />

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
              <span
                aria-hidden
                className="size-2.5 rounded-[3px] border border-dashed border-yesil/80 bg-yesil/15"
              />
              {t('canli.lejant.kalibre')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-sari" />
              {t('canli.lejant.firms')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className={`size-2 rounded-full ${
                  noktaYukleniyor
                    ? 'bg-sari ring-2 ring-sari/35'
                    : nokta && !nokta.yanici
                      ? 'bg-ates ring-2 ring-ates/35'
                      : 'bg-yesil ring-2 ring-yesil/35'
                }`}
              />
              {t('canli.lejant.secili')}
            </span>
          </div>
        </footer>
      </section>

      {/* Sağ sütun: Kontroller, Arazi Örtüsü Doğrulaması, Canlı FIRMS listesi ve Başlat */}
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
                    onClick={() => noktaSecVeOdakla(k.enlem, k.boylam, 12)}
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
                  step="0.001"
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
                  step="0.001"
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

          {/* Seçili Nokta / Arazi Örtüsü durum kartı */}
          <div>
            <div className="mb-2 text-[11.5px] font-medium text-soluk">{t('canli.araziOrtusuBaslik')}</div>
            {noktaYukleniyor ? (
              <div className="flex items-center gap-2.5 rounded-xl bg-sari/10 px-3.5 py-3 text-[12px] text-sari ring-1 ring-sari/25">
                <span
                  aria-hidden
                  className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-sari/30 border-t-sari"
                />
                <span>{t('canli.araziKontrolEdiliyor')}</span>
              </div>
            ) : noktaHata ? (
              <div className="rounded-xl bg-white/[0.04] px-3.5 py-2.5 text-[12px] text-sari ring-1 ring-sari/25">
                {noktaHata}
              </div>
            ) : nokta && nokta.yanici ? (
              <div className="space-y-2 rounded-xl bg-yesil/10 px-3.5 py-3 ring-1 ring-yesil/25">
                <div className="flex items-start gap-2 text-[12.5px] leading-4 font-medium text-yesil">
                  <span aria-hidden className="mt-1 size-2 shrink-0 rounded-full bg-yesil" />
                  <span className="tabular-nums">
                    {[
                      nokta.ortu_adi,
                      nokta.yukseklik_m !== null
                        ? t('canli.yukseklikBirim', { deger: Math.round(nokta.yukseklik_m) })
                        : null,
                      t('canli.araziUygun'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                {!nokta.kalibre_bolge && (
                  <p className="rounded-lg bg-sari/12 px-2.5 py-1.5 text-[11.5px] leading-4 text-sari ring-1 ring-sari/25">
                    {nokta.uyari ?? t('canli.kalibrasyonDisi')}
                  </p>
                )}
              </div>
            ) : nokta && !nokta.yanici ? (
              <div
                role="alert"
                className="space-y-1.5 rounded-xl bg-ates/12 px-3.5 py-3 ring-1 ring-ates/35"
              >
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-ates-acik">
                  <span aria-hidden className="size-2 shrink-0 rounded-full bg-ates" />
                  <span className="tabular-nums">
                    {nokta.ortu_adi}
                    {nokta.yukseklik_m !== null &&
                      ` · ${t('canli.yukseklikBirim', { deger: Math.round(nokta.yukseklik_m) })}`}
                  </span>
                </div>
                <p className="text-[12px] leading-4 text-ates-acik/90">
                  {nokta.uyari ?? t('canli.araziYaniciDegil')}
                </p>
              </div>
            ) : null}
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
                          onClick={() => noktaSecVeOdakla(y.enlem, y.boylam, 12)}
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
            disabled={simuleEngelli}
            onClick={() => void baslat()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-ates px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_4px_18px_rgba(236,90,58,0.35)] transition-colors hover:bg-ates-acik disabled:opacity-50"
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
