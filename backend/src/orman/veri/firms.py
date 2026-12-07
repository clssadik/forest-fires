"""NASA FIRMS aktif yangın tespitleri (https://firms.modaps.eosdis.nasa.gov/api/area/).

Tarihsel yangınlar için standart işlenmiş (SP) kaynaklar kullanılır. API bir istekte
en fazla 5 gün döndürür; daha uzun aralıklar parçalara bölünür.
"""

import io
import math
import time
from collections import deque
from datetime import date, timedelta

import numpy as np
import pandas as pd
import requests

from orman.ayarlar import ayar

API = "https://firms.modaps.eosdis.nasa.gov/api/area/csv"
TARIHSEL_KAYNAKLAR = ("VIIRS_SNPP_SP", "VIIRS_NOAA20_SP", "MODIS_SP")
CANLI_KAYNAKLAR = ("VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT")
EN_FAZLA_GUN = 5
KUME_YARICAP_DERECE = 0.03  # ~3 km
CANLI_ONBELLEK_SN = 600.0  # 10 dakika

BBox = tuple[float, float, float, float]  # (batı, güney, doğu, kuzey), WGS84
TURKIYE_CANLI_BBOX: BBox = (25.5, 35.8, 44.8, 42.2)

_canli_onbellek: dict[tuple[int, BBox], tuple[float, list[dict]]] = {}


def _gun_parcalari(baslangic: date, bitis: date) -> list[tuple[date, int]]:
    """[baslangic, bitis] aralığını en fazla 5 günlük (başlangıç, gün sayısı) parçalarına böler."""
    parcalar = []
    gun = baslangic
    while gun <= bitis:
        sayi = min(EN_FAZLA_GUN, (bitis - gun).days + 1)
        parcalar.append((gun, sayi))
        gun += timedelta(days=sayi)
    return parcalar


def tespitleri_indir(
    bbox: BBox, baslangic: date, bitis: date, kaynaklar: tuple[str, ...] = TARIHSEL_KAYNAKLAR
) -> pd.DataFrame:
    """Kutudaki tüm tespitleri tek tabloda döndürür; `zaman_utc` ve `kaynak` sütunları eklenir."""
    anahtar = ayar("FIRMS_MAP_KEY")
    alan = ",".join(f"{v:g}" for v in bbox)
    tablolar = []
    for kaynak in kaynaklar:
        for gun, sayi in _gun_parcalari(baslangic, bitis):
            yanit = requests.get(
                f"{API}/{anahtar}/{kaynak}/{alan}/{sayi}/{gun.isoformat()}", timeout=60
            )
            if yanit.status_code != 200 or not yanit.text.startswith("latitude"):
                # Anahtar URL'de olduğu için URL'yi hataya yazmıyoruz.
                raise RuntimeError(f"FIRMS {kaynak} {gun}: {yanit.status_code} {yanit.text[:200]}")
            tablo = pd.read_csv(io.StringIO(yanit.text))
            if not tablo.empty:
                tablo["kaynak"] = kaynak
                tablolar.append(tablo)
    if not tablolar:
        return pd.DataFrame()
    tum = pd.concat(tablolar, ignore_index=True)
    saat = tum["acq_time"].astype(int).astype(str).str.zfill(4)
    tum["zaman_utc"] = pd.to_datetime(
        tum["acq_date"] + " " + saat, format="%Y-%m-%d %H%M", utc=True
    )
    return tum.sort_values("zaman_utc", ignore_index=True)


