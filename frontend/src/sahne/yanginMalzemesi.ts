import { Color, Vector2, Vector3, type Texture, type WebGLProgramParametersWithUniforms } from 'three'
import { ORMAN_YOGUNLUGU, ORTU_SIRASI } from '../olay/veri'
import { DOKU_GURULTU_GLSL, gurultuDokusu } from './gurultuDokusu'
import { HATA_RENKLERI, ORTU_RENKLERI, RAMPALAR, rampaGlsl, renkGlsl } from './tematikRenkler'

/**
 * Arazi ve ağaç malzemelerinin ortak yangın gölgelendiricisi. Global zaman `uT` değiştikçe
 * yalnızca uniform güncellenir, geometri yeniden kurulmaz.
 *
 * Arazi örgüsü yalnız konum ve normal taşır. Kaba ızgaranın hücre değerleri (model ve FIRMS
 * varışı, örtü sınıfı, gerçek yanık oranı, yanma olasılığı, şiddet) tek bir tamsayı dokusundan
 * (`uHucre`) parça başına okunur: köşe başına 13 nitelik taşımaktan çok daha az bellek, ve örtü
 * sınırları köşe aralığına bağlı kalmadan keskin çizilebilir. Ağaç örnekleri kendi varışını (aToa) taşır.
 */

/** Yanmayan hücrelerin varış zamanı yerine yazılan değer (saat); hiçbir `uT` ona ulaşmaz. */
export const YANMADI_SAAT = 10_000

/**
 * Tüm malzemelerin paylaştığı uniform nesnesi; Sahne her karede günceller. Geliştirmede bu dosya
 * sıcak yenilenirse yeni bir nesne doğar, derlenmiş malzemeler eskisini tutar ve zaman ile katman
 * anahtarları sahneye ulaşmaz: bu yüzden sayfa baştan yüklenir (dosyanın sonu).
 */
export const yanginUniformlari = {
  uT: { value: -1 },
  uYayilim: { value: 1 },
  uOlasilik: { value: 0.5 },
  uKabartma: { value: 1 },
  uVaris: { value: 0 },
  uVarisUst: { value: 1 },
  uGuven: { value: 0 },
  uZamanFarki: { value: 0 },
  uSiddet: { value: 0 },
  uOrtuKat: { value: 0 },
  uIzokron: { value: 0 },
  uHata: { value: 0 },
  /** Model alanının gerçek alana eşitlendiği an (saat); hata katmanı bu anki modeli karşılaştırır. */
  uHataEsik: { value: 0 },
  /** Gerçek (duvar saati) zaman, saniye: dalgalar, alev titremesi, duman döngüsü. */
  uZaman: { value: 0 },
  /** Rüzgârın estiği yön (x, z) × hız / 40 km/sa. */
  uRuzgar: { value: new Vector2(0, 0) },
  uGunesYonu: { value: new Vector3(0, 1, 0) },
  uUfuk: { value: new Color('#aecbe6') },
  uGok: { value: new Color('#3d77c6') },
  /** Ana ışığın rengi × şiddet / 3 (duman ve bulutların aydınlanması için). */
  uIsikRengi: { value: new Color('#ffffff') },
  uOrtamRengi: { value: new Color('#dbe4ee') },
  /** Dumanlı hava 0–1 (son saatteki yanma hızından). */
  uDuman: { value: 0 },
  /** Gece 0–1. */
  uGece: { value: 0 },
  /** Yangının Manavgat'a göre boyu (0,4–1): alev ve duman büyüklüğünü ölçekler. */
  uYanginOlcegi: { value: 1 },
  uGurultu: { value: gurultuDokusu },
  /** Karenin 30 m yüksekliği (m): yalnız ışık ve eğim; renk modelin ızgarasından gelir. */
  uZeminH: { value: null as Texture | null },
  uZeminVar: { value: 0 },
  /** Yükseklik dokusunda bir hücrenin doku koordinatı. */
  uZeminAdim: { value: new Vector2(1, 1) },
  /** Karenin boyutu (km): sahne konumundan doku koordinatı buradan çıkar. */
  uSahneBoyu: { value: new Vector2(1, 1) },
  /** Kaba ızgaranın su maskesi (küçük lekeler silinmiş, yumuşatılmış); kıyı buradan okunur. */
  uSuDoku: { value: null as Texture | null },
  uSuVar: { value: 0 },
  /** Kaba ızgara hücreleri (RGBA16UI): model varışı, FIRMS varışı, örtü | gerçek << 8, olasılık | şiddet << 8. */
  uHucre: { value: null as Texture | null },
  /** Kaba ızgaranın boyutu (sütun, satır). */
  uHucreBoyut: { value: new Vector2(1, 1) },
  /** Örtü sınıfına göre zemin rengi (doğrusal); Arazi.tsx doldurur. */
  uOrtuZemin: { value: ORTU_SIRASI.map(() => new Color()) },
  /** Çevrenin gerçek örtü oranları (300 m, RGBA): orman, maki, tarım, su ve ot, yapı, çıplak. */
  uCevre1: { value: null as Texture | null },
  uCevre2: { value: null as Texture | null },
  uCevreVar: { value: 0 },
  /** Çevre dokusunun kapladığı alan (km). */
  uCevreBoyu: { value: new Vector2(1, 1) },
}

/** Bitki örtüsü katmanının sınıf renkleri; renksiz sınıf siyah (katmanda boyanmaz). */
const ORTU_TEMA_GLSL = ORTU_SIRASI.map((o) => (ORTU_RENKLERI[o] ? renkGlsl(ORTU_RENKLERI[o]!) : 'vec3(0.0)')).join(', ')
const ORMAN_YOG_GLSL = ORTU_SIRASI.map((o) => ORMAN_YOGUNLUGU[o].toFixed(3)).join(', ')
const N_ORTU = ORTU_SIRASI.length

