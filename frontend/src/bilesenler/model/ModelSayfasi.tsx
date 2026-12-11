import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useTranslation } from "react-i18next";
import { useSayfa } from "../../durum/sayfa";
import { YANGINLAR_META } from "../../veri/yanginlarMeta";
import { TekSatirAltBilgi } from "../giris/AltBilgi";
import { Bolum } from "../tanitim/Ortak";
import {
  DogrulamaOrtusmeDiyagrami,
  FizikLejantSimgesi,
  type FizikLejantTuru,
  OrtusmeLejantSimgesi,
  ToplulukLejantSimgesi,
  type ToplulukLejantTuru,
  ToplulukOlasilikDiyagrami,
  VeriFuzyonDiyagrami,
  YayilimFizigiDiyagrami,
} from "./ModelDiyagramlari";

const GECIS = [0.22, 1, 0.36, 1] as const;

const HERO_METRIKLERI = ["hucre", "senaryo", "yangin", "sure"] as const;
const FUZYON_KATMANLARI = ["firms", "dem", "worldcover", "hava"] as const;
const FORMULLER = ["gecis", "ruzgar", "egim", "nem"] as const;
const YAKITLAR = [
  { anahtar: "orman", carpan: 1.4 },
  { anahtar: "maki", carpan: 1.0 },
  { anahtar: "ot", carpan: 0.9 },
  { anahtar: "tarim", carpan: 0.42 },
  { anahtar: "yanmaz", carpan: 0 },
] as const;
const FIZIK_LEJANTI: readonly FizikLejantTuru[] = [
  "merkez",
  "ruzgar",
  "yokus",
  "engel",
  "sicrama",
];
const TOPLULUK_LEJANTI: readonly ToplulukLejantTuru[] = [
  "cekirdek",
  "orta",
  "dis",
  "iha",
];
const BANTLAR = ["cekirdek", "orta", "dis"] as const;
const OZET_METRIKLERI = [
  "ortalama",
  "ortanca",
  "enYuksek",
  "ilkOnIki",
] as const;
const SINIRLAR = ["mudahale", "meteoroloji", "bolge", "tepe"] as const;

const ANA_YANGIN = "manavgat_2021";
const YANGIN_SIRASI = [...YANGINLAR_META].sort(
  (a, b) => b.sorensen - a.sorensen,
);
const ORTALAMA_SORENSEN =
  YANGINLAR_META.reduce((top, y) => top + y.sorensen, 0) /
  YANGINLAR_META.length;

