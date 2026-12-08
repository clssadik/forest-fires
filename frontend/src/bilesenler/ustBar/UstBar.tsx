import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { gunAy, yuzdeBicim } from '../../bicim'
import { anahtarEtkin, HARITA_ANAHTARLARI, type HaritaAnahtari, useKatmanlar } from '../../durum/katmanlar'
import { useOlay } from '../../durum/olay'
import { useSayfa } from '../../durum/sayfa'
import { useZaman } from '../../durum/zaman'
import * as api from '../../olay/api'
import { IkonRadar } from '../ikonlar'

function KatmanIkonu({ children }: { children: ReactNode }) {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  )
}

const ANAHTAR_IKONLARI: Record<HaritaAnahtari, ReactNode> = {
  izokron: (
    <KatmanIkonu>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5.5" />
      <circle cx="12" cy="12" r="2" />
    </KatmanIkonu>
  ),
  ruzgar: (
    <KatmanIkonu>
      <path d="M9.6 4.6A2 2 0 1 1 11 8H3" />
      <path d="M12.6 19.4A2 2 0 1 0 14 16H3" />
      <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H3" />
    </KatmanIkonu>
  ),
  duman: (
    <KatmanIkonu>
      <path d="M17.5 18H7a4 4 0 0 1-.8-7.9A5.5 5.5 0 0 1 17 8.5a4.5 4.5 0 0 1 .5 9.5Z" />
    </KatmanIkonu>
  ),
  agaclar: (
    <KatmanIkonu>
      <path d="m12 3-5 7h3l-4 6h12l-4-6h3Z" />
      <path d="M12 16v5" />
    </KatmanIkonu>
  ),
}

