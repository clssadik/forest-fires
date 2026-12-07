import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { IkonKapat } from '../ikonlar'
import { HAZIR_KONUMLAR } from './sabitler'

interface NominatimSonuc {
  place_id: number
  display_name: string
  lat: string
  lon: string
}

/**
 * Rayın başındaki arama bölümü: Nominatim ile Türkiye içi yer arama (gecikmeli, iptal destekli,
 * ok tuşlarıyla gezilebilir açılır liste; rayın içeriğinin üstüne açılır) ve altında hızlı konum hapları.
 */
export function CanliArama({
  enlem,
  boylam,
  onSec,
}: {
  enlem: number
  boylam: number
  onSec: (enlem: number, boylam: number, zoom: number) => void
}) {
  const { t } = useTranslation()
  const [metin, setMetin] = useState('')
  const [sonuclar, setSonuclar] = useState<NominatimSonuc[]>([])
  const [yukleniyor, setYukleniyor] = useState(false)
  const [hata, setHata] = useState<string | null>(null)
  const [acik, setAcik] = useState(false)
  const [etkin, setEtkin] = useState(0)
  const kutuRef = useRef<HTMLDivElement | null>(null)

  const sorgu = metin.trim()
  const aramaVar = sorgu.length >= 2

  // Nominatim yer arama (350 ms gecikmeli, yeni yazışta öncekini iptal eder)
  useEffect(() => {
    if (!aramaVar) return
    const controller = new AbortController()
    const zamanlayici = window.setTimeout(() => {
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=tr&limit=5&accept-language=tr&q=${encodeURIComponent(
        sorgu,
      )}`
      fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
        .then((yanit) => {
          if (!yanit.ok) throw new Error(t('canli.aramaHata'))
          return yanit.json() as Promise<NominatimSonuc[]>
        })
        .then((veri) => {
          setSonuclar(Array.isArray(veri) ? veri : [])
          setEtkin(0)
          setYukleniyor(false)
        })
        .catch((e) => {
          if (e instanceof DOMException && e.name === 'AbortError') return
          setHata(t('canli.aramaHata'))
          setYukleniyor(false)
        })
    }, 350)
    return () => {
      window.clearTimeout(zamanlayici)
      controller.abort()
    }
  }, [sorgu, aramaVar, t])

  // Dışarı tıklayınca açılır listeyi kapat
  useEffect(() => {
    const disari = (ev: PointerEvent) => {
      if (kutuRef.current && !kutuRef.current.contains(ev.target as Node)) setAcik(false)
    }
    document.addEventListener('pointerdown', disari)
    return () => document.removeEventListener('pointerdown', disari)
  }, [])

  const temizle = () => {
    setMetin('')
    setSonuclar([])
    setHata(null)
    setYukleniyor(false)
    setAcik(false)
  }

  const sonucSec = (s: NominatimSonuc) => {
    const lat = Number.parseFloat(s.lat)
    const lon = Number.parseFloat(s.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    setAcik(false)
    setMetin(s.display_name.split(',')[0]?.trim() ?? s.display_name)
    onSec(lat, lon, 13)
  }

  const gonder = (e: FormEvent) => {
    e.preventDefault()
    const secilen = sonuclar[etkin] ?? sonuclar[0]
    if (aramaVar && secilen) sonucSec(secilen)
    else if (aramaVar) setAcik(true)
  }

  const listeGorunur = acik && aramaVar

  return (
    <div ref={kutuRef} className="relative z-20 shrink-0 px-3 pt-3 pb-3">
      <form
        onSubmit={gonder}
        role="search"
        className="relative flex h-10 items-center rounded-xl bg-white/[0.05] ring-1 ring-white/[0.06] transition-[background-color,box-shadow] ring-inset focus-within:bg-white/[0.07] focus-within:ring-white/[0.14]"
      >
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          fill="none"
          className="pointer-events-none absolute left-3.5 size-[15px] text-soluk"
        >
          <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <input
          type="text"
          value={metin}
          role="combobox"
          aria-expanded={listeGorunur}
          aria-controls="canli-arama-sonuclari"
          aria-autocomplete="list"
          aria-label={t('canli.aramaYerTutucu')}
          placeholder={t('canli.aramaYerTutucu')}
          onFocus={() => aramaVar && setAcik(true)}
          onChange={(e) => {
            const yeni = e.target.value
            setMetin(yeni)
            setAcik(true)
            setHata(null)
            setYukleniyor(yeni.trim().length >= 2)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              if (acik) setAcik(false)
              else (e.target as HTMLInputElement).blur()
            } else if (e.key === 'ArrowDown' && sonuclar.length > 0) {
              e.preventDefault()
              setAcik(true)
              setEtkin((i) => (i + 1) % sonuclar.length)
            } else if (e.key === 'ArrowUp' && sonuclar.length > 0) {
              e.preventDefault()
              setEtkin((i) => (i - 1 + sonuclar.length) % sonuclar.length)
            }
          }}
          className="h-full w-full bg-transparent pr-10 pl-10 text-[13px] text-metin placeholder:text-soluk focus:outline-none focus-visible:outline-none"
        />
        {yukleniyor ? (
          <span
            aria-hidden
            className="absolute right-3.5 size-3.5 animate-spin rounded-full border-[1.5px] border-white/15 border-t-ikincil"
          />
        ) : (
          metin && (
            <button
              type="button"
              aria-label={t('canli.aramaTemizle')}
              onClick={temizle}
              className="absolute right-2 grid size-6 place-items-center rounded-full text-soluk transition-colors hover:bg-white/[0.08] hover:text-metin"
            >
              <IkonKapat boyut={13} />
            </button>
          )
        )}
      </form>

      {listeGorunur && (
        <div
          id="canli-arama-sonuclari"
          role="listbox"
          className="absolute inset-x-3 top-[56px] rounded-xl bg-yuzey p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.08]"
        >
          {yukleniyor && sonuclar.length === 0 ? (
            <div className="px-2.5 py-2 text-[12px] text-soluk">{t('canli.aramaYukleniyor')}</div>
          ) : hata ? (
            <div className="px-2.5 py-2 text-[12px] text-ates-acik">{hata}</div>
          ) : sonuclar.length === 0 ? (
            <div className="px-2.5 py-2 text-[12px] text-soluk">{t('canli.aramaSonucYok')}</div>
          ) : (
            <ul className="max-h-64 overflow-y-auto">
              {sonuclar.map((s, i) => {
                const parcalar = s.display_name.split(',')
                const baslik = parcalar[0]?.trim() ?? s.display_name
                const alt = parcalar.slice(1, 3).join(',').trim()
                return (
                  <li key={s.place_id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === etkin}
                      onMouseEnter={() => setEtkin(i)}
                      onClick={() => sonucSec(s)}
                      className={`flex w-full items-baseline gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                        i === etkin ? 'bg-white/[0.07]' : ''
                      }`}
                    >
                      <span className="shrink-0 text-[13px] font-medium text-metin">{baslik}</span>
                      {alt && <span className="min-w-0 truncate text-[11.5px] text-soluk">{alt}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
      <div role="group" aria-label={t('canli.hazirKonumBaslik')} className="mt-2 flex flex-wrap gap-0.5">
        {HAZIR_KONUMLAR.map((k) => {
          const secili = Math.abs(enlem - k.enlem) < 0.02 && Math.abs(boylam - k.boylam) < 0.02
          return (
            <button
              key={k.anahtar}
              type="button"
              aria-pressed={secili}
              onClick={() => onSec(k.enlem, k.boylam, 12)}
              className={`rounded-full px-2 py-[3px] text-[12px] font-medium transition-colors ${
                secili ? 'bg-white/[0.12] text-metin' : 'text-soluk hover:bg-white/[0.06] hover:text-metin'
              }`}
            >
              {t(`canli.hazirKonumlar.${k.anahtar}`)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
