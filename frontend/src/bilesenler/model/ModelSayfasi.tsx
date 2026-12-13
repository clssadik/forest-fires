import { useEffect, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Trans, useTranslation } from "react-i18next";
import { useSayfa } from "../../durum/sayfa";
import { TekSatirAltBilgi } from "../giris/AltBilgi";
import { EditoryalUstBar } from "../giris/EditoryalUstBar";
import {
  CalismaAkisDiyagrami,
  DogrulamaDiyagrami,
  VeriAkisDiyagrami,
} from "./ModelDiyagramlari";

const GECIS = [0.22, 1, 0.36, 1] as const;

const ETKENLER = ["ruzgar", "egim", "yakit", "nem"] as const;
const CIKTILAR = ["olasilik", "varis", "guven"] as const;
const GUCLU = ["hizli", "veri", "olasilik", "anlasilir"] as const;
const SINIRLAR = ["mudahale", "cozunurluk", "ayar"] as const;

/** Makale sütununun genişliği; giriş, bölümler ve kapanış aynı sütunda akar. */
const SUTUN = "mx-auto w-full max-w-[720px] px-5 sm:px-8";

const BIRINCIL_DUGME =
  "font-baslik bg-white px-6 py-3 text-[13.5px] font-semibold tracking-[0.02em] text-black transition-colors hover:bg-white/85";
const IKINCIL_DUGME =
  "font-baslik border border-white/[0.16] bg-white/[0.03] px-6 py-3 text-[13.5px] font-medium tracking-[0.02em] text-white/80 transition-colors hover:border-white/35 hover:text-white";

/** Metindeki `<b>` vurguları. */
const VURGU = { b: <strong className="font-medium text-white" /> };

/** Bölümlerin sırası ve başlık anahtarları; sol gezgin ve bölüm kimlikleri buradan gelir. */
const BOLUMLER = [
  { sira: "01", anahtar: "kareler" },
  { sira: "02", anahtar: "amac" },
  { sira: "03", anahtar: "veriler" },
  { sira: "04", anahtar: "calisma" },
  { sira: "05", anahtar: "tekrar" },
  { sira: "06", anahtar: "ciktilar" },
  { sira: "07", anahtar: "dogrulama" },
  { sira: "08", anahtar: "artiEksi" },
] as const;

const bolumKimligi = (sira: string) => `model-${sira}`;

/** İki tonlu başlık: iki parça aynı satırda akar; bütün başlıklar aynı sabit genişlikte kırılır. */
function Baslik({ acik, soluk }: { acik: string; soluk?: string }) {
  return (
    <h2 className="font-baslik max-w-[520px] text-[26px] text-pretty leading-[1.15] font-semibold tracking-[-0.02em] text-white sm:text-[32px]">
      {acik}
      {soluk && <span className="text-white/35"> {soluk}</span>}
    </h2>
  );
}

function Paragraf({ children }: { children: ReactNode }) {
  return <p className="mt-5 text-[16px] leading-[1.75] text-pretty text-white/70">{children}</p>;
}

/** `i18nKey` metnini `<b>` vurgularıyla paragraf olarak yazar. */
function Metin({ anahtar }: { anahtar: string }) {
  return (
    <Paragraf>
      <Trans i18nKey={anahtar} components={VURGU} />
    </Paragraf>
  );
}

/** Numaralı, üstte ince çizgili makale bölümü; görünür olunca hafifçe belirir. */
function MakaleBolumu({ sira, children }: { sira: string; children: ReactNode }) {
  const azalt = useReducedMotion();
  return (
    <motion.section
      initial={azalt ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: azalt ? 0 : 0.45, ease: GECIS }}
      id={bolumKimligi(sira)}
      className="scroll-mt-16 border-t border-white/[0.08] py-16 sm:py-20"
    >
      <div className={SUTUN}>
        <p className="font-baslik mb-4 text-[13px] text-white/30">{sira}</p>
        {children}
      </div>
    </motion.section>
  );
}

