import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from orman import api, olay
from orman.ayarlar import ISLENMIS_VERI_DIZINI
from orman.dogrulama.calistir import DENEYLER, GUNCEL_MODEL

client = TestClient(api.app)
AD = "manavgat_2021"
# Gerçek veriyle çalışan testler: bölge paketi yoksa (temiz klon) atlanır.
paket_gerekli = pytest.mark.skipif(
    not (ISLENMIS_VERI_DIZINI / AD / "yanmis_alan.tif").exists(),
    reason="Bölge paketi yok (uv run orman-veri manavgat_2021)",
)


def test_saglik():
    yanit = client.get("/api/saglik")
    assert yanit.status_code == 200
    assert yanit.json()["durum"] == "ok"


def test_yangin_listesi():
    yanginlar = client.get("/api/yanginlar").json()
    basliklar = {y["ad"]: y["baslik"] for y in yanginlar}
    assert basliklar == {
        AD: "Manavgat 2021",
        "marmaris_2022": "Marmaris 2022",
        "canakkale_2023": "Çanakkale 2023",
        "izmir_2024": "İzmir 2024",
        "mersin_2021": "Mersin 2021",
        "hatay_2020": "Hatay 2020",
        "adana_2021": "Adana 2021",
        "bolu_2024": "Bolu 2024",
        "manisa_2024": "Manisa 2024",
        "koycegiz_2021": "Köyceğiz 2021",
    }


def test_bilinmeyen_yangin_404():
    assert client.get("/api/yanginlar/yok_boyle/olay").status_code == 404
    assert client.get("/api/yanginlar/yok_boyle/olay/yukseklik").status_code == 404
    assert client.get("/api/yanginlar/yok_boyle/sahne/zemin_yukseklik.bin").status_code == 404


@paket_gerekli
def test_olay_ilk_istekte_simulasyonu_calistirir(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "_web_dizini", lambda ad: tmp_path / ad)
    asil_calistir = api._simulasyon_calistir
    monkeypatch.setattr(
        api, "_simulasyon_calistir", lambda ad, calisma=20: asil_calistir(ad, calisma=2)
    )
    api._olay_paketi.cache_clear()
    try:
        olay_yaniti = client.get(f"/api/yanginlar/{AD}/olay")
        assert olay_yaniti.status_code == 200
        bilgi = olay_yaniti.json()
        assert bilgi["model"]["ad"] == GUNCEL_MODEL
        assert bilgi["model"]["calisma_sayisi"] == 2
        assert 0 < bilgi["model"]["esit_alan"]["iou"] < 1

        d = tmp_path / AD
        assert (d / "model_toa.tif").exists()
        assert (d / "model_olasilik.tif").exists()
        sonuc = json.loads((d / "sonuc.json").read_text())
        assert sonuc["calisma_sayisi"] == 2
        assert sonuc["parametreler"]["c1"] == DENEYLER[GUNCEL_MODEL][1].c1

        toa_yanit = client.get(f"/api/yanginlar/{AD}/olay/model_toa")
        assert toa_yanit.status_code == 200
        assert toa_yanit.headers["x-veri-turu"] == "uint16"
        toa = np.frombuffer(toa_yanit.content, np.uint16)
        assert toa.size == bilgi["izgara"]["satir"] * bilgi["izgara"]["sutun"]
        yanan = toa[toa != api._YOK]
        assert yanan.size > 0 and yanan.max() <= 159 * 60

        assert client.get(f"/api/yanginlar/{AD}/sahne/yok.bin").status_code == 404

        # Diskteki önbellekten yeniden yüklerken Numba ısınması (`yayilim`) çalışmamalı.
        from orman.dogrulama import calistir

        api._olay_paketi.cache_clear()
        monkeypatch.setattr(
            calistir, "yayilim", lambda *a, **kw: pytest.fail("önbellekli olay yayilim çağırmamalı")
        )
        assert client.get(f"/api/yanginlar/{AD}/olay").status_code == 200
    finally:
        api._olay_paketi.cache_clear()


