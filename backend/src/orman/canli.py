"""Türkiye Canlı Simülasyon Modu: herhangi bir nokta için anlık yayılım tahmini.

Önceden hazırlanmış bölge paketi gerektirmez:
- Copernicus GLO-30 DEM ve ESA WorldCover 2020 uzaktan yalnızca ~18×18 km pencere olarak okunur,
- Open-Meteo Forecast API'den güncel saatlik hava tahmini çekilir,
- Dondurulmuş Model v1 (`V1`) ile topluluk simülasyonu çalıştırılır,
- Sonuç, ön yüzün `OlayVerisi` şemasıyla birebir uyumlu paket olarak diske yazılır.
"""

import json
import math
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from functools import lru_cache

import numpy as np
import pandas as pd
import rasterio
import requests
from pyproj import Transformer
from rasterio.windows import from_bounds

from orman.ayarlar import ISLENMIS_VERI_DIZINI
from orman.dogrulama.olcutler import buyume_egrisi
from orman.izgara import BBox, Izgara, kaba_carpan
from orman.model.nem import denge_nemi
from orman.model.parametreler import GUNCEL_MODEL, V1
from orman.model.yayilim import Arazi, Ruzgar, coklu_yayilim
from orman.olay import (
    ORTU_SINIFLARI,
    PROFIL_NOKTASI,
    cephe_mesafesi,
    hiz_serisi,
    hizli_buyume_saatleri,
    kaba_mod,
    kaba_ortalama,
    kaba_zaman,
    ortu_sinifi,
    sirt_varislari,
)
from orman.veri import arazi_ortusu, dem, hava
from orman.veri.sahne_zemini import kaba_kutu_izgarasi

TURKIYE_BBOX: BBox = (25.5, 35.5, 45.0, 42.5)  # (batı, güney, doğu, kuzey)
YARI_GENISLIK_DERECE = 0.082  # ~9 km yarı genişlik (~18×18 km pencere)
TUTUSMA_ARAMA_YARICAPI_M = 1000.0
GUVEN_NOTU = (
    "Geçmiş 10 yangında ilk 12 saatte yanan alanın %69'u 'olası' bandın içinde kaldı. "
    "Ekiplerin müdahalesi hariçtir."
)
BOLGE_DISI_UYARI = (
    "Bu bölge modelin kalibre edildiği Ege–Akdeniz–Güney Marmara kızılçam kuşağı dışındadır; "
    "sonuçlar yaklaşık tahmin olarak değerlendirilmelidir."
)


def kalibre_bolgede_mi(enlem: float, boylam: float) -> bool:
    """Ege–Akdeniz–Güney Marmara kızılçam/maki kuşağı (kalibrasyon bölgesi)."""
    return enlem <= 40.6 and boylam <= 37.0


@lru_cache(maxsize=256)
def _nokta_ornekle(enlem: float, boylam: float) -> tuple[int, float | None]:
    """Tek piksel için WorldCover kodu ve Copernicus DEM yüksekliğini paralel okur."""

    def _worldcover_oku() -> int:
        karo = arazi_ortusu.karo_adlari((boylam, enlem, boylam, enlem))[0]
        url = arazi_ortusu.WORLDCOVER_URL.format(karo=karo)
        try:
            with (
                rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", AWS_NO_SIGN_REQUEST="YES"),
                rasterio.open(url) as ds,
            ):
                return int(next(iter(ds.sample([(boylam, enlem)])))[0])
        except rasterio.errors.RasterioIOError:
            return arazi_ortusu.WORLDCOVER_NODATA

    def _dem_oku() -> float | None:
        kod = dem.karo_kodu(math.floor(enlem), math.floor(boylam))
        url = dem.karo_url(kod)
        try:
            with (
                rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", AWS_NO_SIGN_REQUEST="YES"),
                rasterio.open(url) as ds,
            ):
                deger = float(next(iter(ds.sample([(boylam, enlem)])))[0])
                if (
                    not math.isfinite(deger)
                    or deger == dem.NODATA
                    or (ds.nodata is not None and deger == ds.nodata)
                ):
                    return None
                return deger
        except rasterio.errors.RasterioIOError:
            return None

    with ThreadPoolExecutor(max_workers=2) as havuz:
        wc_f = havuz.submit(_worldcover_oku)
        dem_f = havuz.submit(_dem_oku)
        return wc_f.result(), dem_f.result()