/** Değer gürültüsü: ortak dokudan tek okuma (bkz. gurultuDokusu.ts). */
const GURULTU_GLSL = /* glsl */ `
${DOKU_GURULTU_GLSL}
float yGurultu(vec2 p) { return dGurultu(p); }
`

const UNIFORM_GLSL = /* glsl */ `
uniform float uT;
uniform float uVaris;
uniform float uVarisUst;
uniform float uGuven;
uniform float uZamanFarki;
uniform float uSiddet;
uniform float uOrtuKat;
uniform float uYayilim;
uniform float uOlasilik;
uniform float uKabartma;
uniform float uIzokron;
uniform float uHata;
uniform float uHataEsik;
uniform float uZaman;
uniform vec2 uRuzgar;
uniform vec3 uGunesYonu;
uniform vec3 uUfuk;
uniform vec3 uGok;
uniform vec3 uIsikRengi;
uniform vec3 uOrtamRengi;
uniform float uDuman;
uniform float uGece;
`

/**
 * Çevre arazisinin köşe nitelikleri (yalnız orman yoğunluğu ve su). Kare içindeki arazi bunları
 * hücre dokusundan okur. `centroid`: MSAA'da kısmen örtülen kenar pikselleri üçgenin dışındaki
 * piksel merkezinde değerlendirilir, değer dışdeğerlenir; centroid örnekleme bunu önler.
 */
export const CEVRE_NITELIKLERI = ['aOrman', 'aSu']

/**
 * Kare içi: hücre dokusundan parça başına okuma. Varış zamanı dört komşudan bilineer; yanmayan
 * komşusu varsa karıştırılmaz (en yakın hücre), yoksa cephe yanmayan hücreye doğru yayılırdı.
 */
const HUCRE_GLSL = /* glsl */ `
uniform highp usampler2D uHucre;
uniform vec2 uHucreBoyut;
const vec3 ORTU_TEMA[${N_ORTU}] = vec3[](${ORTU_TEMA_GLSL});
const float ORMAN_YOG[${N_ORTU}] = float[](${ORMAN_YOG_GLSL});
const uint YOK_K = 65535u;
uvec4 hucreOku(ivec2 h) { return texelFetch(uHucre, clamp(h, ivec2(0), ivec2(uHucreBoyut) - 1), 0); }
float zamanOku(uvec4 t, vec4 w, out float oran) {
  vec4 var_ = vec4(notEqual(t, uvec4(YOK_K)));
  oran = dot(var_, w);
  if (oran < 1e-4) return -1.0;
  return dot(vec4(t) * var_, w) / (oran * 60.0);
}
vec4 bilineer(vec2 f) { return vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y); }
float vToa; float vYandi; float vGercek; float vOlasilik; float vFirms; float vFirmsVar; float vSiddet;
float vOrman; float vSu; vec3 vOrtuRengi;
`

const TEMATIK_GLSL = [
  rampaGlsl('rampaVaris', RAMPALAR.varis),
  rampaGlsl('rampaGuven', RAMPALAR.guven),
  rampaGlsl('rampaZamanFarki', RAMPALAR.zamanFarki),
  rampaGlsl('rampaSiddet', RAMPALAR.siddet),
].join('\n')

// Durgun su: yalnız geniş, yavaş salınım (ince dalga parıltısı yok)
const SU_GLSL = /* glsl */ `
float suDalga(vec2 p, float t) {
  return yGurultu(p * 6.0 + vec2(t * 0.02, t * 0.012)) + 0.4 * yGurultu(p * 14.0 - vec2(t * 0.025, -t * 0.015));
}
`

/** Kare dışı (çevre arazisi): hücre verisi yok; renk köşeden, orman ve su nitelikten. */
const CEVRE_PARCA_GLSL = /* glsl */ `
centroid varying float vOrman;
centroid varying float vSu;
const float vToa = ${YANMADI_SAAT.toFixed(1)}; const float vYandi = 0.0; const float vGercek = 0.0;
const float vOlasilik = 0.0; const float vFirms = ${YANMADI_SAAT.toFixed(1)}; const float vFirmsVar = 0.0;
const float vSiddet = 0.0; const vec3 vOrtuRengi = vec3(0.0);
`