def test_onbellek_parametre_veya_senaryo_degisince_gecersizlesir(tmp_path):
    senaryo = api.SENARYOLAR[AD]
    d = tmp_path / AD
    d.mkdir()
    (d / "model_toa.tif").write_bytes(b"x")
    (d / "model_olasilik.tif").write_bytes(b"x")
    _, parametreler = DENEYLER[GUNCEL_MODEL]
    gecerli = {
        "model": GUNCEL_MODEL,
        "parametreler": api._parametre_sozlugu(parametreler),
        "senaryo_imzasi": api._senaryo_imzasi(senaryo),
    }
    (d / "sonuc.json").write_text(json.dumps(gecerli))
    assert api._onbellek_guncel(d, senaryo)
    bozuk = dict(gecerli, parametreler=dict(gecerli["parametreler"], c1=999.0))
    (d / "sonuc.json").write_text(json.dumps(bozuk))
    assert not api._onbellek_guncel(d, senaryo)
    assert api._sonlu(float("nan")) is None
    assert api._sonlu(1.5) == 1.5


def test_ortam_onbellekte_tutulmaz_ve_olay_paketi_numba_isitmaz(tmp_path, monkeypatch):
    assert not hasattr(api._ortam, "cache_info")

    d = tmp_path / AD
    d.mkdir()
    _, parametreler = DENEYLER[GUNCEL_MODEL]
    (d / "sonuc.json").write_text(
        json.dumps(
            {
                "model": GUNCEL_MODEL,
                "aciklama": "Model v1",
                "calisma_sayisi": 2,
                "parametreler": api._parametre_sozlugu(parametreler),
                "olcutler": {
                    "esit_alan": {
                        "dogru_ha": 1.0,
                        "yanlis_alarm_ha": 0.0,
                        "kacirilan_ha": 0.0,
                        "iou": 1.0,
                        "dice": 1.0,
                        "kappa": 1.0,
                    },
                    "esit_alan_esik": 10.0,
                },
            }
        )
    )

    class _SahteRaster:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self, _):
            return np.zeros((2, 2), dtype=np.float32)

    cagrilar = []

    def sahte_hazirla(senaryo, *, numba_isit=True):
        cagrilar.append((senaryo.ad, numba_isit))
        return object()

    import rasterio

    from orman.dogrulama import calistir

    monkeypatch.setattr(api, "_web_dizini", lambda ad: tmp_path / ad)
    monkeypatch.setattr(api, "_baseline_ozeti", lambda ad: None)
    monkeypatch.setattr(rasterio, "open", lambda yol: _SahteRaster())
    monkeypatch.setattr(
        calistir.DeneyOrtami, "hazirla", classmethod(lambda cls, s, **kw: sahte_hazirla(s, **kw))
    )
    sahte_bantlar = {b: np.zeros((2, 2), dtype=np.float32) for b in api.OLAY_BANTLARI}
    monkeypatch.setattr(
        olay,
        "olay_paketi",
        lambda ortam, toa, olasilik, ozet: olay.OlayPaketi({"ad": AD}, sahte_bantlar),
    )
    api._olay_paketi.cache_clear()
    try:
        paket = api._olay_paketi(AD, (1.0, 1.0, 0.0))
        assert paket.bilgi["ad"] == AD
        assert cagrilar == [(AD, False)]
        assert (d / "olay_paketi.json").is_file()
        assert (d / "olay_paketi.npz").is_file()

        # Aynı sürümle RAM önbelleği temizlense bile diskten okunmalı (_ortam çağrılmamalı).
        api._olay_paketi.cache_clear()
        paket2 = api._olay_paketi(AD, (1.0, 1.0, 0.0))
        assert paket2.bilgi["ad"] == AD
        assert set(paket2.bantlar) == set(api.OLAY_BANTLARI)
        assert cagrilar == [(AD, False)]

        # Sürüm değişince disk önbelleği geçersizleşip yeniden üretilmeli.
        api._olay_paketi.cache_clear()
        api._olay_paketi(AD, (2.0, 1.0, 0.0))
        assert cagrilar == [(AD, False), (AD, False)]
    finally:
        api._olay_paketi.cache_clear()
