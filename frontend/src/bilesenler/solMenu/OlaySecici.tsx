import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useOlay } from '../../durum/olay'
import * as api from '../../olay/api'
import { IkonYangin } from '../ikonlar'
import { RayDugmesi } from '../RayDugmesi'

/**
 * Sol raydaki yangın düğmesi: açılan kartta bölge paketi hazır olan geçmiş yangınlar
 * tek tıklamayla seçilebilir radyo listesi olarak gösterilir.
 */
export function OlaySecici({ ad }: { ad: string }) {
  const { t } = useTranslation()
  const secili = useOlay((d) => d.ad)
  const yanginSec = useOlay((d) => d.yukle)
  // Kart açıkken düğmenin ekrandaki yeri; null = kapalı.
  const [konum, setKonum] = useState<{ sol: number; ust: number } | null>(null)
  const acik = konum !== null
  const [liste, setListe] = useState<api.YanginOzeti[] | null>(null)
  const kap = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!acik) return
    if (!liste) api.yanginListesi().then(setListe, () => setListe([]))
    const disari = (e: PointerEvent) => {
      if (!kap.current?.contains(e.target as Node)) setKonum(null)
    }
    const kacis = (e: KeyboardEvent) => e.key === 'Escape' && setKonum(null)
    document.addEventListener('pointerdown', disari)
    document.addEventListener('keydown', kacis)
    return () => {
      document.removeEventListener('pointerdown', disari)
      document.removeEventListener('keydown', kacis)
    }
  }, [acik, liste])

  return (
    <div ref={kap}>
      <RayDugmesi
        ad={ad}
        ikon={<IkonYangin boyut={18} />}
        ipucu="sag"
        secili={acik}
        aria-haspopup="dialog"
        aria-expanded={acik}
        onClick={(e) => {
          const k = e.currentTarget.getBoundingClientRect()
          setKonum(acik ? null : { sol: k.right + 10, ust: k.top })
        }}
      />
      {konum && (
        <div
          role="dialog"
          aria-label={t('ustBar.olaySecici')}
          className="fixed z-50 w-[238px] rounded-2xl border-0 bg-panel/90 px-2.5 pt-2.5 pb-2 shadow-[0_12px_36px_rgba(0,0,0,0.65)] ring-1 ring-white/[0.10] backdrop-blur-xl"
          style={{ left: konum.sol, top: konum.ust }}
        >
          <div className="px-2 pb-2 text-[11.5px] font-medium text-soluk">{t('ustBar.yanginlar')}</div>
          <ul role="radiogroup" aria-label={t('ustBar.olaySecici')} className="space-y-0.5">
            {liste === null && <li className="px-2 py-1.5 text-[13px] text-soluk">{t('ustBar.olayYukleniyor')}</li>}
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
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-2 py-1.5 text-left ${
                        etkin ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'
                      }`}
                      onClick={() => {
                        setKonum(null)
                        void yanginSec(y.ad)
                      }}
                    >
                      <span
                        className={`min-w-0 flex-1 truncate text-[13px] leading-[18px] font-medium ${
                          etkin ? '' : 'text-ikincil'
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
  )
}
