import { HeroYayilimSahnesi } from './HeroYayilimSahnesi'
import { IhaVitrinSahnesi } from './IhaVitrinSahnesi'
import { ModelVitrinSahnesi } from './ModelVitrinSahnesi'

export type KayitSahneAdi = 'hero' | 'model' | 'iha'

/**
 * Geliştirme ortamında canvas sahnelerini kare kare kaydetmek için izole yüzey.
 * Boyut görünüm alanıdır; kayıt betiği her video için görünüm alanını tam o boyuta ayarlar.
 */
export function SahneKayitSayfasi({ ad }: { ad: KayitSahneAdi }) {
  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: '#000' }}>
      {ad === 'hero' && <HeroYayilimSahnesi kayitModu />}
      {ad === 'model' && <ModelVitrinSahnesi kayitModu />}
      {ad === 'iha' && <IhaVitrinSahnesi kayitModu />}
    </div>
  )
}
