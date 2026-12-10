import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'

interface VitrinVideoOzellikleri {
  src: string
  poster: string
  etiket: string
  oncelikli?: boolean
  className?: string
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
}: VitrinVideoOzellikleri) {
  const azalt = useReducedMotion()
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (azalt) return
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
  }, [azalt, oncelikli])

  if (azalt) {
    return <img src={poster} alt={etiket} className={className} />
  }

  return (
    <video
      ref={videoRef}
      src={src}
      poster={poster}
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
