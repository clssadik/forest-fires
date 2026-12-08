import { motion, useReducedMotion } from 'motion/react'

export type FizikSekmesi = 'yayilma' | 'ruzgar' | 'egim' | 'yakit' | 'nem' | 'kivilcim'

function DiyagramYayilma({ azalt }: { azalt: boolean }) {
  // 5×5 hücre ızgarası; merkezden (2,2) dışa doğru yayılan halka dalgası
  const hucreler: { r: number; c: number; mesafe: number; yanmaz: boolean }[] = []
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const yanmaz = (r === 1 && c === 4) || (r === 2 && c === 4) || (r === 3 && c === 4)
      const mesafe = Math.hypot(r - 2, c - 2)
      hucreler.push({ r, c, mesafe, yanmaz })
    }
  }

  return (
    <svg viewBox="0 0 320 200" className="h-auto w-full" aria-hidden>
      <rect x={0} y={0} width={320} height={200} rx={12} fill="#100f0e" />
      {hucreler.map(({ r, c, mesafe, yanmaz }) => {
        const x = 68 + c * 36
        const y = 14 + r * 35
        const merkez = r === 2 && c === 2
        if (yanmaz) {
          return (
            <g key={`${r}-${c}`}>
              <rect
                x={x}
                y={y}
                width={30}
                height={29}
                rx={5}
                fill="#1d2226"
                stroke="rgba(95,159,220,0.28)"
                strokeWidth={1}
              />
              <line x1={x + 6} y1={y + 23} x2={x + 24} y2={y + 6} stroke="rgba(95,159,220,0.25)" strokeWidth={1} />
            </g>
          )
        }
        const gecikme = mesafe * 0.35
        const hedefOpaklik = merkez ? 0.95 : mesafe < 1.5 ? 0.65 : 0.32
        return (
          <motion.rect
            key={`${r}-${c}`}
            x={x}
            y={y}
            width={30}
            height={29}
            rx={5}
            fill={merkez ? '#ec5a3a' : '#f28a5e'}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={1}
            initial={{ fillOpacity: azalt ? hedefOpaklik : 0.08 }}
            animate={
              azalt
                ? { fillOpacity: hedefOpaklik }
                : { fillOpacity: [0.08, hedefOpaklik, hedefOpaklik, 0.08] }
            }
            transition={
              azalt
                ? { duration: 0 }
                : { duration: 3.4, delay: gecikme, repeat: Infinity, repeatDelay: 0.6, ease: 'easeInOut' }
            }
          />
        )
      })}
      {/* Merkezden komşulara geçiş okları */}
      <g stroke="#f0eeec" strokeWidth={1.3} strokeLinecap="round" opacity={0.7}>
        <line x1={155} y1={98} x2={155} y2={76} />
        <line x1={155} y1={98} x2={178} y2={98} />
        <line x1={155} y1={98} x2={155} y2={121} />
        <line x1={155} y1={98} x2={132} y2={98} />
      </g>
      <text x={242} y={186} fill="#5f9fdc" fontSize={10} fontWeight={500} textAnchor="middle">
        Yanmaz
      </text>
    </svg>
  )
}