/** Arazi malzemesi için onBeforeCompile: kare içi (hücre dokusu) ya da çevre (köşe nitelikleri). */
export const araziGolgelendirici = (cevre: boolean) => (s: WebGLProgramParametersWithUniforms) => {
  Object.assign(s.uniforms, yanginUniformlari)
  const tanim = cevre ? '#define CEVRE\n' : ''
  s.vertexShader = tanim + s.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
${UNIFORM_GLSL}
#ifdef CEVRE
attribute float aOrman;
attribute float aSu;
centroid varying float vOrman;
centroid varying float vSu;
#endif
varying vec3 vDunya;
varying float vEgim;
varying float vGurultuY;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vGurultuY = transformed.y;
transformed.y *= uKabartma;
#ifdef CEVRE
vOrman = aOrman;
vSu = aSu;
#endif
vDunya = (modelMatrix * vec4(transformed, 1.0)).xyz;
vEgim = 1.0 - normal.y;`,
    )

  s.fragmentShader = tanim + s.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
${UNIFORM_GLSL}
${GURULTU_GLSL}
${SU_GLSL}
${TEMATIK_GLSL}
uniform sampler2D uZeminH;
uniform float uZeminVar;
uniform vec2 uZeminAdim;
uniform vec2 uSahneBoyu;
uniform sampler2D uSuDoku;
uniform float uSuVar;
uniform vec3 uOrtuZemin[${N_ORTU}];
uniform sampler2D uCevre1;
uniform sampler2D uCevre2;
uniform float uCevreVar;
uniform vec2 uCevreBoyu;
#ifdef CEVRE
${CEVRE_PARCA_GLSL}
#else
${HUCRE_GLSL}
#endif
varying vec3 vDunya;
varying float vEgim;
varying float vGurultuY;
float zH(vec2 uv) { return texture2D(uZeminH, uv).r; }`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
vec2 yp = vDunya.xz;
// Gürültü koordinatına (abartısız) yükseklik de girer: yalnız xz ile okununca dik yamaçta değer
// düşey boyunca sabit kalıyor, yanık sınırı, kül ve kaya dikey perde çizgileri gibi uzuyordu.
vec2 np = yp + vec2(0.71, -0.53) * vGurultuY;
float n1 = yGurultu(np * 9.0);
float n2 = yGurultu(np * 33.0);
float n3 = yGurultu(np * 90.0);

// Işık, eğim ve eğrilik 30 m yükseklikten: sırtlar, dereler, yamaçlar mesh'in örgüsünden incedir.
// Renk örtüden gelir; burada yalnızca ışığa ve şekle göre tonlanır.
vec2 hUv = yp / uSahneBoyu + 0.5;
vec2 hKenar = smoothstep(vec2(0.0), vec2(0.008), min(hUv, 1.0 - hUv));
float ince = uZeminVar * hKenar.x * hKenar.y;
vec2 ad = uZeminAdim;
vec2 hucreM = ad * uSahneBoyu * 2000.0;
vec2 zeminEgim = vec2(
  zH(hUv + vec2(ad.x, 0.0)) - zH(hUv - vec2(ad.x, 0.0)),
  zH(hUv + vec2(0.0, ad.y)) - zH(hUv - vec2(0.0, ad.y))
) / hucreM * ince;
// Eğrilik (m): çevre ortalaması eksi nokta; artı çukur (dere, oluk), eksi sırt. İki ölçek:
// 60 m ince oluklar, 150 m vadi ve sırt hatları.
float h0 = zH(hUv);
float c1 = 0.25 * (zH(hUv + vec2(2.0 * ad.x, 0.0)) + zH(hUv - vec2(2.0 * ad.x, 0.0)) + zH(hUv + vec2(0.0, 2.0 * ad.y)) + zH(hUv - vec2(0.0, 2.0 * ad.y))) - h0;
vec4 h5 = vec4(zH(hUv + vec2(5.0 * ad.x, 0.0)), zH(hUv - vec2(5.0 * ad.x, 0.0)), zH(hUv + vec2(0.0, 5.0 * ad.y)), zH(hUv - vec2(0.0, 5.0 * ad.y)));
float c2 = 0.25 * (h5.x + h5.y + h5.z + h5.w) - h0;
float oyuk = clamp((c1 * 1.4 + c2 * 0.45) / 14.0, -1.0, 1.0) * ince;

// Metre ölçeğinde ayrıntı gürültüsü (yakında zemin dokusu ve mikro kabartı); doku mipmap'i
// uzakta ortalamaya indirir, titreşmez
float d1 = yGurultu(np * 260.0);
float d2 = yGurultu(np * 720.0);
float d3 = yGurultu(np * 140.0);

// Çevre gerçek örtüden boyandıysa (2026-11-05 kuralları) kare içinin kayası binmez (kendi kayası var)
float cevreBoya = 0.0;
#ifdef CEVRE
vec3 renk = diffuseColor.rgb;
{
  // Gerçek örtü oranlarından piksel başına boyama: orman, maki, tarla parselleri, ot, yapı, kaya.
  // Oran sınırları gürültüyle bükülür, hücre basamağı görünmez.
  vec2 buk = vec2(yGurultu(yp * 11.0) - 0.5, yGurultu(yp * 11.0 + 7.3) - 0.5) * 0.09;
  vec2 cUv = (yp + buk) / uCevreBoyu + 0.5;
  vec2 cKenar = smoothstep(vec2(0.0), vec2(0.08), min(cUv, 1.0 - cUv));
  vec4 o1 = texture2D(uCevre1, cUv);
  vec4 o2 = texture2D(uCevre2, cUv);
  float makro = yGurultu(yp * 0.9) * 0.55 + yGurultu(yp * 3.1) * 0.45;
  float tepeKume = smoothstep(0.35, 0.7, n3 * 0.6 + n2 * 0.4);
  vec3 ormanRengi = mix(vec3(0.03, 0.055, 0.022), vec3(0.075, 0.115, 0.04), tepeKume) * (0.75 + 0.5 * n1);
  // Renkler kare içiyle aynı örtü paletinden (sarı tonlar 2026-12-05'te yeşile çekildi): dikiş olmasın
  vec3 makiRengi = mix(uOrtuZemin[2], uOrtuZemin[2] * vec3(0.7, 0.8, 0.75), smoothstep(0.4, 0.65, n3));
  vec3 otRengi = mix(uOrtuZemin[3], uOrtuZemin[3] * vec3(0.8, 0.85, 0.85), n2);
  // Tarla parselleri: döndürülmüş ızgarada her parsele ayrı ürün tonu, ince ekim çizgileri
  vec2 pp = mat2(0.86, -0.5, 0.5, 0.86) * (yp + buk * 0.5);
  vec2 parsel = floor(pp * vec2(3.2, 5.6));
  float urun = fract(sin(dot(parsel, vec2(127.1, 311.7))) * 43758.5453);
  vec3 tarlaRengi = uOrtuZemin[4] * (urun < 0.35 ? vec3(1.0) : urun < 0.6 ? vec3(0.8, 1.0, 0.85) : urun < 0.85 ? vec3(1.12, 1.02, 0.95) : vec3(1.25, 1.18, 1.1));
  vec2 parselIci = fract(pp * vec2(3.2, 5.6));
  float sinir = smoothstep(0.0, 0.05, min(min(parselIci.x, 1.0 - parselIci.x), min(parselIci.y, 1.0 - parselIci.y)));
  tarlaRengi *= (0.86 + 0.14 * sinir) * (0.93 + 0.07 * sin(pp.x * 260.0 + urun * 40.0));
  vec3 yapiRengi = mix(vec3(0.33, 0.31, 0.29), vec3(0.5, 0.42, 0.36), step(0.5, n3)) * (0.75 + 0.5 * step(0.45, yGurultu(yp * 120.0)));
  float katmanlar = 0.86 + 0.14 * sin(vDunya.y * 160.0 + n1 * 14.0 + n2 * 6.0);
  vec3 kayaRengi = vec3(0.46, 0.42, 0.36) * katmanlar * (0.8 + 0.4 * n3);
  float toplam = o1.r + o1.g + o1.b + o2.r + o2.g + o2.b;
  vec3 boyanan = (ormanRengi * o1.r + makiRengi * o1.g + tarlaRengi * o1.b + otRengi * o2.r + yapiRengi * o2.g + kayaRengi * o2.b) / max(toplam, 0.001);
  // Dik yamaçta kaya açılır, derelerde koyulaşır; geniş renk lekeleri
  boyanan = mix(boyanan, kayaRengi, smoothstep(0.75, 1.3, vEgim * 3.0 + (n2 - 0.5) * 0.3) * (1.0 - o2.g) * 0.75);
  boyanan *= 0.8 + 0.4 * makro;
  // Bitki örtüsü benekleri
  float agac = smoothstep(0.6, 0.9, n1 * 0.35 + n2 * 0.35 + n3 * 0.3 + vOrman * 0.35) * step(0.05, vOrman);
  boyanan = mix(boyanan, vec3(0.06, 0.08, 0.035), agac * 0.7 * (o1.r + o1.g));
  cevreBoya = uCevreVar * cKenar.x * cKenar.y * smoothstep(0.02, 0.1, toplam);
  renk = mix(renk, boyanan, cevreBoya);
}
#else
// Hücre değerleri: yanık sınırı hafif organik gürültüyle bükülüp yumuşak bilineer okunur
// (en yakın hücreye atlayınca oluşan kare/Minecraft bloklarını kaldırır).
vec2 hc = hUv * uHucreBoyut - 0.5;
{
  vec2 yBk = vec2(dFbm(np * 3.8), dFbm(np * 3.8 + 37.0)) - 0.5;
  vec2 yBi = vec2(yGurultu(np * 24.0), yGurultu(np * 24.0 + 11.0)) - 0.5;
  vec2 hy = hc + yBk * 0.55 + yBi * 0.22;
  ivec2 iy = ivec2(floor(hy));
  vec4 wy = bilineer(fract(hy));
  uvec4 ay = hucreOku(iy), by = hucreOku(iy + ivec2(1, 0)), cy = hucreOku(iy + ivec2(0, 1)), dy = hucreOku(iy + ivec2(1, 1));
  float tOran;
  float t = zamanOku(uvec4(ay.r, by.r, cy.r, dy.r), wy, tOran);
  vToa = t < 0.0 ? ${YANMADI_SAAT.toFixed(1)} : t;
  vYandi = smoothstep(0.42, 0.58, tOran);
  float fOran;
  float f = zamanOku(uvec4(ay.g, by.g, cy.g, dy.g), wy, fOran);
  vFirms = f < 0.0 ? ${YANMADI_SAAT.toFixed(1)} : f;
  vFirmsVar = smoothstep(0.42, 0.58, fOran);

  ivec2 i0 = ivec2(floor(hc));
  vec4 w = bilineer(fract(hc));
  uvec4 a = hucreOku(i0), b = hucreOku(i0 + ivec2(1, 0)), c = hucreOku(i0 + ivec2(0, 1)), d = hucreOku(i0 + ivec2(1, 1));
  uvec4 ob = uvec4(a.b, b.b, c.b, d.b), oa = uvec4(a.a, b.a, c.a, d.a);
  vGercek = dot(vec4(ob >> 8u), w) / 255.0;
  vOlasilik = dot(vec4(oa & 255u), w) / 255.0;
  vSiddet = dot(vec4(oa >> 8u), w) / 255.0;
}
// Örtü: sınırlar iki ölçekli gürültüyle organik biçimde bükülür; kaba 150 m ızgaranın
// keskin kare lekeleri yerine yumuşak koruluk geçişleri ve doğal orman kenarları.
vec3 renk;
{
  vec2 bk = vec2(dFbm(np * 3.8), dFbm(np * 3.8 + 37.0)) - 0.5;
  vec2 bi = vec2(yGurultu(np * 28.0), yGurultu(np * 28.0 + 11.0)) - 0.5;
  vec2 hb = hc + bk * 1.15 + bi * 0.35;
  ivec2 i0 = ivec2(floor(hb));
  uvec4 k = uvec4(hucreOku(i0).b, hucreOku(i0 + ivec2(1, 0)).b, hucreOku(i0 + ivec2(0, 1)).b, hucreOku(i0 + ivec2(1, 1)).b) & 255u;
  float kes = clamp(0.45 / max(length(fwidth(hc)), 1e-4), 1.0, 2.4);
  vec4 w = pow(bilineer(fract(hb)) * (0.85 + 0.3 * vec4(d1, d2, d3, n3)), vec4(kes));
  w /= dot(w, vec4(1.0));
  vec3 taban = uOrtuZemin[k.x] * w.x + uOrtuZemin[k.y] * w.y + uOrtuZemin[k.z] * w.z + uOrtuZemin[k.w] * w.w;
  vOrtuRengi = ORTU_TEMA[k.x] * w.x + ORTU_TEMA[k.y] * w.y + ORTU_TEMA[k.z] * w.z + ORTU_TEMA[k.w] * w.w;
  vOrman = dot(vec4(ORMAN_YOG[k.x], ORMAN_YOG[k.y], ORMAN_YOG[k.z], ORMAN_YOG[k.w]), w);
  vSu = 0.0;
  // Yükseklik ve çukurluğa göre ton: yükseklerde açık kireçtaşı-toprak, vadide biraz koyu.
  float hM = mix(vGurultuY * 500.0, h0, uZeminVar);
  float cuk = 0.25 * (zH(hUv + vec2(15.0 * ad.x, 0.0)) + zH(hUv - vec2(15.0 * ad.x, 0.0)) + zH(hUv + vec2(0.0, 15.0 * ad.y)) + zH(hUv - vec2(0.0, 15.0 * ad.y))) - h0;
  taban = mix(taban, ${renkGlsl('#8e8d74')}, clamp((hM - 850.0) / 1100.0, 0.0, 1.0) * 0.35);
  renk = taban * (1.0 - clamp(cuk * uZeminVar / 150.0, -0.14, 0.22));
  // Geniş ölçekte doğal toprak/bitki ton salınımı
  renk *= (0.9 + 0.2 * n2) * mix(vec3(0.96, 0.99, 0.96), vec3(1.05, 0.99, 0.92), n3);
}

// Yakın ayrıntı, örtüye göre.
{
  float fOrman = smoothstep(0.55, 0.92, vOrman);
  float fMaki = (1.0 - fOrman) * smoothstep(0.2, 0.55, vOrman);
  float fAcik = 1.0 - fOrman - fMaki;
  float benek = d3 * 0.6 + d1 * 0.4;
  vec3 koyuYesil = vec3(0.032, 0.062, 0.024);
  vec3 orman = mix(renk * (0.92 + 0.16 * d2), koyuYesil, smoothstep(0.45, 0.65, benek) * 0.55);
  float cali = smoothstep(0.5, 0.72, d1 * 0.7 + d2 * 0.3);
  vec3 maki = mix(renk * (0.94 + 0.12 * d2), mix(renk * vec3(0.66, 0.82, 0.52), koyuYesil * 1.4, 0.35), cali * 0.75);
  float tas = smoothstep(0.72, 0.86, d2);
  vec3 acikR = renk * (0.86 + 0.22 * d1 + 0.12 * d3) * mix(vec3(1.0), vec3(1.08, 1.07, 1.04), tas);
  acikR = mix(acikR, vec3(0.065, 0.095, 0.04), smoothstep(0.76, 0.84, benek) * 0.45);
  renk = orman * fOrman + maki * fMaki + acikR * fAcik;
  renk *= 0.88 + 0.24 * (d3 * 0.5 + d1 * 0.3 + d2 * 0.2);
}
#endif

// Orman taç örtüsü: düz koyu boya yerine çok ölçekli kızılçam taç dokusu.
// Taç tepeleri güneş alan sıcak çam yeşili, taç araları derin gölge boşlukları;
// kenarlarda koruluk kümeleri halinde toprağa karışır.
float tacYukseklik = 0.0;
{
  float fO = smoothstep(0.45, 0.88, vOrman);
  float fM = (1.0 - fO) * smoothstep(0.18, 0.52, vOrman);
  // İki ölçekli taç kümeleri: ~40-60 m koruluk tepecikleri + ~15-25 m tekil ağaç taçları
  float koru = yGurultu(np * 52.0);
  float tacInce = d3 * 0.55 + d1 * 0.45;
  float tac = smoothstep(0.28, 0.74, koru * 0.45 + tacInce * 0.55);
  float bosluk = smoothstep(0.18, 0.44, koru * 0.5 + d3 * 0.5);
  tacYukseklik = (tac * 0.65 + koru * 0.35) * (fO + fM * 0.45);

  // Kızılçam paleti (doğrusal RGB): gölge aralığı → zengin çam gövdesi → güneşli taç ucu
  vec3 golgeAralik = vec3(0.015, 0.032, 0.014);
  vec3 ortaCam = vec3(0.048, 0.095, 0.034);
  vec3 gunesliTepe = vec3(0.105, 0.165, 0.056);
  // Ağaç kümeleri arasında doğal renk çeşitliliği (koyu çam ↔ sıcak zeytin/fıstık yeşili)
  vec3 cesit = mix(vec3(0.88, 1.0, 0.94), vec3(1.16, 1.06, 0.82), n2 * 0.6 + n3 * 0.4);
  vec3 kanopi = mix(golgeAralik, ortaCam, bosluk);
  kanopi = mix(kanopi, gunesliTepe, tac * 0.82) * cesit;

  // Orman kenarlarında keskin sınır değil, kümeli koruluk geçişi
  float kenarKume = smoothstep(0.32, 0.68, koru * 0.6 + n3 * 0.4);
  float tacOrtu = clamp(fO * (0.72 + 0.28 * kenarKume) + fM * 0.48 * smoothstep(0.36, 0.66, d1 * 0.6 + koru * 0.4), 0.0, 0.96);
  vec3 makiKanopi = kanopi * vec3(1.22, 1.12, 0.78);
  renk = mix(renk, mix(kanopi, makiKanopi, fM / max(fO + fM, 1e-4)), tacOrtu);
}

// Arazi ayrıntısı: dik yamaçta katmanlı kaya. Eğim 30 m yükseklikten.
float egimInce = 1.0 - inversesqrt(1.0 + dot(zeminEgim, zeminEgim) * 4.0);
float egimK = mix(vEgim, egimInce, ince);
float kayaAlan = egimK + (n2 - 0.5) * 0.14 + (n3 - 0.5) * 0.12 + (d3 - 0.5) * 0.1;
float kayaW = max(fwidth(kayaAlan), 0.018);
float kaya = smoothstep(0.34 - kayaW, 0.34 + kayaW, kayaAlan);
float katman = 0.92 + 0.08 * sin(vGurultuY * 80.0 + n1 * 14.0 + n2 * 6.0);
// Çok dik kayalık uçurumda orman seyrekleşir, kireçtaşı görünür
kaya *= 1.0 - 0.7 * smoothstep(0.65, 0.98, vOrman);
renk = mix(renk, vec3(0.46, 0.42, 0.36) * katman * (0.78 + 0.28 * n3 + 0.2 * d1), kaya * 0.55 * (1.0 - cevreBoya));

// Açık alan ve orman bakı tonlaması: güneşe bakan yamaç sıcak, gölgeli yamaç serin.
vec3 gy = normalize(uGunesYonu);
vec3 zn = normalize(vec3(-zeminEgim.x * 1.6, 1.0, -zeminEgim.y * 1.6));
float yonelim = clamp((dot(zn, gy) - gy.y) * 2.0, -1.0, 1.0);
float acik = 1.0 - smoothstep(0.25, 0.78, vOrman);
float altin = clamp(max(yonelim, 0.0) + max(-oyuk, 0.0) * 0.5, 0.0, 1.0);
renk *= mix(vec3(1.0), vec3(1.06, 0.99, 0.84), altin * acik * (1.0 - uGece));
renk *= mix(vec3(1.0), vec3(0.86, 0.9, 0.98), max(-yonelim, 0.0) * acik);
// Orman yamaçlarında hafif güneş sıcaklığı / gölge serinliği
renk *= mix(vec3(1.0), vec3(1.08, 1.05, 0.92), max(yonelim, 0.0) * (1.0 - acik) * (1.0 - uGece) * 0.65);
renk *= mix(vec3(1.0), vec3(0.82, 0.9, 0.98), max(-yonelim, 0.0) * (1.0 - acik) * 0.6);

// Orman altı: ince dokulu gölge derinliği (yüzeyi karartmadan)
float dokuntu = smoothstep(0.55, 0.82, n2 * 0.5 + n3 * 0.5) * vOrman;
renk *= 1.0 - 0.1 * dokuntu;

// Su: durgun, koyu ve soluk mavi yeşil; kıyı süzgeçli maskenin 0,5 eş çizgisi (piksel basamağı yok)
float icKare = uSuVar * step(0.0, min(min(hUv.x, hUv.y), min(1.0 - hUv.x, 1.0 - hUv.y)));
float suDeger = mix(vSu, texture2D(uSuDoku, hUv).r, icKare);
// Kıyı: süzgeçli maske kaba ızgaradan yuvarlak lekeler verir; yalnız 0,5 eş çizgisinin yakınında
// üç ölçekli gürültüyle bükülür, kıyı yakından girintili çıkıntılı ve keskin okunur
suDeger += ((n2 - 0.5) * 0.16 + (n3 - 0.5) * 0.14 + (d3 - 0.5) * 0.08) * 4.0 * suDeger * (1.0 - suDeger) * icKare;
float suW = max(fwidth(suDeger) * 0.75, 0.015);
float suM = smoothstep(0.5 - suW, 0.5 + suW, suDeger);
float suDerin = smoothstep(0.6, 1.0, suDeger);
vec3 suRengi = mix(vec3(0.05, 0.09, 0.085), vec3(0.02, 0.045, 0.05), suDerin);
// Kare dışında (çevre arazisi, deniz) köşe rengi kalır: derin deniz geçişi orada boyanır
suRengi = mix(diffuseColor.rgb, suRengi, icKare);
// Kıyıda dar, koyu ıslak toprak şeridi
renk *= 1.0 - 0.3 * smoothstep(0.3, 0.5, suDeger) * (1.0 - suM);
renk = mix(renk, suRengi, suM);

float toa = vToa + (n1 - 0.5) * 0.6;
float yas = uT - toa;
float modelde = vYandi;

// Tutuşma olasılığı: modelin önümüzdeki 12 saatte yakması beklenen yer, tohum oranıyla
float ileri = -yas;
if (ileri > 0.0 && ileri < 12.0) renk *= mix(vec3(1.0), vec3(1.5, 0.82, 0.55), uOlasilik * modelde * vOlasilik * pow(1.0 - ileri / 12.0, 1.2));

// Cephenin önünde ısıdan kavrulan bitki: yeşil solar, kahverengileşir
float kavrulma = (1.0 - step(0.0, yas)) * smoothstep(2.5, 0.0, ileri) * modelde * uYayilim;
renk = mix(renk, renk * vec3(0.72, 0.5, 0.32), kavrulma * 0.8);

// Yanmış alan (model), 2026-11-05 görünümü: kömür karası ve gri kül. Taze yanıkta açık gri kül
// lekeleri ve birkaç saat kızıl kor tonu; zemin yanığın içinde okunur, zamanla kül rengine döner.
float yandi = step(0.0, yas) * modelde;
vec3 kara = mix(vec3(0.03, 0.025, 0.022), vec3(0.11, 0.09, 0.08), n2 * 0.7 + n3 * 0.3);
kara = mix(kara, vec3(0.4, 0.38, 0.36), smoothstep(0.6, 0.85, n3 * 0.75 + n2 * 0.25) * 0.4);
kara = mix(kara, vec3(0.16, 0.05, 0.025), smoothstep(6.0, 0.0, yas) * 0.35);
float yanikTon = dot(renk, vec3(0.3, 0.59, 0.11));
vec3 yanikTonu = mix(vec3(0.13, 0.115, 0.105), vec3(0.42, 0.39, 0.37), smoothstep(12.0, 72.0, yas));
kara = mix(kara, vec3(yanikTon) * yanikTonu * (0.7 + 0.6 * n3) + kara * 0.3, 0.8);
renk = mix(renk, kara, yandi * uYayilim * (1.0 - suM));

// Eğrilik gölgesi: dereler doğal derinlikte koyu, sırtlar hafif açık
renk *= (1.0 - 0.2 * max(oyuk, 0.0) + 0.08 * max(-oyuk, 0.0) * (1.0 - yandi)) * (1.0 - suM) + suM;

// Dumanın zemine düşen gölgesi: rüzgârla sürüklenir, yalnız etkin yangının çevresinde
float dumanGolgesi = smoothstep(0.42, 0.72, yGurultu(yp * 0.7 - uRuzgar * uZaman * 0.05));
renk *= 1.0 - 0.42 * dumanGolgesi * smoothstep(-3.0, 0.0, yas) * smoothstep(10.0, 3.0, yas) * modelde * uYayilim;

// İzokronlar: ilk 48 saatte 6 saatte bir, sonra 24 saatte bir
float f = vToa < 48.0 ? vToa / 6.0 : 8.0 + (vToa - 48.0) / 24.0;
float w = fwidth(f);
float iso = 1.0 - smoothstep(0.0, w * 1.3, abs(fract(f - 0.5) - 0.5));
renk = mix(renk, vec3(0.95, 0.55, 0.15), iso * 0.6 * yandi * uYayilim * uIzokron * step(0.5, vToa));

// Tematik modlar: zemin griye çekilir, üstüne tek bir düz harita boyanır. Modlar birbirini
// dışladığı için renkler toplanabilir; yalnızca geçişte iki mod kısa süre birlikte görünür.
vec3 duzRenk = vec3(0.0);
float duzOrtu = 0.0;
#define BOYA(ortu, r) { float o_ = (ortu); renk = mix(renk, (r), o_); duzRenk += (r) * o_; duzOrtu += o_; }

float parlaklik = dot(renk, vec3(0.3, 0.59, 0.11));
float zemin = max(max(uHata, uZamanFarki), max(uVaris, max(uGuven, max(uSiddet, uOrtuKat))));
renk = mix(renk, vec3(parlaklik) * 0.6, zemin / 0.9);

// Varış zamanı: cephe t anına kadar ilerledikçe boyanır; karekök ilk saatlere daha çok renk ayırır
BOYA(uVaris * modelde * step(vToa, uT), rampaVaris(sqrt(max(vToa, 0.0) / uVarisUst)));

// Güven: 20 çalıştırmanın kaçında yandı
BOYA(uGuven * smoothstep(0.02, 0.06, vOlasilik), rampaGuven(vOlasilik));

// Model hatası (eşit alan, zamandan bağımsız): doğru, yanlış alarm, kaçırılan
float modelIc = modelde * step(vToa, uHataEsik);
float gercekVar = step(0.5, vGercek);
vec3 hataRengi = modelIc * gercekVar > 0.5 ? ${renkGlsl(HATA_RENKLERI.dogru)}
  : modelIc > 0.5 ? ${renkGlsl(HATA_RENKLERI.fazla)}
  : ${renkGlsl(HATA_RENKLERI.kacirilan)};
BOYA(uHata * max(modelIc, gercekVar), hataRengi);

// Zaman farkı: model − FIRMS varışı; ikisi de gördüğünde ve ikisi de geçtikten sonra görünür
float ikisiDe = step(0.5, modelde) * step(0.5, vFirmsVar);
BOYA(uZamanFarki * ikisiDe * step(max(vToa, vFirms), uT), rampaZamanFarki((vToa - vFirms) / 48.0 + 0.5));

// Yanma şiddeti: Key ve Benson eşikleriyle dNBR 0,1 düşük, 0,8 üstü en yüksek renk
BOYA(uSiddet * smoothstep(0.02, 0.06, vSiddet), rampaSiddet((vSiddet - 0.1) / 0.7));

// Bitki örtüsü: sınıf rengi; su ve çevre arazisinin rengi yok
BOYA(uOrtuKat * step(0.001, vOrtuRengi.r + vOrtuRengi.g + vOrtuRengi.b), vOrtuRengi);

diffuseColor.rgb = renk;`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.5, suM);`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
// Önce 30 m eğim normali (doğal kabartma; aşırı abartılı plastik kırışıklık yok),
// ardından üstüne taç örtüsü, kaya ve su mikro kabartısı (Mikkelsen 2010) eklenir.
{
  float abarti = max(1.85 * uKabartma, 0.95);
  vec3 zeminNormali = normalize(vec3(-zeminEgim.x * abarti, 1.0, -zeminEgim.y * abarti));
  normal = normalize(mix(normal, (viewMatrix * vec4(zeminNormali, 0.0)).xyz, ince * (1.0 - suM)));

  float tacKabarti = tacYukseklik * 0.011 * (1.0 - yandi * uYayilim);
  float zeminKabarti = (n2 * 0.65 + n3 * 0.35) * (0.0014 + 0.0022 * vOrman)
    + (d3 * 1.4 + d1 * 0.8 + d2 * 0.35) * 0.0013 * (1.0 + 1.4 * kaya);
  float kabarti = (suM > 0.01 ? suDalga(yp, uZaman) * 0.00025 * suM : 0.0) + (zeminKabarti + tacKabarti) * (1.0 - suM);
  vec3 sx = dFdx(-vViewPosition);
  vec3 sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal);
  vec3 r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(kabarti) * r1 + dFdy(kabarti) * r2);
  normal = normalize(abs(det) * normal - grad);
}`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
// Suda gök yansıması (Fresnel)
float fres = 0.03 + 0.97 * pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 5.0);
totalEmissiveRadiance += mix(uUfuk, uGok, 0.5) * fres * suM * 0.3;
// Tematik renkler gece de okunsun
totalEmissiveRadiance += duzRenk * uGece * 0.45;
// Cephe ve kor (2026-11-05 görünümü): ince parlayan cephe çizgisi, içeride seyrek kor benekleri
float parca = smoothstep(0.25, 0.65, yGurultu(yp * 2.2 + 3.7));
float cephe = yandi * exp(-max(yas, 0.0) / 0.5) * (0.35 + 0.65 * parca);
float kor = yandi * smoothstep(8.0, 0.0, yas) * smoothstep(0.7, 0.85, n3) * step(0.5, n2) * (0.4 + 0.6 * parca);
totalEmissiveRadiance += vec3(1.0, 0.28, 0.05) * (cephe * (1.2 + 2.0 * n3) + kor * 0.45) * uYayilim;
// Alevin yere vuran ışığı: cephenin iki yanında, titreyerek; zemin rengiyle çarpılır, gece güçlenir
float atesIsigi = modelde * exp(-abs(yas) / 0.8) * (0.7 + 0.5 * yGurultu(yp * 5.0 + uZaman * 0.8));
totalEmissiveRadiance += renk * vec3(1.0, 0.42, 0.14) * atesIsigi * (0.5 + 1.8 * uGece) * uYayilim;`,
    )
}

