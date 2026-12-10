import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './i18n'
import App from './App.tsx'

const kok = createRoot(document.getElementById('root')!)
const kayitSahne = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('sahne-kayit') : null

if (kayitSahne === 'hero' || kayitSahne === 'model' || kayitSahne === 'iha') {
  import('./bilesenler/giris/sahneler/SahneKayitSayfasi').then(({ SahneKayitSayfasi }) => {
    kok.render(<SahneKayitSayfasi ad={kayitSahne} />)
  })
} else {
  kok.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
