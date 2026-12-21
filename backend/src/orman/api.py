"""HTTP API. Ön yüz bu uç noktalardan Olay ekranı verilerini alır.

Yaklaşım "önce hesapla, sonra oynat": simülasyon ilk istekte yoksa Python'da baştan sona
çalışır (~5 sn), sonuç diske yazılır; tarayıcı kaba ızgara bantlarını bir kez indirip zaman
kaydırıcısıyla kendisi oynatır. Adım adım akış (WebSocket) gerekmez.

Uç noktalar (`{ad}` = senaryo adı, ör. `manavgat_2021`):
    GET  /api/saglik                       sunucu durumu
    GET  /api/yanginlar                    senaryo listesi
    GET  /api/yanginlar/{ad}/olay          kaba ızgara, saatlik seriler, eksen profili, olaylar
    GET  /api/yanginlar/{ad}/olay/{bant}   yukseklik (float32 m) | ortu | gercek | olasilik | siddet
                                           (uint8; son ikisi 0–255 oran) | model_toa | firms_toa
                                           (uint16 dk)
    GET  /api/yanginlar/{ad}/sahne/{dosya} 3B zeminin yükseklik dokusu
"""

import json
import math
import re
import threading
import time
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Literal

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

from orman import __version__
from orman.ayarlar import ISLENMIS_VERI_DIZINI
from orman.model.parametreler import GUNCEL_MODEL, V1
from orman.senaryo import SENARYOLAR, Senaryo
from orman.statik import statik_bagla

_YOK = np.iinfo(np.uint16).max
_ONBELLEK_SURUM = 2
_CANLI_AD_RE = re.compile(r"^canli_[0-9_]+s(?:_(?:yaz|ozel_[0-9m_]+))?$")


class CanliHavaAyari(BaseModel):
    mod: Literal["guncel", "yaz", "ozel"] = "guncel"
    sicaklik_c: float | None = None
    bagil_nem: float | None = None
    ruzgar_ms: float | None = None
    ruzgar_yonu: float | None = None


class CanliSimulasyonIstegi(BaseModel):
    enlem: float
    boylam: float
    saat: int = 24
    baslik: str | None = None
    hava: CanliHavaAyari | None = None


def _canli_mi(ad: str) -> bool:
    return bool(_CANLI_AD_RE.match(ad))


@dataclass
class _OlayPaketi:
    bilgi: dict
    bantlar: dict[str, np.ndarray]


def _dakika_kodla(dakika: np.ndarray) -> np.ndarray:
    sonuc = np.full(dakika.shape, _YOK, dtype=np.uint16)
    var = np.isfinite(dakika)
    sonuc[var] = np.clip(np.round(dakika[var]), 0, _YOK - 1)
    return sonuc


app = FastAPI(title="Orman Yangını Yayılım API", version=__version__)

# Vite geliştirme sunucusu (localhost:5173) için.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)
# Zaman rasterları büyük ama çoğu "YOK"; sıkıştırma boyutu ~10 kat küçültür.
app.add_middleware(GZipMiddleware, minimum_size=1000)

OLAY_BANTLARI = ("yukseklik", "ortu", "gercek", "olasilik", "model_toa", "firms_toa", "siddet")
_simulasyon_kilidi = threading.Lock()


def _web_dizini(ad: str) -> Path:
    """Simülasyon sonuçlarının yazıldığı yer (`data/islenmis/<ad>/web/`)."""
    return ISLENMIS_VERI_DIZINI / ad / "web"


def _senaryo(ad: str) -> Senaryo:
    if ad not in SENARYOLAR:
        raise HTTPException(404, f"Bilinmeyen yangın: {ad}")
    if not (ISLENMIS_VERI_DIZINI / ad / "yanmis_alan.tif").exists():
        raise HTTPException(
            409, f"Bölge paketi yok. Önce: uv --directory backend run orman-veri {ad}"
        )
    return SENARYOLAR[ad]


def _ortam(ad: str, *, numba_isit: bool = True):
    """Paket, referans, arazi, rüzgâr; gerektiğinde yüklenir (RAM'de tutulmaz)."""
    from orman.dogrulama.calistir import DeneyOrtami

    return DeneyOrtami.hazirla(SENARYOLAR[ad], numba_isit=numba_isit)


