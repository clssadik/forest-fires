import numpy as np
import pytest
from fastapi.testclient import TestClient

from orman import api
from orman.iha import (
    IhaProfili,
    baseline_bol,
    cephe_noktalari,
    guvenli_us_konumu,
    iha_gorev_simulasyonu,
    optimize_bol,
)
from orman.iha.planlayici import _mesafe_matrisi, _tur_uzunlugu, _us_mesafe

client = TestClient(api.app)


def _sentetik_toa(satir: int = 80, sutun: int = 80, hucre_m: float = 150.0) -> np.ndarray:
    """Asimetrik (doğuya uzanan eliptik) büyüyen yangın TOA ızgarası (dakika)."""
    ys, xs = np.mgrid[0:satir, 0:sutun]
    cy, cx = satir / 2.0, sutun / 2.0
    # Doğuya (+x) hızlı, batıya yavaş uzayan cephe
    dx = (xs - cx) * hucre_m / 1000.0
    dz = (ys - cy) * hucre_m / 1000.0
    dx_olcek = np.where(dx >= 0, dx * 0.55, dx * 1.8)
    r = np.hypot(dx_olcek, dz * 1.1)
    toa = r * 120.0  # km başına 120 dk
    toa[r > 4.5] = np.nan
    return toa.astype(np.float32)


def test_cephe_noktalari_ve_us_konumu():
    toa = _sentetik_toa()
    noktalar = cephe_noktalari(toa, hucre_m=150.0, dakika=360.0, genislik_km=12.0, yukseklik_km=12.0)
    assert noktalar.ndim == 2 and noktalar.shape[1] == 2
    assert noktalar.shape[0] >= 10

    # Kuzeyden esen rüzgâr (0°) -> güvenli üs tutuşmanın kuzeyinde (-z)
    ux, uz = guvenli_us_konumu((0.0, 0.0), 0.0, 12.0, 12.0, mesafe_km=2.0)
    assert abs(ux) < 0.05
    assert uz < -1.5


def test_optimize_en_uzun_turu_baselinedan_kisaltir():
    toa = _sentetik_toa()
    noktalar = cephe_noktalari(toa, hucre_m=150.0, dakika=480.0, genislik_km=12.0, yukseklik_km=12.0)
    us = (-3.5, 0.0)  # Üs batıda, cephe doğuya uzanıyor -> asimetrik yük

    d_mat = _mesafe_matrisi(noktalar)
    d_us = _us_mesafe(noktalar, us)

    bas_rotalar = baseline_bol(noktalar, us, iha_sayisi=3)
    opt_rotalar = optimize_bol(noktalar, us, iha_sayisi=3)

    # Tüm noktalar eksiksiz atanmalı
    assert sorted(i for r in bas_rotalar for i in r) == list(range(len(noktalar)))
    assert sorted(i for r in opt_rotalar for i in r) == list(range(len(noktalar)))

    bas_max = max(_tur_uzunlugu(r, d_mat, d_us) for r in bas_rotalar)
    opt_max = max(_tur_uzunlugu(r, d_mat, d_us) for r in opt_rotalar)
    assert opt_max < bas_max


def test_batarya_kisiti_sarj_donusu_tetikler():
    toa = _sentetik_toa()
    kisa_batarya = IhaProfili(hiz_ms=15.0, batarya_dk=12.0, sarj_dk=10.0, gorus_genisligi_m=300.0)
    sonuc = iha_gorev_simulasyonu(
        toa_dk=toa,
        hucre_m=150.0,
        genislik_km=12.0,
        yukseklik_km=12.0,
        tutusma_xz=(0.0, 0.0),
        ruzgar_yonu_derece=270.0,
        bitis_saat=8.0,
        iha_sayisi=1,
        algoritma="optimize",
        profil=kisa_batarya,
    )
    assert sonuc["ozet"]["sarj_sayisi"] >= 1
    assert sonuc["ozet"]["tespit_sayisi"] > 0
    assert sonuc["karsilastirma"]["optimize"]["ort_tam_tarama_dk"] <= (
        sonuc["karsilastirma"]["baseline"]["ort_tam_tarama_dk"] + 1e-6
    )


def test_iha_gecersiz_parametre_hatasi():
    toa = _sentetik_toa()
    with pytest.raises(ValueError):
        iha_gorev_simulasyonu(toa, 150.0, 12.0, 12.0, (0.0, 0.0), 0.0, 6.0, iha_sayisi=0)
    with pytest.raises(ValueError):
        iha_gorev_simulasyonu(toa, 150.0, 12.0, 12.0, (0.0, 0.0), 0.0, 6.0, iha_sayisi=7)


def test_api_iha_uc_noktasi(monkeypatch):
    toa = _sentetik_toa()
    sahte_paket = api._OlayPaketi(
        bilgi={
            "ad": "test_yangin",
            "baslik": "Test",
            "tutusma_utc": "2026-07-01T12:00:00+00:00",
            "bitis_utc": "2026-07-01T20:00:00+00:00",
            "izgara": {"hucre_m": 150.0, "genislik_km": 12.0, "yukseklik_km": 12.0},
            "tutusma": {"x": 0.0, "z": 0.0},
            "seriler": {"ruzgar_yon": [315.0]},
        },
        bantlar={"model_toa": toa},
    )
    monkeypatch.setattr(api, "_guncel_olay_paketi", lambda ad: sahte_paket)

    yanit = client.get("/api/yanginlar/test_yangin/iha?iha_sayisi=3&algoritma=optimize")
    assert yanit.status_code == 200
    veri = yanit.json()
    assert veri["iha_sayisi"] == 3
    assert veri["algoritma"] == "optimize"
    assert len(veri["pencereler"]) >= 4
    assert "optimize" in veri["karsilastirma"]
    assert "baseline" in veri["karsilastirma"]

    # Geçersiz iha_sayisi -> 400
    hata = client.get("/api/yanginlar/test_yangin/iha?iha_sayisi=9")
    assert hata.status_code == 400