/** Sol kenarda sabit bölüm numaraları: tıklanınca bölüme kayar, okunan bölüm vurgulanır. */
function BolumGezgini() {
  const { t } = useTranslation();
  const azalt = useReducedMotion();
  const [aktif, setAktif] = useState<string | null>(null);

  useEffect(() => {
    // Ekranın ortasındaki ince şeridi kesen bölüm "okunan" bölümdür.
    const gozlemci = new IntersectionObserver(
      (girdiler) => {
        for (const girdi of girdiler) {
          if (girdi.isIntersecting) setAktif(girdi.target.id);
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    for (const { sira } of BOLUMLER) {
      const oge = document.getElementById(bolumKimligi(sira));
      if (oge) gozlemci.observe(oge);
    }
    return () => gozlemci.disconnect();
  }, []);

  return (
    <nav
      aria-label={t("model.gezgin")}
      className="fixed top-1/2 left-6 z-20 hidden -translate-y-1/2 flex-col lg:flex 2xl:left-12"
    >
      {BOLUMLER.map(({ sira, anahtar }) => {
        const kimlik = bolumKimligi(sira);
        const secili = aktif === kimlik;
        const soluk = t(`model.${anahtar}.baslikSoluk`, { defaultValue: "" });
        const baslik = `${t(`model.${anahtar}.baslikAcik`)} ${soluk}`.trim();
        return (
          <button
            key={sira}
            type="button"
            title={baslik}
            aria-label={baslik}
            aria-current={secili ? "true" : undefined}
            onClick={() =>
              document
                .getElementById(kimlik)
                ?.scrollIntoView({ behavior: azalt ? "auto" : "smooth", block: "start" })
            }
            className="group font-baslik flex items-center gap-3 py-1.5 text-[13px]"
          >
            <span
              aria-hidden
              className={`h-px transition-all duration-300 ${
                secili ? "w-8 bg-white" : "w-4 bg-white/25 group-hover:w-6 group-hover:bg-white/60"
              }`}
            />
            <span
              className={`transition-colors ${
                secili ? "font-semibold text-white" : "text-white/35 group-hover:text-white/75"
              }`}
            >
              {sira}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/** Başlığı ve kalın adı olan, çizgilerle ayrılmış liste satırı. */
function AdliSatir({ ad, aciklama, genis }: { ad: string; aciklama: string; genis?: boolean }) {
  return (
    <li
      className={`border-b border-white/[0.08] py-4 ${
        genis ? "grid gap-1 sm:grid-cols-[130px_1fr] sm:gap-4" : ""
      }`}
    >
      <span className="font-baslik block text-[15px] font-semibold text-white">{ad}</span>
      <span className={`block text-[15px] leading-[1.6] text-white/65 ${genis ? "" : "mt-1"}`}>
        {aciklama}
      </span>
    </li>
  );
}

/** #model: Modeli herkesin anlayacağı dille yukarıdan aşağıya anlatan makale sayfası. */
export function ModelSayfasi() {
  const { t } = useTranslation();
  const sayfaSec = useSayfa((d) => d.sayfaSec);
  const azalt = useReducedMotion();

  return (
    <div className="flex flex-col bg-black text-white">
      <EditoryalUstBar />
      <BolumGezgini />

      <motion.header
        initial={azalt ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: azalt ? 0 : 0.5, ease: GECIS }}
        className={`${SUTUN} pt-20 pb-16 sm:pt-28 sm:pb-20`}
      >
        <h1 className="font-baslik max-w-[600px] text-[36px] text-pretty leading-[1.08] font-semibold tracking-[-0.02em] sm:text-[48px]">
          {t("model.hero.baslikAcik")}
          <span className="text-white/35"> {t("model.hero.baslikSoluk")}</span>
        </h1>
        <p className="mt-6 text-[17px] leading-[1.7] text-pretty text-white/60 sm:text-[18px]">
          {t("model.hero.aciklama")}
        </p>
      </motion.header>

      <MakaleBolumu sira="01">
        <Baslik acik={t("model.kareler.baslikAcik")} soluk={t("model.kareler.baslikSoluk")} />
        <Metin anahtar="model.kareler.p1" />
        <Metin anahtar="model.kareler.p2" />
      </MakaleBolumu>

      <MakaleBolumu sira="02">
        <Baslik acik={t("model.amac.baslikAcik")} />
        <Metin anahtar="model.amac.p1" />
        <Metin anahtar="model.amac.p2" />
      </MakaleBolumu>

      <MakaleBolumu sira="03">
        <Baslik acik={t("model.veriler.baslikAcik")} soluk={t("model.veriler.baslikSoluk")} />
        <Metin anahtar="model.veriler.p1" />
        <VeriAkisDiyagrami />
        <Metin anahtar="model.veriler.p2" />
      </MakaleBolumu>

      <MakaleBolumu sira="04">
        <Baslik acik={t("model.calisma.baslikAcik")} soluk={t("model.calisma.baslikSoluk")} />
        <Metin anahtar="model.calisma.p1" />
        <CalismaAkisDiyagrami />
        <ul className="border-t border-white/[0.08]">
          {ETKENLER.map((anahtar) => (
            <AdliSatir
              key={anahtar}
              genis
              ad={t(`model.calisma.etkenler.${anahtar}.ad`)}
              aciklama={t(`model.calisma.etkenler.${anahtar}.aciklama`)}
            />
          ))}
        </ul>
        <Metin anahtar="model.calisma.mudahale" />
      </MakaleBolumu>

      <MakaleBolumu sira="05">
        <Baslik acik={t("model.tekrar.baslikAcik")} soluk={t("model.tekrar.baslikSoluk")} />
        <Metin anahtar="model.tekrar.p1" />
        <p className="my-7 border-l-2 border-ates py-1 pl-5 text-[16px] leading-[1.7] text-white">
          {t("model.tekrar.ornek")}
        </p>
        <Metin anahtar="model.tekrar.p2" />
      </MakaleBolumu>

      <MakaleBolumu sira="06">
        <Baslik acik={t("model.ciktilar.baslikAcik")} soluk={t("model.ciktilar.baslikSoluk")} />
        <Metin anahtar="model.ciktilar.p1" />
        <div className="mt-7 grid gap-px border border-white/[0.08] bg-white/[0.08]">
          {CIKTILAR.map((anahtar) => (
            <div key={anahtar} className="bg-black p-5">
              <p className="font-baslik text-[15px] font-semibold text-white">
                {t(`model.ciktilar.maddeler.${anahtar}.ad`)}
              </p>
              <p className="mt-1 text-[15px] leading-[1.6] text-white/65">
                {t(`model.ciktilar.maddeler.${anahtar}.aciklama`)}
              </p>
            </div>
          ))}
        </div>
      </MakaleBolumu>

      <MakaleBolumu sira="07">
        <Baslik acik={t("model.dogrulama.baslikAcik")} soluk={t("model.dogrulama.baslikSoluk")} />
        <Metin anahtar="model.dogrulama.p1" />
        <DogrulamaDiyagrami />
        <Metin anahtar="model.dogrulama.p2" />
        <div className="mt-7 grid border border-white/[0.08] sm:grid-cols-2">
          {(["model", "daire"] as const).map((anahtar, i) => (
            <div
              key={anahtar}
              className={`p-5 ${i > 0 ? "border-t border-white/[0.08] sm:border-t-0 sm:border-l" : ""}`}
            >
              <p
                className={`font-baslik text-[34px] leading-[1.1] font-semibold ${
                  anahtar === "model" ? "text-ates" : "text-white"
                }`}
              >
                {t(`model.dogrulama.${anahtar}.deger`)}
              </p>
              <p className="mt-1.5 text-[14px] text-white/55">
                {t(`model.dogrulama.${anahtar}.etiket`)}
              </p>
            </div>
          ))}
        </div>
        <Metin anahtar="model.dogrulama.p3" />
      </MakaleBolumu>

      <MakaleBolumu sira="08">
        <Baslik acik={t("model.artiEksi.baslikAcik")} soluk={t("model.artiEksi.baslikSoluk")} />
        <div className="mt-8 grid gap-10 sm:grid-cols-2">
          {(
            [
              ["gucluBaslik", "guclu", GUCLU],
              ["sinirBaslik", "sinirlar", SINIRLAR],
            ] as const
          ).map(([baslik, grup, anahtarlar]) => (
            <div key={grup}>
              <h3 className="font-baslik border-b border-white/[0.08] pb-2.5 text-[15px] font-semibold text-white">
                {t(`model.artiEksi.${baslik}`)}
              </h3>
              <ul>
                {anahtarlar.map((anahtar) => (
                  <AdliSatir
                    key={anahtar}
                    ad={t(`model.artiEksi.${grup}.${anahtar}.ad`)}
                    aciklama={t(`model.artiEksi.${grup}.${anahtar}.aciklama`)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </MakaleBolumu>

      <section className="border-t border-white/[0.08] py-20 sm:py-24">
        <div className={SUTUN}>
          <Baslik acik={t("model.kapanis.baslikAcik")} soluk={t("model.kapanis.baslikSoluk")} />
          <Paragraf>{t("model.kapanis.aciklama")}</Paragraf>
          <div className="mt-8 flex flex-wrap gap-3">
            <button type="button" onClick={() => sayfaSec("olay")} className={BIRINCIL_DUGME}>
              {t("model.kapanis.birincil")}
            </button>
            <button type="button" onClick={() => sayfaSec("canli")} className={IKINCIL_DUGME}>
              {t("model.kapanis.ikincil")}
            </button>
          </div>
        </div>
      </section>

      <TekSatirAltBilgi />
    </div>
  );
}