def _baseline_ozeti(ad: str) -> dict | None:
    """`orman-dogrula` raporundaki deneylerin özet ölçütleri; rapor yoksa None."""
    yol = ISLENMIS_VERI_DIZINI / ad / "dogrulama" / "rapor.json"
    if not yol.exists():
        return None
    rapor = json.loads(yol.read_text())
    deneyler = []
    for d in rapor["deneyler"]:
        t = d["topluluk"]
        deneyler.append(
            {
                "ad": d["ad"],
                "aciklama": d["aciklama"],
                "esit_alan_iou": t["esit_alan"]["iou"],
                "esit_alan_iou_sapma": d["tohumlar"].get("esit_alan_iou", {}).get("sapma"),
                "bitis_iou": t["bitis"]["iou"] if t["bitis"] else None,
                # Ana ölçüt. Daire gerçek alanla aynı büyüklükte: bitişi eşit alan bakışıdır.
                "bitis_dice": (t["bitis"] or t["esit_alan"])["dice"],
                "bitis_dice_sapma": d["tohumlar"].get("bitis_dice", {}).get("sapma"),
            }
        )
    return {"calisma_sayisi": rapor["calisma_sayisi"], "deneyler": deneyler}


@app.get("/api/saglik")
def saglik() -> dict[str, str]:
    """Sunucunun ayakta olduğunu doğrular."""
    return {"durum": "ok", "surum": __version__}


@app.get("/api/yanginlar")
def yanginlar() -> list[dict]:
    return [
        {
            "ad": ad,
            "baslik": s.baslik or ad,
            "konum": s.konum,
            "tutusma_utc": s.tutusma_utc.isoformat(),
            "bitis_utc": s.model_bitis_utc.isoformat() if s.model_bitis_utc else None,
            "paket_hazir": (ISLENMIS_VERI_DIZINI / ad / "yanmis_alan.tif").exists(),
            "sonuc_var": (_web_dizini(ad) / "sonuc.json").exists(),
        }
        for ad, s in SENARYOLAR.items()
    ]


# Sahnenin görünüm dosyaları (`orman-veri` üretir); yoksa ön yüz kaba ışıkla kalır.
SAHNE_DOSYALARI = ("zemin_yukseklik.bin",)


@app.get("/api/yanginlar/{ad}/sahne/{dosya}")
def sahne_dosyasi(ad: str, dosya: str) -> FileResponse:
    if _canli_mi(ad):
        if not (_web_dizini(ad) / "bilgi.json").is_file():
            raise HTTPException(404, f"Canlı simülasyon bulunamadı: {ad}")
    else:
        _senaryo(ad)
    yol = ISLENMIS_VERI_DIZINI / ad / dosya
    if dosya not in SAHNE_DOSYALARI or not yol.exists():
        raise HTTPException(404, f"Sahne dosyası yok: {dosya}")
    return FileResponse(yol, media_type="application/octet-stream")


def _sonlu(deger):
    """JSON'da NaN/Inf 500 hatası vermesin diye sonlu olmayan sayıları None yapar."""
    return None if isinstance(deger, float) and not math.isfinite(deger) else deger


def _senaryo_imzasi(senaryo: Senaryo) -> dict:
    """Önbellek geçersizleştirme için senaryo ayarları (tutuşmalar, bitiş anı)."""
    return {
        "tutusma_utc": senaryo.tutusma_utc.isoformat(),
        "tutusma_konumu": list(senaryo.tutusma_konumu),
        "model_bitis_utc": senaryo.model_bitis_utc.isoformat() if senaryo.model_bitis_utc else None,
        "ek_tutusmalar": [
            [an.isoformat(), enlem, boylam] for an, enlem, boylam in senaryo.ek_tutusmalar
        ],
    }


def _parametre_sozlugu(parametreler) -> dict:
    """JSON serileştirilmiş haliyle karşılaştırmak için demetleri listeye çevirir."""
    return {k: list(v) if isinstance(v, tuple) else v for k, v in asdict(parametreler).items()}


def _onbellek_guncel(d: Path, senaryo: Senaryo) -> bool:
    """Diskteki web/ çıktısı güncel model ve senaryo ayarlarıyla mı üretilmiş?"""
    if not all((d / f).exists() for f in ("model_toa.tif", "model_olasilik.tif", "sonuc.json")):
        return False
    try:
        kayit = json.loads((d / "sonuc.json").read_text())
    except (OSError, json.JSONDecodeError):
        return False
    return (
        kayit.get("model") == GUNCEL_MODEL
        and kayit.get("parametreler") == _parametre_sozlugu(V1)
        and kayit.get("senaryo_imzasi") == _senaryo_imzasi(senaryo)
    )