/**
 * Ağaç malzemesi (örneklenmiş çam, maki, servi) için onBeforeCompile. Geometri `aTac` taşır
 * (yaprak/dal 1, gövde 0). Yangın gelince tacı alev alır, sonra
 * kömürleşip küçülür, gövdesi bir süre kor halinde kalır.
 */
/**
 * Ağaç köşe gölgelendiricisi (yanınca alçalma ve çökme, 2B'de basıklık). Hem renk hem
 * gölge derinliği malzemesi bunu kullanır: gölge, çizilen ağaçla aynı biçimde düşer.
 */
function agacKoseleri(s: WebGLProgramParametersWithUniforms) {
  Object.assign(s.uniforms, yanginUniformlari)
  s.vertexShader = s.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
${UNIFORM_GLSL}
attribute float aToa;
attribute float aTac;
varying float vYas;
varying float vTac;
varying float vFaz;
varying float vAlt;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vYas = uT - aToa;
vTac = aTac;
// Aşağı bakan yaprak yüzleri (tacın altı) gökyüzünü görmez
vAlt = clamp(-normal.y, 0.0, 1.0);
// Yanan tacın iğneleri dökülür: geriye gövdeye yapışık birkaç kömürleşmiş dal kalır
#ifdef USE_INSTANCING
  vFaz = dot(instanceMatrix[3].xz, vec2(37.1, 17.3));
#else
  vFaz = 0.0;
#endif
float yanik = uYayilim * smoothstep(0.1, 1.5, vYas);
// 2026-11-05 görünümü: tac küçülür, kömürleşmiş gövde ayakta kalır
transformed.xz *= mix(1.0, 1.0 - 0.78 * aTac, yanik);
transformed.y *= mix(1.0, 1.0 - 0.12 * aTac, yanik);`,
    )
    .replace(
      '#include <project_vertex>',
      `vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition.y *= uKabartma;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,
    )
}

