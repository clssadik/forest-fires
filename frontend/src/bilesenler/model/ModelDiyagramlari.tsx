import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/**
 * Model sayfasının kutu-ok diyagramları. Hepsi aynı dili konuşur: ince beyaz çerçeveli kutular,
 * gri oklar; turuncu yalnızca modelin kendisinde ve yanan karede.
 */

const KUTU = "rgba(255,255,255,0.55)";
const OK = "var(--color-silik)";
const ATES = "var(--color-ates)";
const METIN = "var(--color-metin)";
const KUCUK = "rgba(255,255,255,0.5)";

/** SVG `url(#…)` içinde güvenle kullanılabilen benzersiz kimlik. */
function useSvgKimlik() {
  return `ok-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
}

function OkUcu({ id, renk = OK }: { id: string; renk?: string }) {
  return (
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="9"
      refY="5"
      markerWidth="7"
      markerHeight="7"
      orient="auto-start-reverse"
    >
      <path d="M0,0 L10,5 L0,10 z" fill={renk} />
    </marker>
  );
}

/** Diyagram çerçevesi; dar ekranda diyagram küçülüp okunmaz hale gelmesin diye yatay kayar. */
function DiyagramKabi({
  etiket,
  viewBox,
  children,
}: {
  etiket: string;
  viewBox: string;
  children: ReactNode;
}) {
  return (
    <figure className="my-9 overflow-x-auto border border-white/[0.08] px-5 py-7">
      <svg
        viewBox={viewBox}
        role="img"
        aria-label={etiket}
        className="block h-auto w-full min-w-[540px] font-sans"
      >
        {children}
      </svg>
    </figure>
  );
}

/** Kutu içinde ad (beyaz) ve alt satır (soluk). */
function KutuYazisi({
  x,
  y,
  ad,
  alt,
  adRengi = METIN,
}: {
  x: number;
  y: number;
  ad: string;
  alt?: string;
  adRengi?: string;
}) {
  return (
    <>
      <text x={x} y={y} fontSize={13.5} fontWeight={500} fill={adRengi}>
        {ad}
      </text>
      {alt && (
        <text x={x} y={y + 19} fontSize={11} fill={KUCUK}>
          {alt}
        </text>
      )}
    </>
  );
}

/** 3×3 kare: ortadaki kare yanıyor, rüzgâr yönündeki komşulara geçiş daha güçlü. */
export function KareIzgaraDiyagrami() {
  const { t } = useTranslation();
  const gri = useSvgKimlik();
  const beyaz = `${gri}b`;
  const d = "model.kareler.diyagram";
  const kareler = [0, 1, 2].flatMap((satir) => [0, 1, 2].map((sutun) => ({ satir, sutun })));

  return (
    <DiyagramKabi etiket={t(`${d}.etiket`)} viewBox="0 0 640 300">
      <defs>
        <OkUcu id={gri} />
        <OkUcu id={beyaz} renk={METIN} />
      </defs>
      <g transform="translate(170,30)">
        {kareler.map(({ satir, sutun }) => {
          const merkez = satir === 1 && sutun === 1;
          return (
            <rect
              key={`${satir}-${sutun}`}
              x={sutun * 80}
              y={satir * 80}
              width={80}
              height={80}
              fill={merkez ? ATES : "none"}
              stroke={merkez ? ATES : KUTU}
            />
          );
        })}
      </g>
      <g stroke={OK} strokeWidth={1.5} markerEnd={`url(#${gri})`}>
        <line x1={290} y1={118} x2={290} y2={78} />
        <line x1={290} y1={182} x2={290} y2={222} />
        <line x1={258} y1={150} x2={218} y2={150} />
        <line x1={267} y1={127} x2={238} y2={98} />
        <line x1={267} y1={173} x2={238} y2={202} />
      </g>
      <g stroke={METIN} strokeWidth={3} markerEnd={`url(#${beyaz})`}>
        <line x1={322} y1={150} x2={370} y2={150} />
        <line x1={313} y1={127} x2={346} y2={94} />
        <line x1={313} y1={173} x2={346} y2={206} />
      </g>
      <text x={290} y={155} textAnchor="middle" fontSize={12} fontWeight={600} fill="#000">
        {t(`${d}.yaniyor`)}
      </text>

      <g transform="translate(470,140)">
        <line x1={0} y1={10} x2={110} y2={10} stroke={METIN} strokeWidth={1.5} markerEnd={`url(#${beyaz})`} />
        <text x={0} y={0} fontSize={13} fontWeight={500} fill={METIN}>
          {t(`${d}.ruzgar`)}
        </text>
        <text x={0} y={32} fontSize={11} fill={KUCUK}>
          {t(`${d}.ruzgarAlt1`)}
        </text>
        <text x={0} y={47} fontSize={11} fill={KUCUK}>
          {t(`${d}.ruzgarAlt2`)}
        </text>
      </g>

      <text x={150} y={70} textAnchor="end" fontSize={11} fill={KUCUK}>
        {t(`${d}.komsu`)}
      </text>
      <line x1={154} y1={66} x2={168} y2={66} stroke="rgba(255,255,255,0.3)" />
      <text x={290} y={292} textAnchor="middle" fontSize={11} fill={KUCUK}>
        {t(`${d}.olcek`)}
      </text>
    </DiyagramKabi>
  );
}

