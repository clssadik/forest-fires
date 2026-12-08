import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSayfa } from '../../durum/sayfa'
import { IkonRadar } from '../ikonlar'
import { Bolum, BolumBasligi, GelistiriliyorRozeti, GorselCerceve, IkonOk } from '../tanitim/Ortak'
import { FizikDiyagrami, type FizikSekmesi } from './FizikDiyagramlari'

const FIZIK_SEKMELERI: readonly FizikSekmesi[] = ['yayilma', 'ruzgar', 'egim', 'yakit', 'nem', 'kivilcim']

function VeriFuzyonuDiyagrami() {
  const { t } = useTranslation()
  const katmanlar = [
    { anahtar: 'dem', renk: '#c9c4be', y: 18 },
    { anahtar: 'ortu', renk: '#7cc46e', y: 58 },
    { anahtar: 'hava', renk: '#5f9fdc', y: 98 },
    { anahtar: 'sentinel', renk: '#f2b84a', y: 138 },
  ] as const

  return (
    <div className="rounded-2xl bg-panel p-5 ring-1 ring-white/[0.07]">
      <svg viewBox="0 0 420 220" className="h-auto w-full" aria-hidden>
        {/* Sol: 4 açık veri katmanı */}
        {katmanlar.map((k) => (
          <g key={k.anahtar}>
            <rect
              x={8}
              y={k.y}
              width={208}
              height={30}
              rx={8}
              fill="#1c1a19"
              stroke="rgba(255,255,255,0.08)"
            />
            <circle cx={24} cy={k.y + 15} r={4} fill={k.renk} />
            <text x={36} y={k.y + 19} fill="#f0eeec" fontSize={11.5} fontWeight={500}>
              {t(`model.fuzyon.katmanlar.${k.anahtar}.ad`)}
            </text>
            <path
              d={`M 218 ${k.y + 15} C 254 ${k.y + 15}, 256 108, 286 108`}
              fill="none"
              stroke={k.renk}
              strokeOpacity={0.45}
              strokeWidth={1.5}
            />
          </g>
        ))}

        {/* Sağ: Ortak coğrafi ızgara */}
        <g transform="translate(290, 56)">
          <rect width={120} height={104} rx={12} fill="#161413" stroke="#ec5a3a" strokeOpacity={0.55} />
          {[26, 52, 78].map((pos) => (
            <line key={`v-${pos}`} x1={pos} y1={14} x2={pos} y2={76} stroke="rgba(255,255,255,0.08)" />
          ))}
          {[28, 48, 68].map((pos) => (
            <line key={`h-${pos}`} x1={14} y1={pos} x2={106} y2={pos} stroke="rgba(255,255,255,0.08)" />
          ))}
          <rect x={52} y={28} width={26} height={20} rx={2} fill="#ec5a3a" fillOpacity={0.65} />
          <rect x={26} y={48} width={26} height={20} rx={2} fill="#f28a5e" fillOpacity={0.35} />
          <rect x={78} y={48} width={28} height={20} rx={2} fill="#f28a5e" fillOpacity={0.28} />
          <text x={60} y={94} fill="#f28a5e" fontSize={10.5} fontWeight={600} textAnchor="middle">
            {t('model.fuzyon.diyagramBaslik')}
          </text>
        </g>
      </svg>

      <ul className="mt-4 grid grid-cols-1 gap-2 border-t border-white/[0.06] pt-4 sm:grid-cols-2">
        {katmanlar.map((k) => (
          <li key={k.anahtar} className="flex items-start gap-2.5 text-[12.5px]">
            <span
              aria-hidden
              className="mt-1.5 size-2 shrink-0 rounded-full"
              style={{ backgroundColor: k.renk }}
            />
            <div>
              <p className="font-medium text-metin">{t(`model.fuzyon.katmanlar.${k.anahtar}.ad`)}</p>
              <p className="text-soluk">{t(`model.fuzyon.katmanlar.${k.anahtar}.rol`)}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** #model: Yayılım modelini kavramsal ve görsel olarak anlatan ürün sayfası. */
export function ModelSayfasi() {
  const { t } = useTranslation()
  const sayfaSec = useSayfa((d) => d.sayfaSec)
  const [sekme, setSekme] = useState<FizikSekmesi>('yayilma')

  const ortamMaddeleri = t('model.kullanim.ortamMaddeleri', { returnObjects: true }) as string[]

  return (
    <div className="flex flex-col gap-16 py-12 sm:gap-24 sm:py-16">
      {/* 1. Açılış */}
      <Bolum>
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.14em] text-ates-acik uppercase">
              {t('model.acilis.etiket')}
            </p>
            <h1 className="mt-2.5 text-3xl leading-[1.15] font-semibold tracking-[-0.025em] text-metin sm:text-4xl">
              {t('model.acilis.baslik')}
            </h1>
            <p className="mt-4 text-[15.5px] leading-[1.65] font-medium text-ikincil">
              {t('model.acilis.tekCumle')}
            </p>
            <p className="mt-3 text-[14.5px] leading-[1.7] text-soluk">{t('model.acilis.paragraf')}</p>
          </div>

          <GorselCerceve
            src="/gorseller/varis-zamani.webp"
            alt={t('model.acilis.gorselEtiket')}
            etiket={t('model.acilis.gorselEtiket')}
          />
        </div>
      </Bolum>

      {/* 2. Model ne üretir */}
      <Bolum>
        <BolumBasligi
          etiket={t('model.ciktilar.etiket')}
          baslik={t('model.ciktilar.baslik')}
          aciklama={t('model.ciktilar.aciklama')}
        />

        <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-3">
          {(
            [
              { anahtar: 'varis', src: '/gorseller/varis-zamani.webp' },
              { anahtar: 'guven', src: '/gorseller/guven.webp' },
              { anahtar: 'hata', src: '/gorseller/hata.webp' },
            ] as const
          ).map((kart) => (
            <article
              key={kart.anahtar}
              className="flex flex-col overflow-hidden rounded-2xl bg-panel p-4 ring-1 ring-white/[0.07]"
            >
              <GorselCerceve
                src={kart.src}
                alt={t(`model.ciktilar.${kart.anahtar}.etiket`)}
                etiket={t(`model.ciktilar.${kart.anahtar}.etiket`)}
              />
              <h3 className="mt-4 text-[15.5px] font-semibold text-metin">
                {t(`model.ciktilar.${kart.anahtar}.baslik`)}
              </h3>
              <p className="mt-2 text-[13.5px] leading-[1.65] text-soluk">
                {t(`model.ciktilar.${kart.anahtar}.aciklama`)}
              </p>
            </article>
          ))}
        </div>
      </Bolum>

      {/* 3. Ne işe yarar / nerelerde etkili */}
      <Bolum>
        <BolumBasligi etiket={t('model.kullanim.etiket')} baslik={t('model.kullanim.baslik')} />

        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(['oncelik', 'yerlesim', 'tahliye'] as const).map((anahtar) => (
            <article key={anahtar} className="rounded-2xl bg-panel p-5 ring-1 ring-white/[0.07]">
              <h3 className="text-[15px] font-semibold text-metin">
                {t(`model.kullanim.alanlar.${anahtar}.baslik`)}
              </h3>
              <p className="mt-2 text-[13.5px] leading-[1.65] text-soluk">
                {t(`model.kullanim.alanlar.${anahtar}.aciklama`)}
              </p>
            </article>
          ))}

          <article className="flex flex-col justify-between rounded-2xl bg-panel p-5 ring-1 ring-white/[0.07]">
            <div>
              <h3 className="text-[15px] font-semibold text-metin">{t('model.kullanim.alanlar.gecmis.baslik')}</h3>
              <p className="mt-2 text-[13.5px] leading-[1.65] text-soluk">
                {t('model.kullanim.alanlar.gecmis.aciklama')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => sayfaSec('olay')}
              className="mt-4 inline-flex items-center gap-1.5 self-start text-[13px] font-medium text-ates-acik transition-colors hover:text-metin"
            >
              <span>{t('model.kullanim.alanlar.gecmis.baglanti')}</span>
              <IkonOk className="size-3.5" />
            </button>
          </article>

          <article className="flex flex-col justify-between rounded-2xl bg-panel p-5 ring-1 ring-white/[0.07]">
            <div>
              <h3 className="text-[15px] font-semibold text-metin">{t('model.kullanim.alanlar.canli.baslik')}</h3>
              <p className="mt-2 text-[13.5px] leading-[1.65] text-soluk">
                {t('model.kullanim.alanlar.canli.aciklama')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => sayfaSec('canli')}
              className="mt-4 inline-flex items-center gap-1.5 self-start text-[13px] font-medium text-ates-acik transition-colors hover:text-metin"
            >
              <span>{t('model.kullanim.alanlar.canli.baglanti')}</span>
              <IkonOk className="size-3.5" />
            </button>
          </article>

          <article className="flex flex-col justify-between rounded-2xl bg-panel p-5 ring-1 ring-white/[0.07]">
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-metin">{t('model.kullanim.alanlar.iha.baslik')}</h3>
                <GelistiriliyorRozeti metin={t('giris.parcalar.gelistiriliyor')} />
              </div>
              <p className="mt-2 text-[13.5px] leading-[1.65] text-soluk">
                {t('model.kullanim.alanlar.iha.aciklama')}
              </p>
            </div>
          </article>
        </div>

        {/* Etkili olduğu ortamlar */}
        <div className="mt-4 rounded-2xl bg-panel p-5 ring-1 ring-ates/20 sm:p-6">
          <h3 className="text-[15px] font-semibold text-metin">{t('model.kullanim.ortamBaslik')}</h3>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-soluk">{t('model.kullanim.ortamAciklama')}</p>
          <ul className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {ortamMaddeleri.map((madde) => (
              <li
                key={madde}
                className="flex items-start gap-2.5 rounded-xl bg-white/[0.03] px-3.5 py-3 text-[13px] leading-relaxed text-ikincil ring-1 ring-white/[0.05]"
              >
                <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ates" />
                <span>{madde}</span>
              </li>
            ))}
          </ul>
        </div>
      </Bolum>

      {/* 4. Veri füzyonu */}
      <Bolum>
        <BolumBasligi
          etiket={t('model.fuzyon.etiket')}
          baslik={t('model.fuzyon.baslik')}
          aciklama={t('model.fuzyon.aciklama')}
        />

        <div className="mt-7 grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <VeriFuzyonuDiyagrami />
          <GorselCerceve
            src="/gorseller/bitki-ortusu.webp"
            alt={t('model.fuzyon.gorselEtiket')}
            etiket={t('model.fuzyon.gorselEtiket')}
          />
        </div>
      </Bolum>

      {/* 5. Kavramsal olarak nasıl çalışır (6 sekme) */}
      <Bolum>
        <BolumBasligi
          etiket={t('model.fizik.etiket')}
          baslik={t('model.fizik.baslik')}
          aciklama={t('model.fizik.aciklama')}
        />

        <div className="mt-7 rounded-2xl bg-panel p-4 ring-1 ring-white/[0.07] sm:p-6">
          <div
            role="tablist"
            aria-label={t('model.fizik.baslik')}
            className="flex flex-wrap gap-1.5 border-b border-white/[0.07] pb-4"
          >
            {FIZIK_SEKMELERI.map((s) => {
              const aktif = s === sekme
              return (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={aktif}
                  onClick={() => setSekme(s)}
                  className={`rounded-xl px-3.5 py-2 text-[12.5px] font-medium transition-colors ${
                    aktif
                      ? 'bg-ates/18 text-ates-acik ring-1 ring-ates/35'
                      : 'bg-white/[0.03] text-soluk hover:bg-white/[0.07] hover:text-metin'
                  }`}
                >
                  {t(`model.fizik.sekmeler.${s}.ad`)}
                </button>
              )
            })}
          </div>

          <div
            role="tabpanel"
            className="mt-6 grid grid-cols-1 items-center gap-6 md:grid-cols-[1fr_340px]"
          >
            <div>
              <h3 className="text-lg font-semibold text-metin">
                {t(`model.fizik.sekmeler.${sekme}.baslik`)}
              </h3>
              <p className="mt-3 text-[14.5px] leading-[1.75] text-ikincil">
                {t(`model.fizik.sekmeler.${sekme}.aciklama`)}
              </p>
            </div>
            <div className="overflow-hidden rounded-xl ring-1 ring-white/[0.08]">
              <FizikDiyagrami sekme={sekme} />
            </div>
          </div>
        </div>
      </Bolum>

      {/* 6. Kapanış */}
      <Bolum>
        <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-panel p-6 ring-1 ring-white/[0.08] sm:flex-row sm:items-center sm:p-8">
          <div className="max-w-xl">
            <h2 className="text-2xl leading-[1.2] font-semibold tracking-[-0.02em] text-metin">
              {t('model.kapanis.baslik')}
            </h2>
            <p className="mt-2.5 text-[14.5px] leading-[1.65] text-soluk">{t('model.kapanis.aciklama')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => sayfaSec('olay')}
              className="inline-flex items-center gap-2 rounded-xl bg-ates px-4 py-2.5 text-[13px] font-semibold text-metin transition-colors hover:bg-ates-acik"
            >
              <span>{t('model.kapanis.sahne')}</span>
              <IkonOk className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => sayfaSec('canli')}
              className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] px-4 py-2.5 text-[13px] font-medium text-metin ring-1 ring-white/[0.10] transition-colors hover:bg-white/[0.11]"
            >
              <IkonRadar boyut={14} className="text-ates-acik" />
              <span>{t('model.kapanis.canli')}</span>
            </button>
          </div>
        </div>
      </Bolum>
    </div>
  )
}