YANABILIR_WC_KODLARI = tuple(
    kod for kod, (_, yakit) in arazi_ortusu.WORLDCOVER_SINIFLARI.items() if yakit > 0
)
METRE_DERECE = 111_320.0  # 1 derece enlemin yaklaşık uzunluğu (m)
SIMDIKI_HAVA_ONBELLEK_SN = 600.0
_simdiki_hava_onbellek: dict[tuple[float, float], tuple[float, dict | None]] = {}


def simdiki_hava(enlem: float, boylam: float) -> dict | None:
    """Open-Meteo'dan noktadaki şu anki rüzgâr (m/s, geldiği yön) ve bağıl nemi okur.

    Kart için yardımcı bilgidir: bağlantı hatasında `None` döner, 10 dk önbelleklenir
    (~5 km'lik hücrelerde; Open-Meteo zaten kaba çözünürlüklüdür).
    """
    anahtar = (round(enlem, 2), round(boylam, 2))
    simdi = time.monotonic()
    kayit = _simdiki_hava_onbellek.get(anahtar)
    if kayit and simdi - kayit[0] < SIMDIKI_HAVA_ONBELLEK_SN:
        return kayit[1]
    try:
        yanit = requests.get(
            hava.TAHMIN_API,
            params={
                "latitude": f"{enlem:.4f}",
                "longitude": f"{boylam:.4f}",
                "current": "wind_speed_10m,wind_direction_10m,relative_humidity_2m",
                "wind_speed_unit": "ms",
                "timezone": "UTC",
            },
            timeout=10,
        )
        yanit.raise_for_status()
        anlik = yanit.json()["current"]
        sonuc = {
            "ruzgar_ms": round(float(anlik["wind_speed_10m"]), 1),
            "ruzgar_yonu": round(float(anlik["wind_direction_10m"])),
            "bagil_nem": round(float(anlik["relative_humidity_2m"])),
        }
    except (requests.RequestException, KeyError, TypeError, ValueError):
        sonuc = None
    _simdiki_hava_onbellek[anahtar] = (simdi, sonuc)
    return sonuc


@lru_cache(maxsize=256)
def en_yakin_yanabilir_nokta(enlem: float, boylam: float) -> dict | None:
    """Noktanın 1 km çevresinde WorldCover'a göre en yakın yanabilir pikseli bulur.

    Döner: {"enlem", "boylam", "mesafe_m", "ortu_adi"}; çevrede yanabilir piksel yoksa `None`.
    """
    karo = arazi_ortusu.karo_adlari((boylam, enlem, boylam, enlem))[0]
    url = arazi_ortusu.WORLDCOVER_URL.format(karo=karo)
    d_enlem = TUTUSMA_ARAMA_YARICAPI_M / METRE_DERECE
    kosinus = math.cos(math.radians(enlem))
    d_boylam = d_enlem / kosinus
    try:
        with (
            rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", AWS_NO_SIGN_REQUEST="YES"),
            rasterio.open(url) as ds,
        ):
            pencere = (
                from_bounds(
                    boylam - d_boylam,
                    enlem - d_enlem,
                    boylam + d_boylam,
                    enlem + d_enlem,
                    ds.transform,
                )
                .round_offsets()
                .round_lengths()
            )
            kodlar = ds.read(
                1, window=pencere, boundless=True, fill_value=arazi_ortusu.WORLDCOVER_NODATA
            )
            donusum = ds.window_transform(pencere)
    except rasterio.errors.RasterioIOError:
        return None

    satirlar, sutunlar = np.nonzero(np.isin(kodlar, YANABILIR_WC_KODLARI))
    if satirlar.size == 0:
        return None
    boylamlar = donusum.c + (sutunlar + 0.5) * donusum.a
    enlemler = donusum.f + (satirlar + 0.5) * donusum.e
    mesafe = np.hypot(
        (enlemler - enlem) * METRE_DERECE, (boylamlar - boylam) * METRE_DERECE * kosinus
    )
    i = int(np.argmin(mesafe))
    if mesafe[i] > TUTUSMA_ARAMA_YARICAPI_M:
        return None
    return {
        "enlem": round(float(enlemler[i]), 5),
        "boylam": round(float(boylamlar[i]), 5),
        "mesafe_m": round(float(mesafe[i])),
        "ortu_adi": arazi_ortusu.WORLDCOVER_SINIFLARI[int(kodlar[satirlar[i], sutunlar[i]])][0],
    }