const KAYNAKLAR = ["firms", "hava", "dem", "ortu", "yanik"] as const;
const CIKTILAR = ["olasilik", "varis", "guven"] as const;

/** Beş veri kaynağı modelde birleşir, model üç sonuç üretir. */
export function VeriAkisDiyagrami() {
  const { t } = useTranslation();
  const ok = useSvgKimlik();
  const d = "model.veriler.diyagram";

  // Kaynak kutularının sağ kenar ortası ve modele giriş noktaları
  const girisler = [166, 176, 186, 196, 206];
  const cikislar = [
    "M390 170 C 420 170, 420 98, 448 98",
    "M390 186 L 448 190",
    "M390 202 C 420 202, 420 282, 448 282",
  ];

  return (
    <DiyagramKabi etiket={t(`${d}.etiket`)} viewBox="0 0 640 364">
      <defs>
        <OkUcu id={ok} />
      </defs>

      {KAYNAKLAR.map((anahtar, i) => {
        const y = 10 + i * 72;
        return (
          <g key={anahtar}>
            <rect x={0} y={y} width={210} height={56} fill="none" stroke={KUTU} />
            <KutuYazisi
              x={14}
              y={y + 24}
              ad={t(`${d}.kaynaklar.${anahtar}.ad`)}
              alt={t(`${d}.kaynaklar.${anahtar}.alt`)}
            />
          </g>
        );
      })}

      <rect x={270} y={138} width={120} height={96} fill="none" stroke={ATES} strokeWidth={1.5} />
      <text
        x={330}
        y={182}
        textAnchor="middle"
        fontSize={17}
        fontWeight={600}
        fill={ATES}
        className="font-baslik"
      >
        {t(`${d}.model`)}
      </text>
      <text x={330} y={202} textAnchor="middle" fontSize={11} fill={KUCUK}>
        {t(`${d}.modelAlt`)}
      </text>

      {CIKTILAR.map((anahtar, i) => {
        const y = 70 + i * 92;
        return (
          <g key={anahtar}>
            <rect x={450} y={y} width={190} height={56} fill="none" stroke={KUTU} />
            <KutuYazisi
              x={464}
              y={y + 24}
              ad={t(`${d}.ciktilar.${anahtar}.ad`)}
              alt={t(`${d}.ciktilar.${anahtar}.alt`)}
            />
          </g>
        );
      })}

      <g stroke={OK} strokeWidth={1.5} fill="none" markerEnd={`url(#${ok})`}>
        {girisler.map((hedefY, i) => {
          const kaynakY = 38 + i * 72;
          return (
            <path
              key={hedefY}
              d={`M210 ${kaynakY} C 245 ${kaynakY}, 240 ${hedefY}, 268 ${hedefY}`}
            />
          );
        })}
        {cikislar.map((yol) => (
          <path key={yol} d={yol} />
        ))}
      </g>
    </DiyagramKabi>
  );
}

const ADIMLAR = ["baslangic", "gecis", "tutusma", "sonuc"] as const;
const ETKENLER = ["ruzgar", "egim", "yakit", "nem"] as const;

