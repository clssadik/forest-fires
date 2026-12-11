import { motion, useReducedMotion } from "motion/react";
import { useTranslation } from "react-i18next";
import { useSayfa } from "../../durum/sayfa";
import { YANGINLAR_META } from "../../veri/yanginlarMeta";
import { TekSatirAltBilgi } from "../giris/AltBilgi";
import { Bolum } from "../tanitim/Ortak";
import {
  OlasilikBantDiyagrami,
  YayilimEtkenDiyagrami,
} from "./ModelDiyagramlari";

const GECIS = [0.22, 1, 0.36, 1] as const;

const OZET = ["kare", "senaryo", "yangin"] as const;
const ETKENLER = ["ruzgar", "egim", "ortu", "nem"] as const;
const BANTLAR = [
  { anahtar: "yuksek", ornek: "bg-ates" },
  { anahtar: "orta", ornek: "bg-ates/45" },
  { anahtar: "dusuk", ornek: "border border-white/40" },
] as const;
const SINIRLAR = ["mudahale", "vadi", "kivilcim"] as const;

const YANGIN_SIRASI = [...YANGINLAR_META].sort(
  (a, b) => b.sorensen - a.sorensen,
);
const ORTALAMA_SORENSEN =
  YANGINLAR_META.reduce((top, y) => top + y.sorensen, 0) /
  YANGINLAR_META.length;

