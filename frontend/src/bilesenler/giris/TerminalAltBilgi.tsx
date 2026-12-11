import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { IkonOk } from '../tanitim/Ortak'

const GITHUB_ADRESI = 'https://github.com/clssadik/forest-fires'
const GITHUB_GORUNEN = 'github.com/clssadik/forest-fires'
const VERI_KAYNAKLARI = ['NASA FIRMS', 'Copernicus DEM', 'ESA WorldCover', 'ERA5', 'Open-Meteo', 'Sentinel-2']

/** Giriş sayfasının alt bilgisi: akademik künye, terminal penceresi görünümünde. */
export function TerminalAltBilgi() {
  const { t } = useTranslation()

  const satirlar: { anahtar: string; deger: ReactNode }[] = [
    { anahtar: t('giris.kunye.proje'), deger: <span className="text-white/90">{t('giris.kunye.projeAdi')}</span> },
    { anahtar: t('giris.kunye.ogrenci'), deger: <span className="text-white/90">Sadık Çil</span> },
    { anahtar: t('giris.kunye.danisman'), deger: <span className="text-white/90">Prof. Dr. Hamza Erol</span> },
    {
      anahtar: t('giris.kunye.veri'),
      deger: (
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-white/70">
          {VERI_KAYNAKLARI.map((v) => (
            <span key={v}>{v}</span>
          ))}
        </span>
      ),
    },
    {
      anahtar: t('giris.kunye.kaynak'),
      deger: (
        <a
          href={GITHUB_ADRESI}
          target="_blank"
          rel="noreferrer"
          className="text-ates underline decoration-ates/40 underline-offset-4 transition-colors hover:decoration-ates"
        >
          {GITHUB_GORUNEN}
        </a>
      ),
    },
  ]

  return (
    <footer className="border border-white/[0.1] bg-[#060607] font-mono text-[12px] sm:text-[12.5px]">
      {/* Pencere şeridi */}
      <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex shrink-0 gap-1.5" aria-hidden>
            <i className="size-2 bg-white/20" />
            <i className="size-2 bg-white/20" />
            <i className="size-2 bg-ates" />
          </span>
          <span className="truncate text-white/40">{t('giris.kunye.pencere')}</span>
        </div>
        <a
          href={GITHUB_ADRESI}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-2 font-sans text-[12px] font-medium text-white/60 transition-colors hover:text-white"
        >
          <span>{t('giris.kunye.github')}</span>
          <IkonOk className="size-3.5" />
        </a>
      </div>

      {/* Komut ve çıktısı */}
      <div className="px-4 py-5 leading-[1.9] sm:px-6 sm:py-6">
        <p className="text-white/50">
          <span className="text-ates">$</span> <span className="text-white/85">{t('giris.kunye.komut')}</span>
        </p>
        <dl className="mt-2">
          {satirlar.map((s) => (
            <div key={s.anahtar} className="grid grid-cols-[9ch_1fr] gap-x-4 sm:grid-cols-[11ch_1fr]">
              <dt className="text-white/35">{s.anahtar}</dt>
              <dd className="min-w-0">{s.deger}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-white/50">
          <span className="text-ates">$</span> <span className="terminal-imlec" aria-hidden />
        </p>
      </div>
    </footer>
  )
}