/** Ağaç gölge derinliği malzemesi için (`MeshDepthMaterial.onBeforeCompile`). */
export const agacGolgeDerinligi = agacKoseleri

export function agacGolgelendirici(s: WebGLProgramParametersWithUniforms) {
  agacKoseleri(s)
  s.fragmentShader = s.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
${UNIFORM_GLSL}
varying float vYas;
varying float vTac;
varying float vFaz;
varying float vAlt;`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
// Tacın altı koyu: uzaktan da taç örtüsü dokulu görünsün
diffuseColor.rgb *= 1.0 - 0.4 * vAlt * vTac;
float yandi = smoothstep(0.0, 0.35, vYas) * uYayilim;
// Cepheden hemen önce ısıyla kavrulma (yapraklar kahverengileşir)
float kavrulma = smoothstep(-0.6, 0.0, vYas) * (1.0 - step(0.0, vYas)) * uYayilim * vTac;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.35, 0.22, 0.1), kavrulma * 0.7);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.025, 0.02, 0.018), yandi);`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
float titreme = 0.65 + 0.35 * sin(uZaman * 13.0 + vFaz) * sin(uZaman * 7.3 + vFaz * 2.1);
float alev = step(0.0, vYas) * exp(-max(vYas, 0.0) / 0.45) * uYayilim;
float kor = step(0.0, vYas) * smoothstep(4.0, 0.5, vYas) * uYayilim;
// Tacın alevi ilan alevlerinden gelir; burada yalnızca içten kızaran dallar ve kor
totalEmissiveRadiance += vec3(0.9, 0.22, 0.03) * (alev * (0.25 + 0.55 * vTac) * titreme + kor * 0.12 * (1.0 - vTac));`,
    )
}

if (import.meta.hot) import.meta.hot.accept(() => location.reload())
