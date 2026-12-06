import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CEKMECELER, useOlayDuzeni, type Cekmece } from '../../durum/olayDuzeni'
import type { OlayVerisi } from '../../olay/veri'
import { AnalizSekmesi } from '../sagPanel/AnalizSekmesi'
import { KatmanListesi } from '../sagPanel/KatmanListesi'
import { OzetSekmesi } from '../sagPanel/OzetSekmesi'
import { IkonBilgi, IkonGrafik, IkonKapat, IkonKatman } from '../ikonlar'
import { RayDugmesi } from '../RayDugmesi'

/** Çekmecenin genişliği (px); haritanın sağdaki öğeleri açıkken bu kadar sola kayar (`--sag-ortu`). */
export const CEKMECE_GENISLIGI = 340
const GENISLIK = CEKMECE_GENISLIGI
/** Çekmecenin kayarak açılıp kapanması (App'teki `--sag-ortu` geçişiyle aynı) ve sekme değişiminde içeriğin belirmesi. */
const ACILIS = { duration: 0.28, ease: [0.22, 1, 0.36, 1] } as const
const SEKME = { duration: 0.2, ease: [0.22, 1, 0.36, 1] } as const

const IKONLAR: Record<Cekmece, ReactNode> = {
  ozet: <IkonBilgi boyut={19} />,
  katmanlar: <IkonKatman boyut={19} />,
  analiz: <IkonGrafik boyut={19} />,
}

/** Olay ekranının sağındaki dar şerit: her düğme kendi çekmecesini açar, açık olana basmak kapatır. */
export function SagRay() {
  const { t } = useTranslation()
  const cekmece = useOlayDuzeni((d) => d.cekmece)
  const cekmeceDegistir = useOlayDuzeni((d) => d.cekmeceDegistir)
  return (
    <nav aria-label={t('olayDuzeni.ray')} className="flex w-[54px] shrink-0 flex-col items-center gap-1.5 rounded-2xl bg-panel py-2.5 ring-1 ring-white/[0.07]">
      {CEKMECELER.map((c) => (
        <RayDugmesi
          key={c}
          ad={t(`sagPanel.sekmeler.${c}`)}
          ikon={IKONLAR[c]}
          secili={cekmece === c}
          onClick={() => cekmeceDegistir(c)}
          ipucu="sol"
        />
      ))}
    </nav>
  )
}

/**
 * Raydaki düğmeyle açılan çekmece: haritanın üstüne kayarak gelir, haritayı daraltmaz (3B
 * tuval hiç yeniden boyutlanmaz). Konum için üst öğe `relative overflow-hidden` olmalı.
 * Kapanırken son sekme görünür kalır; sekme değişince içerik yandan belirir.
 */
export function SagCekmece({ veri }: { veri: OlayVerisi | null }) {
  const cekmece = useOlayDuzeni((d) => d.cekmece)
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence initial={false}>
        {cekmece && (
          <motion.aside
            key="cekmece"
            initial={{ x: GENISLIK + 8 }}
            animate={{ x: 0 }}
            exit={{ x: GENISLIK + 8 }}
            transition={ACILIS}
            className="absolute inset-y-0 right-0 z-40 overflow-hidden rounded-2xl bg-panel/85 backdrop-blur-xl ring-1 ring-inset ring-white/[0.10] shadow-[-12px_0_32px_rgba(0,0,0,0.45)]"
            style={{ width: GENISLIK }}
          >
            <CekmeceIcerigi cekmece={cekmece} veri={veri} />
          </motion.aside>
        )}
      </AnimatePresence>
    </MotionConfig>
  )
}

function CekmeceIcerigi({ cekmece, veri }: { cekmece: Cekmece; veri: OlayVerisi | null }) {
  const { t } = useTranslation()
  const kapat = useOlayDuzeni((d) => d.cekmeceKapat)
  return (
    <motion.div
      key={cekmece}
      initial={{ opacity: 0, x: 14 }}
      animate={{ opacity: 1, x: 0 }}
      transition={SEKME}
      className="flex h-full flex-col"
      style={{ width: GENISLIK }}
    >
      <header className="flex h-[52px] shrink-0 items-center border-b border-white/[0.06] pr-3 pl-5">
        <h2 className="text-[15px] leading-5 font-semibold">{t(`sagPanel.sekmeler.${cekmece}`)}</h2>
        <button
          type="button"
          onClick={kapat}
          title={t('olayDuzeni.kapat')}
          aria-label={t('olayDuzeni.kapat')}
          className="ml-auto grid size-7 place-items-center rounded-lg text-soluk hover:bg-white/[0.07] hover:text-metin"
        >
          <IkonKapat boyut={15} />
        </button>
      </header>
      {/* Özet kendi listesini kaydırır (önemli olaylar kalan yüksekliği doldurur); diğerleri bütün olarak kayar. */}
      {veri && cekmece === 'ozet' ? (
        <OzetSekmesi veri={veri} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto pb-2">
          {cekmece === 'katmanlar' && <KatmanListesi />}
          {veri && cekmece === 'analiz' && <AnalizSekmesi veri={veri} />}
        </div>
      )}
    </motion.div>
  )
}
