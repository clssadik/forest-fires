"""Model ızgarasının çevresindeki gerçek arazi (yalnızca 3B sahnenin görünümü).

Ortak ızgaranın dışı için kaba Copernicus DEM ve gerçek renkli Sentinel-2 mozaiği üretir. Model,
doğrulama ve sayılar bu veriyi görmez. Uzak karolar tümüyle indirilmez: bulutta duran COG'ların
küçültülmüş düzeyleri okunur.

Çıktılar `data/islenmis/<ad>/` altında:
- cevre_yukseklik.bin: int16 küçük-sonlu, satır sırasıyla (m, deniz 0)
- uydu_cevre.dds, uydu_cevre.jpg: gerçek renkli görüntü (jpg yarı çözünürlükte, yedek)
- cevre.json: boyutlar (km)
"""

import json
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from pystac_client import Client
from rasterio.errors import RasterioIOError
from rasterio.warp import Resampling, reproject

from orman.ayarlar import ISLENMIS_VERI_DIZINI
from orman.izgara import Izgara, kaba_carpan
from orman.senaryo import Senaryo
from orman.veri import doku
from orman.veri.dem import karo_kodlari, karo_url
from orman.veri.uydu_goruntusu import BANTLAR, DENIZ_RENGI, denizi_boya, gercek_renk
from orman.veri.yanmis_alan import (
    GDAL_AYARLARI,
    KOLEKSIYON,
    SAHNELER,
    SCL,
    STAC_URL,
    mozaikle,
    yansima_ayari,
)

log = logging.getLogger(__name__)

MARJ_M = 100_000.0  # ızgara kenarından dışarı; sahnenin sisi bu mesafeden önce kapanır
YUKSEKLIK_M = 300.0
GORUNTU_M = 80.0  # B02-B04 COG'larının ×8 küçültülmüş düzeyi
DEM_KUCULTME = 4  # 30 m karo → yaklaşık 120 m
GORUNTU_KUCULTME = 8
SCL_KUCULTME = 4  # SCL 20 m
BULUT_SCL = (0, 1, 3, 8, 9, 10)
ARAMA_GUNU = 40  # ilk tarihten geriye; bir yörüngenin kapsamadığı yerler komşu geçişlerden dolar
KARO_BASINA_SAHNE = 6  # yörünge kenarındaki karolar kısmi; aynı yörünge boşluğu doldurmaz
EN_COK_BULUT = 30
ES_ZAMANLI = 6


