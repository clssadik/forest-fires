import { Color } from 'three'
import { fbm, yumusakBasamak } from '../model/gurultu'

/**
 * Ağaçların araziye göre yerleşimi (saf işlevler). Orman örtüsü her yerde aynı sıklıkta
 * serpilmez: vadi ve derelerde, gölgeli (kuzey ve doğuya bakan) yamaçlarda sık ve kesintisiz bir
 * taç örtüsü, sırtlarda ve dik kayalık yamaçlarda seyrek. Gürültü yalnızca küçük koruluklar açar
 * (birkaç yüz metre), büyük lekeler değil.
 */

type Yukseklik = (x: number, z: number) => number

/**
 * Vadi değeri −1 (sırt) … 1 (vadi tabanı, dere yatağı): komşu yüksekliklerin ortalamasıyla
 * noktanın farkı, iki ölçekte (dar dere ~250 m, geniş vadi ~900 m).
 */
export function vadiDegeri(yukseklikM: Yukseklik, x: number, z: number) {
  const h = yukseklikM(x, z)
  const fark = (r: number) =>
    (yukseklikM(x + r, z) + yukseklikM(x - r, z) + yukseklikM(x, z + r) + yukseklikM(x, z - r)) / 4 - h
  const v = fark(0.25) / 18 + fark(0.9) / 55
  return Math.min(Math.max(v, -1), 1)
}

/**
 * Gölge payı 0–1: yamacın güneşten ne kadar uzak baktığı. Kuzeydoğu en gölgeli, güneybatı en
 * güneşli; düzlükte etkisiz.
 */
export function golgePayi(egim: number, baki: number) {
  const yon = 0.5 + 0.5 * Math.cos(((baki - 30) * Math.PI) / 180)
  return yon * yumusakBasamak(4, 20, egim)
}

/**
 * Araziden gelen sıklık çarpanı (ortalama ~1): vadide ~1,8, sırtta ~0,35; gölgeli yamaç ×1,4'e
 * kadar, güneşli yamaç ×0,8'e kadar; 30°'den dik kayalık yamaçta azalır.
 */
export function araziSikligi(egim: number, baki: number, vadi: number) {
  let c = vadi >= 0 ? 1 + 0.8 * vadi : 1 + 0.65 * vadi
  c *= 0.8 + 0.6 * golgePayi(egim, baki)
  c *= 1 - 0.65 * yumusakBasamak(30, 48, egim)
  return c
}

/** Küçük koruluk ve açıklık gürültüsü (ortalama ~1, ölçek ~300 m). */
export function korulukCarpani(g: (x: number, y: number) => number, x: number, z: number) {
  return 0.45 + 1.1 * yumusakBasamak(-0.45, 0.45, fbm(g, x / 0.3, z / 0.3, 2))
}

/**
 * Ağaç ton çarpanları koyudan açığa (köşe rengiyle çarpılır): birkaç yeşil, bir kısmı koyu.
 * `agacTonu` vadi ve gölgede koyu uca, güneşli sırtta açık uca kayar.
 */
export const TONLAR = [
  '#8f9a86',
  '#a3ae95',
  '#b4c0a2',
  '#c7cfb2',
  '#d4dcc4',
  '#e1e8cf',
  '#eef0d8',
  '#f7f2dc',
  '#ffffff',
].map((c) => new Color(c))

/** `karanlik` 0–1 (gölge ve vadi), `r` rastgele 0–1; dönen değer `TONLAR` indeksidir. */
export function tonIndeksi(karanlik: number, r: number) {
  const t = Math.min(Math.max(0.75 * r + 0.45 * (1 - karanlik) - 0.1, 0), 0.9999)
  return Math.floor(t * TONLAR.length)
}
