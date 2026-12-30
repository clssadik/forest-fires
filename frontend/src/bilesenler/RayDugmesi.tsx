import type { MouseEvent, ReactNode } from 'react'

/**
 * Sağ raydaki kare simge düğmesi. Adı üzerine gelince solda ipucu olarak çıkar; `onClick` yoksa
 * henüz hazır olmayan öğe gibi pasiftir.
 */
export function RayDugmesi({
  ad,
  ikon,
  secili = false,
  onClick,
}: {
  ad: string
  ikon: ReactNode
  secili?: boolean
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      aria-pressed={onClick ? secili : undefined}
      aria-label={ad}
      className={`group relative grid size-[40px] shrink-0 place-items-center transition-colors duration-200 ${
        secili
          ? 'bg-white/[0.1] text-white shadow-[inset_2px_0_0_var(--color-ates)]'
          : onClick
            ? 'text-white/55 hover:bg-white/[0.08] hover:text-white'
            : 'text-white/20'
      }`}
    >
      {ikon}
      <span className="font-baslik pointer-events-none absolute top-1/2 right-full z-50 mr-2 -translate-y-1/2 border border-white/[0.12] bg-black px-2.5 py-1 text-[12.5px] whitespace-nowrap text-white opacity-0 shadow-[0_8px_20px_rgba(0,0,0,0.6)] transition-opacity group-hover:opacity-100">
        {ad}
      </span>
    </button>
  )
}