def nokta_kontrol(enlem: float, boylam: float) -> dict:
    """Tek bir nokta için hızlı arazi örtüsü, yakıt sınıfı ve yükseklik ön kontrolü."""
    bati, guney, dogu, kuzey = TURKIYE_BBOX
    if not (guney <= enlem <= kuzey and bati <= boylam <= dogu):
        raise ValueError("Seçilen konum Türkiye sınırları dışında.")

    with ThreadPoolExecutor(max_workers=2) as havuz:
        ornek_f = havuz.submit(_nokta_ornekle, round(enlem, 4), round(boylam, 4))
        hava_f = havuz.submit(simdiki_hava, enlem, boylam)
        wc_kod, yukseklik = ornek_f.result()
        simdiki = hava_f.result()
    ortu_adi, yakit_kodu = arazi_ortusu.WORLDCOVER_SINIFLARI.get(
        wc_kod, ("Bilinmeyen / veri yok", 0)
    )
    yakit_adi = arazi_ortusu.YAKIT_SINIFLARI[yakit_kodu]
    yanici = yakit_kodu > 0
    kalibre_bolge = kalibre_bolgede_mi(enlem, boylam)

    if not yanici:
        uyari = (
            f"Bu noktada yanıcı bitki örtüsü yok ({ortu_adi}). "
            "Yakındaki orman, maki veya otluk bir nokta seçin."
        )
    elif not kalibre_bolge:
        uyari = BOLGE_DISI_UYARI
    else:
        uyari = None

    return {
        "enlem": round(enlem, 5),
        "boylam": round(boylam, 5),
        "worldcover_kodu": int(wc_kod),
        "ortu_adi": ortu_adi,
        "yakit_kodu": int(yakit_kodu),
        "yakit_adi": yakit_adi,
        "yanici": yanici,
        "yukseklik_m": round(float(yukseklik), 1) if yukseklik is not None else None,
        "kalibre_bolge": kalibre_bolge,
        "uyari": uyari,
        "hava": simdiki,
        "en_yakin_yanabilir": (
            None if yanici else en_yakin_yanabilir_nokta(round(enlem, 4), round(boylam, 4))
        ),
    }


def _utm_crs(boylam: float) -> str:
    if boylam < 30.0:
        return "EPSG:32635"
    if boylam < 36.0:
        return "EPSG:32636"
    return "EPSG:32637"


def _ozel_hava_degerleri(hava_ayari: dict | None) -> dict[str, float]:
    ayar = hava_ayari or {}
    return {
        k: float(ayar[k] if ayar.get(k) is not None else varsayilan)
        for k, varsayilan in YAZ_HAVASI.items()
    }


def _canli_ad(enlem: float, boylam: float, saat: int, hava_ayari: dict | None = None) -> str:
    temel = f"canli_{round(enlem * 100)}_{round(boylam * 100)}_{saat}s"
    mod = (hava_ayari or {}).get("mod", "guncel")
    if mod == "yaz":
        return f"{temel}_yaz"
    if mod == "ozel":
        d = _ozel_hava_degerleri(hava_ayari)
        t = round(d["sicaklik_c"])
        h = round(d["bagil_nem"])
        w = round(d["ruzgar_ms"] * 10)
        y = round(d["ruzgar_yonu"]) % 360
        t_str = f"m{abs(t)}" if t < 0 else str(t)
        return f"{temel}_ozel_{t_str}_{h}_{w}_{y}"
    return temel


YAZ_HAVASI = {
    "sicaklik_c": 36.0,
    "bagil_nem": 20.0,
    "ruzgar_ms": 8.0,
    "ruzgar_yonu": 315.0,
}


