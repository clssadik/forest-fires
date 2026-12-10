import { useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

interface VideoKaynagi {
  src: string
  poster: string
}

interface VitrinVideoOzellikleri extends VideoKaynagi {
  etiket: string
  oncelikli?: boolean
  className?: string
  /**
   * Küçük ekranlar için ayrı kayıt. Kutuyu kaplamak için gereken cihaz pikseli genişliği
   * `esik` altında kalırsa bu kaynak oynar (ince desenli videolar aşırı küçültülünce
   * girişim deseni oluşmasın diye).
   */
  kucuk?: VideoKaynagi & { esik: number; oran: number }
}

/**
 * Önceden render edilmiş döngüsel tanıtım sahnesi.
 * Görünür alan dışındayken duraklatır; reduced-motion etkinse yalnızca statik poster gösterir.
 */
export function VitrinVideo({
  src,
  poster,
  etiket,
  oncelikli = false,
  className = 'block h-full w-full object-cover',
  kucuk,
}: VitrinVideoOzellikleri) {
  const azalt = useReducedMotion()
  const videoRef = useRef<HTMLVideoElement>(null)
  const olcuRef = useRef<HTMLSpanElement>(null)
  const [kaynak, setKaynak] = useState<VideoKaynagi | null>(kucuk ? null : { src, poster })

  // Kaynak ilk boyamadan önce seçilir; video yalnızca bir kez indirilir
  const kSrc = kucuk?.src
  const kPoster = kucuk?.poster
  const kEsik = kucuk?.esik ?? 0
  const kOran = kucuk?.oran ?? 1
  useLayoutEffect(() => {
    let secim: VideoKaynagi = { src, poster }
    if (kSrc && kPoster) {
      const kutu = olcuRef.current?.parentElement?.getBoundingClientRect()
      if (!kutu) return
      const dpr = window.devicePixelRatio || 1
      const gereken = Math.max(kutu.width, kutu.height * kOran) * dpr
      if (gereken < kEsik) secim = { src: kSrc, poster: kPoster }
    }
    setKaynak((onceki) => (onceki?.src === secim.src ? onceki : secim))
  }, [src, poster, kSrc, kPoster, kEsik, kOran])

  useEffect(() => {
    if (azalt || !kaynak) return
    const video = videoRef.current
    if (!video) return

    const oynat = () => {
      if (document.hidden) return
      const p = video.play()
      if (p) p.catch(() => {})
    }
    const durdur = () => video.pause()

    let gorunur = oncelikli
    const io = new IntersectionObserver(
      (girdiler) => {
        gorunur = girdiler[0]?.isIntersecting ?? false
        if (gorunur) oynat()
        else durdur()
      },
      { rootMargin: '180px 0px' },
    )
    io.observe(video)

    const gorunurluk = () => {
      if (document.hidden) durdur()
      else if (gorunur) oynat()
    }
    document.addEventListener('visibilitychange', gorunurluk)
    if (oncelikli) oynat()

    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', gorunurluk)
    }
  }, [azalt, oncelikli, kaynak])

  if (!kaynak) return <span ref={olcuRef} aria-hidden className="hidden" />

  if (azalt) {
    return <img src={kaynak.poster} alt={etiket} className={className} />
  }

  return (
    <video
      ref={videoRef}
      src={kaynak.src}
      poster={kaynak.poster}
      autoPlay={oncelikli}
      loop
      muted
      playsInline
      preload={oncelikli ? 'auto' : 'metadata'}
      aria-label={etiket}
      className={className}
    />
  )
}