def genis_izgara(izgara: Izgara, hucre: float) -> Izgara:
    """Olay paketinin kaba kutusunu `MARJ_M` genişleten ızgara; merkez aynı kalır."""
    k = kaba_carpan(izgara.sekil)
    kaba = izgara.cozunurluk * k
    t = izgara.transform
    return Izgara(
        ad=izgara.ad,
        crs=izgara.crs,
        transform=Affine(hucre, 0, t.c - MARJ_M, 0, -hucre, t.f + MARJ_M),
        genislik=round((izgara.genislik // k * kaba + 2 * MARJ_M) / hucre),
        yukseklik=round((izgara.yukseklik // k * kaba + 2 * MARJ_M) / hucre),
    )


def _kucult_oku(href: str, kucultme: int) -> tuple[np.ndarray, Affine, str, float | None]:
    """Uzak COG'u küçültülmüş düzeyinden okur."""
    with rasterio.Env(**GDAL_AYARLARI), rasterio.open(href) as ds:
        s, c = ds.height // kucultme, ds.width // kucultme
        veri = ds.read(1, out_shape=(s, c), resampling=Resampling.average)
        transform = ds.transform * Affine.scale(ds.width / c, ds.height / s)
        return veri, transform, ds.crs, ds.nodata


def _yansit(veri, transform, crs, hedef: Izgara, yontem: Resampling) -> np.ndarray:
    sonuc = np.full(hedef.sekil, np.nan, dtype="float32")
    reproject(
        source=veri.astype("float32"),
        destination=sonuc,
        src_transform=transform,
        src_crs=crs,
        src_nodata=np.nan,
        dst_transform=hedef.transform,
        dst_crs=hedef.crs,
        dst_nodata=np.nan,
        resampling=yontem,
    )
    return sonuc


def _dem_karosu(kod: str, hedef: Izgara) -> np.ndarray | None:
    try:
        veri, transform, crs, _ = _kucult_oku(karo_url(kod), DEM_KUCULTME)
    except RasterioIOError:  # 404: açık deniz karosu yok
        return None
    return _yansit(veri, transform, crs, hedef, Resampling.bilinear)


def cevre_yuksekligi(izgara: Izgara) -> np.ndarray:
    """Geniş kutunun yüksekliği (m, int16); DEM karosu olmayan yer deniz sayılır."""
    hedef = genis_izgara(izgara, YUKSEKLIK_M)
    kodlar = karo_kodlari(hedef.wgs84_sinirlari())
    with ThreadPoolExecutor(ES_ZAMANLI) as havuz:
        karolar = [k for k in havuz.map(lambda k: _dem_karosu(k, hedef), kodlar) if k is not None]
    if not karolar:
        raise RuntimeError(f"{izgara.ad}: çevre için DEM karosu bulunamadı.")
    return np.round(np.nan_to_num(mozaikle(karolar), nan=0.0)).astype("<i2")


def secili_sahneler(sahneler: list, ilk_tarih: str, karo_basina: int = KARO_BASINA_SAHNE) -> list:
    """Karo başına en az bulutlu sahneler; iç görüntüyle aynı gün olanlar öne alınır."""
    karolar: dict[str, list] = {}
    for s in sahneler:
        karolar.setdefault(s.properties.get("grid:code", s.id), []).append(s)

    def bulut(s) -> float:
        return s.properties.get("eo:cloud_cover", 100.0)

    secilen = [s for k in karolar.values() for s in sorted(k, key=bulut)[:karo_basina]]
    return sorted(secilen, key=lambda s: (s.datetime.date().isoformat() != ilk_tarih, bulut(s)))


def _sahne_renkleri(sahne, hedef: Izgara) -> np.ndarray:
    """Sahnenin yansıması hedef ızgarada (3, satır, sütun); bulutlar NaN."""
    scl, _, crs, _ = _kucult_oku(sahne.assets[SCL].href, SCL_KUCULTME)
    temiz = np.where(np.isin(scl, BULUT_SCL), np.nan, 1.0)
    bantlar = []
    for bant in BANTLAR:
        dn, t, crs, nodata = _kucult_oku(sahne.assets[bant].href, GORUNTU_KUCULTME)
        ayar = yansima_ayari(
            sahne.properties, (sahne.assets[bant].extra_fields.get("raster:bands") or [{}])[0]
        )
        yansima = (dn * ayar[0] + ayar[1]).astype("float32")
        if nodata is not None:
            yansima[dn == nodata] = np.nan
        yansima *= temiz[: yansima.shape[0], : yansima.shape[1]]
        bantlar.append(_yansit(yansima, t, crs, hedef, Resampling.average))
    return np.stack(bantlar)


def cevre_mozaigi(senaryo: Senaryo) -> np.ndarray:
    """Geniş kutunun yansıma mozaiği (3, satır, sütun)."""
    izgara = senaryo.izgara
    hedef = genis_izgara(izgara, GORUNTU_M)
    ilk = SAHNELER[senaryo.ad].once[0]
    arama = Client.open(STAC_URL).search(
        collections=[KOLEKSIYON],
        bbox=hedef.wgs84_sinirlari(),
        datetime=f"{ilk - timedelta(days=ARAMA_GUNU):%Y-%m-%d}/{ilk:%Y-%m-%d}",
        query={"eo:cloud_cover": {"lt": EN_COK_BULUT}},
    )
    sahneler = secili_sahneler(list(arama.items()), ilk.isoformat())
    log.info("%s: çevre için %d sahne", izgara.ad, len(sahneler))
    sonuc = np.full((3, *hedef.sekil), np.nan, dtype="float32")
    for i in range(0, len(sahneler), ES_ZAMANLI):
        with ThreadPoolExecutor(ES_ZAMANLI) as havuz:
            parcalar = list(
                havuz.map(lambda s: _sahne_renkleri(s, hedef), sahneler[i : i + ES_ZAMANLI])
            )
        for parca in parcalar:
            bos = np.isnan(sonuc)
            sonuc[bos] = parca[bos]
        if not np.isnan(sonuc).any():
            break
    log.info("%s: boş kalan oran %.4f", izgara.ad, float(np.isnan(sonuc[0]).mean()))
    return sonuc


def hazirla(senaryo: Senaryo) -> dict[str, Path]:
    izgara = senaryo.izgara
    d = ISLENMIS_VERI_DIZINI / izgara.ad
    d.mkdir(parents=True, exist_ok=True)
    yukseklik = cevre_yuksekligi(izgara)
    mozaik = cevre_mozaigi(senaryo)
    rgb = gercek_renk(mozaik)
    # Yükseklik kaba ızgarada; görüntü ızgarasına en yakın hücreyle yayılır.
    goruntu = genis_izgara(izgara, GORUNTU_M)
    satir = (np.arange(goruntu.yukseklik) * GORUNTU_M / YUKSEKLIK_M).astype(int)
    sutun = (np.arange(goruntu.genislik) * GORUNTU_M / YUKSEKLIK_M).astype(int)
    deniz = (
        yukseklik[
            np.ix_(satir.clip(max=yukseklik.shape[0] - 1), sutun.clip(max=yukseklik.shape[1] - 1))
        ]
        <= 0
    )
    rgb = denizi_boya(rgb, deniz, GORUNTU_M)
    rgb[:, np.isnan(mozaik[0])] = np.array(DENIZ_RENGI, dtype=np.uint8)[:, None]  # bulutlu kalanlar
    yollar = {
        "cevre_yukseklik": d / "cevre_yukseklik.bin",
        "uydu_cevre": d / "uydu_cevre.dds",
        "uydu_cevre_yedek": d / "uydu_cevre.jpg",
        "cevre_bilgisi": d / "cevre.json",
    }
    yollar["cevre_yukseklik"].write_bytes(yukseklik.tobytes())
    yollar["uydu_cevre"].write_bytes(doku.bc1_dds(rgb))
    yollar["uydu_cevre_yedek"].write_bytes(doku.jpeg(doku.yariya_indir(rgb)))
    bilgi = {
        "satir": yukseklik.shape[0],
        "sutun": yukseklik.shape[1],
        "hucre_km": YUKSEKLIK_M / 1000,
        "goruntu_genislik_km": rgb.shape[2] * GORUNTU_M / 1000,
        "goruntu_yukseklik_km": rgb.shape[1] * GORUNTU_M / 1000,
    }
    yollar["cevre_bilgisi"].write_text(json.dumps(bilgi))
    return yollar
