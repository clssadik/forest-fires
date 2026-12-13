import { useEffect, type CSSProperties } from 'react'
import { CanliSayfasi } from './bilesenler/canli/CanliSayfasi'
import { GirisSayfasi } from './bilesenler/giris/GirisSayfasi'
import { Harita } from './bilesenler/harita/Harita'
import { ModelSayfasi } from './bilesenler/model/ModelSayfasi'
import { CEKMECE_GENISLIGI, SagCekmece, SagRay } from './bilesenler/olay/SagRay'
import { ZamanPaneli } from './bilesenler/olay/ZamanPaneli'
import { UstBar } from './bilesenler/ustBar/UstBar'
import { useOlay } from './durum/olay'
import { useOlayDuzeni } from './durum/olayDuzeni'
import { useSayfa } from './durum/sayfa'
import { useOynatici } from './kancalar/useOynatici'

/** Ana ekran: üst bar + Giriş, Model, Geçmiş Olaylar ve Canlı Simülasyon sayfaları. */
function App() {
  useOynatici()
  const veri = useOlay((d) => d.veri)
  const cekmeceAcik = useOlayDuzeni((d) => d.cekmece !== null)
  const sayfa = useSayfa((d) => d.sayfa)
  const canliGorunum = useSayfa((d) => d.canliGorunum)

  useEffect(() => {
    const durum = useSayfa.getState()
    if (durum.sayfa === 'olay') {
      void useOlay.getState().yukle(durum.sonGecmisAd)
    }

    const esitle = () => {
      useSayfa.getState().hashdenEsitle(window.location.hash)
    }
    window.addEventListener('hashchange', esitle)
    window.addEventListener('popstate', esitle)
    return () => {
      window.removeEventListener('hashchange', esitle)
      window.removeEventListener('popstate', esitle)
    }
  }, [])

  const canliSecimAcik = sayfa === 'canli' && canliGorunum === 'secim'

  return (
    <div className="flex h-full flex-col bg-zemin">
      {sayfa !== 'giris' && sayfa !== 'model' && <UstBar />}
      {sayfa === 'giris' ? (
        <div key="giris" className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-black">
          <GirisSayfasi />
        </div>
      ) : sayfa === 'model' ? (
        <div key="model" className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-black">
          <ModelSayfasi />
        </div>
      ) : canliSecimAcik ? (
        <CanliSayfasi />
      ) : (
        <div className="flex min-h-0 flex-1 gap-2 px-2 pb-2">
          {/* Sağ çekmece haritanın üstüne kayarak gelir; 3B tuval hiç daralmaz. Haritanın sağdaki
              öğeleri ve zaman paneli `--sag-ortu` (çekmece + 8px ada boşluğu) kadar sola kayar. */}
          <div className="flex min-w-0 flex-1 gap-2">
            <div
              className="relative flex min-w-0 flex-1 overflow-hidden"
              style={{ '--sag-ortu': cekmeceAcik ? `${CEKMECE_GENISLIGI + 8}px` : '0px' } as CSSProperties}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <main className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl ring-1 ring-inset ring-white/[0.07]">
                  <Harita />
                </main>
                <div className="mr-[var(--sag-ortu)] transition-[margin] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]">
                  <ZamanPaneli veri={veri} />
                </div>
              </div>
              <SagCekmece veri={veri} />
            </div>
            <SagRay />
          </div>
        </div>
      )}
    </div>
  )
}

export default App
