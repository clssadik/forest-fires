/**
 * Geliştirme setindeki 10 gerçek orman yangınının harita meta verisi (backend/src/orman/senaryo.py → SENARYOLAR).
 * Alan, süre ve Sørensen `orman-dogrula <ad>` raporundan (dogrulama/rapor.json, model_v1 bitiş) alındı.
 */

export interface YanginMeta {
  ad: string
  baslik: string
  konum: string
  tarih: string
  enlem: number
  boylam: number
  /** Sentinel-2 dNBR ile ölçülen gerçek yanmış alan (ha) */
  yanmisHa: number
  /** Tutuşmadan simülasyon bitişine kadar geçen süre (saat) */
  sureSaat: number
  /** Model v1 bitişte Sørensen (yüzde) */
  sorensen: number
}

export const YANGINLAR_META: readonly YanginMeta[] = [
  {
    ad: 'manavgat_2021',
    baslik: 'Manavgat 2021',
    konum: 'Manavgat, Antalya',
    tarih: '28 Temmuz 2021',
    enlem: 36.9313,
    boylam: 31.3838,
    yanmisHa: 53385,
    sureSaat: 159,
    sorensen: 67.5,
  },
  {
    ad: 'marmaris_2022',
    baslik: 'Marmaris 2022',
    konum: 'Marmaris, Muğla',
    tarih: '21 Haziran 2022',
    enlem: 36.8529,
    boylam: 28.0941,
    yanmisHa: 4513,
    sureSaat: 61,
    sorensen: 73.0,
  },
  {
    ad: 'canakkale_2023',
    baslik: 'Çanakkale 2023',
    konum: 'Damyeri, Çanakkale',
    tarih: '22 Ağustos 2023',
    enlem: 40.1409,
    boylam: 26.5641,
    yanmisHa: 3996,
    sureSaat: 51,
    sorensen: 35.5,
  },
  {
    ad: 'izmir_2024',
    baslik: 'İzmir 2024',
    konum: 'Karşıyaka, İzmir',
    tarih: '15 Ağustos 2024',
    enlem: 38.5274,
    boylam: 27.1805,
    yanmisHa: 2884,
    sureSaat: 48,
    sorensen: 52.6,
  },
  {
    ad: 'mersin_2021',
    baslik: 'Mersin 2021',
    konum: 'Aydıncık, Mersin',
    tarih: '28 Temmuz 2021',
    enlem: 36.2387,
    boylam: 33.2473,
    yanmisHa: 7151,
    sureSaat: 69,
    sorensen: 62.7,
  },
  {
    ad: 'hatay_2020',
    baslik: 'Hatay 2020',
    konum: 'Belen, Hatay',
    tarih: '9 Ekim 2020',
    enlem: 36.5349,
    boylam: 36.1386,
    yanmisHa: 1582,
    sureSaat: 29,
    sorensen: 55.2,
  },
  {
    ad: 'adana_2021',
    baslik: 'Adana 2021',
    konum: 'Aladağ, Adana',
    tarih: '28 Temmuz 2021',
    enlem: 37.3693,
    boylam: 35.4612,
    yanmisHa: 3488,
    sureSaat: 44,
    sorensen: 32.4,
  },
  {
    ad: 'bolu_2024',
    baslik: 'Bolu 2024',
    konum: 'Göynük, Bolu',
    tarih: '15 Ağustos 2024',
    enlem: 40.3761,
    boylam: 30.9658,
    yanmisHa: 3223,
    sureSaat: 50,
    sorensen: 46.8,
  },
  {
    ad: 'manisa_2024',
    baslik: 'Manisa 2024',
    konum: 'Gördes / Salihli, Manisa',
    tarih: '14 Ağustos 2024',
    enlem: 38.8334,
    boylam: 28.0964,
    yanmisHa: 5214,
    sureSaat: 91,
    sorensen: 23.8,
  },
  {
    ad: 'koycegiz_2021',
    baslik: 'Köyceğiz 2021',
    konum: 'Köyceğiz, Muğla',
    tarih: '29 Temmuz 2021',
    enlem: 36.9888,
    boylam: 28.7296,
    yanmisHa: 9897,
    sureSaat: 292,
    sorensen: 35.0,
  },
]