def _simulasyon_calistir(ad: str, calisma: int = 20) -> dict:
    """Güncel modeli (`GUNCEL_MODEL`) `calisma` tohumla çalıştırır, topluluk TOA'sını ve ölçütleri kaydeder."""
    senaryo = _senaryo(ad)
    if not _simulasyon_kilidi.acquire(blocking=False):
        raise HTTPException(409, "Bir simülasyon zaten çalışıyor.")
    try:
        from orman.dogrulama.calistir import BUYUME_SAATLERI, DENEYLER, model_deneyi
        from orman.dogrulama.olcutler import buyume_egrisi
        from orman.model.calistir import yaz_raster

        ortam = _ortam(ad)
        baslangic = time.perf_counter()
        aciklama, parametreler = DENEYLER[GUNCEL_MODEL]
        deney = model_deneyi(ortam, GUNCEL_MODEL, aciklama, parametreler, calisma)
        sure = time.perf_counter() - baslangic
        referans = ortam.referans
        kayit = {
            "senaryo": ad,
            "model": GUNCEL_MODEL,
            "aciklama": deney.aciklama,
            "calisma_sayisi": calisma,
            "parametreler": asdict(parametreler),
            "senaryo_imzasi": _senaryo_imzasi(senaryo),
            "olusturma_utc": datetime.now(UTC).isoformat(timespec="seconds"),
            "sure_sn": round(sure, 1),
            "olcutler": asdict(deney.topluluk),
            "tohumlar": deney.tohumlar,
            "buyume_saatleri": BUYUME_SAATLERI,
            "buyume_ha": deney.buyume_ha,
            "firms_buyume_ha": buyume_egrisi(
                referans.firms_toa, referans.kapsam, BUYUME_SAATLERI, referans.hucre_ha
            ),
        }
        d = _web_dizini(ad)
        d.mkdir(parents=True, exist_ok=True)
        yaz_raster(d / "model_toa.tif", deney.toa, senaryo)
        yaz_raster(d / "model_olasilik.tif", deney.olasilik, senaryo)
        (d / "sonuc.json").write_text(json.dumps(kayit, ensure_ascii=False, indent=2))
        return kayit
    finally:
        _simulasyon_kilidi.release()


def _olay_onbellek_oku(d: Path, surum: tuple[float, float, float]) -> _OlayPaketi | None:
    """Diskteki kaba `OlayPaketi` önbelleği güncelse tam çözünürlüklü rasterları açmadan yükler."""
    json_yol = d / "olay_paketi.json"
    npz_yol = d / "olay_paketi.npz"
    if not (json_yol.is_file() and npz_yol.is_file()):
        return None
    try:
        veri = json.loads(json_yol.read_text())
        if veri.get("bicim") != _ONBELLEK_SURUM or veri.get("surum") != list(surum):
            return None
        with np.load(npz_yol) as arsiv:
            if not all(b in arsiv.files for b in OLAY_BANTLARI):
                return None
            bantlar = {b: np.array(arsiv[b]) for b in OLAY_BANTLARI}
        return _OlayPaketi(bilgi=veri["bilgi"], bantlar=bantlar)
    except (OSError, ValueError, KeyError, json.JSONDecodeError):
        return None


def _olay_onbellek_yaz(d: Path, surum: tuple[float, float, float], paket) -> None:
    """Kaba `OlayPaketi`'ni sonraki açılışlarda doğrudan okunmak üzere diske yazar."""
    if not all(b in paket.bantlar for b in OLAY_BANTLARI):
        return
    try:
        d.mkdir(parents=True, exist_ok=True)
        np.savez(d / "olay_paketi.npz", **{b: paket.bantlar[b] for b in OLAY_BANTLARI})
        (d / "olay_paketi.json").write_text(
            json.dumps(
                {"bicim": _ONBELLEK_SURUM, "surum": list(surum), "bilgi": paket.bilgi},
                ensure_ascii=False,
            )
        )
    except OSError:
        pass


