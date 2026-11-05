"""Yangın öncesi gerçek renkli uydu görüntüsü (3B sahnenin zemini).

Kaynak: dNBR ile aynı Sentinel-2 L2A geçişleri (`yanmis_alan.SAHNELER`, "önce" dönemi); B04, B03
ve B02 bantları (10 m). Yalnızca görünüm içindir, modele ve doğrulamaya girmez.

Görüntü Olay paketinin kaba ızgarasıyla aynı kutuyu kaplar, böylece sahnede (x, z) konumundan
doğrudan doku koordinatı çıkar. BC1 sıkıştırmayla Manavgat ekran kartında yaklaşık 17 MB tutar;
sıkıştırmasız 186 MB tutardı.

Çıktılar `data/islenmis/<ad>/` altında: uydu.dds ve bu sıkıştırmayı desteklemeyen ekran kartları
için yarı çözünürlükte uydu.jpg
"""

from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from rasterio.warp import Resampling, reproject
from scipy.ndimage import distance_transform_edt

from orman.ayarlar import HAM_VERI_DIZINI, ISLENMIS_VERI_DIZINI
from orman.izgara import Izgara, kaba_carpan
from orman.senaryo import Senaryo
from orman.veri import doku
from orman.veri.yanmis_alan import (
    SAHNELER,
    _sahneleri_bul,
    _sahneyi_indir,
    _yansima_oku,
    mozaikle,
    yansima_ayari,
)

BANTLAR = ("red", "green", "blue")  # Earth Search v1 varlık adları (B04, B03, B02)
CIKTI_M = 10.0
BEYAZ_YANSIMA = 0.30  # bu yansıma tam beyaz olur; kara yüzeyleri nadiren geçer
GAMA = 1 / 1.6  # koyu orman ve vadiler açılsın
# Açık denizde güneş parıltısı sahneden sahneye değişir ve mozaikte kare kare görünür; bu yüzden
# kıyıdan uzakta tek renk kullanılır. Sığ kıyı suyu görüntüden gelir.
DENIZ_RENGI = (22, 48, 78)
KIYI_GECISI_M = 3000.0


def goruntu_izgarasi(izgara: Izgara) -> Izgara:
    """Olay paketinin kaba ızgarasıyla aynı kutu, `CIKTI_M` hücreyle."""
    k = kaba_carpan(izgara.sekil)
    hucre = izgara.cozunurluk * k
    t = izgara.transform
    return Izgara(
        ad=izgara.ad,
        crs=izgara.crs,
        transform=Affine(CIKTI_M, 0, t.c, 0, -CIKTI_M, t.f),
        genislik=round(izgara.genislik // k * hucre / CIKTI_M),
        yukseklik=round(izgara.yukseklik // k * hucre / CIKTI_M),
    )


def gercek_renk(rgb: np.ndarray) -> np.ndarray:
    """(3, satır, sütun) yansımayı sRGB uint8'e çevirir; NaN siyah olur."""
    oran = np.clip(np.nan_to_num(rgb, nan=0.0) / BEYAZ_YANSIMA, 0.0, 1.0)
    return np.round(oran**GAMA * 255).astype(np.uint8)


def denizi_boya(rgb: np.ndarray, deniz: np.ndarray, hucre_m: float) -> np.ndarray:
    """Kıyıdan `KIYI_GECISI_M` uzaklaştıkça denizi tek renge çeker. `deniz`: (satır, sütun) bool."""
    agirlik = np.clip(distance_transform_edt(deniz) * hucre_m / KIYI_GECISI_M, 0.0, 1.0)
    renk = np.array(DENIZ_RENGI, dtype=np.float32)[:, None, None]
    return np.round(rgb * (1 - agirlik) + renk * agirlik).astype(np.uint8)


def _deniz_maskesi(izgara: Izgara, hedef: Izgara) -> np.ndarray:
    """Model ızgarasının yüksekliğinden hedef ızgarada deniz (DEM'de deniz tam 0)."""
    with rasterio.open(ISLENMIS_VERI_DIZINI / izgara.ad / "yukseklik.tif") as ds:
        yukseklik = ds.read(1)
    deniz = np.zeros(hedef.sekil, dtype=np.uint8)
    reproject(
        source=(yukseklik <= 0).astype(np.uint8),
        destination=deniz,
        src_transform=izgara.transform,
        src_crs=izgara.crs,
        dst_transform=hedef.transform,
        dst_crs=hedef.crs,
        resampling=Resampling.nearest,
    )
    return deniz.astype(bool)


def _sahne_bandi(sahne, yol: Path, bant: str, hedef: Izgara) -> np.ndarray:
    """Bir bandın kırpmasını yansımaya çevirip hedef ızgaraya ortalama alarak oturtur."""
    ayar = yansima_ayari(
        sahne.properties, (sahne.assets[bant].extra_fields.get("raster:bands") or [{}])[0]
    )
    with rasterio.open(yol) as ds:
        transform, crs = ds.transform, ds.crs
    sonuc = np.full(hedef.sekil, np.nan, dtype="float32")
    reproject(
        source=_yansima_oku(yol, ayar),
        destination=sonuc,
        src_transform=transform,
        src_crs=crs,
        src_nodata=np.nan,
        dst_transform=hedef.transform,
        dst_crs=hedef.crs,
        dst_nodata=np.nan,
        resampling=Resampling.average,
    )
    return sonuc


def hazirla(senaryo: Senaryo) -> dict[str, Path]:
    """Yangın öncesi mozaiği üretir; ilk tarihte boş kalan yerler sonraki tarihlerle dolar."""
    izgara = senaryo.izgara
    hedef = goruntu_izgarasi(izgara)
    ham = HAM_VERI_DIZINI / izgara.ad / "sentinel2"
    katmanlar: dict[str, list[np.ndarray]] = {b: [] for b in BANTLAR}
    for tarih in SAHNELER[senaryo.ad].once:
        for sahne in _sahneleri_bul(izgara, tarih):
            yollar = _sahneyi_indir(sahne, izgara, ham, BANTLAR)
            for bant in BANTLAR:
                katmanlar[bant].append(_sahne_bandi(sahne, yollar[bant], bant, hedef))
        if all(k and not np.isnan(mozaikle(k)).any() for k in katmanlar.values()):
            break
    if not katmanlar[BANTLAR[0]]:
        raise RuntimeError(f"{izgara.ad}: yangın öncesi Sentinel-2 sahnesi bulunamadı.")

    rgb = gercek_renk(np.stack([mozaikle(katmanlar[b]) for b in BANTLAR]))
    rgb = denizi_boya(rgb, _deniz_maskesi(izgara, hedef), CIKTI_M)
    d = ISLENMIS_VERI_DIZINI / izgara.ad
    d.mkdir(parents=True, exist_ok=True)
    yollar = {"uydu": d / "uydu.dds", "uydu_yedek": d / "uydu.jpg"}
    yollar["uydu"].write_bytes(doku.bc1_dds(rgb))
    yollar["uydu_yedek"].write_bytes(doku.jpeg(doku.yariya_indir(rgb)))
    return yollar