def _sentetik_tahmin(
    enlem: float,
    boylam: float,
    saat: int,
    sicaklik_c: float,
    bagil_nem: float,
    ruzgar_ms: float,
    ruzgar_yonu: float,
) -> pd.DataFrame:
    """Sabit yaz veya özel hava koşullarından saatlik tahmin tablosu üretir."""
    if not (-10.0 <= sicaklik_c <= 55.0):
        raise ValueError("Sıcaklık -10 ile 55 °C arasında olmalı.")
    if not (5.0 <= bagil_nem <= 100.0):
        raise ValueError("Bağıl nem %5 ile %100 arasında olmalı.")
    if not (0.0 <= ruzgar_ms <= 35.0):
        raise ValueError("Rüzgâr hızı 0 ile 35 m/s arasında olmalı.")
    yon_norm = ruzgar_yonu % 360.0
    bas = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
    n = saat + 2
    zamanlar = [(bas + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M:%SZ") for i in range(n)]
    hiz = np.full(n, ruzgar_ms, dtype=np.float64)
    yon = np.full(n, yon_norm, dtype=np.float64)
    u, v = hava.ruzgar_uv(hiz, yon)
    return pd.DataFrame(
        {
            "zaman_utc": zamanlar,
            "nokta": 0,
            "enlem": enlem,
            "boylam": boylam,
            "rakim": 0.0,
            "sicaklik_c": np.full(n, sicaklik_c, dtype=np.float64),
            "bagil_nem": np.full(n, bagil_nem, dtype=np.float64),
            "ruzgar_hizi_ms": hiz,
            "ruzgar_yonu": yon,
            "ruzgar_esinti_ms": hiz * 1.4,
            "yagis_mm": np.zeros(n, dtype=np.float64),
            "ruzgar_u": u,
            "ruzgar_v": v,
        }
    )


def _en_yakin_yanabilir(
    yanabilir: np.ndarray, r0: int, c0: int, cozunurluk: float
) -> tuple[int, int]:
    """(r0, c0) yanmazsa 1 km çevresindeki en yakın yanabilir hücreye kaydırır."""
    if yanabilir[r0, c0]:
        return r0, c0
    satir_n, sutun_n = yanabilir.shape
    yaricap = math.ceil(TUTUSMA_ARAMA_YARICAPI_M / cozunurluk)
    r_bas, r_son = max(0, r0 - yaricap), min(satir_n, r0 + yaricap + 1)
    c_bas, c_son = max(0, c0 - yaricap), min(sutun_n, c0 + yaricap + 1)
    pencere = yanabilir[r_bas:r_son, c_bas:c_son]
    rs, cs = np.nonzero(pencere)
    if rs.size == 0:
        raise ValueError("Seçilen noktada ve 1 km çevresinde yanıcı bitki örtüsü yok.")
    dr = (rs + r_bas) - r0
    dc = (cs + c_bas) - c0
    mesafe_m = np.hypot(dr, dc) * cozunurluk
    gecerli = mesafe_m <= TUTUSMA_ARAMA_YARICAPI_M
    if not gecerli.any():
        raise ValueError("Seçilen noktada ve 1 km çevresinde yanıcı bitki örtüsü yok.")
    en_yakin = int(np.argmin(np.where(gecerli, mesafe_m, np.inf)))
    return int(rs[en_yakin] + r_bas), int(cs[en_yakin] + c_bas)


def _tahminden_ruzgar(tahmin: pd.DataFrame) -> tuple[Ruzgar, dict]:
    """Saatlik tahmin tablosundan uzayda sabit `Ruzgar` ve hava serisi bileşenlerini üretir."""
    zamanlar = pd.to_datetime(tahmin["zaman_utc"], utc=True)
    tutusma_utc = zamanlar.iloc[0].to_pydatetime()
    dakikalar = ((zamanlar - zamanlar.iloc[0]).dt.total_seconds() / 60.0).to_numpy(dtype=np.float64)
    hiz_col = "ruzgar_hizi_ms" if "ruzgar_hizi_ms" in tahmin.columns else "ruzgar_ms"
    hiz = tahmin[hiz_col].to_numpy(dtype=np.float32)
    if "ruzgar_u" in tahmin.columns and "ruzgar_v" in tahmin.columns:
        u = tahmin["ruzgar_u"].to_numpy(dtype=np.float32)
        v = tahmin["ruzgar_v"].to_numpy(dtype=np.float32)
    else:
        u_arr, v_arr = hava.ruzgar_uv(hiz, tahmin["ruzgar_yonu"].to_numpy(dtype=np.float64))
        u = np.asarray(u_arr, dtype=np.float32)
        v = np.asarray(v_arr, dtype=np.float32)
    sicaklik = tahmin["sicaklik_c"].to_numpy(dtype=np.float32)
    bagil_nem = tahmin["bagil_nem"].to_numpy(dtype=np.float32)
    yakit_nemi = denge_nemi(sicaklik, bagil_nem).astype(np.float32)

    ruzgar = Ruzgar(
        dakikalar=dakikalar,
        u=u[:, None, None],
        v=v[:, None, None],
        hiz=hiz[:, None, None],
        nem=yakit_nemi[:, None, None],
    )
    meta = {
        "tutusma_utc": tutusma_utc,
        "dakikalar": dakikalar,
        "u": u,
        "v": v,
        "hiz": hiz,
        "sicaklik": sicaklik,
        "bagil_nem": bagil_nem,
    }
    return ruzgar, meta


def _hava_serisi_tahminden(meta: dict, saatler: list[int]) -> dict[str, list[float]]:
    hedef_dk = np.asarray(saatler, dtype=np.float64) * 60.0
    dk = meta["dakikalar"]
    u = np.interp(hedef_dk, dk, meta["u"])
    v = np.interp(hedef_dk, dk, meta["v"])
    hiz = np.interp(hedef_dk, dk, meta["hiz"])
    sicaklik = np.interp(hedef_dk, dk, meta["sicaklik"])
    bagil_nem = np.interp(hedef_dk, dk, meta["bagil_nem"])
    yuvarla = lambda x, n=1: [round(float(d), n) for d in x]
    return {
        "ruzgar_kmsa": yuvarla(hiz * 3.6),
        "ruzgar_yon": yuvarla((np.degrees(np.arctan2(-u, -v)) + 360) % 360, 0),
        "sicaklik_c": yuvarla(sicaklik),
        "bagil_nem": yuvarla(bagil_nem, 0),
        "yakit_nemi": yuvarla(denge_nemi(sicaklik, bagil_nem) * 100),
    }


def _olay_paketi_kur(
    izgara: Izgara,
    enlem: float,
    boylam: float,
    saat: int,
    baslik: str,
    konum: str,
    calisma: int,
    yukseklik: np.ndarray,
    ortu: np.ndarray,
    toa: np.ndarray,
    olasilik: np.ndarray,
    tutusma: tuple[int, int],
    hava_meta: dict,
    kalibre: bool,
    uyari: str | None,
    hava_modu: str = "guncel",
) -> tuple[dict, dict[str, np.ndarray]]:
    hucre_m = izgara.cozunurluk
    k = kaba_carpan(izgara.sekil)
    kaba_m = hucre_m * k

    yukseklik_nan = np.where(yukseklik == dem.NODATA, np.nan, yukseklik).astype(np.float32)
    kaba_yuk = kaba_ortalama(yukseklik_nan, k)
    kaba_toa = kaba_zaman(toa, k)
    satir_n, sutun_n = kaba_yuk.shape
    bantlar = {
        "yukseklik": np.nan_to_num(kaba_yuk, nan=0.0).astype(np.float32),
        "ortu": kaba_mod(ortu_sinifi(ortu), k, len(ORTU_SINIFLARI)),
        "model_toa": kaba_toa,
        "olasilik": np.nan_to_num(kaba_ortalama(olasilik, k), nan=0.0).astype(np.float32),
        "gercek": np.zeros((satir_n, sutun_n), dtype=np.float32),
        "firms_toa": np.full((satir_n, sutun_n), np.nan, dtype=np.float32),
        "siddet": np.zeros((satir_n, sutun_n), dtype=np.float32),
    }
    genislik_km = sutun_n * kaba_m / 1000.0
    yukseklik_km = satir_n * kaba_m / 1000.0

    def sahne(satir: float, sutun: float, carpan: int) -> dict[str, float]:
        return {
            "x": round((sutun + 0.5) * hucre_m * carpan / 1000.0 - genislik_km / 2.0, 3),
            "z": round((satir + 0.5) * hucre_m * carpan / 1000.0 - yukseklik_km / 2.0, 3),
        }

    x0, y0 = izgara.transform.c, izgara.transform.f
    x1, y1 = x0 + sutun_n * kaba_m, y0 - satir_n * kaba_m
    geri = Transformer.from_crs(izgara.crs, "EPSG:4326", always_xy=True)
    lon, lat = geri.transform([x0, x1, x1, x0], [y0, y0, y1, y1])

    saatler = list(range(saat + 1))
    kapsam = np.ones(izgara.sekil, dtype=bool)
    hucre_ha = hucre_m**2 / 1e4
    model_ha = buyume_egrisi(toa, kapsam, saatler, hucre_ha)
    cephe = cephe_mesafesi(toa, tutusma, hucre_m, saatler)

    def temsilci(hucreler: tuple[np.ndarray, np.ndarray]) -> tuple[int, int]:
        s, c = hucreler
        en = int(np.argmin((s - s.mean()) ** 2 + (c - c.mean()) ** 2))
        return int(s[en]), int(c[en])

    olaylar: list[dict] = [{"tur": "tutusma", "saat": 0.0, **sahne(*tutusma, 1)}]
    for h_saat, ha_sa in hizli_buyume_saatleri(model_ha):
        hucreler = np.nonzero((toa > h_saat * 60.0) & (toa <= (h_saat + 1) * 60.0))
        if hucreler[0].size == 0:
            continue
        olaylar.append(
            {
                "tur": "hizliBuyume",
                "saat": float(h_saat),
                **sahne(*temsilci(hucreler), 1),
                "ha_sa": round(ha_sa),
            }
        )
    for dakika, (satir, sutun), tepe in sirt_varislari(kaba_yuk, kaba_toa, kaba_m):
        olaylar.append(
            {
                "tur": "sirtaUlasma",
                "saat": round(dakika / 60.0, 2),
                **sahne(satir, sutun, k),
                "yukseklik_m": round(tepe),
            }
        )
    olaylar.sort(key=lambda o: o["saat"])

    satirlar, sutunlar = np.nonzero(kaba_toa <= saat * 60.0)
    tr, tc = tutusma[0] / k, tutusma[1] / k
    eksen = None
    if satirlar.size:
        i = int(np.argmax(np.hypot(satirlar - tr, sutunlar - tc)))
        oran = np.linspace(0, 1, PROFIL_NOKTASI + 1)
        rs = np.clip(np.round(tr + (satirlar[i] - tr) * oran).astype(int), 0, satir_n - 1)
        cs = np.clip(np.round(tc + (sutunlar[i] - tc) * oran).astype(int), 0, sutun_n - 1)
        uzunluk_km = float(np.hypot(satirlar[i] - tr, sutunlar[i] - tc)) * kaba_m / 1000.0
        eksen = {
            "bas": sahne(*tutusma, 1),
            "son": sahne(satirlar[i], sutunlar[i], k),
            "uzunluk_km": round(uzunluk_km, 2),
            "saat": saat,
            "yukseklik_m": [round(float(h)) for h in bantlar["yukseklik"][rs, cs]],
            "toa_saat": [
                None if np.isnan(t) else round(float(t) / 60.0, 2) for t in kaba_toa[rs, cs]
            ],
        }

    tutusma_utc = hava_meta["tutusma_utc"]
    bitis_utc = tutusma_utc + timedelta(hours=saat)
    bitis_model_ha = round(float(model_ha[-1]), 1) if model_ha else 0.0
    yanan_hucre = int(np.count_nonzero(np.isfinite(toa) & (toa <= saat * 60.0)))
    yayilmadi = yanan_hucre <= 1

    bilgi = {
        "ad": izgara.ad,
        "baslik": baslik,
        "konum": konum,
        "tutusma_utc": tutusma_utc.isoformat(),
        "bitis_utc": bitis_utc.isoformat(),
        "gercek_ha": 0,
        "model": {
            "ad": GUNCEL_MODEL,
            "aciklama": "Canlı tahmin simülasyonu (Model v1)",
            "calisma_sayisi": calisma,
            "esit_alan_iou": 0,
            "esit_alan_iou_sapma": None,
            "daire_iou": None,
            "bitis_dice": None,
            "bitis_dice_sapma": None,
            "daire_dice": None,
            "esit_alan": {
                "dogru_ha": 0,
                "yanlis_alarm_ha": 0,
                "kacirilan_ha": 0,
                "iou": 0,
                "dice": 0,
                "kappa": 0,
            },
            "esit_alan_esik_dk": 0,
            "bitis": {
                "model_ha": bitis_model_ha,
                "iou": 0,
                "dice": 0,
                "isabet": 0,
                "duyarlilik": 0,
            },
            "zaman": None,
            "deneyler": [],
        },
        "izgara": {
            "satir": satir_n,
            "sutun": sutun_n,
            "hucre_m": kaba_m,
            "genislik_km": genislik_km,
            "yukseklik_km": yukseklik_km,
            "koseler": [[round(a, 6), round(b, 6)] for a, b in zip(lon, lat, strict=True)],
        },
        "ortu_siniflari": ORTU_SINIFLARI,
        "tutusma": sahne(*tutusma, 1),
        "seriler": {
            "saatler": saatler,
            "model_ha": [round(a, 1) for a in model_ha],
            "firms_ha": [0.0] * len(saatler),
            "cephe_m": [round(m) for m in cephe],
            "hiz_m_dk": [round(v, 2) for v in hiz_serisi(cephe)],
            **_hava_serisi_tahminden(hava_meta, saatler),
        },
        "eksen": eksen,
        "olaylar": olaylar,
        "kanitlar": {
            "sentinel2": None,
            "firms": None,
            "hava": {"nokta_sayisi": 1, "cozunurluk_km": 11},
            "dem": {"cozunurluk_m": 30},
            "worldcover": {"cozunurluk_m": 10, "yil": 2020},
            "izgara": {
                "cozunurluk_m": izgara.cozunurluk,
                "satir": izgara.sekil[0],
                "sutun": izgara.sekil[1],
            },
        },
        "canli": {
            "kalibre_bolge": kalibre,
            "uyari": uyari,
            "guven_notu": GUVEN_NOTU,
            "enlem": enlem,
            "boylam": boylam,
            "saat": saat,
            "hava_modu": hava_modu,
            "yayilmadi": yayilmadi,
        },
    }
    return bilgi, bantlar


def canli_simulasyon_calistir(
    enlem: float,
    boylam: float,
    saat: int = 24,
    baslik: str | None = None,
    calisma: int = 20,
    hava_ayari: dict | None = None,
) -> dict:
    """Türkiye içindeki bir nokta için canlı yayılım simülasyonu çalıştırır ve web paketini yazar."""
    bati, guney, dogu, kuzey = TURKIYE_BBOX
    if not (guney <= enlem <= kuzey and bati <= boylam <= dogu):
        raise ValueError("Seçilen konum Türkiye sınırları dışında.")
    if not (6 <= saat <= 48):
        raise ValueError("Simülasyon süresi 6 ile 48 saat arasında olmalı.")

    hava_modu = (hava_ayari or {}).get("mod", "guncel")
    if hava_modu not in ("guncel", "yaz", "ozel"):
        raise ValueError(f"Geçersiz hava modu: {hava_modu}")

    baslangic = time.perf_counter()
    ad = _canli_ad(enlem, boylam, saat, hava_ayari)
    crs = _utm_crs(boylam)
    dlat = YARI_GENISLIK_DERECE
    dlon = YARI_GENISLIK_DERECE / math.cos(math.radians(enlem))
    bbox: BBox = (boylam - dlon, enlem - dlat, boylam + dlon, enlem + dlat)
    izgara = Izgara.bboxtan(ad, bbox, crs, 30.0)

    def _hava_hazirla() -> pd.DataFrame:
        if hava_modu == "yaz":
            return _sentetik_tahmin(enlem, boylam, saat, **YAZ_HAVASI)
        if hava_modu == "ozel":
            return _sentetik_tahmin(enlem, boylam, saat, **_ozel_hava_degerleri(hava_ayari))
        return hava.tahmin_indir(enlem, boylam, saat)

    with ThreadPoolExecutor(max_workers=3) as havuz:
        dem_f = havuz.submit(dem.uzaktan_oku, izgara)
        ortu_f = havuz.submit(arazi_ortusu.uzaktan_oku, izgara)
        hava_f = havuz.submit(_hava_hazirla)
        yukseklik = dem_f.result()
        ortu, yakit = ortu_f.result()
        tahmin = hava_f.result()

    yanabilir = (yakit > 0) & (yukseklik != dem.NODATA) & np.isfinite(yukseklik)
    x, y = Transformer.from_crs("EPSG:4326", izgara.crs, always_xy=True).transform(boylam, enlem)
    col_f, row_f = ~izgara.transform @ (x, y)
    r0 = int(np.clip(math.floor(row_f), 0, izgara.yukseklik - 1))
    c0 = int(np.clip(math.floor(col_f), 0, izgara.genislik - 1))
    tutusma = _en_yakin_yanabilir(yanabilir, r0, c0, izgara.cozunurluk)

    arazi = Arazi(
        yukseklik=np.where(yukseklik == dem.NODATA, 0.0, yukseklik).astype(np.float32),
        yanabilir=yanabilir,
        yakit=yakit.astype(np.uint8),
        cozunurluk=izgara.cozunurluk,
    )
    ruzgar, hava_meta = _tahminden_ruzgar(tahmin)
    sonuc = coklu_yayilim(arazi, ruzgar, [tutusma], V1, range(calisma), bitis_dk=saat * 60.0)

    kalibre = kalibre_bolgede_mi(enlem, boylam)
    uyari = None if kalibre else BOLGE_DISI_UYARI
    konum_str = f"{enlem:.3f}°K, {boylam:.3f}°D"
    baslik_str = (
        baslik.strip()
        if baslik and baslik.strip()
        else f"Canlı Simülasyon ({enlem:.2f}°K, {boylam:.2f}°D)"
    )

    bilgi, bantlar = _olay_paketi_kur(
        izgara=izgara,
        enlem=enlem,
        boylam=boylam,
        saat=saat,
        baslik=baslik_str,
        konum=konum_str,
        calisma=calisma,
        yukseklik=yukseklik,
        ortu=ortu,
        toa=sonuc.toa_topluluk,
        olasilik=sonuc.olasilik,
        tutusma=tutusma,
        hava_meta=hava_meta,
        kalibre=kalibre,
        uyari=uyari,
        hava_modu=hava_modu,
    )

    hedef_dizin = ISLENMIS_VERI_DIZINI / ad
    web_dizin = hedef_dizin / "web"
    web_dizin.mkdir(parents=True, exist_ok=True)
    (web_dizin / "bilgi.json").write_text(json.dumps(bilgi, ensure_ascii=False), encoding="utf-8")
    np.savez(web_dizin / "bantlar.npz", **bantlar)

    kare = kaba_kutu_izgarasi(izgara)
    zemin = yukseklik[: kare.yukseklik, : kare.genislik]
    (hedef_dizin / "zemin_yukseklik.bin").write_bytes(
        np.where(zemin == dem.NODATA, 0, zemin).astype("<f2").tobytes()
    )
    (hedef_dizin / "sahne.json").write_text(
        json.dumps({"zemin": {"satir": kare.yukseklik, "sutun": kare.genislik}}),
        encoding="utf-8",
    )

    sure = time.perf_counter() - baslangic
    return {
        "ad": ad,
        "baslik": baslik_str,
        "konum": konum_str,
        "kalibre_bolge": kalibre,
        "uyari": uyari,
        "guven_notu": GUVEN_NOTU,
        "sure_sn": round(sure, 2),
    }
