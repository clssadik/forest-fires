import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { sayi, yuzdeBicim } from '../../bicim'
import { aktifPencere, useIha } from '../../durum/iha'
import { useZaman } from '../../durum/zaman'
import type { IhaAlgoritma } from '../../olay/api'
import type { OlayVerisi } from '../../olay/veri'

const SAYILAR = [1, 2, 3, 4, 5, 6] as const
const ALGORITMALAR: readonly IhaAlgoritma[] = ['optimize', 'baseline']
const SAAT = 3_600_000

/**
 * Sağ çekmecedeki Sanal İHA sekmesi: İHA sayısı ve algoritma seçimi, Optimize vs. Baseline
 * ölçüt karşılaştırması ve aktif penceredeki filo telemetrisi + 3B takip düğmesi.
 */
export function IhaSekmesi({ veri }: { veri: OlayVerisi }) {
  const { t } = useTranslation()
  const ihaSayisi = useIha((d) => d.ihaSayisi)
  const algoritma = useIha((d) => d.algoritma)
  const takipId = useIha((d) => d.takipId)
  const yukleme = useIha((d) => d.yukleme)
  const hata = useIha((d) => d.hata)
  const paket = useIha((d) => d.veri)
  const ihaSayisiAyarla = useIha((d) => d.ihaSayisiAyarla)
  const algoritmaAyarla = useIha((d) => d.algoritmaAyarla)
  const takipDegistir = useIha((d) => d.takipDegistir)
  const kameraAc = useIha((d) => d.kameraAc)
  const yukle = useIha((d) => d.yukle)
  const zaman = useZaman((d) => d.t)

  const ad = veri.bilgi.ad
  useEffect(() => {
    void yukle(ad)
  }, [ad, ihaSayisi, algoritma, yukle])

  const gecenSaat = Math.max((zaman - veri.tutusmaMs) / SAAT, 0)
  const pencere = paket ? aktifPencere(paket, gecenSaat) : null
  const opt = paket?.karsilastirma.optimize
  const bas = paket?.karsilastirma.baseline
  const sureFark =
    opt && bas && bas.ort_tam_tarama_dk > 0
      ? ((opt.ort_tam_tarama_dk - bas.ort_tam_tarama_dk) / bas.ort_tam_tarama_dk) * 100
      : null

  return (
    <div className="flex flex-col">
      {/* Kontroller: İHA sayısı + Planlayıcı */}
      <section className="space-y-3 border-b border-white/[0.08] px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <span className="font-baslik text-[12px] font-medium text-white/55">{t('iha.filoSayisi')}</span>
          <div role="radiogroup" aria-label={t('iha.filoSayisi')} className="font-baslik flex border border-white/[0.14] p-0.5">
            {SAYILAR.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={ihaSayisi === n}
                onClick={() => ihaSayisiAyarla(n)}
                className={`h-[26px] w-[26px] text-[12px] font-semibold tabular-nums transition-colors ${
                  ihaSayisi === n ? 'bg-white text-black' : 'text-white/55 hover:text-white'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="font-baslik text-[12px] font-medium text-white/55">{t('iha.algoritma')}</span>
          <div role="radiogroup" aria-label={t('iha.algoritma')} className="font-baslik flex border border-white/[0.14] p-0.5">
            {ALGORITMALAR.map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={algoritma === a}
                onClick={() => algoritmaAyarla(a)}
                className={`h-[26px] px-2.5 text-[12px] font-semibold transition-colors ${
                  algoritma === a ? 'bg-white text-black' : 'text-white/55 hover:text-white'
                }`}
              >
                {t(`iha.algoritmalar.${a}`)}
              </button>
            ))}
          </div>
        </div>

        {paket && (
          <p className="text-[11px] text-white/45 tabular-nums">
            {t('iha.profilOzeti', {
              hiz: paket.profil.hiz_ms,
              batarya: paket.profil.batarya_dk,
              gorus: paket.profil.gorus_genisligi_m,
            })}
          </p>
        )}
      </section>

      {yukleme === 'yukleniyor' && !paket && (
        <div className="flex items-center gap-2.5 px-5 py-6 text-[12.5px] text-white/60">
          <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-white/15 border-t-white/80" />
          {t('iha.yukleniyor')}
        </div>
      )}

      {yukleme === 'hata' && (
        <div role="alert" className="px-5 py-4 text-[12.5px] text-ates-acik">
          {hata ?? t('iha.hata')}
        </div>
      )}

      {paket && opt && bas && (
        <>
          {/* Optimize vs. Baseline karşılaştırma kartı */}
          <section className="border-b border-white/[0.08] px-5 py-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-baslik text-[13px] font-semibold text-white">{t('iha.karsilastirmaBaslik')}</h3>
              {sureFark !== null && (
                <span
                  className={`border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                    sureFark <= 0
                      ? 'border-yesil/40 text-yesil'
                      : 'border-sari/40 text-sari'
                  }`}
                >
                  {`${sureFark > 0 ? '+' : ''}${sayi(sureFark, 1)}% ${t('iha.sureKazanci')}`}
                </span>
              )}
            </div>

            <div className="mt-3 grid grid-cols-[1fr_auto_auto] items-baseline gap-x-4 gap-y-2 text-[12px] tabular-nums">
              <span />
              <span className="font-baslik text-right text-[10.5px] tracking-[0.06em] text-white/45 uppercase">
                {t('iha.algoritmalar.baseline')}
              </span>
              <span className="font-baslik text-right text-[10.5px] tracking-[0.06em] text-white uppercase">
                {t('iha.algoritmalar.optimize')}
              </span>

              <span className="text-white/60">{t('iha.olcutler.kapsama')}</span>
              <span className="text-right text-white/65">{yuzdeBicim(bas.kapsama_orani)}</span>
              <span className="text-right font-medium text-white">{yuzdeBicim(opt.kapsama_orani)}</span>

              <span className="text-white/60">{t('iha.olcutler.ortTarama')}</span>
              <span className="text-right text-white/65">{sayi(bas.ort_tam_tarama_dk, 1)} dk</span>
              <span className="text-right font-medium text-white">{sayi(opt.ort_tam_tarama_dk, 1)} dk</span>

              <span className="text-white/60">{t('iha.olcutler.maksBosluk')}</span>
              <span className="text-right text-white/65">{sayi(bas.en_uzun_bosluk_dk, 1)} dk</span>
              <span className="text-right font-medium text-white">{sayi(opt.en_uzun_bosluk_dk, 1)} dk</span>

              <span className="text-white/60">{t('iha.olcutler.mesafe')}</span>
              <span className="text-right text-white/65">{sayi(bas.toplam_mesafe_km, 0)} km</span>
              <span className="text-right font-medium text-white">{sayi(opt.toplam_mesafe_km, 0)} km</span>

              <span className="text-white/60">{t('iha.olcutler.sarj')}</span>
              <span className="text-right text-white/65">{bas.sarj_sayisi}</span>
              <span className="text-right font-medium text-white">{opt.sarj_sayisi}</span>
            </div>
          </section>

          {/* Aktif cephe penceresi + filo telemetrisi */}
          {pencere && (
            <section className="px-5 py-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-baslik text-[13px] font-semibold text-white">{t('iha.filoBaslik')}</h3>
                <span className="text-[11px] text-white/50 tabular-nums">
                  {t('iha.hedefNokta', { sayi: pencere.hedef_sayisi })} ·{' '}
                  {t('iha.tespitSayisi', { sayi: pencere.sicak_noktalar.length })}
                </span>
              </div>

              <ul className="mt-3 space-y-2">
                {pencere.ihalar.map((iha) => {
                  const takipte = takipId === iha.id
                  const bat = Math.max(0, Math.min(100, Math.round(iha.batarya_son)))
                  return (
                    <li
                      key={iha.id}
                      className={`border px-3 py-2.5 transition-colors ${
                        takipte ? 'border-white/45 bg-white/[0.06]' : 'border-white/[0.10] bg-white/[0.02]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span aria-hidden className="size-2 shrink-0" style={{ background: iha.renk }} />
                          <span className="font-baslik text-[13px] font-semibold text-white">{iha.ad}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => takipDegistir(iha.id)}
                          className={`font-baslik border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                            takipte
                              ? 'border-white bg-white text-black'
                              : 'border-white/[0.18] text-white/75 hover:border-white/40 hover:text-white'
                          }`}
                        >
                          {t(takipte ? 'iha.takibiBirak' : 'iha.takipEt')}
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11.5px] text-white/60 tabular-nums">
                        <span>{sayi(iha.mesafe_km, 1)} km · {sayi(iha.sure_dk, 1)} dk</span>
                        <span>%{bat}</span>
                      </div>
                      <div className="mt-1.5 h-1 w-full bg-white/[0.10]">
                        <div
                          className="h-full transition-[width]"
                          style={{
                            width: `${bat}%`,
                            background: bat < 25 ? '#ec5a3a' : iha.renk,
                          }}
                        />
                      </div>

                      <div className="mt-2.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => kameraAc(iha.id, 'eo', true)}
                          className="font-baslik flex-1 bg-ates px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-ates-acik"
                        >
                          {t('iha.kamera.tamEkranButon')}
                        </button>
                        <button
                          type="button"
                          onClick={() => kameraAc(iha.id, 'ir', false)}
                          className="font-baslik border border-white/[0.18] px-2.5 py-1 text-[11px] font-semibold text-white/85 transition-colors hover:border-white/45 hover:text-white"
                        >
                          {t('iha.kamera.termalButon')}
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
