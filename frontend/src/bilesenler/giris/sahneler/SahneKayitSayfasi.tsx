import { HeroYayilimSahnesi } from './HeroYayilimSahnesi'
import { IhaVitrinSahnesi } from './IhaVitrinSahnesi'
import { ModelVitrinSahnesi } from './ModelVitrinSahnesi'

export type KayitSahneAdi = 'hero' | 'model' | 'iha'

const BOYUTLAR: Record<KayitSahneAdi, { w: number; h: number }> = {
  hero: { w: 1280, h: 800 },
  model: { w: 960, h: 720 },
  iha: { w: 960, h: 720 },
}

/** Geliştirme ortamında canvas sahnelerini sabit çözünürlükte kare kare kaydetmek için izole yüzey. */
export function SahneKayitSayfasi({ ad }: { ad: KayitSahneAdi }) {
  const { w, h } = BOYUTLAR[ad]
  return (
    <div style={{ position: 'relative', width: w, height: h, overflow: 'hidden', background: '#000' }}>
      {ad === 'hero' && <HeroYayilimSahnesi kayitModu />}
      {ad === 'model' && <ModelVitrinSahnesi kayitModu />}
      {ad === 'iha' && <IhaVitrinSahnesi kayitModu />}
    </div>
  )
}
