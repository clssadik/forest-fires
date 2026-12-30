import type { ReactNode, SVGProps } from 'react'

/** Arayüz simgeleri: Lucide tarzı ince çizgili satır içi SVG'ler. */

type IkonOzellik = SVGProps<SVGSVGElement> & { boyut?: number }

function Ikon({ boyut = 16, children, ...ozellik }: IkonOzellik & { children: ReactNode }) {
  return (
      <svg
      width={boyut}
      height={boyut}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...ozellik}
    >
      {children}
      </svg>
  )
}

export function IkonIha(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <circle cx="6" cy="6" r="2.6" />
      <circle cx="18" cy="6" r="2.6" />
      <circle cx="6" cy="18" r="2.6" />
      <circle cx="18" cy="18" r="2.6" />
      <path d="M8 8l2.5 2.5M16 8l-2.5 2.5M8 16l2.5-2.5M16 16l-2.5-2.5" />
      <rect x="10" y="10" width="4" height="4" rx="1" />
    </Ikon>
  )
}

export function IkonGrafik(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <path d="M4 20h16M7 16V9M11 16V5M15 16v-6M19 16v-3" />
    </Ikon>
  )
}

export function IkonDonSol(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </Ikon>
  )
}

export function IkonDonSag(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
      <path d="M21 3v5h-5" />
    </Ikon>
  )
}

/** Eğ: ufka doğru bak (yatık paralelkenar + aşağı ok). */
export function IkonEg(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <path d="M6 14h14l-2 6H4z" />
      <path d="M12 3v7M9 7l3 3 3-3" />
    </Ikon>
  )
}

/** Dikleş: tepeden bak (kare + yukarı ok). */
export function IkonDik(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <rect x="5" y="13" width="14" height="8" rx="1" />
      <path d="M12 10V3M9 6l3-3 3 3" />
    </Ikon>
  )
}

export function IkonHedef(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </Ikon>
  )
}

export function IkonTamEkran(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M4 4l5 5M20 4l-5 5M4 20l5-5M20 20l-5-5" />
    </Ikon>
  )
}

export function IkonBilgi(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </Ikon>
  )
}

export function IkonKatman(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <path d="m12 3.5 9 4.75-9 4.75-9-4.75z" />
      <path d="m3 12.5 9 4.75 9-4.75M3 16.75l9 4.75 9-4.75" />
    </Ikon>
  )
}

export function IkonKapat(p: IkonOzellik) {
  return (
    <Ikon {...p}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Ikon>
  )
}
