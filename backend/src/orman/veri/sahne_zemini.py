"""3B sahnenin zemini: karenin ince yükseklik dokusu.

Yalnızca görünüm içindir; model, doğrulama ve sayılar bunu görmez. Kare içinde zeminin rengi
modelin kaba ızgarasından gelir; ince yükseklik yalnızca ışığı ve eğimi verir. Karenin dışındaki
çevre tamamen yapaydır (ön yüzde üretilir, 2026-12-05 kullanıcı kararı): gerçek DEM ya da örtü
okunmaz.

Çıktılar `data/islenmis/<ad>/` altında (satır sırasıyla, küçük-sonlu):
- zemin_yukseklik.bin: 30 m, float16, metre
- sahne.json: boyutlar
"""

import json
from pathlib import Path

import numpy as np
import rasterio

from orman.ayarlar import ISLENMIS_VERI_DIZINI
from orman.izgara import Izgara, kaba_carpan
from orman.senaryo import Senaryo

# Eski sürümlerin ürettiği gerçek çevre dosyaları; artık kullanılmıyor, `hazirla` siler.
ESKI_DOSYALAR = ("cevre_1.bin", "cevre_2.bin", "cevre_yukseklik.bin", "zemin_1.bin", "zemin_2.bin")


def kaba_kutu_izgarasi(izgara: Izgara) -> Izgara:
    """Model ızgarasının kaba kutuya kırpılmışı: sahnenin karesiyle aynı alan, aynı hücre."""
    k = kaba_carpan(izgara.sekil)
    return Izgara(
        ad=izgara.ad,
        crs=izgara.crs,
        transform=izgara.transform,
        genislik=izgara.genislik // k * k,
        yukseklik=izgara.yukseklik // k * k,
    )


def hazirla(senaryo: Senaryo) -> dict[str, Path]:
    izgara = senaryo.izgara
    d = ISLENMIS_VERI_DIZINI / izgara.ad
    d.mkdir(parents=True, exist_ok=True)

    kare = kaba_kutu_izgarasi(izgara)
    with rasterio.open(d / "yukseklik.tif") as ds:
        yukseklik = ds.read(1)[: kare.yukseklik, : kare.genislik]

    yollar = {"zemin_yukseklik.bin": d / "zemin_yukseklik.bin", "sahne.json": d / "sahne.json"}
    yollar["zemin_yukseklik.bin"].write_bytes(
        np.where(yukseklik == -9999, 0, yukseklik).astype("<f2").tobytes()
    )
    yollar["sahne.json"].write_text(
        json.dumps({"zemin": {"satir": kare.yukseklik, "sutun": kare.genislik}})
    )
    for ad in ESKI_DOSYALAR:
        (d / ad).unlink(missing_ok=True)
    return yollar
