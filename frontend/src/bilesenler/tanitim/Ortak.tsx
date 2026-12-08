import { useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'

const GECIS = [0.22, 1, 0.36, 1] as const

interface BolumOzellikleri {
  children: ReactNode
  className?: string
  id?: string
}

/** Tanıtım ve model sayfaları için ortak max genişlikli, ölçülü giriş animasyonlu bölüm kabı. */
export function Bolum({ children, className = '', id }: BolumOzellikleri) {
  const azalt = useReducedMotion()

  return (
    <motion.section
      id={id}
      initial={azalt ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: azalt ? 0 : 0.45, ease: GECIS }}
      className={`mx-auto w-full max-w-6xl px-5 sm:px-8 ${className}`}
    >
      {children}
    </motion.section>
  )
}

interface BolumBasligiOzellikleri {
  etiket: string
  baslik: string
  aciklama?: string
  className?: string
}

/** Koyu HUD tarzı üst etiket + ana başlık + opsiyonel açıklama bloğu. */
export function BolumBasligi({ etiket, baslik, aciklama, className = '' }: BolumBasligiOzellikleri) {
  return (
    <div className={`max-w-2xl ${className}`}>
      <p className="text-[11px] font-semibold tracking-[0.14em] text-ates-acik uppercase">{etiket}</p>
      <h2 className="mt-2 text-2xl leading-[1.2] font-semibold tracking-[-0.02em] text-metin sm:text-[30px]">
        {baslik}
      </h2>
      {aciklama && <p className="mt-3 text-[14.5px] leading-[1.65] text-soluk">{aciklama}</p>}
    </div>
  )
}

interface GorselCerceveOzellikleri {
  src: string
  alt: string
  etiket?: string
  className?: string
}

/**
 * 16:9 sabit oranlı koyu HUD görsel çerçevesi.
 * Görsel henüz eklenmemişse ya da yüklenemezse düzen bozulmadan koyu ızgara yer tutucu gösterir.
 */
export function GorselCerceve({ src, alt, etiket, className = '' }: GorselCerceveOzellikleri) {
  const [yuklenemedi, setYuklenemedi] = useState(false)

  return (
    <figure
      className={`relative aspect-video w-full overflow-hidden rounded-2xl bg-panel ring-1 ring-white/[0.08] ${className}`}
    >
      {/* Koyu yer tutucu zemin: görsel yoksa veya yüklenirken sakin HUD dokusu */}
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_28%_24%,rgba(236,90,58,0.14),transparent_58%),linear-gradient(180deg,rgba(28,26,25,0.9),rgba(14,13,12,1))]"
      />
      <div
        aria-hidden
        className="absolute inset-0 opacity-25 [background-image:linear-gradient(to_right,rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:32px_32px]"
      />

      {!yuklenemedi && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setYuklenemedi(true)}
          className="relative h-full w-full object-cover"
        />
      )}

      {/* Alt karartma ve HUD etiketi */}
      {etiket && (
        <>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-zemin/85 via-zemin/35 to-transparent"
          />
          <figcaption className="absolute bottom-3 left-3 inline-flex items-center gap-2 rounded-full bg-zemin/75 px-3 py-1 text-[11.5px] font-medium text-ikincil ring-1 ring-white/[0.10] backdrop-blur-md">
            <span aria-hidden className="size-1.5 rounded-full bg-ates" />
            <span>{etiket}</span>
          </figcaption>
        </>
      )}
    </figure>
  )
}

/** İHA gibi geliştirme aşamasındaki modüller için sarı tonlu durum rozeti. */
export function GelistiriliyorRozeti({ metin }: { metin: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-sari/12 px-2.5 py-0.5 text-[11px] font-medium text-sari ring-1 ring-sari/25">
      <span aria-hidden className="size-1.5 rounded-full bg-sari" />
      {metin}
    </span>
  )
}

/** Düğme ve kart bağlantıları için ince sağ ok simgesi. */
export function IkonOk({ className = 'size-4' }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3.5 8h9" />
      <path d="M8.75 4.25 12.5 8l-3.75 3.75" />
    </svg>
  )
}
