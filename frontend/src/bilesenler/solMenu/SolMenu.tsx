import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { anahtarEtkin, HARITA_ANAHTARLARI, type HaritaAnahtari, useKatmanlar } from '../../durum/katmanlar'
import { RayDugmesi } from '../RayDugmesi'
import { CanliSimulasyon } from './CanliSimulasyon'
import { OlaySecici } from './OlaySecici'

function KatmanIkonu({ children }: { children: ReactNode }) {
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
  izokron: (
    <KatmanIkonu>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5.5" />
      <circle cx="12" cy="12" r="2" />
    </KatmanIkonu>
  ),
}

/**
 * Sol ray: hızlı harita katman anahtarları. Yalnızca simgeler; adlar ipucunda.
 */
export function SolMenu() {
  const { t } = useTranslation()
  const mod = useKatmanlar((d) => d.mod)
  const anahtarlar = useKatmanlar((d) => d.anahtarlar)
  const degistir = useKatmanlar((d) => d.degistir)

  return (
    <nav
      aria-label={t('ustBar.menu')}
      className="flex w-[54px] shrink-0 flex-col items-center gap-1.5 rounded-2xl bg-panel py-2.5 ring-1 ring-white/[0.07]"
    >
      <OlaySecici ad={t('ustBar.olaySecici')} />
      <CanliSimulasyon gorunum="ray" />
      <span aria-hidden className="my-0.5 h-px w-6 bg-white/[0.08]" />
      {HARITA_ANAHTARLARI.map((a) => {
        const etkin = anahtarEtkin(mod, a)
        return (
          <RayDugmesi
            key={a}
            ad={t(`katmanlar.anahtarlar.${a}`)}
            ikon={ANAHTAR_IKONLARI[a]}
            secili={anahtarlar[a] && etkin}
            onClick={etkin ? () => degistir(a) : undefined}
            ipucu="sag"
          />
        )
      })}
    </nav>
  )
}