/** Üst bar: logo, sayfa anahtarı (Giriş / Model / Geçmiş Olaylar / Canlı Simülasyon) ve etkin görünüme göre kontroller. */
export function UstBar() {
  const { t } = useTranslation()
  const sayfa = useSayfa((d) => d.sayfa)
  const canliGorunum = useSayfa((d) => d.canliGorunum)
  const sayfaSec = useSayfa((d) => d.sayfaSec)
  const gecmisSec = useSayfa((d) => d.gecmisSec)
  const canliSecimeDon = useSayfa((d) => d.canliSecimeDon)

  const veri = useOlay((d) => d.veri)
  const secili = useOlay((d) => d.ad)
  const baslangic = useZaman((d) => d.baslangic)
  const bitis = useZaman((d) => d.bitis)
  const mod = useKatmanlar((d) => d.mod)
  const anahtarlar = useKatmanlar((d) => d.anahtarlar)
  const degistir = useKatmanlar((d) => d.degistir)
  const [acik, setAcik] = useState(false)
  const [liste, setListe] = useState<api.YanginOzeti[] | null>(null)
  const kap = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!acik) return
    if (!liste) api.yanginListesi().then(setListe, () => setListe([]))
    const disari = (e: PointerEvent) => {
      if (!kap.current?.contains(e.target as Node)) setAcik(false)
    }
    const kacis = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAcik(false)
    }
    document.addEventListener('pointerdown', disari)
    document.addEventListener('keydown', kacis)
    return () => {
      document.removeEventListener('pointerdown', disari)
      document.removeEventListener('keydown', kacis)
    }
  }, [acik, liste])

  const tarihVar = bitis > baslangic
  const canli = veri?.bilgi.canli ?? null
  const bitisDice = canli ? null : (veri?.bilgi.model.bitis_dice ?? null)
  const canliSonuc = sayfa === 'canli' && canliGorunum === 'sonuc'
  const haritaKontrolleriGoster = sayfa === 'olay' || canliSonuc

  return (
    <header className="flex h-11 shrink-0 items-center gap-2 bg-zemin px-2.5 sm:gap-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => sayfaSec('giris')}
          className="shrink-0 rounded-md text-[15px] font-bold tracking-[0.16em] text-metin transition-opacity hover:opacity-85 sm:text-[16px]"
        >
          {t('uygulama.logo')}
        </button>
        <span aria-hidden className="h-3.5 w-px shrink-0 bg-white/[0.12]" />

        {/* Sayfa seçici: Giriş | Model | Geçmiş Olaylar | Canlı Simülasyon */}
        <nav
          aria-label={t('ustBar.menu')}
          className="flex shrink-0 items-center gap-0.5 rounded-xl bg-white/[0.04] p-0.5 ring-1 ring-white/[0.07]"
        >
          <button
            type="button"
            aria-current={sayfa === 'giris' ? 'page' : undefined}
            onClick={() => sayfaSec('giris')}
            className={`whitespace-nowrap rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors sm:px-2.5 sm:text-[12px] ${
              sayfa === 'giris' ? 'bg-white/[0.12] text-metin' : 'text-soluk hover:text-metin'
            }`}
          >
            {t('sayfa.giris')}
          </button>
          <button
            type="button"
            aria-current={sayfa === 'model' ? 'page' : undefined}
            onClick={() => sayfaSec('model')}
            className={`whitespace-nowrap rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors sm:px-2.5 sm:text-[12px] ${
              sayfa === 'model' ? 'bg-white/[0.12] text-metin' : 'text-soluk hover:text-metin'
            }`}
          >
            {t('sayfa.model')}
          </button>
          <button
            type="button"
            aria-current={sayfa === 'olay' ? 'page' : undefined}
            onClick={() => sayfaSec('olay')}
            className={`whitespace-nowrap rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors sm:px-2.5 sm:text-[12px] ${
              sayfa === 'olay' ? 'bg-white/[0.12] text-metin' : 'text-soluk hover:text-metin'
            }`}
          >
            {t('sayfa.gecmisOlaylar')}
          </button>
          <button
            type="button"
            aria-current={sayfa === 'canli' ? 'page' : undefined}
            onClick={() => sayfaSec('canli')}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors sm:gap-1.5 sm:px-2.5 sm:text-[12px] ${
              sayfa === 'canli' ? 'bg-ates/20 text-ates-acik' : 'text-soluk hover:text-metin'
            }`}
          >
            <IkonRadar boyut={13} className={`hidden sm:inline ${sayfa === 'canli' ? 'text-ates-acik' : 'text-ates'}`} />
            {t('sayfa.canliSimulasyon')}
          </button>
        </nav>

        {/* Geçmiş Olaylar seçicisi */}
        {sayfa === 'olay' && veri && (
          <>
            <span aria-hidden className="hidden h-3.5 w-px shrink-0 bg-white/[0.12] sm:inline-block" />
            <div ref={kap} className="relative min-w-0">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={acik}
                onClick={() => setAcik((o) => !o)}
                className={`flex max-w-full min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors hover:bg-white/[0.06] sm:gap-2 sm:px-3 ${
                  acik ? 'bg-white/[0.06]' : ''
                }`}
              >
                <span className="truncate text-[12.5px] font-medium text-metin sm:text-[13px]">{veri.bilgi.baslik}</span>
                {veri.bilgi.konum && (
                  <span className="hidden truncate text-[12px] text-soluk xl:inline">{veri.bilgi.konum}</span>
                )}
                <svg
                  aria-hidden
                  viewBox="0 0 16 16"
                  fill="none"
                  className={`size-3.5 shrink-0 text-soluk transition-transform duration-150 ${
                    acik ? 'rotate-180' : ''
                  }`}
                >
                  <path
                    d="M4.5 6.25L8 9.75l3.5-3.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              {acik && (
                <div
                  role="dialog"
                  aria-label={t('ustBar.olaySecici')}
                  className="absolute top-full left-0 z-50 mt-1.5 min-w-[248px] rounded-2xl bg-panel/90 p-2 shadow-[0_12px_36px_rgba(0,0,0,0.65)] ring-1 ring-white/[0.10] backdrop-blur-xl"
                >
                  <div className="px-2 pt-0.5 pb-2 text-[11.5px] font-medium text-soluk">{t('ustBar.yanginlar')}</div>
                  <ul role="radiogroup" aria-label={t('ustBar.olaySecici')} className="space-y-0.5">
                    {liste === null && (
                      <li className="px-2 py-1.5 text-[13px] text-soluk">{t('ustBar.olayYukleniyor')}</li>
                    )}
                    {liste
                      ?.filter((y) => y.paket_hazir)
                      .map((y) => {
                        const etkin = y.ad === secili
                        return (
                          <li key={y.ad}>
                            <button
                              type="button"
                              role="radio"
                              aria-checked={etkin}
                              className={`flex w-full items-center justify-between gap-3 rounded-xl px-2 py-1.5 text-left transition-colors ${
                                etkin ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'
                              }`}
                              onClick={() => {
                                setAcik(false)
                                gecmisSec(y.ad)
                              }}
                            >
                              <span
                                className={`min-w-0 flex-1 truncate text-[13px] leading-[18px] font-medium ${
                                  etkin ? 'text-metin' : 'text-ikincil'
                                }`}
                              >
                                {y.baslik}
                              </span>
                              <span
                                aria-hidden
                                className={`grid size-[16px] shrink-0 place-items-center rounded-full border ${
                                  etkin ? 'border-guclu' : 'border-eksen'
                                }`}
                              >
                                {etkin && <span className="size-2 rounded-full bg-guclu" />}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                  </ul>
                </div>
              )}
            </div>
          </>
        )}

        {/* Canlı Simülasyon 3B sonuç görünümü kontrolleri */}
        {canliSonuc && (
          <>
            <span aria-hidden className="h-3.5 w-px shrink-0 bg-white/[0.12]" />
            <button
              type="button"
              onClick={canliSecimeDon}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.05] px-2.5 py-1 text-[12px] font-medium text-ikincil ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.09] hover:text-metin"
            >
              <svg aria-hidden viewBox="0 0 16 16" fill="none" className="-ml-0.5 size-3.5">
                <path
                  d="M9.75 4.5L6.25 8l3.5 3.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{t('canli.yeniKonum')}</span>
            </button>
            {veri && (
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-[13px] font-medium text-metin">{veri.bilgi.baslik}</span>
                {veri.bilgi.konum && (
                  <span className="hidden truncate text-[12px] text-soluk sm:inline">{veri.bilgi.konum}</span>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {haritaKontrolleriGoster && (
        <div className="ml-auto flex shrink-0 items-center gap-4">
          {sayfa === 'olay' && veri && (tarihVar || bitisDice !== null) && (
            <div className="hidden items-center gap-2.5 text-[11.5px] text-soluk tabular-nums lg:flex">
              {tarihVar && (
                <span>
                  {gunAy(baslangic)} – {gunAy(bitis)}
                </span>
              )}
              {tarihVar && bitisDice !== null && (
                <span aria-hidden className="text-silik">
                  ·
                </span>
              )}
              {bitisDice !== null && (
                <span>
                  Sørensen <span className="font-medium text-ikincil">{yuzdeBicim(bitisDice)}</span>
                </span>
              )}
            </div>
          )}

          {canliSonuc && canli && (
            <span
              title={canli.uyari ?? canli.guven_notu}
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium tabular-nums ring-1 md:inline-flex ${
                canli.uyari
                  ? 'bg-sari/12 text-sari ring-sari/25'
                  : 'bg-ates/12 text-ates-acik ring-ates/25'
              }`}
            >
              <span aria-hidden className={`size-1.5 rounded-full ${canli.uyari ? 'bg-sari' : 'bg-ates'}`} />
              {t('canli.rozet', { saat: canli.saat })}
            </span>
          )}

          <div
            role="group"
            aria-label={t('ustBar.menu')}
            className="flex items-center gap-0.5 rounded-xl bg-white/[0.04] p-0.5 ring-1 ring-white/[0.07]"
          >
            {HARITA_ANAHTARLARI.map((a) => {
              const etkin = anahtarEtkin(mod, a)
              const aktif = anahtarlar[a] && etkin
              const ad = t(`katmanlar.anahtarlar.${a}`)
              return (
                <button
                  key={a}
                  type="button"
                  disabled={!etkin}
                  aria-label={ad}
                  title={ad}
                  aria-pressed={aktif}
                  onClick={etkin ? () => degistir(a) : undefined}
                  className={`grid size-7 place-items-center rounded-lg transition-colors ${
                    aktif
                      ? 'bg-white/[0.12] text-metin'
                      : etkin
                        ? 'text-soluk hover:bg-white/[0.06] hover:text-metin'
                        : 'text-silik/50'
                  }`}
                >
                  {ANAHTAR_IKONLARI[a]}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </header>
  )
}
