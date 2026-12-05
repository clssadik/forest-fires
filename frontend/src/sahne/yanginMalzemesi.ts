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
  /** Ağaçların dikildiği dairenin merkezi (x, z) ve yarıçapı (km); dışında orman zeminde tac rengiyle okunur. */
  uAgacMerkez: { value: new Vector2(0, 0) },
  uAgacYaricap: { value: 0 },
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
uniform vec3 uOrtuZemin[${N_ORTU}];
const vec3 ORTU_TEMA[${N_ORTU}] = vec3[](${ORTU_TEMA_GLSL});
const float ORMAN_YOG[${N_ORTU}] = float[](${ORMAN_YOG_GLSL});
const uint YOK_K = 65535u;
uvec4 hucreOku(ivec2 h) { return texelFetch(uHucre, clamp(h, ivec2(0), ivec2(uHucreBoyut) - 1), 0); }
float zamanOku(uvec4 t, vec4 w) {
  if (any(equal(t, uvec4(YOK_K)))) {
    uint e = t.x; float m = w.x;
    if (w.y > m) { m = w.y; e = t.y; }
    if (w.z > m) { m = w.z; e = t.z; }
    if (w.w > m) { e = t.w; }
    return e == YOK_K ? -1.0 : float(e) / 60.0;
  }
  return dot(vec4(t), w) / 60.0;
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
uniform vec2 uAgacMerkez;
uniform float uAgacYaricap;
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

#ifdef CEVRE
vec3 renk = diffuseColor.rgb;
#else
// Hücre değerleri (bükülmemiş): varış, FIRMS, yanık oranı, olasılık, şiddet
vec2 hc = hUv * uHucreBoyut - 0.5;
{
  ivec2 i0 = ivec2(floor(hc));
  vec4 w = bilineer(fract(hc));
  uvec4 a = hucreOku(i0), b = hucreOku(i0 + ivec2(1, 0)), c = hucreOku(i0 + ivec2(0, 1)), d = hucreOku(i0 + ivec2(1, 1));
  float t = zamanOku(uvec4(a.r, b.r, c.r, d.r), w);
  vToa = t < 0.0 ? ${YANMADI_SAAT.toFixed(1)} : t;
  vYandi = step(0.0, t);
  float f = zamanOku(uvec4(a.g, b.g, c.g, d.g), w);
  vFirms = f < 0.0 ? ${YANMADI_SAAT.toFixed(1)} : f;
  vFirmsVar = step(0.0, f);
  uvec4 ob = uvec4(a.b, b.b, c.b, d.b), oa = uvec4(a.a, b.a, c.a, d.a);
  vGercek = dot(vec4(ob >> 8u), w) / 255.0;
  vOlasilik = dot(vec4(oa & 255u), w) / 255.0;
  vSiddet = dot(vec4(oa >> 8u), w) / 255.0;
}
// Örtü: sınırlar iki ölçekli gürültüyle bükülür ve keskinleşir; kaba ızgaranın kareleri ve
// bulanık geçişleri yerine doğal kıyılı lekeler. Keskinlik piksel başına düşen hücreye göre:
// uzakta yumuşak (titreşmesin), yakında net.
vec3 renk;
{
  vec2 bk = vec2(dFbm(np * 4.5), dFbm(np * 4.5 + 37.0)) - 0.5;
  vec2 bi = vec2(yGurultu(np * 48.0), yGurultu(np * 48.0 + 11.0)) - 0.5;
  vec2 hb = hc + bk * 1.4 + bi * 0.4;
  ivec2 i0 = ivec2(floor(hb));
  uvec4 k = uvec4(hucreOku(i0).b, hucreOku(i0 + ivec2(1, 0)).b, hucreOku(i0 + ivec2(0, 1)).b, hucreOku(i0 + ivec2(1, 1)).b) & 255u;
  float kes = clamp(0.7 / max(length(fwidth(hc)), 1e-4), 1.0, 9.0);
  // Hücre başına farklı ince titreşim: sınır düz bir çizgi değil, taneli bir geçiş olur
  vec4 w = pow(bilineer(fract(hb)) * (0.7 + 0.6 * vec4(d1, d2, d3, n3)), vec4(kes));
  w /= dot(w, vec4(1.0));
  vec3 taban = uOrtuZemin[k.x] * w.x + uOrtuZemin[k.y] * w.y + uOrtuZemin[k.z] * w.z + uOrtuZemin[k.w] * w.w;
  vOrtuRengi = ORTU_TEMA[k.x] * w.x + ORTU_TEMA[k.y] * w.y + ORTU_TEMA[k.z] * w.z + ORTU_TEMA[k.w] * w.w;
  vOrman = dot(vec4(ORMAN_YOG[k.x], ORMAN_YOG[k.y], ORMAN_YOG[k.z], ORMAN_YOG[k.w]), w);
  vSu = 0.0;
  // Yükseklik ve çukurluğa göre ton (eskiden köşe renginde): yükseklerde açık kahve, vadide koyu.
  // Dik yamaç kayası burada geniş bir yumuşak leke olarak değil, aşağıda keskin kenarlı boyanır.
  float hM = mix(vGurultuY * 500.0, h0, uZeminVar);
  float cuk = 0.25 * (zH(hUv + vec2(15.0 * ad.x, 0.0)) + zH(hUv - vec2(15.0 * ad.x, 0.0)) + zH(hUv + vec2(0.0, 15.0 * ad.y)) + zH(hUv - vec2(0.0, 15.0 * ad.y))) - h0;
  taban = mix(taban, ${renkGlsl('#b39a72')}, clamp((hM - 800.0) / 1200.0, 0.0, 1.0) * 0.5);
  renk = taban * (1.0 - clamp(cuk * uZeminVar / 120.0, -0.18, 0.3));
  // Lekelerin içi düz boya gibi durmasın: 10–30 m ölçekte parlaklık ve ton oynar
  renk *= (0.86 + 0.28 * n2) * mix(vec3(1.0), vec3(1.06, 0.98, 0.9), n3);
}

// Yakın ayrıntı, örtüye göre. Orman: zemin üstünde sık, koyu yeşil ağaç benekleri (uzakta tek tek
// ağaç piksel altına iner, ormanı bu benek dokusu gösterir; yakında ağaçların altında gölge gibi
// kalır). Maki: kızıl toprakta çalı kümeleri. Açık alan: ot dokusu ve seyrek koyu çalı noktaları.
{
  float fOrman = smoothstep(0.75, 1.0, vOrman);
  float fMaki = (1.0 - fOrman) * smoothstep(0.3, 0.55, vOrman);
  float fAcik = 1.0 - fOrman - fMaki;
  float benek = d3 * 0.65 + d1 * 0.35;
  vec3 koyuYesil = vec3(0.028, 0.05, 0.022);
  vec3 orman = mix(renk * (0.9 + 0.2 * d2), koyuYesil, smoothstep(0.5, 0.58, benek) * 0.9);
  float cali = smoothstep(0.55, 0.7, d1 * 0.75 + d2 * 0.25);
  vec3 maki = mix(renk * (0.92 + 0.16 * d2), mix(renk * vec3(0.62, 0.78, 0.5), koyuYesil, 0.4), cali);
  float tas = smoothstep(0.72, 0.85, d2);
  vec3 acikR = renk * (0.8 + 0.3 * d1 + 0.14 * d3) * mix(vec3(1.0), vec3(1.12, 1.1, 1.05), tas);
  acikR = mix(acikR, koyuYesil * 1.6, smoothstep(0.74, 0.8, benek) * 0.7);
  renk = orman * fOrman + maki * fMaki + acikR * fAcik;
  // Taneli yüzey: küçük çukur ve tümsekler (kabartıyla aynı gürültü) her örtüde koyu/açık benek
  renk *= 0.8 + 0.4 * (d3 * 0.5 + d1 * 0.3 + d2 * 0.2);
}
#endif

// Ağaç çizilmeyen yerde (dairenin dışı, ağaçlar kapalı ya da piksel altı) orman, ağaçların ortalama
// tac rengiyle örtülür; kümeler gürültüyle. Daire kenarında ağaçların seyrelmesiyle örtüşür. Çevre
// arazisinde de aynı kural: orada ağaç ancak bakılan nokta yakınsa dikilir.
{
  float fO = smoothstep(0.75, 1.0, vOrman);
  float fM = (1.0 - fO) * smoothstep(0.3, 0.55, vOrman);
  float agacsiz = max(smoothstep(0.55, 1.0, length(yp - uAgacMerkez) / max(uAgacYaricap, 1e-3)),
                      smoothstep(0.012, 0.03, length(fwidth(yp))));
  float tacOrtu = (fO * (0.62 + 0.3 * n2) + fM * 0.3) * agacsiz;
  renk = mix(renk, vec3(0.034, 0.064, 0.027) * (0.85 + 0.3 * n3), tacOrtu);
}

// Arazi ayrıntısı: dik yamaçta katmanlı kaya. Eğim 30 m yükseklikten (örgünün 75 m normali
// kayayı bulanık şeritlere yayıyordu); sahne abartısıyla aynı ölçekte
float egimInce = 1.0 - inversesqrt(1.0 + dot(zeminEgim, zeminEgim) * 4.0);
float egimK = mix(vEgim, egimInce, ince);
// Kaya parçalı ve keskin kenarlı: eğim yalnız olasılığı verir, sınırı ince gürültü çizer (dar eşik)
float kayaAlan = egimK + (n2 - 0.5) * 0.14 + (n3 - 0.5) * 0.12 + (d3 - 0.5) * 0.1;
float kayaW = max(fwidth(kayaAlan), 0.012);
float kaya = smoothstep(0.32 - kayaW, 0.32 + kayaW, kayaAlan);
float katman = 0.92 + 0.08 * sin(vGurultuY * 80.0 + n1 * 14.0 + n2 * 6.0);
renk = mix(renk, vec3(0.42, 0.32, 0.21) * katman * (0.7 + 0.35 * n3 + 0.25 * d1), kaya * 0.5);

// Açık alan (ot, tarla, seyrek maki): güneşe bakan yamaç ve sırtta kuru altın sarısı, gölgeli
// yamaçta serin ve koyu. Yönelim 30 m yamacın güneşe düz zeminden ne kadar fazla baktığıdır.
vec3 gy = normalize(uGunesYonu);
vec3 zn = normalize(vec3(-zeminEgim.x * 2.0, 1.0, -zeminEgim.y * 2.0));
float yonelim = clamp((dot(zn, gy) - gy.y) * 2.5, -1.0, 1.0);
float acik = 1.0 - smoothstep(0.3, 0.8, vOrman);
float altin = clamp(max(yonelim, 0.0) + max(-oyuk, 0.0) * 0.7, 0.0, 1.0);
// Ton parlaklığı değiştirmez (ışıklı yamaç parlama eşiğinin altında kalsın), yalnız sarıya çeker
renk *= mix(vec3(1.0), vec3(1.1, 0.98, 0.72), altin * acik * (1.0 - uGece));
renk *= mix(vec3(1.0), vec3(0.8, 0.84, 0.93), max(-yonelim, 0.0) * acik);

// Orman altı: tac gölgesi, koyu ve ince benekli (iğne döküntüsü); ağaçlar arası kesintisiz okunur
float ormanGolge = smoothstep(0.4, 0.95, vOrman);
float dokuntu = smoothstep(0.55, 0.8, n2 * 0.5 + n3 * 0.5) * vOrman;
renk *= (1.0 - 0.15 * ormanGolge) * (1.0 - 0.15 * dokuntu);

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
float modelde = step(0.999, vYandi);

// Tutuşma olasılığı: modelin önümüzdeki 12 saatte yakması beklenen yer, tohum oranıyla
float ileri = -yas;
if (ileri > 0.0 && ileri < 12.0) renk *= mix(vec3(1.0), vec3(1.5, 0.82, 0.55), uOlasilik * modelde * vOlasilik * pow(1.0 - ileri / 12.0, 1.2));

// Cephenin önünde ısıdan kavrulan bitki: yeşil solar, kahverengileşir
float kavrulma = (1.0 - step(0.0, yas)) * smoothstep(2.5, 0.0, ileri) * modelde * uYayilim;
renk = mix(renk, renk * vec3(0.72, 0.5, 0.32), kavrulma * 0.8);

// Yanmış alan (model): örtüden bağımsız kömür siyahı ile koyu kızıl kahve; uzaktan bir bütün
// olarak okunsun. Ormanlık yanık daha kara (kömürleşmiş tac), açık alan daha kızıl. Orman altı
// zeminden (yaklaşık 0,09 doğrusal) belirgin biçimde daha koyu ve daha kızıl kalır.
float yandi = step(0.0, yas) * modelde;
float yb = n2 * 0.65 + n3 * 0.35;
vec3 kara = mix(vec3(0.04, 0.02, 0.014), vec3(0.15, 0.045, 0.024), smoothstep(0.25, 0.7, yb));
kara *= mix(1.1, 0.85, vOrman);
// İlk saatlerde kor kızılı
kara = mix(kara, vec3(0.2, 0.05, 0.018), smoothstep(5.0, 0.0, yas) * 0.5);
// Zamanla kül: önce lekeler, sonra yüzey gri kahveye açılır
float kulYasi = smoothstep(8.0, 96.0, yas);
float kulLeke = smoothstep(0.55, 0.8, n3 * 0.7 + n1 * 0.3);
kara = mix(kara, vec3(0.2, 0.175, 0.155), clamp(kulLeke * 0.5 + kulYasi * 0.35, 0.0, 0.7) * smoothstep(1.0, 6.0, yas));
renk = mix(renk, kara, yandi * uYayilim * (1.0 - suM));

// Eğrilik gölgesi: dereler koyu, sırtlar hafif açık (yanıkta da kabartma okunsun)
renk *= (1.0 - 0.34 * max(oyuk, 0.0) + 0.1 * max(-oyuk, 0.0) * (1.0 - yandi)) * (1.0 - suM) + suM;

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
float ikisiDe = modelde * step(0.999, vFirmsVar);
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
// Su dalgaları ve kara mikro kabartısı: yükseklik alanının ekran türevlerinden normal bozma
// (Mikkelsen 2010, three.js bumpmap ile aynı yöntem); ek gürültü okuması gerekmez.
{
  float kabarti = (suM > 0.01 ? suDalga(yp, uZaman) * 0.00025 * suM : 0.0) + ((n2 * 0.7 + n3 * 0.3) * (0.0016 + 0.003 * vOrman) + (d3 * 1.6 + d1 * 0.8 + d2 * 0.35) * 0.0011 * (1.0 + 1.5 * kaya)) * (1.0 - suM);
  vec3 sx = dFdx(-vViewPosition);
  vec3 sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal);
  vec3 r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(kabarti) * r1 + dFdy(kabarti) * r2);
  normal = normalize(abs(det) * normal - grad);
  // 30 m eğim ışığa girer (gerçeğinden biraz dik: sırt ve yamaç keskin okunsun); 2B'de de
  // sırtlar seçilsin diye en az 1,1 abartı kalır
  float abarti = max(3.3 * uKabartma, 1.1);
  vec3 zeminNormali = normalize(vec3(-zeminEgim.x * abarti, 1.0, -zeminEgim.y * abarti));
  normal = normalize(mix(normal, (viewMatrix * vec4(zeminNormali, 0.0)).xyz, ince * (1.0 - suM)));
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
float parca = smoothstep(0.22, 0.68, yGurultu(np * 2.6 + 3.7));
// Etkin cephenin parlayan kenarı: dar, ama uzaktan da en az birkaç piksel kalsın diye genişliği
// ekranda bir pikselin kapsadığı varış süresine göre büyür
float pikselSaat = fwidth(vToa);
float cepheDar = yandi * exp(-max(yas, 0.0) / max(0.28, pikselSaat * 2.5)) * (0.55 + 0.45 * parca);
float cepheGenis = yandi * exp(-max(yas, 0.0) / max(0.85, pikselSaat * 5.0)) * (0.35 + 0.65 * parca);
float kor = yandi * smoothstep(10.0, 0.0, yas) * smoothstep(0.62, 0.84, n3 * 0.7 + n2 * 0.3) * (0.45 + 0.55 * parca);
vec3 cepheRengi = vec3(1.0, 0.52, 0.1) * cepheDar * (1.35 + 1.4 * n3) + vec3(1.0, 0.22, 0.03) * (cepheGenis * (0.7 + 1.0 * n3) + kor * 0.75);
totalEmissiveRadiance += cepheRengi * uYayilim;
// Alevin yere vuran ışığı: cephenin iki yanında, titreyerek; zemin rengiyle çarpılır, gece güçlenir
float atesIsigi = modelde * exp(-abs(yas) / 0.75) * (0.7 + 0.5 * yGurultu(yp * 5.0 + uZaman * 0.8));
totalEmissiveRadiance += renk * vec3(1.0, 0.42, 0.14) * atesIsigi * (0.45 + 1.6 * uGece) * uYayilim;`,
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
// Yanmış ağaçlar alçalır (yanık yamaç siyah çubuk tarağına dönmesin); yarısına yakını tümden çöker
float cokme = step(fract(sin(vFaz * 0.0137) * 43758.5453), 0.45);
transformed.xz *= mix(1.0, (1.0 - 0.7 * aTac) * (1.0 - cokme), yanik);
transformed.y *= mix(1.0, 0.4 * (1.0 - cokme), yanik);`,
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
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.07, 0.06), yandi);`,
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
