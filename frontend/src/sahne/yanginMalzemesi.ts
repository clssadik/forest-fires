import { Color, Vector2, Vector3, type Texture, type WebGLProgramParametersWithUniforms } from 'three'
import { DOKU_GURULTU_GLSL, gurultuDokusu } from './gurultuDokusu'
import { HATA_RENKLERI, RAMPALAR, rampaGlsl, renkGlsl } from './tematikRenkler'

/**
 * Arazi ve ağaç malzemelerinin ortak yangın gölgelendiricisi. Her köşe/örnek
 * bir model varış zamanı (aToa, tutuşmadan sonra saat) taşır; global zaman `uT`
 * değiştikçe yalnızca uniform güncellenir, geometri yeniden kurulmaz.
 *
 * Arazi köşesi ayrıca gerçek yanık oranını (aGercek, Sentinel-2 dNBR), modelin yanma
 * olasılığını (aOlasilik), FIRMS varışını (aFirms, aFirmsVar), yanma şiddetini (aSiddet),
 * örtü rengini (aOrtuRengi) ve köşenin modelde hiç yanıp yanmadığını
 * (aYandi) taşır.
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
}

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
 * Köşe nitelikleri `centroid` ile aktarılır: MSAA'da kısmen örtülen kenar pikselleri üçgenin dışındaki
 * piksel merkezinde değerlendirilir; yanmadı nöbetçisine (10.000 sa) dik sıçrayan varış zamanı orada
 * dışdeğerlenip sıfıra iniyor, yanık alanın dış kenarı tutuşma anından itibaren cephe gibi parlıyordu.
 */
const DEGISKENLER = ['Toa', 'Yandi', 'Gercek', 'Olasilik', 'Firms', 'FirmsVar', 'Siddet', 'Orman', 'Su']

/** Arazi örgüsünün taşıması gereken köşe nitelikleri (çevre arazisi bunları sabit değerle doldurur). */
export const ARAZI_NITELIKLERI = DEGISKENLER.map((d) => `a${d}`)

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

/** Arazi malzemesi için onBeforeCompile. */
export function araziGolgelendirici(s: WebGLProgramParametersWithUniforms) {
  Object.assign(s.uniforms, yanginUniformlari)
  s.vertexShader = s.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
${UNIFORM_GLSL}
${DEGISKENLER.map((d) => `attribute float a${d};\ncentroid varying float v${d};`).join('\n')}
attribute vec3 aOrtuRengi;
varying vec3 vOrtuRengi;
varying vec3 vDunya;
varying float vEgim;
varying float vGurultuY;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vGurultuY = transformed.y;
transformed.y *= uKabartma;
${DEGISKENLER.map((d) => `v${d} = a${d};`).join(' ')}
vOrtuRengi = aOrtuRengi;
vDunya = (modelMatrix * vec4(transformed, 1.0)).xyz;
vEgim = 1.0 - normal.y;`,
    )

  s.fragmentShader = s.fragmentShader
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
${DEGISKENLER.map((d) => `centroid varying float v${d};`).join('\n')}
varying vec3 vOrtuRengi;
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
vec3 renk = diffuseColor.rgb;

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
float c2 = 0.25 * (zH(hUv + vec2(5.0 * ad.x, 0.0)) + zH(hUv - vec2(5.0 * ad.x, 0.0)) + zH(hUv + vec2(0.0, 5.0 * ad.y)) + zH(hUv - vec2(0.0, 5.0 * ad.y))) - h0;
float oyuk = clamp((c1 * 1.4 + c2 * 0.45) / 14.0, -1.0, 1.0) * ince;

// Arazi ayrıntısı: dik yamaçta katmanlı kaya
float kaya = smoothstep(0.22, 0.42, vEgim + (n2 - 0.5) * 0.18);
float katman = 0.92 + 0.08 * sin(vGurultuY * 80.0 + n1 * 14.0 + n2 * 6.0);
renk = mix(renk, vec3(0.5, 0.44, 0.36) * katman * (0.85 + 0.3 * n3), kaya * 0.4);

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
  float kabarti = (suM > 0.01 ? suDalga(yp, uZaman) * 0.00025 * suM : 0.0) + (n2 * 0.7 + n3 * 0.3) * (0.0016 + 0.003 * vOrman) * (1.0 - suM);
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
