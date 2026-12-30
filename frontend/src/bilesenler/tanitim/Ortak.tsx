import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'

const GECIS = [0.22, 1, 0.36, 1] as const

interface BolumOzellikleri {
  children: ReactNode
  className?: string
}

/** Tanıtım ve model sayfaları için ortak max genişlikli, ölçülü giriş animasyonlu bölüm kabı. */
export function Bolum({ children, className = '' }: BolumOzellikleri) {
  const azalt = useReducedMotion()

  return (
    <motion.section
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
