from datetime import UTC, datetime, timedelta

import numpy as np
import pandas as pd
import pytest
import rasterio
from fastapi.testclient import TestClient

from orman import api, canli, olay
from orman.veri import arazi_ortusu, dem, hava

client = TestClient(api.app)


def _sahte_tahmin(saat: int = 24) -> pd.DataFrame:
    bas = datetime(2026, 7, 15, 12, 0, tzinfo=UTC)
    n = saat + 6
    zamanlar = [(bas + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M:%SZ") for i in range(n)]
    hiz = np.full(n, 8.0)
    yon = np.full(n, 315.0)
    u, v = hava.ruzgar_uv(hiz, yon)
    return pd.DataFrame(
        {
            "zaman_utc": zamanlar,
            "nokta": 0,
            "enlem": 36.85,
            "boylam": 28.25,
            "rakim": 120.0,
            "sicaklik_c": np.full(n, 35.0),
            "bagil_nem": np.full(n, 22.0),
            "ruzgar_hizi_ms": hiz,
            "ruzgar_yonu": yon,
            "ruzgar_esinti_ms": hiz * 1.4,
            "yagis_mm": np.zeros(n),
            "ruzgar_u": u,
            "ruzgar_v": v,
        }
    )


def test_turkiye_disi_ve_gecersiz_saat_400():
    # Türkiye dışı koordinat (Atina)
    yanit = client.post("/api/canli/simulasyon", json={"enlem": 37.98, "boylam": 23.72, "saat": 12})
    assert yanit.status_code == 400

    # Çok kısa saat
    yanit = client.post("/api/canli/simulasyon", json={"enlem": 36.85, "boylam": 28.25, "saat": 2})
    assert yanit.status_code == 400

    # Çok uzun saat
    yanit = client.post("/api/canli/simulasyon", json={"enlem": 36.85, "boylam": 28.25, "saat": 72})
    assert yanit.status_code == 400


def test_kalibre_bolge_kontrolu():
    # Marmaris (Ege–Akdeniz kızılçam kuşağı içi)
    assert canli.kalibre_bolgede_mi(36.85, 28.25) is True
    # Trabzon ve Artvin (kalibrasyon bölgesi dışı)
    assert canli.kalibre_bolgede_mi(41.00, 39.72) is False
    assert canli.kalibre_bolgede_mi(41.18, 41.82) is False


def test_canli_simulasyon_tam_dongu(tmp_path, monkeypatch):
    monkeypatch.setattr(canli, "ISLENMIS_VERI_DIZINI", tmp_path)
    monkeypatch.setattr(api, "ISLENMIS_VERI_DIZINI", tmp_path)
    monkeypatch.setattr(canli, "YARI_GENISLIK_DERECE", 0.015)

    def _sahte_dem(izgara):
        s, c = izgara.sekil
        y = np.linspace(100.0, 220.0, s, dtype=np.float32)[:, None]
        return np.broadcast_to(y, (s, c)).copy()

    def _sahte_ortu(izgara):
        ortu = np.full(izgara.sekil, 10, dtype=np.uint8)  # ağaç örtüsü
        yakit = arazi_ortusu.yakit_sinifina_cevir(ortu)
        return ortu, yakit

    monkeypatch.setattr(dem, "uzaktan_oku", _sahte_dem)
    monkeypatch.setattr(arazi_ortusu, "uzaktan_oku", _sahte_ortu)
    monkeypatch.setattr(hava, "tahmin_indir", lambda enlem, boylam, saat=48: _sahte_tahmin(saat))

    asil = canli.canli_simulasyon_calistir
    monkeypatch.setattr(
        canli,
        "canli_simulasyon_calistir",
        lambda enlem, boylam, saat=24, baslik=None, hava_ayari=None: asil(
            enlem, boylam, saat=saat, baslik=baslik, calisma=2, hava_ayari=hava_ayari
        ),
    )

    # 1) Kalibre bölge (Marmaris)
    yanit = client.post(
        "/api/canli/simulasyon",
        json={"enlem": 36.85, "boylam": 28.25, "saat": 12, "baslik": "Marmaris Test"},
    )
    assert yanit.status_code == 200
    ozet = yanit.json()
    assert ozet["ad"] == "canli_3685_2825_12s"
    assert ozet["baslik"] == "Marmaris Test"
    assert ozet["kalibre_bolge"] is True
    assert ozet["uyari"] is None
    assert ozet["guven_notu"] == canli.GUVEN_NOTU

    # 2) Olay JSON
    olay_yanit = client.get(f"/api/yanginlar/{ozet['ad']}/olay")
    assert olay_yanit.status_code == 200
    bilgi = olay_yanit.json()
    assert bilgi["gercek_ha"] == 0
    assert bilgi["canli"]["kalibre_bolge"] is True
    assert bilgi["canli"]["saat"] == 12
    assert bilgi["model"]["esit_alan_iou"] == 0
    assert bilgi["model"]["bitis"]["model_ha"] > 0
    assert bilgi["sahne"] is not None
    assert len(bilgi["seriler"]["saatler"]) == 13

    # 3) Bantlar
    satir, sutun = bilgi["izgara"]["satir"], bilgi["izgara"]["sutun"]
    for bant in api.OLAY_BANTLARI:
        b_yanit = client.get(f"/api/yanginlar/{ozet['ad']}/olay/{bant}")
        assert b_yanit.status_code == 200
        assert int(b_yanit.headers["x-yukseklik"]) == satir
        assert int(b_yanit.headers["x-genislik"]) == sutun

    firms_toa = np.frombuffer(
        client.get(f"/api/yanginlar/{ozet['ad']}/olay/firms_toa").content, np.uint16
    )
    assert np.all(firms_toa == olay.YOK)
    gercek = np.frombuffer(client.get(f"/api/yanginlar/{ozet['ad']}/olay/gercek").content, np.uint8)
    assert np.all(gercek == 0)
    model_toa = np.frombuffer(
        client.get(f"/api/yanginlar/{ozet['ad']}/olay/model_toa").content, np.uint16
    )
    assert np.any(model_toa != olay.YOK)

    # 4) 3B zemin yükseklik dokusu (float16)
    zemin_yanit = client.get(f"/api/yanginlar/{ozet['ad']}/sahne/zemin_yukseklik.bin")
    assert zemin_yanit.status_code == 200
    z_satir = bilgi["sahne"]["zemin"]["satir"]
    z_sutun = bilgi["sahne"]["zemin"]["sutun"]
    assert len(zemin_yanit.content) == z_satir * z_sutun * 2

    # 5) Kalibrasyon dışı bölge (Trabzon) uyarılı çalışır
    trabzon = client.post(
        "/api/canli/simulasyon",
        json={"enlem": 41.00, "boylam": 39.72, "saat": 6},
    )
    assert trabzon.status_code == 200
    assert trabzon.json()["kalibre_bolge"] is False
    assert trabzon.json()["uyari"] is not None


def test_yanmaz_alanda_400_ve_yol_gecisi_korumasi(tmp_path, monkeypatch):
    monkeypatch.setattr(canli, "ISLENMIS_VERI_DIZINI", tmp_path)
    monkeypatch.setattr(api, "ISLENMIS_VERI_DIZINI", tmp_path)
    monkeypatch.setattr(canli, "YARI_GENISLIK_DERECE", 0.015)
    monkeypatch.setattr(dem, "uzaktan_oku", lambda izg: np.zeros(izg.sekil, dtype=np.float32))
    monkeypatch.setattr(
        arazi_ortusu,
        "uzaktan_oku",
        lambda izg: (np.full(izg.sekil, 80, dtype=np.uint8), np.zeros(izg.sekil, dtype=np.uint8)),
    )
    monkeypatch.setattr(hava, "tahmin_indir", lambda enlem, boylam, saat=48: _sahte_tahmin(saat))

    yanit = client.post("/api/canli/simulasyon", json={"enlem": 36.85, "boylam": 28.25, "saat": 12})
    assert yanit.status_code == 400
    assert "yanıcı bitki örtüsü yok" in yanit.json()["detail"]

    # Geçersiz canlı adlar (path traversal / desen dışı) 404 döner
    assert client.get("/api/yanginlar/canli_olmayan_12s/olay").status_code == 404
    assert client.get("/api/yanginlar/canli_1234_5678_12s/olay").status_code == 404
    with pytest.raises(ValueError, match="yanıcı bitki örtüsü yok"):
        canli._en_yakin_yanabilir(np.zeros((20, 20), dtype=bool), 10, 10, 30.0)


def test_nokta_kontrol_uc_noktasi(monkeypatch):
    class _SahteRaster:
        def __init__(self, deger, nodata=None):
            self._deger = deger
            self.nodata = nodata

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def sample(self, coords):
            return [np.array([self._deger])]

    durum = {"wc": 10, "dem": 145.67}

    def _sahte_open(url):
        if "esa-worldcover" in url:
            return _SahteRaster(durum["wc"], nodata=0)
        if durum["dem"] == "404":
            raise rasterio.errors.RasterioIOError("404 Not Found")
        return _SahteRaster(durum["dem"], nodata=dem.NODATA)

    monkeypatch.setattr(canli.rasterio, "open", _sahte_open)
    canli._nokta_ornekle.cache_clear()
    sahte_hava = {"ruzgar_ms": 4.2, "ruzgar_yonu": 315, "bagil_nem": 38}
    monkeypatch.setattr(canli, "simdiki_hava", lambda enlem, boylam: sahte_hava)
    yakin = {"enlem": 38.43, "boylam": 27.15, "mesafe_m": 420, "ortu_adi": "Çalılık"}
    monkeypatch.setattr(canli, "en_yakin_yanabilir_nokta", lambda enlem, boylam: yakin)

    # 1) Kalibre bölge içinde orman pikseli (Marmaris)
    yanit = client.get("/api/canli/nokta", params={"enlem": 36.85, "boylam": 28.25})
    assert yanit.status_code == 200
    veri = yanit.json()
    assert veri == {
        "enlem": 36.85,
        "boylam": 28.25,
        "worldcover_kodu": 10,
        "ortu_adi": "Ağaç örtüsü",
        "yakit_kodu": 1,
        "yakit_adi": "orman",
        "yanici": True,
        "yukseklik_m": 145.7,
        "kalibre_bolge": True,
        "uyari": None,
        "hava": {"ruzgar_ms": 4.2, "ruzgar_yonu": 315, "bagil_nem": 38},
        "en_yakin_yanabilir": None,
    }

    # 2) Yapılaşmış alan (wc=50) -> yanıcı değil, uyarılı
    durum["wc"] = 50
    durum["dem"] = 35.0
    canli._nokta_ornekle.cache_clear()
    yanit = client.get("/api/canli/nokta", params={"enlem": 38.42, "boylam": 27.14})
    assert yanit.status_code == 200
    veri = yanit.json()
    assert veri["worldcover_kodu"] == 50
    assert veri["ortu_adi"] == "Yapılaşmış alan"
    assert veri["yakit_kodu"] == 0
    assert veri["yakit_adi"] == "yanmaz"
    assert veri["yanici"] is False
    assert veri["uyari"] is not None
    assert "Yapılaşmış alan" in veri["uyari"]
    assert veri["en_yakin_yanabilir"] == yakin

    # 3) Su pikseli (wc=80) ve eksik DEM karosu (404) -> yukseklik_m=None, yanıcı değil
    durum["wc"] = 80
    durum["dem"] = "404"
    canli._nokta_ornekle.cache_clear()
    yanit = client.get("/api/canli/nokta", params={"enlem": 36.50, "boylam": 28.00})
    assert yanit.status_code == 200
    veri = yanit.json()
    assert veri["yanici"] is False
    assert veri["yukseklik_m"] is None
    assert veri["uyari"] is not None
    assert "Sürekli su" in veri["uyari"]

    # 4) Kalibrasyon bölgesi dışında orman pikseli (Trabzon) -> yanıcı=True, kalibrasyon uyarısı
    durum["wc"] = 10
    durum["dem"] = 512.24
    canli._nokta_ornekle.cache_clear()
    yanit = client.get("/api/canli/nokta", params={"enlem": 40.9, "boylam": 39.7})
    assert yanit.status_code == 200
    veri = yanit.json()
    assert veri["yanici"] is True
    assert veri["kalibre_bolge"] is False
    assert veri["yukseklik_m"] == 512.2
    assert veri["uyari"] == canli.BOLGE_DISI_UYARI

    # 5) Türkiye sınırları dışı -> HTTP 400
    yanit = client.get("/api/canli/nokta", params={"enlem": 37.98, "boylam": 23.72})
    assert yanit.status_code == 400

    canli._nokta_ornekle.cache_clear()


def test_canli_hava_modlari_ve_yayilmadi(tmp_path, monkeypatch):
    monkeypatch.setattr(canli, "ISLENMIS_VERI_DIZINI", tmp_path)
    monkeypatch.setattr(api, "ISLENMIS_VERI_DIZINI", tmp_path)
    monkeypatch.setattr(canli, "YARI_GENISLIK_DERECE", 0.015)

    def _sahte_dem(izgara):
        s, c = izgara.sekil
        y = np.linspace(100.0, 220.0, s, dtype=np.float32)[:, None]
        return np.broadcast_to(y, (s, c)).copy()

    def _sahte_ortu(izgara):
        ortu = np.full(izgara.sekil, 10, dtype=np.uint8)
        return ortu, arazi_ortusu.yakit_sinifina_cevir(ortu)

    def _tahmin_cagrilmamali(*_args, **_kwargs):
        raise AssertionError("Yaz veya özel hava modunda Open-Meteo çağrılmamalı")

    monkeypatch.setattr(dem, "uzaktan_oku", _sahte_dem)
    monkeypatch.setattr(arazi_ortusu, "uzaktan_oku", _sahte_ortu)
    monkeypatch.setattr(hava, "tahmin_indir", _tahmin_cagrilmamali)

    asil = canli.canli_simulasyon_calistir
    monkeypatch.setattr(
        canli,
        "canli_simulasyon_calistir",
        lambda enlem, boylam, saat=24, baslik=None, hava_ayari=None: asil(
            enlem, boylam, saat=saat, baslik=baslik, calisma=2, hava_ayari=hava_ayari
        ),
    )

    # 1) Yaz havası: yayılır, Open-Meteo'ya gitmez
    yanit = client.post(
        "/api/canli/simulasyon",
        json={"enlem": 36.85, "boylam": 28.25, "saat": 12, "hava": {"mod": "yaz"}},
    )
    assert yanit.status_code == 200
    ozet = yanit.json()
    assert ozet["ad"] == "canli_3685_2825_12s_yaz"
    bilgi = client.get(f"/api/yanginlar/{ozet['ad']}/olay").json()
    assert bilgi["canli"]["hava_modu"] == "yaz"
    assert bilgi["canli"]["yayilmadi"] is False
    assert bilgi["model"]["bitis"]["model_ha"] > 1.0

    # 2) Yüksek nemli özel hava: tutuşma hücresinde söner (yayilmadi=True)
    yanit = client.post(
        "/api/canli/simulasyon",
        json={
            "enlem": 36.85,
            "boylam": 28.25,
            "saat": 12,
            "hava": {
                "mod": "ozel",
                "sicaklik_c": 8.0,
                "bagil_nem": 90.0,
                "ruzgar_ms": 2.0,
                "ruzgar_yonu": 270.0,
            },
        },
    )
    assert yanit.status_code == 200
    ozet = yanit.json()
    assert ozet["ad"] == "canli_3685_2825_12s_ozel_8_90_20_270"
    bilgi = client.get(f"/api/yanginlar/{ozet['ad']}/olay").json()
    assert bilgi["canli"]["hava_modu"] == "ozel"
    assert bilgi["canli"]["yayilmadi"] is True

    # 3) Aralık dışı özel hava -> 400
    yanit = client.post(
        "/api/canli/simulasyon",
        json={
            "enlem": 36.85,
            "boylam": 28.25,
            "saat": 12,
            "hava": {"mod": "ozel", "bagil_nem": 150.0},
        },
    )
    assert yanit.status_code == 400
