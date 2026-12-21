import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useIha } from '../../durum/iha'
import { anahtarEtkin, HARITA_ANAHTARLARI, type HaritaAnahtari, useKatmanlar } from '../../durum/katmanlar'
import { CEKMECELER, useOlayDuzeni, type Cekmece } from '../../durum/olayDuzeni'
import type { OlayVerisi } from '../../olay/veri'
import { AnalizSekmesi } from '../sagPanel/AnalizSekmesi'
import { IhaSekmesi } from '../sagPanel/IhaSekmesi'
import { KatmanListesi } from '../sagPanel/KatmanListesi'
import { OzetSekmesi } from '../sagPanel/OzetSekmesi'
import { IkonBilgi, IkonGrafik, IkonIha, IkonKapat, IkonKatman } from '../ikonlar'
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
  iha: <IkonIha boyut={19} />,
}

function AnahtarIkonu({ children }: { children: ReactNode }) {
  return (
    <svg
      width={18}
      height={18}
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
    <AnahtarIkonu>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5.5" />
      <circle cx="12" cy="12" r="2" />
    </AnahtarIkonu>
  ),
  ruzgar: (
    <AnahtarIkonu>
      <path d="M9.6 4.6A2 2 0 1 1 11 8H3" />
      <path d="M12.6 19.4A2 2 0 1 0 14 16H3" />
      <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H3" />
    </AnahtarIkonu>
  ),
  duman: (
    <AnahtarIkonu>
      <path d="M17.5 18H7a4 4 0 0 1-.8-7.9A5.5 5.5 0 0 1 17 8.5a4.5 4.5 0 0 1 .5 9.5Z" />
    </AnahtarIkonu>
  ),
  agaclar: (
    <AnahtarIkonu>
      <path d="m12 3-5 7h3l-4 6h12l-4-6h3Z" />
      <path d="M12 16v5" />
    </AnahtarIkonu>
  ),
}

/**
 * Olay ekranının sağındaki dar şerit. Üstte çekmece düğmeleri (her biri kendi çekmecesini açar,
 * açık olana basmak kapatır), çizginin altında haritanın üstüne binen görünüm anahtarları
 * (varış çizgileri, rüzgâr, duman, ağaçlar); seçili modda anlamı olmayan anahtar pasiftir.
 */
export function SagRay() {
  const { t } = useTranslation()
  const cekmece = useOlayDuzeni((d) => d.cekmece)
  const cekmeceDegistir = useOlayDuzeni((d) => d.cekmeceDegistir)
  const mod = useKatmanlar((d) => d.mod)
  const anahtarlar = useKatmanlar((d) => d.anahtarlar)
  const degistir = useKatmanlar((d) => d.degistir)
  const ihaEtkin = useIha((d) => d.etkin)
  const ihaEtkinDegistir = useIha((d) => d.etkinDegistir)
  const ihaEtkinAc = useIha((d) => d.etkinAc)
  return (
    <nav
      aria-label={t('olayDuzeni.ray')}
      className="flex w-[56px] shrink-0 flex-col items-center gap-1 border-l border-white/[0.08] bg-black py-2"
    >
      {CEKMECELER.map((c) => (
        <RayDugmesi
          key={c}
          ad={t(`sagPanel.sekmeler.${c}`)}
          ikon={IKONLAR[c]}
          secili={cekmece === c}
          onClick={() => {
            if (c === 'iha' && cekmece !== 'iha') ihaEtkinAc()
            cekmeceDegistir(c)
          }}
          ipucu="sol"
        />
      ))}
      <span aria-hidden className="my-2 h-px w-7 bg-white/[0.12]" />
      {HARITA_ANAHTARLARI.map((a) => {
        const etkin = anahtarEtkin(mod, a)
        return (
          <RayDugmesi
            key={a}
            ad={t(`katmanlar.anahtarlar.${a}`)}
            ikon={ANAHTAR_IKONLARI[a]}
            secili={anahtarlar[a] && etkin}
            onClick={etkin ? () => degistir(a) : undefined}
            ipucu="sol"
          />
        )
      })}
      <RayDugmesi
        ad={t('katmanlar.anahtarlar.iha')}
        ikon={<IkonIha boyut={18} />}
        secili={ihaEtkin}
        onClick={ihaEtkinDegistir}
        ipucu="sol"
      />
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
            className="absolute inset-y-0 right-0 z-40 overflow-hidden border-l border-white/[0.10] bg-black/90 shadow-[-16px_0_40px_rgba(0,0,0,0.5)] backdrop-blur-xl"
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
      <header className="flex h-[52px] shrink-0 items-center border-b border-white/[0.08] pr-3 pl-5">
        <h2 className="font-baslik text-[16px] leading-5 font-semibold tracking-[0.01em] text-white">{t(`sagPanel.sekmeler.${cekmece}`)}</h2>
        <button
          type="button"
          onClick={kapat}
          title={t('olayDuzeni.kapat')}
          aria-label={t('olayDuzeni.kapat')}
          className="ml-auto grid size-7 place-items-center text-white/50 transition-colors hover:bg-white/[0.08] hover:text-white"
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
          {veri && cekmece === 'iha' && <IhaSekmesi veri={veri} />}
        </div>
      )}
    </motion.div>
  )
}