@lru_cache(maxsize=2)
def _olay_paketi(ad: str, surum: tuple[float, float, float]):
    """`surum`: (model_toa, sonuc, rapor) zamanları; yeni simülasyon veya raporda paket yenilenir."""
    d = _web_dizini(ad)
    if (onbellek := _olay_onbellek_oku(d, surum)) is not None:
        return onbellek
    import rasterio

    from orman import olay

    with rasterio.open(d / "model_toa.tif") as ds:
        toa = ds.read(1)
    with rasterio.open(d / "model_olasilik.tif") as ds:
        olasilik = ds.read(1)
    kayit = json.loads((d / "sonuc.json").read_text())
    paket = olay.olay_paketi(
        _ortam(ad, numba_isit=False), toa, olasilik, _model_ozeti(kayit, _baseline_ozeti(ad))
    )
    _olay_onbellek_yaz(d, surum, paket)
    return paket


def _model_ozeti(kayit: dict, baseline: dict | None) -> dict:
    """Olay ekranının Analiz sekmesi: son simülasyonun ölçütleri ve `orman-dogrula` deneyleri."""
    olc = kayit["olcutler"]
    deneyler = (baseline or {}).get("deneyler", [])
    daire = next((x for x in deneyler if x["ad"] == "daire"), None)
    alanlar = ("dogru_ha", "yanlis_alarm_ha", "kacirilan_ha", "iou", "dice", "kappa")
    bitis = olc.get("bitis")
    zaman = olc.get("zaman")
    return {
        "ad": kayit["model"],
        "aciklama": kayit["aciklama"],
        "calisma_sayisi": kayit["calisma_sayisi"],
        "esit_alan_iou": _sonlu(olc["esit_alan"]["iou"]),
        "esit_alan_iou_sapma": _sonlu(
            kayit.get("tohumlar", {}).get("esit_alan_iou", {}).get("sapma")
        ),
        "daire_iou": _sonlu(daire["esit_alan_iou"]) if daire else None,
        # Ana ölçüt: bitişte Sørensen (yakalama ve isabetin harmonik ortalaması).
        "bitis_dice": _sonlu(bitis["dice"]) if bitis else None,
        "bitis_dice_sapma": _sonlu(kayit.get("tohumlar", {}).get("bitis_dice", {}).get("sapma")),
        "daire_dice": _sonlu(daire["bitis_dice"]) if daire else None,
        "esit_alan": {a: _sonlu(olc["esit_alan"][a]) for a in alanlar},
        # Model alanının gerçek alana eşitlendiği an; ön yüz hata katmanını bununla çizer.
        "esit_alan_esik_dk": _sonlu(olc["esit_alan_esik"]),
        "bitis": {a: _sonlu(bitis[a]) for a in ("model_ha", "iou", "dice", "isabet", "duyarlilik")}
        if bitis
        else None,
        "zaman": {
            a: _sonlu(zaman[a])
            for a in ("ortanca_saat", "ceyrek_alt_saat", "ceyrek_ust_saat", "oran_12_saat_icinde")
        }
        if zaman
        else None,
        "deneyler": [
            {
                "ad": x["ad"],
                "aciklama": x["aciklama"],
                "iou": _sonlu(x["esit_alan_iou"]),
                "dice": _sonlu(x["bitis_dice"]),
            }
            for x in deneyler
        ],
    }


def _guncel_olay_paketi(ad: str):
    senaryo = _senaryo(ad)
    d = _web_dizini(ad)
    if not _onbellek_guncel(d, senaryo):
        _simulasyon_calistir(ad, calisma=20)
    rapor = ISLENMIS_VERI_DIZINI / ad / "dogrulama" / "rapor.json"
    surum = (
        (d / "model_toa.tif").stat().st_mtime,
        (d / "sonuc.json").stat().st_mtime,
        rapor.stat().st_mtime if rapor.exists() else 0.0,
    )
    return _olay_paketi(ad, surum)


def _canli_olay_paketi(ad: str) -> _OlayPaketi:
    d = _web_dizini(ad)
    bilgi_yol = d / "bilgi.json"
    bantlar_yol = d / "bantlar.npz"
    if not (bilgi_yol.is_file() and bantlar_yol.is_file()):
        raise HTTPException(404, f"Canlı simülasyon bulunamadı: {ad}")
    bilgi = json.loads(bilgi_yol.read_text(encoding="utf-8"))
    with np.load(bantlar_yol) as arsiv:
        bantlar = {b: np.array(arsiv[b]) for b in OLAY_BANTLARI}
    return _OlayPaketi(bilgi=bilgi, bantlar=bantlar)


