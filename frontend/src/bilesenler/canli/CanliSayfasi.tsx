import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { sayi } from '../../bicim'
import { useSayfa } from '../../durum/sayfa'
import * as api from '../../olay/api'
import { CanliHarita, type HaritaOdakIstegi } from './CanliHarita'
import { DURUM_RENGI, type NoktaDurumu } from './sabitler'

const SURELER = [12, 24, 48] as const
const HAVA_MODLARI = ['guncel', 'yaz', 'ozel'] as const
/** Sol sütunun genişliği (px). */
const SUTUN_GENISLIGI = 380
/** Rüzgârın geldiği yönün sekiz bölmesi, kuzeyden saat yönünde. */
const YONLER = ['k', 'kd', 'd', 'gd', 'g', 'gb', 'b', 'kb'] as const

const koordinat = (v: number) => v.toFixed(4).replace('.', ',')
const yonAnahtari = (derece: number) => YONLER[Math.round((((derece % 360) + 360) % 360) / 45) % 8]

type Nokta = { enlem: number; boylam: number }

/**
 * Simülasyon seçim ekranı: solda başlık, seçilen noktanın kartı (bitki örtüsü, yükseklik, şu anki
 * rüzgâr ve nem, modelin o bölgede doğrulanıp doğrulanmadığı), süre ve Simüle et; sağda harita.
 * Nokta yalnızca haritaya tıklanarak seçilir. Yanmayan bir nokta seçilirse 1 km içindeki en yakın
 * yanabilir noktaya taşıma önerilir.
 */
