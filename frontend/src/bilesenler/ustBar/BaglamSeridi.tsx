import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { gunAy, yuzdeBicim } from '../../bicim'
import { useOlay } from '../../durum/olay'
import { useSayfa } from '../../durum/sayfa'
import { useZaman } from '../../durum/zaman'
import * as api from '../../olay/api'

function AsagiOk({ acik }: { acik: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      fill="none"
      className={`size-3.5 shrink-0 text-white/50 transition-transform duration-150 ${acik ? 'rotate-180' : ''}`}
    >
      <path d="M4.5 6.25L8 9.75l3.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
    </svg>
  )
}

/** Geçmiş Olaylar'da yangın seçici: başlık ve konum, tıklanınca hazır yangınların listesi açılır. */
function YanginSecici() {
  const { t } = useTranslation()
  const gecmisSec = useSayfa((d) => d.gecmisSec)
  const veri = useOlay((d) => d.veri)
  const secili = useOlay((d) => d.ad)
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

  if (!veri) return null

  return (
    <div ref={kap} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={acik}
        onClick={() => setAcik((o) => !o)}
        className="flex max-w-full min-w-0 items-baseline gap-2.5 py-1 transition-opacity hover:opacity-85"
      >
        <span className="font-baslik truncate text-[15px] font-semibold tracking-[0.01em] text-white">
          {veri.bilgi.baslik}
        </span>
        {veri.bilgi.konum && (
          <span className="hidden truncate text-[12.5px] text-white/45 sm:inline">{veri.bilgi.konum}</span>
        )}
        <span className="self-center">
          <AsagiOk acik={acik} />
        </span>
      </button>

      {acik && (
        <div
          role="dialog"
          aria-label={t('ustBar.olaySecici')}
          className="absolute top-full left-0 z-50 mt-2 min-w-[260px] border border-white/[0.12] bg-black py-2 shadow-[0_16px_40px_rgba(0,0,0,0.7)]"
        >
          <div className="font-baslik px-4 pt-1 pb-2 text-[12px] font-medium text-white/45">{t('ustBar.yanginlar')}</div>
          <ul role="radiogroup" aria-label={t('ustBar.olaySecici')}>
            {liste === null && <li className="px-4 py-2 text-[13px] text-white/45">{t('ustBar.olayYukleniyor')}</li>}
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
                      className={`flex w-full items-center gap-3 border-l-2 px-4 py-2 text-left transition-colors ${
                        etkin
                          ? 'border-ates bg-white/[0.06] text-white'
                          : 'border-transparent text-white/65 hover:bg-white/[0.04] hover:text-white'
                      }`}
                      onClick={() => {
                        setAcik(false)
                        gecmisSec(y.ad)
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate text-[13px] leading-[18px] font-medium">{y.baslik}</span>
                    </button>
                  </li>
                )
              })}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * Navbar'ın altındaki ince bağlam şeridi (3B ekranlar): solda gösterilen yangın (Geçmiş Olaylar'da
 * seçici, Canlı sonuçta geri düğmesi ve başlık), sağda tarih aralığı ve uyum puanı ya da canlı rozeti.
 */
export function BaglamSeridi() {
  const { t } = useTranslation()
  const sayfa = useSayfa((d) => d.sayfa)
  const canliSecimeDon = useSayfa((d) => d.canliSecimeDon)
  const veri = useOlay((d) => d.veri)
  const baslangic = useZaman((d) => d.baslangic)
  const bitis = useZaman((d) => d.bitis)

  const tarihVar = bitis > baslangic
  const canli = veri?.bilgi.canli ?? null
  const bitisDice = canli ? null : (veri?.bilgi.model.bitis_dice ?? null)

  return (
    <div className="flex h-11 shrink-0 items-center gap-4 border-b border-white/[0.08] bg-black px-5 sm:px-8">
      {sayfa === 'olay' ? (
        <YanginSecici />
      ) : (
        <div className="flex min-w-0 items-center gap-4">
          <button
            type="button"
            onClick={canliSecimeDon}
            className="font-baslik inline-flex shrink-0 items-center gap-1.5 border border-white/[0.16] px-3 py-1 text-[12.5px] font-medium text-white/75 transition-colors hover:border-white/35 hover:text-white"
          >
            <svg aria-hidden viewBox="0 0 16 16" fill="none" className="-ml-0.5 size-3.5">
              <path d="M9.75 4.5L6.25 8l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
            </svg>
            <span>{t('canli.yeniKonum')}</span>
          </button>
          {veri && (
            <div className="flex min-w-0 items-baseline gap-2.5">
              <span className="font-baslik truncate text-[15px] font-semibold text-white">{veri.bilgi.baslik}</span>
              {veri.bilgi.konum && (
                <span className="hidden truncate text-[12.5px] text-white/45 sm:inline">{veri.bilgi.konum}</span>
              )}
            </div>
          )}
        </div>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-6 text-[12px] text-white/50 tabular-nums">
        {sayfa === 'olay' && veri && tarihVar && (
          <span className="hidden md:inline">
            {gunAy(baslangic)} – {gunAy(bitis)}
          </span>
        )}
        {sayfa === 'olay' && bitisDice !== null && (
          <span className="hidden items-baseline gap-2 sm:inline-flex">
            <span>Sørensen</span>
            <span className="font-baslik text-[14px] font-semibold text-white">{yuzdeBicim(bitisDice)}</span>
          </span>
        )}
        {sayfa === 'canli' && canli && (
          <span
            title={canli.uyari ?? canli.guven_notu}
            className={`hidden items-center gap-2 border px-2.5 py-0.5 text-[11.5px] font-medium md:inline-flex ${
              canli.uyari ? 'border-sari/35 text-sari' : 'border-ates/40 text-ates-acik'
            }`}
          >
            <span aria-hidden className={`size-1.5 ${canli.uyari ? 'bg-sari' : 'bg-ates'}`} />
            {t('canli.rozet', { saat: canli.saat })}
          </span>
        )}
      </div>
    </div>
  )
}
