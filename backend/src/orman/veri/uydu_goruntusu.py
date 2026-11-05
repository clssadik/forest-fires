"""Yangın öncesi gerçek renkli uydu görüntüsü (3B sahnenin zemini).

Kaynak: dNBR ile aynı Sentinel-2 L2A geçişleri (`yanmis_alan.SAHNELER`, "önce" dönemi); B04, B03
ve B02 bantları (10 m). Yalnızca görünüm içindir, modele ve doğrulamaya girmez.

Görüntü Olay paketinin kaba ızgarasıyla aynı kutuyu kaplar, böylece sahnede (x, z) konumundan
doğrudan doku koordinatı çıkar. Çözünürlük bellek için 20 m'de tutulur: Manavgat'ta ekran kartında
yaklaşık 34 MB, 10 m'de 186 MB.

Çıktı: `data/islenmis/<ad>/uydu.jpg`
"""

import warnings
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from rasterio.errors import NotGeoreferencedWarning
from rasterio.io import MemoryFile
from rasterio.warp import Resampling, reproject

from orman.ayarlar import HAM_VERI_DIZINI, ISLENMIS_VERI_DIZINI
from orman.izgara import Izgara, kaba_carpan
from orman.senaryo import Senaryo
from orman.veri.yanmis_alan import (
    SAHNELER,
    _sahneleri_bul,
    _sahneyi_indir,
    _yansima_oku,
    mozaikle,
    yansima_ayari,
)

BANTLAR = ("red", "green", "blue")  # Earth Search v1 varlık adları (B04, B03, B02)
CIKTI_M = 20.0
BEYAZ_YANSIMA = 0.30  # bu yansıma tam beyaz olur; kara yüzeyleri nadiren geçer
GAMA = 1 / 1.6  # koyu orman ve vadiler açılsın
JPEG_KALITESI = 88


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


def _jpeg(rgb: np.ndarray) -> bytes:
    # Konum bilgisi sahne koordinatından geliyor; JPEG'in coğrafi bilgi taşımaması beklenen durum.
    warnings.filterwarnings("ignore", category=NotGeoreferencedWarning)
    with MemoryFile() as dosya:
        with dosya.open(
            driver="JPEG",
            width=rgb.shape[2],
            height=rgb.shape[1],
            count=3,
            dtype="uint8",
            QUALITY=JPEG_KALITESI,
        ) as ds:
            ds.write(rgb)
        return dosya.read()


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
    yol = ISLENMIS_VERI_DIZINI / izgara.ad / "uydu.jpg"
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_bytes(_jpeg(rgb))
    return {"uydu_goruntusu": yol}
