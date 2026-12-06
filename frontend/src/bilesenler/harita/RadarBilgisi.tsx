import { useTranslation } from 'react-i18next'
import { yuzdeBicim } from '../../bicim'
import { useOlay } from '../../durum/olay'

/** Değerin kabaca yorumu: 0,7 ve üstü iyi, 0,4–0,7 orta, altı zayıf. */
const yorum = (oran: number) => (oran >= 0.7 ? 'iyi' : oran >= 0.4 ? 'orta' : 'zayif')

/**
 * Özet radarında farenin üstünde durduğu ölçüt, haritanın sağında saatin altında bir kartta: ad, değer
 * ve kabaca yorumu (iyi / orta / zayıf) ve ölçütün ne anlattığı.
 */
export function RadarBilgisi() {
  const { t } = useTranslation()
  const eksen = useOlay((d) => d.radarEkseni)
  if (!eksen) return null
  return (
    <div className="pointer-events-none absolute top-[104px] right-[calc(var(--sag-ortu,0px)+1rem)] z-30 transition-[right] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] w-[260px] rounded-2xl bg-panel/80 px-4 py-3.5 text-metin backdrop-blur-xl ring-1 ring-white/[0.10] shadow-[0_8px_24px_rgba(0,0,0,0.45)] select-none">
      <div className="text-[11px] leading-none tracking-[0.14em] text-white/70 uppercase">{t(`olayDuzeni.radar.${eksen.ad}`)}</div>
      <div className="mt-2 flex items-baseline gap-2.5">
        <span className="text-[34px] leading-none font-extralight text-ates-acik tabular-nums">{yuzdeBicim(eksen.oran)}</span>
        <span className="text-[11px] leading-none tracking-[0.14em] text-white uppercase">{t(`olayDuzeni.radar.yorum.${yorum(eksen.oran)}`)}</span>
      </div>
      <p className="mt-2.5 text-[13.5px] leading-[19px]">{t(`olayDuzeni.radar.${eksen.ad}Kisa`)}</p>
    </div>
  )
}
