import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { gunAySaat } from '../../bicim'
import {
  ihaKameraTelemetriAl,
  ihaKameraTuvalBagla,
  useIha,
  type IhaKameraTelemetri,
} from '../../durum/iha'
import { useZaman } from '../../durum/zaman'
import type { OlayVerisi } from '../../olay/veri'
import { IkonKapat } from '../ikonlar'

const derece = (d: number) => d.toFixed(4).replace('.', ',')

/**
 * FireTrace tarzı İHA yer kontrol (GCS) canlı EO / Termal (IR) kamera penceresi.
 * Gerçek 3B sahne `IhaKameraAktarici` tarafından bu bileşenin `<canvas>` öğesine aktarılır.
 * Yüzen pencere (PIP) ya da tüm haritayı kaplayan tam ekran modunda çalışır.
 */
export function IhaKameraPenceresi({ veri }: { veri: OlayVerisi }) {
  const { t } = useTranslation()
  const etkin = useIha((d) => d.etkin)
  const kameraAcik = useIha((d) => d.kameraAcik)
  const takipId = useIha((d) => d.takipId)
  const kameraMod = useIha((d) => d.kameraMod)
  const termalPalet = useIha((d) => d.termalPalet)
  const kameraZoom = useIha((d) => d.kameraZoom)
  const tamEkran = useIha((d) => d.kameraTamEkran)
  const kameraModAyarla = useIha((d) => d.kameraModAyarla)
  const termalPaletAyarla = useIha((d) => d.termalPaletAyarla)
  const kameraZoomAyarla = useIha((d) => d.kameraZoomAyarla)
  const tamEkranDegistir = useIha((d) => d.kameraTamEkranDegistir)
  const kameraKapat = useIha((d) => d.kameraKapat)
  const zaman = useZaman((d) => d.t)

  const tuvalRef = useRef<HTMLCanvasElement | null>(null)
  const [telemetri, setTelemetri] = useState<IhaKameraTelemetri | null>(null)
  const [kayitSn, setKayitSn] = useState(0)

  const gorunur = etkin && kameraAcik && takipId !== null

  useEffect(() => {
    if (!gorunur) {
      ihaKameraTuvalBagla(null)
      return
    }
    ihaKameraTuvalBagla(tuvalRef.current)
    setKayitSn(0)
    const bas = Date.now()
    const aralik = window.setInterval(() => {
      setTelemetri(ihaKameraTelemetriAl())
      setKayitSn(Math.floor((Date.now() - bas) / 1000))
    }, 180)
    return () => {
      window.clearInterval(aralik)
      ihaKameraTuvalBagla(null)
    }
  }, [gorunur, takipId])

  if (!gorunur) return null

  const dk = String(Math.floor(kayitSn / 60)).padStart(2, '0')
  const sn = String(kayitSn % 60).padStart(2, '0')
  const spiKonum = telemetri ? veri.konum(telemetri.spiX, telemetri.spiZ) : null
  const modEtiketi =
    kameraMod === 'eo'
      ? t('iha.kamera.eoEtiket')
      : termalPalet === 'ironbow'
        ? t('iha.kamera.irIronbow')
        : t('iha.kamera.irWhitehot')

  return (
    <div
      className={
        tamEkran
          ? 'pointer-events-auto absolute inset-y-0 left-0 right-[var(--sag-ortu,0px)] z-30 flex flex-col bg-black transition-[right] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
          : 'pointer-events-auto absolute bottom-16 right-[calc(var(--sag-ortu,0px)+1.25rem)] z-30 flex w-[460px] max-w-[calc(100%-2.5rem)] flex-col border border-white/20 bg-black shadow-[0_18px_48px_rgba(0,0,0,0.75)] transition-[right] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
      }
    >
      {/* Görüntü alanı + GCS HUD */}
      <div className={`relative overflow-hidden bg-black ${tamEkran ? 'min-h-0 flex-1' : 'aspect-video w-full'}`}>
        <canvas ref={tuvalRef} className="h-full w-full object-cover" />

        {/* HUD katmanı */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 font-mono text-[11px] leading-tight text-white/90 select-none [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
          {/* Üst şerit */}
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="size-2 animate-pulse rounded-full bg-ates" />
                <span className="font-semibold tracking-wider text-white">REC 0:{dk}:{sn}</span>
              </div>
              <div className="mt-0.5 text-[11px] font-semibold tracking-wide text-white">
                {telemetri?.ad ?? `İHA-${(takipId ?? 0) + 1}`}
              </div>
              <div className="text-[10px] tracking-wider text-white/70">{modEtiketi}</div>
            </div>

            {/* Üst orta pusula */}
            {telemetri && (
              <div className="flex flex-col items-center">
                <span className="border border-white/30 bg-black/55 px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums">
                  {String(telemetri.yonDerece).padStart(3, '0')}°
                </span>
              </div>
            )}

            <div className="text-right">
              <div className="text-[10.5px] font-medium text-white/90 tabular-nums">{gunAySaat(zaman)}</div>
              <div className="mt-0.5 text-[10px] tracking-wider text-white/65 uppercase">
                {telemetri ? t(`iha.durumlar.${telemetri.durum}`) : t('iha.durumlar.0')}
              </div>
            </div>
          </div>

          {/* Orta nişangâh ve sıcak nokta hedef kutusu */}
          <div className="relative flex flex-1 items-center justify-center">
            <svg width="44" height="44" viewBox="0 0 44 44" fill="none" className="opacity-80">
              <path d="M22 4v11M22 29v11M4 22h11M29 22h11" stroke="white" strokeWidth="1.2" />
              <circle cx="22" cy="22" r="2" fill="white" />
            </svg>
            {telemetri?.atesGorunuyor && (
              <div className="absolute top-[22%] left-[54%] border border-ates-acik/90 bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-ates-acik tabular-nums">
                {t('iha.kamera.atesEtiket', { sicaklik: telemetri.maksSicaklikC })}
              </div>
            )}
            {telemetri && (
              <div className="absolute right-0 text-right text-[10px] text-white/70 tabular-nums">
                <div>GMB</div>
                <div className="font-semibold text-white">{telemetri.gimbalEgim}°</div>
              </div>
            )}
          </div>

          {/* Alt şerit telemetri */}
          <div className="flex items-end justify-between gap-2 text-[10px] tabular-nums">
            <div>
              <div>İRT {telemetri?.irtifaM ?? 220} m</div>
              <div>HIZ {telemetri?.hizKmSa ?? 90} km/sa</div>
              <div>YÖN {String(telemetri?.yonDerece ?? 0).padStart(3, '0')}°</div>
            </div>

            {spiKonum && telemetri && (
              <div className="text-center">
                <div>
                  SPI {derece(spiKonum.enlem)}°K {derece(spiKonum.boylam)}°D
                </div>
                <div className="text-white/75">
                  MSF {telemetri.mesafeM} m · YÜK {telemetri.spiYukseklikM} m · {telemetri.maksSicaklikC} °C
                </div>
              </div>
            )}

            <div className="text-right">
              <div>BAT %{telemetri?.batarya ?? 100}</div>
              <div>ZOOM {kameraZoom.toFixed(1)}×</div>
              <div>FOV {Math.round(48 / Math.max(kameraZoom, 1))}°</div>
            </div>
          </div>
        </div>
      </div>

      {/* Alt kontrol çubuğu (EO | IR · Palet · Zoom · Tam ekran · Kapat) */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-t border-white/[0.12] bg-black px-2.5 text-[11.5px] text-white">
        <div className="flex items-center gap-2">
          <span className="font-baslik font-semibold text-white/90">
            {telemetri?.ad ?? `İHA-${(takipId ?? 0) + 1}`}
          </span>
          <div className="font-baslik flex border border-white/[0.16] p-0.5">
            <button
              type="button"
              onClick={() => kameraModAyarla('eo')}
              className={`px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                kameraMod === 'eo' ? 'bg-ates text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              EO
            </button>
            <button
              type="button"
              onClick={() => kameraModAyarla('ir')}
              className={`px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                kameraMod === 'ir' ? 'bg-[#7c3aed] text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              IR
            </button>
          </div>

          {kameraMod === 'ir' && (
            <button
              type="button"
              onClick={() => termalPaletAyarla(termalPalet === 'ironbow' ? 'whitehot' : 'ironbow')}
              className="border border-white/[0.16] px-2 py-0.5 text-[11px] text-white/80 transition-colors hover:border-white/40 hover:text-white"
            >
              {termalPalet === 'ironbow' ? 'Ironbow' : t('iha.kamera.beyazSicak')}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 tabular-nums">
          <button
            type="button"
            onClick={() => kameraZoomAyarla(kameraZoom - 0.5)}
            disabled={kameraZoom <= 1}
            className="grid size-6 place-items-center border border-white/[0.14] text-white/75 hover:border-white/40 hover:text-white disabled:opacity-30"
            aria-label={t('canli.uzaklas')}
          >
            −
          </button>
          <span className="w-8 text-center text-[11px] text-white/80">{kameraZoom.toFixed(1)}×</span>
          <button
            type="button"
            onClick={() => kameraZoomAyarla(kameraZoom + 0.5)}
            disabled={kameraZoom >= 4}
            className="grid size-6 place-items-center border border-white/[0.14] text-white/75 hover:border-white/40 hover:text-white disabled:opacity-30"
            aria-label={t('canli.yakinlas')}
          >
            +
          </button>

          <button
            type="button"
            onClick={tamEkranDegistir}
            className="ml-1 border border-white/[0.16] px-2 py-0.5 text-[11px] text-white/80 hover:border-white/40 hover:text-white"
          >
            {tamEkran ? t('iha.kamera.kucult') : t('iha.kamera.tamEkran')}
          </button>

          <button
            type="button"
            onClick={kameraKapat}
            aria-label={t('olayDuzeni.kapat')}
            className="grid size-6 place-items-center text-white/60 hover:bg-white/[0.08] hover:text-white"
          >
            <IkonKapat boyut={13} />
          </button>
        </div>
      </div>
    </div>
  )
}