def tespitleri_kumele(tablo: pd.DataFrame, yaricap: float = KUME_YARICAP_DERECE) -> list[dict]:
    """Yaklaşık `yaricap` derece (~3 km) içindeki tespitleri aktif yangın kümelerinde birleştirir."""
    if tablo.empty:
        return []
    enlemler = tablo["latitude"].to_numpy(dtype=np.float64)
    boylamlar = tablo["longitude"].to_numpy(dtype=np.float64)
    frpler = (
        pd.to_numeric(tablo["frp"], errors="coerce").to_numpy(dtype=np.float64)
        if "frp" in tablo.columns
        else np.zeros(len(tablo), dtype=np.float64)
    )
    zamanlar = list(pd.to_datetime(tablo["zaman_utc"], utc=True))
    n = len(tablo)
    gorulen = [False] * n
    kumeler: list[dict] = []

    for i in range(n):
        if gorulen[i]:
            continue
        gorulen[i] = True
        kuyruk = deque([i])
        uyeler: list[int] = []
        while kuyruk:
            cur = kuyruk.popleft()
            uyeler.append(cur)
            for j in range(n):
                if (
                    not gorulen[j]
                    and math.hypot(enlemler[cur] - enlemler[j], boylamlar[cur] - boylamlar[j])
                    <= yaricap
                ):
                    gorulen[j] = True
                    kuyruk.append(j)
        idx = np.array(uyeler, dtype=np.intp)
        gecerli_frp = frpler[idx][np.isfinite(frpler[idx])]
        kumeler.append(
            {
                "enlem": round(float(enlemler[idx].mean()), 5),
                "boylam": round(float(boylamlar[idx].mean()), 5),
                "tespit_sayisi": len(uyeler),
                "en_yuksek_frp": round(float(gecerli_frp.max()), 1) if gecerli_frp.size else 0.0,
                "son_tespit_utc": max(zamanlar[k] for k in uyeler).strftime("%Y-%m-%dT%H:%M:%SZ"),
            }
        )
    kumeler.sort(key=lambda k: (-k["en_yuksek_frp"], -k["tespit_sayisi"]))
    return kumeler


def canli_onbellek_temizle() -> None:
    """Bellekteki FIRMS NRT önbelleğini temizler."""
    _canli_onbellek.clear()


def canli_tespitler(gun: int = 1, bbox: BBox = TURKIYE_CANLI_BBOX) -> list[dict]:
    """NASA FIRMS NRT (VIIRS SNPP + NOAA-20) canlı tespitlerini çeker, kümeler ve 10 dk önbellekler."""
    gun = max(1, min(2, int(gun)))
    onbellek_anahtari = (gun, bbox)
    simdi = time.monotonic()
    if onbellek_anahtari in _canli_onbellek:
        kayit_zamani, sonuc = _canli_onbellek[onbellek_anahtari]
        if simdi - kayit_zamani < CANLI_ONBELLEK_SN:
            return sonuc

    anahtar = ayar("FIRMS_MAP_KEY")
    alan = ",".join(f"{v:g}" for v in bbox)
    tablolar = []
    for kaynak in CANLI_KAYNAKLAR:
        try:
            yanit = requests.get(f"{API}/{anahtar}/{kaynak}/{alan}/{gun}", timeout=30)
        except requests.RequestException as hata:
            raise RuntimeError(f"FIRMS {kaynak} bağlantı hatası") from hata
        if yanit.status_code != 200 or not yanit.text.startswith("latitude"):
            # Anahtar URL'de olduğu için URL'yi ve yanıtı hataya yazmıyoruz.
            raise RuntimeError(f"FIRMS {kaynak} yanıt hatası (HTTP {yanit.status_code})")
        tablo = pd.read_csv(io.StringIO(yanit.text))
        if not tablo.empty:
            tablo["kaynak"] = kaynak
            tablolar.append(tablo)

    if not tablolar:
        _canli_onbellek[onbellek_anahtari] = (simdi, [])
        return []

    tum = pd.concat(tablolar, ignore_index=True)
    saat = tum["acq_time"].astype(int).astype(str).str.zfill(4)
    tum["zaman_utc"] = pd.to_datetime(
        tum["acq_date"] + " " + saat, format="%Y-%m-%d %H%M", utc=True
    )
    sonuc = tespitleri_kumele(tum)
    _canli_onbellek[onbellek_anahtari] = (simdi, sonuc)
    return sonuc
