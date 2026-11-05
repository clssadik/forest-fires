from datetime import datetime
from types import SimpleNamespace

from affine import Affine

from orman.izgara import Izgara
from orman.veri.cevre_verisi import MARJ_M, genis_izgara, secili_sahneler


def _sahne(ad, karo, gun, bulut):
    return SimpleNamespace(
        id=ad,
        datetime=datetime(2021, 7, gun),
        properties={"grid:code": karo, "eo:cloud_cover": bulut},
    )


def test_genis_izgara_ayni_merkezde_marj_kadar_buyur():
    izgara = Izgara("d", "EPSG:32636", Affine(30, 0, 500_000, 0, -30, 4_000_000), 1580, 1805)
    g = genis_izgara(izgara, 300.0)
    assert g.transform.c == 500_000 - MARJ_M
    assert g.transform.f == 4_000_000 + MARJ_M
    assert abs(g.genislik * 300.0 - (1580 * 30 + 2 * MARJ_M)) <= 150


def test_sahne_secimi_karo_basina_en_az_bulutlu_ilk_gun_once():
    sahneler = [
        _sahne("a", "U", 10, 1.0),
        _sahne("b", "U", 20, 5.0),
        _sahne("c", "U", 5, 9.0),
        _sahne("d", "V", 20, 3.0),
    ]
    secilen = [s.id for s in secili_sahneler(sahneler, "2021-07-20", karo_basina=2)]
    assert secilen == ["d", "b", "a"]
