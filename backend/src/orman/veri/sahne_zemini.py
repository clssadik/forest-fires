"""3B sahnenin zemini: ince örtü ve yükseklik dokuları, çevredeki gerçek arazi.

Yalnızca görünüm içindir; model, doğrulama ve sayılar bunları görmez. Ön yüz zemini bu verilerden
piksel başına boyar: örtü oranları hangi yüzeyin nerede olduğunu, yükseklik ışığı ve eğimi verir.

Çıktılar `data/islenmis/<ad>/` altında (hepsi satır sırasıyla, küçük-sonlu):
- zemin_1.bin: 30 m, uint8 RGBA: orman, maki, tarım, su oranı
- zemin_2.bin: 60 m, uint8 RGBA: ot, yapı, çıplak, boş
- zemin_yukseklik.bin: 30 m, float16, metre
- cevre_1.bin, cevre_2.bin: 300 m, aynı kanallar; kutu ızgaradan 100 km taşar
- cevre_yukseklik.bin: 300 m, int16, metre, deniz 0
- sahne.json: boyutlar

Uzak karolar tümüyle indirilmez: bulutta duran COG'ların küçültülmüş düzeyleri okunur.
"""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from rasterio.errors import RasterioIOError
from rasterio.warp import Resampling, reproject

from orman.ayarlar import HAM_VERI_DIZINI, ISLENMIS_VERI_DIZINI
from orman.izgara import Izgara, kaba_carpan
from orman.senaryo import Senaryo
from orman.veri.arazi_ortusu import WORLDCOVER_URL, karo_adlari
from orman.veri.dem import karo_kodlari, karo_url

