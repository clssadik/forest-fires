import { CompressedTexture, RGB_S3TC_DXT1_Format, type CompressedTextureMipmap, type WebGLRenderer } from 'three'

/** DDS dosyasından BC1 mip düzeyleri (backend/src/orman/veri/doku.py yazar). */
export function ddsDuzeyleri(dosya: ArrayBuffer): CompressedTextureMipmap[] {
  const baslik = new DataView(dosya, 0, 128)
  let yukseklik = baslik.getUint32(12, true)
  let genislik = baslik.getUint32(16, true)
  const adet = baslik.getUint32(28, true)
  const duzeyler: CompressedTextureMipmap[] = []
  let konum = 128
  for (let i = 0; i < adet; i++) {
    const uzunluk = Math.ceil(genislik / 4) * Math.ceil(yukseklik / 4) * 8
    duzeyler.push({ data: new Uint8Array(dosya, konum, uzunluk), width: genislik, height: yukseklik })
    konum += uzunluk
    genislik = Math.max(genislik >> 1, 1)
    yukseklik = Math.max(yukseklik >> 1, 1)
  }
  return duzeyler
}

/** Ekran kartı BC1 + sRGB okuyabiliyor mu; okuyamıyorsa yarı çözünürlüklü JPEG yedeği kullanılır. */
export const bc1Destegi = (gl: WebGLRenderer) =>
  gl.extensions.has('WEBGL_compressed_texture_s3tc') && gl.extensions.has('WEBGL_compressed_texture_s3tc_srgb')

export function bc1Dokusu(dosya: ArrayBuffer) {
  const duzeyler = ddsDuzeyleri(dosya)
  return new CompressedTexture(duzeyler, duzeyler[0].width, duzeyler[0].height, RGB_S3TC_DXT1_Format)
}