export function CanliSayfasi() {
  const { t } = useTranslation()
  const canliSonucAc = useSayfa((d) => d.canliSonucAc)

  const [nokta, setNokta] = useState<Nokta | null>(null)
  const [saat, setSaat] = useState<(typeof SURELER)[number]>(24)
  const [havaModu, setHavaModu] = useState<api.CanliHavaModu>('guncel')
  const [ozelHava, setOzelHava] = useState({
    sicaklik_c: 36,
    bagil_nem: 20,
    ruzgar_ms: 8,
    ruzgar_yonu: 315,
  })
  const [calisiyor, setCalisiyor] = useState(false)
  const [hata, setHata] = useState<string | null>(null)

  const [bilgi, setBilgi] = useState<api.CanliNoktaBilgisi | null>(null)
  const [yukleniyor, setYukleniyor] = useState(false)
  const [bilgiHata, setBilgiHata] = useState<string | null>(null)

  const [odakIstegi, setOdakIstegi] = useState<HaritaOdakIstegi | null>(null)
  const odakSayacRef = useRef(0)

  // Nokta değişince arazi ve hava bilgisi (200 ms gecikmeli, iptal destekli)
  useEffect(() => {
    if (!nokta) return
    const controller = new AbortController()
    setYukleniyor(true)
    setBilgiHata(null)
    const zamanlayici = window.setTimeout(() => {
      api
        .canliNoktaKontrol(nokta.enlem, nokta.boylam, controller.signal)
        .then((yanit) => {
          setBilgi(yanit)
          setYukleniyor(false)
        })
        .catch((e) => {
          if (e instanceof DOMException && e.name === 'AbortError') return
          setBilgi(null)
          setBilgiHata(e instanceof Error ? e.message : t('canli.araziKontrolHata'))
          setYukleniyor(false)
        })
    }, 200)
    return () => {
      window.clearTimeout(zamanlayici)
      controller.abort()
    }
  }, [nokta, t])

  const noktaSec = useCallback((enlem: number, boylam: number) => {
    setNokta({ enlem, boylam })
    setHata(null)
  }, [])

  const tasi = (hedef: Nokta) => {
    noktaSec(hedef.enlem, hedef.boylam)
    odakSayacRef.current += 1
    setOdakIstegi({ ...hedef, zoom: 14, id: odakSayacRef.current })
  }

  const durum: NoktaDurumu = !nokta || yukleniyor || !bilgi ? 'kontrol' : bilgi.yanici ? 'yanici' : 'yaniciDegil'
  const simuleEdilebilir = !!nokta && !calisiyor && !yukleniyor && !!bilgi?.yanici

  const baslat = async () => {
    if (!simuleEdilebilir || !nokta) return
    setCalisiyor(true)
    setHata(null)
    try {
      const hava: api.CanliHavaAyari =
        havaModu === 'ozel' ? { mod: 'ozel', ...ozelHava } : { mod: havaModu }
      const yanit = await api.canliSimulasyonBaslat({ ...nokta, saat, hava })
      canliSonucAc(yanit.ad)
    } catch (e) {
      setHata(e instanceof Error ? e.message : String(e))
    } finally {
      setCalisiyor(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 bg-black">
      <aside
        className="flex shrink-0 flex-col overflow-y-auto border-r border-white/[0.08]"
        style={{ width: SUTUN_GENISLIGI }}
      >
        <header className="px-6 pt-8 pb-7">
          <h1 className="font-baslik text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-white">
            {t('canli.baslikAcik')} <span className="text-white/35">{t('canli.baslikSoluk')}</span>
          </h1>
          <p className="mt-3 text-[14px] leading-[1.6] text-white/60">{t('canli.aciklama')}</p>
        </header>

        <section className="border-t border-white/[0.08] px-6 py-5">
          <h2 className="font-baslik text-[12.5px] font-medium text-white/45">{t('canli.noktaBaslik')}</h2>
          {!nokta ? (
            <p className="mt-3 border border-dashed border-white/[0.16] px-4 py-5 text-center text-[13.5px] text-white/50">
              {t('canli.noktaBos')}
            </p>
          ) : (
            <>
              <p className="font-baslik mt-2 text-[21px] leading-7 font-semibold text-white tabular-nums">
                {t('canli.koordinat', { enlem: koordinat(nokta.enlem), boylam: koordinat(nokta.boylam) })}
              </p>
              <dl className="mt-3 border-t border-white/[0.08] text-[13px]">
                <Satir ad={t('canli.ortu')}>
                  {yukleniyor ? (
                    <span className="inline-flex items-center gap-2 text-white/50">
                      <span aria-hidden className="size-3 animate-spin rounded-full border-[1.5px] border-white/15 border-t-white/70" />
                      {t('canli.kontrolEdiliyor')}
                    </span>
                  ) : bilgiHata ? (
                    <span className="text-ates-acik">{bilgiHata}</span>
                  ) : bilgi ? (
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <span aria-hidden className="size-1.5 shrink-0" style={{ background: DURUM_RENGI[durum] }} />
                      <span className={`truncate ${bilgi.yanici ? 'text-white' : 'text-ates-acik'}`}>{bilgi.ortu_adi}</span>
                    </span>
                  ) : (
                    <Tire />
                  )}
                </Satir>
                <Satir ad={t('canli.yukseklik')}>
                  {!yukleniyor && bilgi?.yukseklik_m != null ? (
                    t('canli.yukseklikBirim', { deger: sayi(Math.round(bilgi.yukseklik_m)) })
                  ) : (
                    <Tire />
                  )}
                </Satir>
                <Satir ad={t('canli.ruzgar')}>
                  {yukleniyor || !bilgi ? (
                    <Tire />
                  ) : bilgi.hava ? (
                    t('canli.ruzgarDeger', {
                      hiz: sayi(bilgi.hava.ruzgar_ms, 1),
                      yon: t(`canli.yonler.${yonAnahtari(bilgi.hava.ruzgar_yonu)}`),
                    })
                  ) : (
                    <span className="text-white/45">{t('canli.havaYok')}</span>
                  )}
                </Satir>
                <Satir ad={t('canli.nem')}>
                  {yukleniyor || !bilgi ? (
                    <Tire />
                  ) : bilgi.hava ? (
                    t('canli.nemDeger', { deger: bilgi.hava.bagil_nem })
                  ) : (
                    <span className="text-white/45">{t('canli.havaYok')}</span>
                  )}
                </Satir>
              </dl>

              {!yukleniyor && bilgi && bilgi.yanici && (
                <p className={`mt-3 flex items-center gap-2 text-[12.5px] ${bilgi.kalibre_bolge ? 'text-yesil' : 'text-sari'}`}>
                  <span aria-hidden className={`size-1.5 ${bilgi.kalibre_bolge ? 'bg-yesil' : 'bg-sari'}`} />
                  {t(bilgi.kalibre_bolge ? 'canli.dogrulandi' : 'canli.dogrulanmadi')}
                </p>
              )}

              {!yukleniyor && bilgi && !bilgi.yanici && (
                <div role="alert" className="mt-4 border border-ates/40 px-4 py-3">
                  <p className="text-[13px] leading-[1.5] text-ates-acik">{t('canli.yanmaz', { ortu: bilgi.ortu_adi })}</p>
                  {bilgi.en_yakin_yanabilir ? (
                    <button
                      type="button"
                      onClick={() => bilgi.en_yakin_yanabilir && tasi(bilgi.en_yakin_yanabilir)}
                      className="font-baslik mt-3 flex w-full items-baseline justify-between gap-3 border border-white/[0.16] px-3 py-2 text-left text-[13px] font-semibold text-white transition-colors hover:border-white/40"
                    >
                      <span>{t('canli.tasi')}</span>
                      <span className="font-sans text-[12px] font-normal text-white/50">
                        {t('canli.tasiAyrinti', {
                          mesafe: sayi(bilgi.en_yakin_yanabilir.mesafe_m),
                          ortu: bilgi.en_yakin_yanabilir.ortu_adi.toLocaleLowerCase('tr'),
                        })}
                      </span>
                    </button>
                  ) : (
                    <p className="mt-2 text-[12.5px] text-white/55">{t('canli.yakinYok')}</p>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        <section className="border-t border-white/[0.08] px-6 py-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-baslik text-[12.5px] font-medium text-white/45">{t('canli.havaModu')}</h2>
            <HavaSecici deger={havaModu} onDegis={setHavaModu} />
          </div>
          {havaModu === 'guncel' && !yukleniyor && bilgi?.yanici && bilgi.hava && bilgi.hava.bagil_nem >= 78 && (
            <p className="mt-3 border border-sari/30 px-3 py-2 text-[12px] leading-[1.45] text-sari">
              {t('canli.yuksekNemIpucu', { nem: bilgi.hava.bagil_nem })}
            </p>
          )}
          {havaModu === 'yaz' && <p className="mt-2.5 text-[12px] text-white/55 tabular-nums">{t('canli.yazOzeti')}</p>}
          {havaModu === 'ozel' && (
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <SayiAlani
                etiket={t('canli.ozelSicaklik')}
                deger={ozelHava.sicaklik_c}
                min={-10}
                max={55}
                adim={1}
                onDegis={(v) => setOzelHava((h) => ({ ...h, sicaklik_c: v }))}
              />
              <SayiAlani
                etiket={t('canli.ozelNem')}
                deger={ozelHava.bagil_nem}
                min={5}
                max={100}
                adim={1}
                onDegis={(v) => setOzelHava((h) => ({ ...h, bagil_nem: v }))}
              />
              <SayiAlani
                etiket={t('canli.ozelRuzgar')}
                deger={ozelHava.ruzgar_ms}
                min={0}
                max={35}
                adim={0.5}
                onDegis={(v) => setOzelHava((h) => ({ ...h, ruzgar_ms: v }))}
              />
              <SayiAlani
                etiket={t('canli.ozelYon')}
                deger={ozelHava.ruzgar_yonu}
                min={0}
                max={359}
                adim={15}
                onDegis={(v) => setOzelHava((h) => ({ ...h, ruzgar_yonu: v }))}
              />
            </div>
          )}
        </section>

        <section className="flex items-center justify-between gap-4 border-t border-white/[0.08] px-6 py-4">
          <h2 className="font-baslik text-[12.5px] font-medium text-white/45">{t('canli.sure')}</h2>
          <SureSecici deger={saat} onDegis={setSaat} />
        </section>

        <footer className="mt-auto border-t border-white/[0.08] px-6 py-5">
          {hata && (
            <p role="alert" className="mb-3 text-[12.5px] leading-[1.5] text-ates-acik">
              {hata}
            </p>
          )}
          <button
            type="button"
            disabled={!simuleEdilebilir}
            aria-busy={calisiyor}
            onClick={() => void baslat()}
            className={`font-baslik flex h-11 w-full items-center justify-center gap-2.5 text-[14px] font-semibold tracking-[0.02em] transition-colors ${
              calisiyor
                ? 'bg-white/85 text-black'
                : simuleEdilebilir
                  ? 'bg-white text-black hover:bg-white/85'
                  : 'border border-white/[0.12] text-white/30'
            }`}
          >
            {calisiyor && (
              <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-black/20 border-t-black" />
            )}
            {t(calisiyor ? 'canli.calisiyor' : 'canli.simuleEt')}
          </button>
        </footer>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <CanliHarita nokta={nokta} durum={durum} odakIstegi={odakIstegi} onNoktaSec={noktaSec} />
      </main>
    </div>
  )
}

function Satir({ ad, children }: { ad: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] py-2.5">
      <dt className="shrink-0 text-white/55">{ad}</dt>
      <dd className="flex min-w-0 justify-end text-white tabular-nums">{children}</dd>
    </div>
  )
}

function Tire() {
  return <span className="text-white/25">—</span>
}

/** Güncel / Yaz / Özel hava seçicisi. */
function HavaSecici({
  deger,
  onDegis,
}: {
  deger: api.CanliHavaModu
  onDegis: (m: api.CanliHavaModu) => void
}) {
  const { t } = useTranslation()
  return (
    <div role="radiogroup" aria-label={t('canli.havaModu')} className="font-baslik flex border border-white/[0.14] p-0.5">
      {HAVA_MODLARI.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={deger === m}
          onClick={() => onDegis(m)}
          className={`h-[28px] px-2.5 text-[12.5px] font-semibold whitespace-nowrap transition-colors ${
            deger === m ? 'bg-white text-black' : 'text-white/55 hover:text-white'
          }`}
        >
          {t(`canli.havaModlari.${m}`)}
        </button>
      ))}
    </div>
  )
}

function SayiAlani({
  etiket,
  deger,
  min,
  max,
  adim,
  onDegis,
}: {
  etiket: string
  deger: number
  min: number
  max: number
  adim: number
  onDegis: (v: number) => void
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-white/50">{etiket}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={adim}
        value={deger}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (Number.isFinite(v)) onDegis(Math.min(Math.max(v, min), max))
        }}
        className="h-8 border border-white/[0.14] bg-white/[0.03] px-2.5 text-[13px] text-white tabular-nums outline-none focus:border-white/40"
      />
    </label>
  )
}

/** 12 / 24 / 48 saat bölmeli seçici. */
function SureSecici({
  deger,
  onDegis,
}: {
  deger: (typeof SURELER)[number]
  onDegis: (s: (typeof SURELER)[number]) => void
}) {
  const { t } = useTranslation()
  return (
    <div role="radiogroup" aria-label={t('canli.sure')} className="font-baslik flex border border-white/[0.14] p-0.5">
      {SURELER.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={deger === s}
          onClick={() => onDegis(s)}
          className={`h-[28px] px-3 text-[12.5px] font-semibold whitespace-nowrap tabular-nums transition-colors ${
            deger === s ? 'bg-white text-black' : 'text-white/55 hover:text-white'
          }`}
        >
          {t('canli.saatKisaltma', { saat: s })}
        </button>
      ))}
    </div>
  )
}