MARJ_M = 100_000.0  # ızgara kenarından dışarı; sahnenin sisi bu mesafeden önce kapanır
CEVRE_HUCRE_M = 300.0
DEM_KUCULTME = 4  # 30 m karo → yaklaşık 120 m
ORTU_KUCULTME = 8  # 10 m karo → yaklaşık 80 m
ES_ZAMANLI = 6
GDAL_AYARLARI = {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR"}

# Kanal sırası: zemin_1 ve zemin_2 dosyalarındaki sırayla aynı. WorldCover kodları.
KANALLAR: tuple[tuple[int, ...], ...] = (
    (10, 95),  # orman
    (20,),  # maki
    (40,),  # tarım
    (80,),  # su
    (30, 90, 100),  # ot
    (50,),  # yapı
    (60, 70),  # çıplak
)
SU_KANALI = 3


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


def ortu_oranlari(sinif: np.ndarray, transform, crs, hedef: Izgara) -> np.ndarray:
    """WorldCover sınıflarından hedef ızgarada kanal oranları (kanal, satır, sütun), 0..1."""
    sonuc = np.zeros((len(KANALLAR), *hedef.sekil), dtype="float32")
    for i, kodlar in enumerate(KANALLAR):
        reproject(
            source=np.isin(sinif, kodlar).astype("float32"),
            destination=sonuc[i],
            src_transform=transform,
            src_crs=crs,
            dst_transform=hedef.transform,
            dst_crs=hedef.crs,
            resampling=Resampling.average,
        )
    return sonuc


def denizi_isle(oran: np.ndarray, yukseklik: np.ndarray) -> np.ndarray:
    """DEM'de deniz olan yeri suya çevirir: açık denizde WorldCover karosu yoktur."""
    deniz = yukseklik <= 0
    oran = oran.copy()
    oran[:, deniz] = 0.0
    oran[SU_KANALI, deniz] = 1.0
    return oran


def rgba_dosyalari(oran: np.ndarray, boyut: int = 1) -> tuple[bytes, bytes]:
    """Oranları iki RGBA dosyasına böler; ikincisi `boyut` kat küçültülür (2 × 2 blok)."""
    bayt = np.round(np.clip(oran, 0.0, 1.0) * 255).astype(np.uint8)
    birinci = np.moveaxis(bayt[:4], 0, -1)
    ikinci = bayt[4:7]
    if boyut > 1:
        s, c = ikinci.shape[1] // boyut * boyut, ikinci.shape[2] // boyut * boyut
        ikinci = (
            ikinci[:, :s, :c]
            .reshape(3, s // boyut, boyut, c // boyut, boyut)
            .mean(axis=(2, 4))
            .round()
            .astype(np.uint8)
        )
    bos = np.zeros((1, *ikinci.shape[1:]), dtype=np.uint8)
    return birinci.tobytes(), np.moveaxis(np.concatenate([ikinci, bos]), 0, -1).tobytes()


def _kucult_oku(href: str, kucultme: int, yontem: Resampling):
    """Uzak COG'u küçültülmüş düzeyinden okur."""
    with rasterio.Env(**GDAL_AYARLARI), rasterio.open(href) as ds:
        s, c = ds.height // kucultme, ds.width // kucultme
        veri = ds.read(1, out_shape=(s, c), resampling=yontem)
        return veri, ds.transform * Affine.scale(ds.width / c, ds.height / s), ds.crs


def _dem_karosu(kod: str, hedef: Izgara) -> np.ndarray | None:
    try:
        veri, transform, crs = _kucult_oku(karo_url(kod), DEM_KUCULTME, Resampling.average)
    except RasterioIOError:  # açık deniz karosu yok
        return None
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
        resampling=Resampling.bilinear,
    )
    return sonuc


def cevre_yuksekligi(hedef: Izgara) -> np.ndarray:
    """Geniş kutunun yüksekliği (m, int16); DEM karosu olmayan yer deniz sayılır."""
    kodlar = karo_kodlari(hedef.wgs84_sinirlari())
    with ThreadPoolExecutor(ES_ZAMANLI) as havuz:
        karolar = [k for k in havuz.map(lambda k: _dem_karosu(k, hedef), kodlar) if k is not None]
    if not karolar:
        raise RuntimeError(f"{hedef.ad}: çevre için DEM karosu bulunamadı.")
    sonuc = np.full(hedef.sekil, np.nan, dtype="float32")
    for karo in karolar:
        sonuc = np.fmax(sonuc, karo)
    return np.round(np.nan_to_num(sonuc, nan=0.0)).astype("<i2")


def _ortu_karosu(ad: str, hedef: Izgara) -> np.ndarray | None:
    try:
        sinif, transform, crs = _kucult_oku(
            WORLDCOVER_URL.format(karo=ad), ORTU_KUCULTME, Resampling.nearest
        )
    except RasterioIOError:
        return None
    return ortu_oranlari(sinif, transform, crs, hedef)


def cevre_ortusu(hedef: Izgara) -> np.ndarray:
    """Geniş kutunun örtü oranları; karolar sınırda birleşir."""
    adlar = karo_adlari(hedef.wgs84_sinirlari())
    with ThreadPoolExecutor(ES_ZAMANLI) as havuz:
        karolar = [k for k in havuz.map(lambda a: _ortu_karosu(a, hedef), adlar) if k is not None]
    if not karolar:
        raise RuntimeError(f"{hedef.ad}: çevre için WorldCover karosu bulunamadı.")
    return np.maximum.reduce(karolar)


def hazirla(senaryo: Senaryo) -> dict[str, Path]:
    izgara = senaryo.izgara
    d = ISLENMIS_VERI_DIZINI / izgara.ad
    d.mkdir(parents=True, exist_ok=True)

    kare = kaba_kutu_izgarasi(izgara)
    with rasterio.open(d / "yukseklik.tif") as ds:
        yukseklik = ds.read(1)[: kare.yukseklik, : kare.genislik]
    with rasterio.open(HAM_VERI_DIZINI / izgara.ad / "worldcover_2020.tif") as ds:
        oran = ortu_oranlari(ds.read(1), ds.transform, ds.crs, kare)
    oran = denizi_isle(oran, np.where(yukseklik == -9999, 1.0, yukseklik))
    zemin_1, zemin_2 = rgba_dosyalari(oran, boyut=2)

    genis = genis_izgara(izgara, CEVRE_HUCRE_M)
    cevre_h = cevre_yuksekligi(genis)
    cevre_1, cevre_2 = rgba_dosyalari(denizi_isle(cevre_ortusu(genis), cevre_h))

    dosyalar = {
        "zemin_1.bin": zemin_1,
        "zemin_2.bin": zemin_2,
        "zemin_yukseklik.bin": np.where(yukseklik == -9999, 0, yukseklik).astype("<f2").tobytes(),
        "cevre_1.bin": cevre_1,
        "cevre_2.bin": cevre_2,
        "cevre_yukseklik.bin": cevre_h.tobytes(),
    }
    yollar = {ad: d / ad for ad in dosyalar}
    for ad, icerik in dosyalar.items():
        yollar[ad].write_bytes(icerik)
    yollar["sahne.json"] = d / "sahne.json"
    yollar["sahne.json"].write_text(
        json.dumps(
            {
                "zemin": {"satir": kare.yukseklik, "sutun": kare.genislik},
                "cevre": {
                    "satir": genis.yukseklik,
                    "sutun": genis.genislik,
                    "hucre_km": CEVRE_HUCRE_M / 1000,
                },
            }
        )
    )
    return yollar