@app.get("/api/canli/nokta")
def canli_nokta(enlem: float, boylam: float) -> dict:
    from orman.canli import nokta_kontrol

    try:
        return nokta_kontrol(enlem, boylam)
    except ValueError as hata:
        raise HTTPException(400, str(hata)) from hata


@app.post("/api/canli/simulasyon")
def canli_simulasyon(istek: CanliSimulasyonIstegi) -> dict:
    from orman.canli import canli_simulasyon_calistir

    if not _simulasyon_kilidi.acquire(blocking=False):
        raise HTTPException(409, "Bir simülasyon zaten çalışıyor.")
    try:
        return canli_simulasyon_calistir(
            enlem=istek.enlem,
            boylam=istek.boylam,
            saat=istek.saat,
            baslik=istek.baslik,
            hava_ayari=istek.hava.model_dump() if istek.hava else None,
        )
    except ValueError as hata:
        raise HTTPException(400, str(hata)) from hata
    finally:
        _simulasyon_kilidi.release()


@app.get("/api/yanginlar/{ad}/olay")
def olay_bilgisi(ad: str) -> dict:
    paket = _canli_olay_paketi(ad) if _canli_mi(ad) else _guncel_olay_paketi(ad)
    yol = ISLENMIS_VERI_DIZINI / ad / "sahne.json"
    sahne = json.loads(yol.read_text()) if yol.exists() else None
    return paket.bilgi | {"sahne": sahne}


@app.get("/api/yanginlar/{ad}/olay/{bant}")
def olay_bandi(ad: str, bant: str) -> Response:
    """Kaba ızgarada ham dizi (satır sırasıyla, küçük-sonlu). Boyut: `/olay` → `izgara`."""
    if bant not in OLAY_BANTLARI:
        raise HTTPException(404, f"Bilinmeyen bant: {bant}")
    paket = _canli_olay_paketi(ad) if _canli_mi(ad) else _guncel_olay_paketi(ad)
    veri = paket.bantlar[bant]
    if bant in ("model_toa", "firms_toa"):
        veri = _dakika_kodla(veri)
    elif bant in ("gercek", "olasilik", "siddet"):
        veri = np.round(np.nan_to_num(veri, nan=0.0) * 255).astype(np.uint8)
    elif bant == "yukseklik":
        veri = veri.astype("<f4")
    return Response(
        np.ascontiguousarray(veri).tobytes(),
        media_type="application/octet-stream",
        headers={
            "X-Veri-Turu": str(veri.dtype),
            "X-Genislik": str(veri.shape[1]),
            "X-Yukseklik": str(veri.shape[0]),
        },
    )


@app.get("/api/yanginlar/{ad}/iha")
def olay_iha(
    ad: str,
    iha_sayisi: int = 3,
    algoritma: Literal["optimize", "baseline"] = "optimize",
) -> dict:
    """Seçilen yangın için dinamik çoklu İHA keşif rotaları ve Baseline/Optimize kıyası."""
    from orman.iha.planlayici import iha_gorev_simulasyonu

    paket = _canli_olay_paketi(ad) if _canli_mi(ad) else _guncel_olay_paketi(ad)
    bilgi = paket.bilgi
    izg = bilgi["izgara"]
    tutusma = bilgi["tutusma"]
    ruzgar_yon = bilgi["seriler"]["ruzgar_yon"][0] if bilgi["seriler"].get("ruzgar_yon") else 0.0
    t0 = datetime.fromisoformat(bilgi["tutusma_utc"])
    t1 = datetime.fromisoformat(bilgi["bitis_utc"])
    bitis_saat = max((t1 - t0).total_seconds() / 3600.0, 1.0)
    try:
        return iha_gorev_simulasyonu(
            toa_dk=paket.bantlar["model_toa"],
            hucre_m=float(izg["hucre_m"]),
            genislik_km=float(izg["genislik_km"]),
            yukseklik_km=float(izg["yukseklik_km"]),
            tutusma_xz=(float(tutusma["x"]), float(tutusma["z"])),
            ruzgar_yonu_derece=float(ruzgar_yon),
            bitis_saat=bitis_saat,
            iha_sayisi=iha_sayisi,
            algoritma=algoritma,
        )
    except ValueError as hata:
        raise HTTPException(400, str(hata)) from hata


statik_bagla(app)