function DiyagramRuzgar({ azalt }: { azalt: boolean }) {
  return (
    <svg viewBox="0 0 320 200" className="h-auto w-full" aria-hidden>
      <rect x={0} y={0} width={320} height={200} rx={12} fill="#100f0e" />

      {/* Rüzgâr çizgileri */}
      {[42, 100, 158].map((y, idx) => (
        <motion.path
          key={y}
          d={`M 24 ${y} H 294`}
          stroke="rgba(95,159,220,0.35)"
          strokeWidth={1.4}
          strokeDasharray="10 8"
          initial={{ strokeDashoffset: 0 }}
          animate={azalt ? undefined : { strokeDashoffset: -36 }}
          transition={azalt ? undefined : { duration: 1.8 + idx * 0.15, repeat: Infinity, ease: 'linear' }}
        />
      ))}
      {[42, 158].map((y) => (
        <path
          key={`ok-${y}`}
          d={`M 288 ${y - 4} L 296 ${y} L 288 ${y + 4}`}
          fill="none"
          stroke="rgba(95,159,220,0.65)"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}

      {/* Rüzgâr yönünde uzayan yayılım halkaları */}
      {[
        { rx: 94, ry: 44, cx: 176, opacity: 0.18, delay: 0.5 },
        { rx: 64, ry: 31, cx: 152, opacity: 0.34, delay: 0.25 },
        { rx: 34, ry: 18, cx: 126, opacity: 0.58, delay: 0 },
      ].map((halka, i) => (
        <motion.ellipse
          key={i}
          cx={halka.cx}
          cy={100}
          rx={halka.rx}
          ry={halka.ry}
          fill="#ec5a3a"
          fillOpacity={halka.opacity}
          stroke="#f28a5e"
          strokeOpacity={0.55}
          strokeWidth={1.2}
          initial={azalt ? false : { scale: 0.85, opacity: 0.4 }}
          animate={azalt ? undefined : { scale: [0.88, 1.03, 0.88], opacity: [0.55, 1, 0.55] }}
          transition={
            azalt
              ? undefined
              : { duration: 3.2, delay: halka.delay, repeat: Infinity, ease: 'easeInOut' }
          }
          style={{ transformOrigin: '104px 100px' }}
        />
      ))}

      {/* Tutuşma noktası */}
      <circle cx={104} cy={100} r={5} fill="#f0eeec" stroke="#ec5a3a" strokeWidth={2.5} />

      <text x={32} y={24} fill="#5f9fdc" fontSize={10.5} fontWeight={500}>
        Rüzgâr yönü →
      </text>
      <text x={104} y={182} fill="#a6a09a" fontSize={10} textAnchor="middle">
        Tutuşma
      </text>
    </svg>
  )
}

function DiyagramEgim({ azalt }: { azalt: boolean }) {
  return (
    <svg viewBox="0 0 320 200" className="h-auto w-full" aria-hidden>
      <rect x={0} y={0} width={320} height={200} rx={12} fill="#100f0e" />

      {/* Yamaç kesiti */}
      <path d="M 20 168 L 286 58 L 300 58 L 300 184 L 20 184 Z" fill="#1c1a19" stroke="rgba(255,255,255,0.14)" />

      {/* Yokuş yukarı hızlı cephe */}
      <motion.path
        d="M 118 128 L 254 71"
        stroke="#ec5a3a"
        strokeWidth={5}
        strokeLinecap="round"
        initial={azalt ? false : { pathLength: 0.15 }}
        animate={azalt ? undefined : { pathLength: [0.15, 1, 0.15] }}
        transition={azalt ? undefined : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      />
      <path
        d="M 244 68 L 257 70 L 249 81"
        fill="none"
        stroke="#f28a5e"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Yokuş aşağı yavaş cephe */}
      <motion.path
        d="M 118 128 L 74 146"
        stroke="#f2b84a"
        strokeOpacity={0.7}
        strokeWidth={3.5}
        strokeLinecap="round"
        initial={azalt ? false : { pathLength: 0.2 }}
        animate={azalt ? undefined : { pathLength: [0.2, 1, 0.2] }}
        transition={azalt ? undefined : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Tutuşma */}
      <circle cx={118} cy={128} r={5} fill="#f0eeec" stroke="#ec5a3a" strokeWidth={2.5} />

      <text x={208} y={54} fill="#f28a5e" fontSize={10.5} fontWeight={600} textAnchor="middle">
        Yokuş yukarı hızlı
      </text>
      <text x={66} y={128} fill="#a6a09a" fontSize={10} textAnchor="middle">
        Aşağı yavaş
      </text>
    </svg>
  )
}

function DiyagramYakit({ azalt }: { azalt: boolean }) {
  const seritler = [
    { ad: 'Orman', y: 24, renk: '#2f5238', ilerleme: 218 },
    { ad: 'Maki', y: 66, renk: '#475734', ilerleme: 170 },
    { ad: 'Eski yanık izi', y: 108, renk: '#262321', ilerleme: 96 },
    { ad: 'Tarım', y: 150, renk: '#4a4334', ilerleme: 112 },
  ]

  return (
    <svg viewBox="0 0 320 200" className="h-auto w-full" aria-hidden>
      <rect x={0} y={0} width={320} height={200} rx={12} fill="#100f0e" />

      {seritler.map((s, idx) => (
        <g key={s.ad}>
          <rect x={88} y={s.y} width={212} height={28} rx={6} fill={s.renk} stroke="rgba(255,255,255,0.08)" />
          <motion.rect
            x={88}
            y={s.y}
            height={28}
            rx={6}
            fill="#ec5a3a"
            fillOpacity={0.72}
            initial={{ width: azalt ? s.ilerleme : 24 }}
            animate={azalt ? { width: s.ilerleme } : { width: [24, s.ilerleme, s.ilerleme, 24] }}
            transition={
              azalt
                ? { duration: 0 }
                : { duration: 3.6, delay: idx * 0.12, repeat: Infinity, repeatDelay: 0.4, ease: 'easeInOut' }
            }
          />
          <text x={80} y={s.y + 18} fill="#c9c4be" fontSize={10.5} fontWeight={500} textAnchor="end">
            {s.ad}
          </text>
        </g>
      ))}
    </svg>
  )
}

function DiyagramNem({ azalt }: { azalt: boolean }) {
  return (
    <svg viewBox="0 0 320 200" className="h-auto w-full" aria-hidden>
      <rect x={0} y={0} width={320} height={200} rx={12} fill="#100f0e" />

      {/* Yangın alanı */}
      <ellipse cx={142} cy={100} rx={68} ry={44} fill="#ec5a3a" fillOpacity={0.22} stroke="#ec5a3a" strokeWidth={1.5} />

      {/* Hızlı baş cephe (sağda ilerlemeye devam) */}
      <motion.path
        d="M 196 68 Q 238 100 196 132"
        fill="none"
        stroke="#ec5a3a"
        strokeWidth={3.5}
        strokeLinecap="round"
        initial={azalt ? false : { x: 0 }}
        animate={azalt ? undefined : { x: [0, 18, 0] }}
        transition={azalt ? undefined : { duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Yavaş kanatlarda nem / söndürme tutması */}
      <path
        d="M 88 58 Q 140 38 190 54"
        fill="none"
        stroke="#5f9fdc"
        strokeWidth={2.5}
        strokeDasharray="6 5"
        strokeLinecap="round"
      />
      <path
        d="M 88 142 Q 140 162 190 146"
        fill="none"
        stroke="#5f9fdc"
        strokeWidth={2.5}
        strokeDasharray="6 5"
        strokeLinecap="round"
      />

      <text x={140} y={26} fill="#5f9fdc" fontSize={10.5} fontWeight={500} textAnchor="middle">
        Yavaş kenarlar tutulur
      </text>
      <text x={262} y={104} fill="#f28a5e" fontSize={10.5} fontWeight={600} textAnchor="middle">
        Baş cephe
      </text>
    </svg>
  )
}

function DiyagramKivilcim({ azalt }: { azalt: boolean }) {
  return (
    <svg viewBox="0 0 320 200" className="h-auto w-full" aria-hidden>
      <rect x={0} y={0} width={320} height={200} rx={12} fill="#100f0e" />

      {/* Sol: Yanan orman cephesi */}
      <rect x={24} y={56} width={76} height={96} rx={10} fill="#ec5a3a" fillOpacity={0.32} stroke="#ec5a3a" />
      <text x={62} y={108} fill="#f0eeec" fontSize={10.5} fontWeight={600} textAnchor="middle">
        Ana cephe
      </text>

      {/* Orta: Yanmaz engel şeridi */}
      <rect
        x={124}
        y={34}
        width={34}
        height={138}
        rx={6}
        fill="#1c2228"
        stroke="rgba(95,159,220,0.35)"
        strokeDasharray="4 4"
      />
      <text x={141} y={185} fill="#5f9fdc" fontSize={10} textAnchor="middle">
        Engel
      </text>

      {/* Kıvılcım yörüngesi */}
      <path
        d="M 96 86 Q 168 24 236 96"
        fill="none"
        stroke="#f2b84a"
        strokeWidth={1.6}
        strokeDasharray="5 5"
        strokeOpacity={0.7}
      />

      {/* Uçan kıvılcım tanesi */}
      <motion.circle
        r={4}
        fill="#f2b84a"
        initial={{ cx: 96, cy: 86, opacity: 1 }}
        animate={
          azalt
            ? { cx: 168, cy: 56, opacity: 1 }
            : { cx: [96, 168, 236], cy: [86, 52, 96], opacity: [0.3, 1, 0.9] }
        }
        transition={azalt ? { duration: 0 } : { duration: 2.2, repeat: Infinity, repeatDelay: 0.7, ease: 'easeInOut' }}
      />

      {/* Sağ: Yeni tutuşma odağı */}
      <motion.circle
        cx={240}
        cy={102}
        r={24}
        fill="#ec5a3a"
        fillOpacity={0.28}
        stroke="#f28a5e"
        strokeWidth={1.5}
        initial={azalt ? false : { scale: 0.65, opacity: 0.3 }}
        animate={azalt ? undefined : { scale: [0.65, 1.08, 0.65], opacity: [0.35, 1, 0.35] }}
        transition={azalt ? undefined : { duration: 2.9, repeat: Infinity, ease: 'easeInOut' }}
        style={{ transformOrigin: '240px 102px' }}
      />
      <circle cx={240} cy={102} r={5} fill="#f0eeec" stroke="#ec5a3a" strokeWidth={2} />
      <text x={240} y={146} fill="#f28a5e" fontSize={10.5} fontWeight={500} textAnchor="middle">
        Yeni odak
      </text>
    </svg>
  )
}

/** Seçili fizik sekmesine karşılık gelen animasyonlu SVG mikro-diyagram. */
export function FizikDiyagrami({ sekme }: { sekme: FizikSekmesi }) {
  const azalt = Boolean(useReducedMotion())

  switch (sekme) {
    case 'yayilma':
      return <DiyagramYayilma azalt={azalt} />
    case 'ruzgar':
      return <DiyagramRuzgar azalt={azalt} />
    case 'egim':
      return <DiyagramEgim azalt={azalt} />
    case 'yakit':
      return <DiyagramYakit azalt={azalt} />
    case 'nem':
      return <DiyagramNem azalt={azalt} />
    case 'kivilcim':
      return <DiyagramKivilcim azalt={azalt} />
  }
}