const yuzde = (deger: number) =>
  `%${deger.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

const BIRINCIL_DUGME =
  "font-baslik bg-white px-6 py-3 text-[13.5px] font-semibold tracking-[0.02em] text-black transition-colors hover:bg-white/85";
const IKINCIL_DUGME =
  "font-baslik border border-white/[0.16] bg-white/[0.03] px-6 py-3 text-[13.5px] font-medium tracking-[0.02em] text-white/80 transition-colors hover:border-white/35 hover:text-white";

/** İki tonlu editoryal bölüm başlığı: üst satır beyaz, alt satır soluk. */
function IkiTonluBaslik({ acik, soluk }: { acik: string; soluk: string }) {
  return (
    <h2 className="font-baslik text-[26px] leading-[1.12] font-semibold tracking-[-0.02em] sm:text-[32px] lg:text-[36px]">
      <span className="block text-white">{acik}</span>
      <span className="block text-white/30">{soluk}</span>
    </h2>
  );
}

/** 10 gerçek yangında uydu ile örtüşme oranı; satır tıklanınca yangın 3B haritada açılır. */
function DogrulamaGrafigi() {
  const { t } = useTranslation();
  const gecmisSec = useSayfa((d) => d.gecmisSec);
  const ortalamaSol = `${ORTALAMA_SORENSEN}%`;

  return (
    <div>
      <p className="text-[14px] font-medium text-white">
        {t("model.dogrulama.grafikBaslik")}
      </p>
      <p className="mt-1 text-[13px] text-white/45">
        {t("model.dogrulama.grafikAlt")}
      </p>

      <div className="mt-7 grid grid-cols-[7rem_1fr_3rem] gap-x-4 sm:grid-cols-[8.5rem_1fr_3.25rem]">
        <span />
        <div className="relative h-7">
          <span
            className="absolute bottom-2 -translate-x-1/2 text-[11.5px] whitespace-nowrap text-white/55 tabular-nums"
            style={{ left: ortalamaSol }}
          >
            {t("model.dogrulama.ortalamaEtiket")}
          </span>
        </div>
        <span />

        {YANGIN_SIRASI.map((y) => (
          <button
            key={y.ad}
            type="button"
            onClick={() => gecmisSec(y.ad)}
            className="group col-span-3 grid grid-cols-subgrid items-center text-left"
            aria-label={`${y.baslik} ${yuzde(y.sorensen)}`}
          >
            <span className="truncate py-2.5 text-[13.5px] text-white/70 transition-colors group-hover:text-white">
              {y.baslik}
            </span>
            <span className="relative h-full">
              <span
                aria-hidden
                className="absolute inset-y-0 border-l border-dashed border-white/25"
                style={{ left: ortalamaSol }}
              />
              <span
                className="absolute top-1/2 left-0 h-2 -translate-y-1/2 bg-white/45 transition-colors group-hover:bg-ates"
                style={{ width: `${y.sorensen}%` }}
              />
            </span>
            <span className="text-right text-[13.5px] text-white/80 tabular-nums transition-colors group-hover:text-white">
              {yuzde(y.sorensen)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** #model: Yayılım modelini teknik bilgi gerektirmeden anlatan sade, editoryal sayfa. */
export function ModelSayfasi() {
  const { t } = useTranslation();
  const sayfaSec = useSayfa((d) => d.sayfaSec);
  const azalt = useReducedMotion();

  return (
    <div className="flex flex-col overflow-x-clip bg-black text-white">
      {/* Hero */}
      <section className="mx-auto w-full max-w-7xl px-5 pt-16 pb-14 sm:px-8 sm:pt-20 sm:pb-16">
        <motion.div
          initial={azalt ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: azalt ? 0 : 0.6, ease: GECIS }}
          className="max-w-3xl"
        >
          <h1 className="font-baslik text-[32px] leading-[1.08] font-semibold tracking-[-0.02em] sm:text-[42px] lg:text-[48px]">
            <span className="block text-white">
              {t("model.hero.baslikAcik")}
            </span>
            <span className="block text-white/30">
              {t("model.hero.baslikSoluk")}
            </span>
          </h1>
          <p className="mt-6 max-w-2xl text-[15px] leading-[1.75] text-white/60 sm:text-[16px]">
            {t("model.hero.aciklama")}
          </p>

          <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-white/[0.08] pt-8 sm:gap-8">
            {OZET.map((anahtar) => (
              <div key={anahtar} className="flex flex-col">
                <dt className="order-2 mt-2.5 text-[12.5px] leading-snug text-white/50 sm:text-[13.5px]">
                  {t(`model.hero.ozet.${anahtar}.etiket`)}
                </dt>
                <dd className="order-1 font-baslik text-[20px] leading-[1.1] font-semibold tracking-[-0.01em] text-white tabular-nums sm:text-[30px] lg:text-[34px]">
                  {t(`model.hero.ozet.${anahtar}.deger`)}
                </dd>
              </div>
            ))}
          </dl>
        </motion.div>
      </section>

      {/* 1. Yayılımı yönlendiren dört etken */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-16 sm:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:items-center lg:gap-16">
          <div>
            <IkiTonluBaslik
              acik={t("model.etkenler.baslikAcik")}
              soluk={t("model.etkenler.baslikSoluk")}
            />
            <p className="mt-5 max-w-lg text-[15px] leading-[1.75] text-white/70">
              {t("model.etkenler.aciklama")}
            </p>

            <div className="mt-7 divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {ETKENLER.map((anahtar) => (
                <div
                  key={anahtar}
                  className="grid grid-cols-[28px_1fr] gap-3 py-4"
                >
                  <span className="text-[12px] font-medium tracking-[0.14em] text-white/50 tabular-nums">
                    {t(`model.etkenler.maddeler.${anahtar}.sira`)}
                  </span>
                  <div>
                    <p className="text-[14px] font-medium text-white">
                      {t(`model.etkenler.maddeler.${anahtar}.baslik`)}
                    </p>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-white/68">
                      {t(`model.etkenler.maddeler.${anahtar}.aciklama`)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mx-auto w-full max-w-[560px]">
            <YayilimEtkenDiyagrami />
          </div>
        </div>
      </Bolum>

      {/* 2. Tek tahmin yerine 20 senaryo */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-16 sm:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16">
          <div className="order-2 mx-auto w-full max-w-[580px] lg:order-1">
            <OlasilikBantDiyagrami />
          </div>

          <div className="order-1 lg:order-2">
            <IkiTonluBaslik
              acik={t("model.olasilik.baslikAcik")}
              soluk={t("model.olasilik.baslikSoluk")}
            />
            <p className="mt-5 max-w-lg text-[15px] leading-[1.75] text-white/70">
              {t("model.olasilik.aciklama")}
            </p>

            <div className="mt-7 divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {BANTLAR.map(({ anahtar, ornek }) => (
                <div key={anahtar} className="py-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span aria-hidden className={`size-2 shrink-0 ${ornek}`} />
                    <p className="text-[14px] font-medium text-white">
                      {t(`model.olasilik.bantlar.${anahtar}.baslik`)}
                    </p>
                    <p className="text-[13px] text-white/45 tabular-nums">
                      {t(`model.olasilik.bantlar.${anahtar}.oran`)}
                    </p>
                  </div>
                  <p className="mt-1 pl-5 text-[13.5px] leading-relaxed text-white/68">
                    {t(`model.olasilik.bantlar.${anahtar}.aciklama`)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Bolum>

      {/* 3. Gerçek yangınlarla uydu doğrulaması */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-16 sm:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:items-center lg:gap-16">
          <div>
            <IkiTonluBaslik
              acik={t("model.dogrulama.baslikAcik")}
              soluk={t("model.dogrulama.baslikSoluk")}
            />
            <p className="mt-5 max-w-lg text-[15px] leading-[1.75] text-white/70">
              {t("model.dogrulama.aciklama")}
            </p>

            <div className="mt-8 border-t border-white/[0.08] pt-6">
              <p className="text-[14px] font-medium text-white">
                {t("model.dogrulama.sinirBaslik")}
              </p>
              <ul className="mt-3 space-y-3">
                {SINIRLAR.map((anahtar) => (
                  <li
                    key={anahtar}
                    className="grid grid-cols-[14px_1fr] gap-2 text-[13.5px] leading-relaxed text-white/65"
                  >
                    <span aria-hidden className="mt-[0.6em] size-1 bg-white/40" />
                    <span>{t(`model.dogrulama.sinirlar.${anahtar}`)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <DogrulamaGrafigi />
        </div>
      </Bolum>

      {/* Kapanış çağrısı */}
      <section className="border-t border-white/[0.08] bg-black py-14 sm:py-16">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-5 text-center sm:px-8">
          <h2 className="font-baslik text-[30px] leading-[1.1] font-semibold tracking-[-0.02em] sm:text-[38px] lg:text-[44px]">
            <span className="block text-white">
              {t("model.kapanis.baslikAcik")}
            </span>
            <span className="block text-white/30">
              {t("model.kapanis.baslikSoluk")}
            </span>
          </h2>
          <p className="mt-4 max-w-xl text-[15px] leading-[1.7] text-white/50 sm:text-[16px]">
            {t("model.kapanis.aciklama")}
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={() => sayfaSec("olay")}
              className={BIRINCIL_DUGME}
            >
              {t("model.kapanis.birincil")}
            </button>
            <button
              type="button"
              onClick={() => sayfaSec("canli")}
              className={IKINCIL_DUGME}
            >
              {t("model.kapanis.ikincil")}
            </button>
          </div>
        </div>
      </section>

      <TekSatirAltBilgi />
    </div>
  );
}