const yuzde = (deger: number) =>
  `%${deger.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

const BIRINCIL_DUGME =
  "font-baslik bg-white px-6 py-3 text-[13px] font-semibold tracking-[0.02em] text-black transition-colors hover:bg-white/85";
const IKINCIL_DUGME =
  "font-baslik border border-white/[0.16] bg-white/[0.03] px-6 py-3 text-[13px] font-medium tracking-[0.02em] text-white/80 transition-colors hover:border-white/35 hover:text-white";

/**
 * `gap-px` ızgaralarında satır başındaki hücre sola yaslanır, diğerleri iç boşluk alır.
 * `dar` mobil sütun sayısı, `genis` büyük ekran (md/lg) sütun sayısı.
 */
function satirBasi(i: number, dar: number, genis: number) {
  const darSinif = i % dar === 0 ? "pl-0" : "pl-5 sm:pl-7";
  const genisSinif =
    genis === 5
      ? i % genis === 0
        ? "md:pl-0"
        : "md:pl-5"
      : i % genis === 0
        ? "lg:pl-0"
        : "lg:pl-7";
  return `${darSinif} ${genisSinif}`;
}

/** Küçük, büyük harfli bölüm indeksi. */
function Indeks({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] font-medium tracking-[0.22em] text-white/40 uppercase">
      {children}
    </p>
  );
}

/** İki tonlu editoryal başlık: üst satır beyaz, alt satır soluk. */
function IkiTonluBaslik({
  acik,
  soluk,
  seviye = 2,
}: {
  acik: string;
  soluk: string;
  seviye?: 1 | 2;
}) {
  const Etiket = seviye === 1 ? "h1" : "h2";
  const boyut =
    seviye === 1
      ? "text-[34px] leading-[1.06] sm:text-[44px] lg:text-[56px]"
      : "text-[26px] leading-[1.12] sm:text-[32px] lg:text-[36px]";
  return (
    <Etiket className={`font-baslik font-semibold tracking-[-0.02em] ${boyut}`}>
      <span className="block text-white">{acik}</span>
      <span className="block text-white/30">{soluk}</span>
    </Etiket>
  );
}

/** Bölüm başı: solda indeks ve başlık, sağda açıklama paragrafı. */
function BolumBasi({ anahtar }: { anahtar: string }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-end lg:gap-14">
      <div>
        <Indeks>{t(`model.${anahtar}.indeks`)}</Indeks>
        <div className="mt-5">
          <IkiTonluBaslik
            acik={t(`model.${anahtar}.baslikAcik`)}
            soluk={t(`model.${anahtar}.baslikSoluk`)}
          />
        </div>
      </div>
      <p className="max-w-xl text-[15px] leading-[1.75] text-white/60">
        {t(`model.${anahtar}.aciklama`)}
      </p>
    </div>
  );
}

/** Diyagramları taşıyan ince çizgili, keskin köşeli çerçeve. */
function Cerceve({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`border border-white/[0.08] bg-black p-5 sm:p-7 ${className}`}
    >
      {children}
    </div>
  );
}

/** 10 gerçek yangında bitiş Sørensen değerlerinin yatay çubuk grafiği; satır tıklanınca 3B sahne açılır. */
function DogrulamaGrafigi() {
  const { t } = useTranslation();
  const gecmisSec = useSayfa((d) => d.gecmisSec);
  const ortalamaSol = `${ORTALAMA_SORENSEN}%`;

  return (
    <div className="flex h-full flex-col">
      <p className="text-[11px] font-medium tracking-[0.18em] text-white/50 uppercase">
        {t("model.dogrulama.diyagram.grafikBaslik")}
      </p>

      <div className="mt-6 grid grid-cols-[7.5rem_1fr_3.25rem] gap-x-4 sm:grid-cols-[8.5rem_1fr_3.5rem]">
        {/* Ortalama çizgisinin etiketi */}
        <span />
        <div className="relative h-6">
          <span
            className="absolute bottom-1.5 -translate-x-1/2 text-[11px] font-medium whitespace-nowrap text-white/70 tabular-nums"
            style={{ left: ortalamaSol }}
          >
            {t("model.dogrulama.diyagram.ortalamaCizgi")}
          </span>
          <span
            aria-hidden
            className="absolute bottom-0 h-1.5 border-l border-white/50"
            style={{ left: ortalamaSol }}
          />
        </div>
        <span />

        {YANGIN_SIRASI.map((y) => {
          const ana = y.ad === ANA_YANGIN;
          return (
            <button
              key={y.ad}
              type="button"
              onClick={() => gecmisSec(y.ad)}
              className="group col-span-3 grid grid-cols-subgrid items-center text-left"
              aria-label={`${y.baslik} ${yuzde(y.sorensen)}`}
            >
              <span className="flex min-w-0 items-baseline gap-2 py-2.5">
                <span className="truncate text-[13px] font-medium text-white/80 transition-colors group-hover:text-white">
                  {y.baslik}
                </span>
              </span>
              <span className="relative h-full">
                <span
                  aria-hidden
                  className="absolute inset-y-0 border-l border-dashed border-white/35"
                  style={{ left: ortalamaSol }}
                />
                <span
                  className={`absolute top-1/2 left-0 h-2.5 -translate-y-1/2 transition-colors ${
                    ana ? "bg-ates" : "bg-white/55 group-hover:bg-white"
                  }`}
                  style={{ width: `${y.sorensen}%` }}
                />
                {ana && (
                  <span
                    className="absolute top-1/2 hidden -translate-y-1/2 pl-2 text-[10px] sm:block font-medium tracking-[0.14em] whitespace-nowrap text-ates uppercase"
                    style={{ left: `${y.sorensen}%` }}
                  >
                    {t("model.dogrulama.diyagram.anaNot")}
                  </span>
                )}
              </span>
              <span
                className={`text-right text-[13px] font-medium tabular-nums ${ana ? "text-ates" : "text-white"}`}
              >
                {yuzde(y.sorensen)}
              </span>
            </button>
          );
        })}

        {/* Ölçek */}
        <span />
        <div className="relative mt-1 h-6 border-t border-white/[0.16]">
          {[0, 25, 50, 75, 100].map((d) => (
            <span
              key={d}
              className="absolute top-0 flex -translate-x-1/2 flex-col items-center"
              style={{ left: `${d}%` }}
            >
              <span aria-hidden className="h-1.5 border-l border-white/30" />
              <span className="mt-1 text-[10.5px] text-white/40 tabular-nums">
                %{d}
              </span>
            </span>
          ))}
        </div>
        <span />
      </div>
    </div>
  );
}

/** #model: Fiziksel yayılım modelini anlatan saf siyah, editoryal bilim sayfası. */
export function ModelSayfasi() {
  const { t } = useTranslation();
  const sayfaSec = useSayfa((d) => d.sayfaSec);
  const azalt = useReducedMotion();

  return (
    <div className="flex flex-col overflow-x-clip bg-black text-white">
      {/* 00. Hero ve teknik özellik şeridi */}
      <section className="mx-auto w-full max-w-7xl px-5 pt-14 pb-12 sm:px-8 sm:pt-20 sm:pb-16">
        <motion.div
          initial={azalt ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: azalt ? 0 : 0.6, ease: GECIS }}
          className="grid grid-cols-1 gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-end lg:gap-16"
        >
          <div>
            <Indeks>{t("model.hero.indeks")}</Indeks>
            <div className="mt-6">
              <IkiTonluBaslik
                acik={t("model.hero.baslikAcik")}
                soluk={t("model.hero.baslikSoluk")}
                seviye={1}
              />
            </div>
          </div>
          <p className="max-w-xl text-[15px] leading-[1.75] text-white/60 sm:text-[15.5px]">
            {t("model.hero.aciklama")}
          </p>
        </motion.div>

        <motion.dl
          initial={azalt ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: azalt ? 0 : 0.6,
            delay: azalt ? 0 : 0.12,
            ease: GECIS,
          }}
          className="mt-14 grid grid-cols-2 gap-px border-y border-white/[0.08] bg-white/[0.08] lg:grid-cols-4"
        >
          {HERO_METRIKLERI.map((anahtar, i) => (
            <div
              key={anahtar}
              className={`flex flex-col bg-black py-7 pr-4 sm:py-8 ${satirBasi(i, 2, 4)}`}
            >
              <dt className="order-2 mt-3 text-[13.5px] font-medium text-white">
                {t(`model.hero.metrikler.${anahtar}.etiket`)}
              </dt>
              <dd className="order-1 font-baslik text-[30px] leading-none font-semibold tracking-[-0.01em] text-white tabular-nums sm:text-[38px]">
                {t(`model.hero.metrikler.${anahtar}.deger`)}
              </dd>
              <dd className="order-3 mt-1.5 text-[12.5px] leading-[1.6] text-white/50">
                {t(`model.hero.metrikler.${anahtar}.alt`)}
              </dd>
            </div>
          ))}
        </motion.dl>
      </section>

      {/* 01. Veri füzyonu */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-14 sm:py-20">
        <BolumBasi anahtar="fuzyon" />

        <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-[1.25fr_0.75fr] lg:gap-12">
          <Cerceve className="flex flex-col justify-center">
            <VeriFuzyonDiyagrami />
          </Cerceve>

          <ol className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {FUZYON_KATMANLARI.map((anahtar, i) => (
              <li
                key={anahtar}
                className="grid grid-cols-[28px_1fr] gap-3 py-4"
              >
                <span
                  className={`text-[12px] font-medium tracking-[0.14em] tabular-nums ${i === 0 ? "text-ates" : "text-white/45"}`}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <p className="text-[14px] font-medium text-white">
                      {t(`model.fuzyon.katmanlar.${anahtar}.ad`)}
                    </p>
                    <p className="text-[11.5px] text-white/45 tabular-nums">
                      {t(`model.fuzyon.katmanlar.${anahtar}.cozunurluk`)}
                    </p>
                  </div>
                  <p className="mt-1.5 text-[13.5px] leading-[1.7] text-white/60">
                    {t(`model.fuzyon.katmanlar.${anahtar}.rol`)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Bolum>

      {/* 02. Yayılım fiziği */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-14 sm:py-20">
        <BolumBasi anahtar="fizik" />

        <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
          <Cerceve className="flex flex-col justify-center">
            <YayilimFizigiDiyagrami />
            <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2.5 border-t border-white/[0.08] pt-5">
              {FIZIK_LEJANTI.map((tur) => (
                <li
                  key={tur}
                  className="flex items-center gap-2 text-[12px] text-white/65"
                >
                  <FizikLejantSimgesi tur={tur} />
                  <span>{t(`model.fizik.diyagram.${tur}`)}</span>
                </li>
              ))}
            </ul>
          </Cerceve>

          <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {FORMULLER.map((anahtar) => (
              <div key={anahtar} className="py-5">
                <p className="text-[10.5px] font-medium tracking-[0.2em] text-white/45 uppercase">
                  {t(`model.fizik.formuller.${anahtar}.etiket`)}
                </p>
                <p className="mt-2.5 border-l-2 border-ates/80 pl-3 text-[14.5px] leading-[1.6] font-medium tracking-[0.01em] break-words whitespace-pre-wrap text-white tabular-nums">
                  {t(`model.fizik.formuller.${anahtar}.ifade`)}
                </p>
                <p className="mt-2.5 text-[13.5px] leading-[1.7] text-white/60">
                  {t(`model.fizik.formuller.${anahtar}.aciklama`)}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Yakıt sınıfları şeridi */}
        <div className="mt-12">
          <p className="text-[11px] font-medium tracking-[0.22em] text-white/40 uppercase">
            {t("model.fizik.yakitBaslik")}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-px border-y border-white/[0.08] bg-white/[0.08] md:grid-cols-5">
            {YAKITLAR.map(({ anahtar, carpan }, i) => (
              <div
                key={anahtar}
                className={`flex flex-col gap-4 bg-black py-5 pr-4 ${satirBasi(i, 2, 5)} ${i === 4 ? "col-span-2 md:col-span-1" : ""}`}
              >
                <p className="font-baslik text-[26px] leading-none font-semibold text-white tabular-nums">
                  <span className={anahtar === "orman" ? "text-ates" : ""}>
                    {t(`model.fizik.yakitlar.${anahtar}.deger`)}
                  </span>
                </p>
                <div className="h-1 w-full bg-white/[0.06]">
                  <div
                    className={`h-full ${anahtar === "orman" ? "bg-ates" : "bg-white/55"}`}
                    style={{ width: `${(carpan / 1.4) * 100}%` }}
                  />
                </div>
                <p className="text-[13px] font-medium text-white/75">
                  {t(`model.fizik.yakitlar.${anahtar}.ad`)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </Bolum>

      {/* 03. Olasılıksal topluluk */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-14 sm:py-20">
        <BolumBasi anahtar="topluluk" />

        <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-[1.3fr_0.7fr] lg:gap-12">
          <Cerceve className="flex flex-col justify-center">
            <ToplulukOlasilikDiyagrami />
            <ul className="mt-6 flex flex-wrap gap-x-7 gap-y-2.5 border-t border-white/[0.08] pt-5">
              {TOPLULUK_LEJANTI.map((tur) => (
                <li
                  key={tur}
                  className="flex items-center gap-2 text-[12px] text-white/65 tabular-nums"
                >
                  <ToplulukLejantSimgesi tur={tur} />
                  <span>{t(`model.topluluk.diyagram.${tur}`)}</span>
                </li>
              ))}
            </ul>
          </Cerceve>

          <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {BANTLAR.map((anahtar, i) => (
              <article key={anahtar} className="py-6">
                <div className="flex items-center gap-3">
                  <ToplulukLejantSimgesi tur={anahtar} />
                  <p
                    className={`font-baslik text-[22px] leading-none font-semibold tabular-nums ${i === 0 ? "text-ates" : "text-white"}`}
                  >
                    {t(`model.topluluk.bantlar.${anahtar}.oran`)}
                  </p>
                </div>
                <h3 className="mt-4 text-[14.5px] font-medium text-white">
                  {t(`model.topluluk.bantlar.${anahtar}.baslik`)}
                </h3>
                <p className="mt-2 text-[13.5px] leading-[1.7] text-white/60">
                  {t(`model.topluluk.bantlar.${anahtar}.aciklama`)}
                </p>
              </article>
            ))}
          </div>
        </div>
      </Bolum>

      {/* 04. Uydu doğrulaması */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-14 sm:py-20">
        <BolumBasi anahtar="dogrulama" />

        <dl className="mt-12 grid grid-cols-2 gap-px border-y border-white/[0.08] bg-white/[0.08] lg:grid-cols-4">
          {OZET_METRIKLERI.map((anahtar, i) => (
            <div
              key={anahtar}
              className={`flex flex-col bg-black py-6 pr-4 ${satirBasi(i, 2, 4)}`}
            >
              <dd
                className={`font-baslik text-[30px] leading-none font-semibold tabular-nums sm:text-[36px] ${
                  i === 0 ? "text-ates" : "text-white"
                }`}
              >
                {t(`model.dogrulama.ozet.${anahtar}.deger`)}
              </dd>
              <dt className="mt-3 text-[13px] text-white/60">
                {t(`model.dogrulama.ozet.${anahtar}.etiket`)}
              </dt>
            </div>
          ))}
        </dl>

        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12">
          <Cerceve className="flex flex-col justify-center">
            <DogrulamaOrtusmeDiyagrami />
            <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2.5 border-t border-white/[0.08] pt-5">
              {(["gercek", "model"] as const).map((tur) => (
                <li
                  key={tur}
                  className="flex items-center gap-2 text-[12px] text-white/65"
                >
                  <OrtusmeLejantSimgesi tur={tur} />
                  <span>{t(`model.dogrulama.diyagram.${tur}Cizgi`)}</span>
                </li>
              ))}
            </ul>
          </Cerceve>
          <Cerceve>
            <DogrulamaGrafigi />
          </Cerceve>
        </div>
      </Bolum>

      {/* 05. Bilinen sınırlar */}
      <Bolum className="max-w-7xl border-t border-white/[0.08] py-14 sm:py-20">
        <BolumBasi anahtar="sinirlar" />

        <div className="mt-12 grid grid-cols-1 border-t border-white/[0.08] md:grid-cols-2">
          {SINIRLAR.map((anahtar, i) => (
            <article
              key={anahtar}
              className={`grid grid-cols-[36px_1fr] gap-3 border-b border-white/[0.08] py-7 ${
                i % 2 === 1 ? "md:border-l md:pl-8" : "md:pr-8"
              }`}
            >
              <span className="pt-0.5 text-[12px] font-medium tracking-[0.14em] text-white/40 tabular-nums">
                {t(`model.sinirlar.maddeler.${anahtar}.sira`)}
              </span>
              <div>
                <h3 className="font-baslik text-[17px] leading-[1.35] font-semibold text-white">
                  {t(`model.sinirlar.maddeler.${anahtar}.baslik`)}
                </h3>
                <p className="mt-2.5 text-[14px] leading-[1.75] text-white/60">
                  {t(`model.sinirlar.maddeler.${anahtar}.aciklama`)}
                </p>
              </div>
            </article>
          ))}
        </div>
      </Bolum>

      {/* Kapanış çağrısı */}
      <section className="border-t border-white/[0.08] bg-black py-16 sm:py-20">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-5 text-center sm:px-8">
          <h2 className="font-baslik text-[30px] leading-[1.1] font-semibold tracking-[-0.02em] sm:text-[38px] lg:text-[44px]">
            <span className="block text-white">
              {t("model.kapanis.baslikAcik")}
            </span>
            <span className="block text-white/30">
              {t("model.kapanis.baslikSoluk")}
            </span>
          </h2>
          <p className="mt-5 max-w-xl text-[15px] leading-[1.75] text-white/60">
            {t("model.kapanis.aciklama")}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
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