/** Hesaplama adımları; etkenler 2. adımı besler, 3. adımdan 2. adıma geri dönülür. */
export function CalismaAkisDiyagrami() {
  const { t } = useTranslation();
  const ok = useSvgKimlik();
  const d = "model.calisma.diyagram";

  return (
    <DiyagramKabi etiket={t(`${d}.etiket`)} viewBox="0 0 640 384">
      <defs>
        <OkUcu id={ok} />
      </defs>

      {ADIMLAR.map((anahtar, i) => {
        const y = i * 108;
        const vurgu = anahtar === "gecis";
        return (
          <g key={anahtar}>
            <rect
              x={0}
              y={y}
              width={320}
              height={58}
              fill="none"
              stroke={vurgu ? ATES : KUTU}
              strokeWidth={vurgu ? 1.5 : 1}
            />
            <KutuYazisi
              x={16}
              y={y + 25}
              ad={t(`${d}.adimlar.${anahtar}.ad`)}
              alt={t(`${d}.adimlar.${anahtar}.alt`)}
            />
          </g>
        );
      })}

      <rect x={440} y={76} width={200} height={122} fill="none" stroke={KUTU} />
      <text x={456} y={100} fontSize={13.5} fontWeight={500} fill={METIN}>
        {t(`${d}.etkenler`)}
      </text>
      {ETKENLER.map((anahtar, i) => (
        <text key={anahtar} x={456} y={126 + i * 21} fontSize={13} fill="rgba(255,255,255,0.75)">
          {t(`model.calisma.etkenler.${anahtar}.ad`)}
        </text>
      ))}

      <g stroke={OK} strokeWidth={1.5} fill="none" markerEnd={`url(#${ok})`}>
        <line x1={160} y1={58} x2={160} y2={105} />
        <line x1={160} y1={166} x2={160} y2={213} />
        <line x1={160} y1={274} x2={160} y2={321} />
        <line x1={438} y1={137} x2={323} y2={137} />
        <path d="M320 245 C 390 245, 390 152, 323 152" />
      </g>
      <text x={372} y={236} fontSize={11} fill={KUCUK}>
        {t(`${d}.tekrar`)}
      </text>
    </DiyagramKabi>
  );
}

/** Model tahmini ile uydunun ölçtüğü yanık alan karşılaştırılır, tek bir uyum puanı çıkar. */
export function DogrulamaDiyagrami() {
  const { t } = useTranslation();
  const ok = useSvgKimlik();
  const d = "model.dogrulama.diyagram";

  return (
    <DiyagramKabi etiket={t(`${d}.etiket`)} viewBox="0 0 640 232">
      <defs>
        <OkUcu id={ok} />
      </defs>

      <rect x={0} y={0} width={250} height={62} fill="none" stroke={KUTU} />
      <KutuYazisi x={16} y={26} ad={t(`${d}.model.ad`)} alt={t(`${d}.model.alt`)} />

      <rect x={0} y={170} width={250} height={62} fill="none" stroke={KUTU} />
      <KutuYazisi x={16} y={196} ad={t(`${d}.uydu.ad`)} alt={t(`${d}.uydu.alt`)} />

      <rect x={300} y={85} width={150} height={62} fill="none" stroke={KUTU} />
      <KutuYazisi
        x={316}
        y={111}
        ad={t(`${d}.karsilastirma.ad`)}
        alt={t(`${d}.karsilastirma.alt`)}
      />

      <rect x={500} y={85} width={140} height={62} fill="none" stroke={ATES} strokeWidth={1.5} />
      <KutuYazisi
        x={516}
        y={111}
        ad={t(`${d}.puan.ad`)}
        alt={t(`${d}.puan.alt`)}
        adRengi={ATES}
      />

      <g stroke={OK} strokeWidth={1.5} fill="none" markerEnd={`url(#${ok})`}>
        <path d="M250 31 C 280 31, 275 105, 298 108" />
        <path d="M250 201 C 280 201, 275 127, 298 124" />
        <line x1={450} y1={116} x2={498} y2={116} />
      </g>
    </DiyagramKabi>
  );
}
