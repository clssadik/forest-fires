import numpy as np
from affine import Affine

from orman.izgara import Izgara
from orman.veri.sahne_zemini import (
    MARJ_M,
    SU_KANALI,
    denizi_isle,
    genis_izgara,
    kaba_kutu_izgarasi,
    ortu_oranlari,
    rgba_dosyalari,
)


def _izgara(genislik=1580, yukseklik=1805) -> Izgara:
    return Izgara("d", "EPSG:32636", Affine(30, 0, 500_000, 0, -30, 4_000_000), genislik, yukseklik)


def test_genis_izgara_ayni_merkezde_marj_kadar_buyur():
    g = genis_izgara(_izgara(), 300.0)
    assert g.transform.c == 500_000 - MARJ_M
    assert g.transform.f == 4_000_000 + MARJ_M
    assert abs(g.genislik * 300.0 - (1580 * 30 + 2 * MARJ_M)) <= 150


def test_kaba_kutu_artan_kenari_kirpar():
    k = kaba_kutu_izgarasi(_izgara(1583, 1808))
    assert (k.genislik, k.yukseklik) == (1580, 1805)


def test_ortu_oranlari_toplami_bir_ve_karisik_hucreyi_yansitir():
    hedef = _izgara(1, 1)
    sinif = np.array([[10, 10, 40], [10, 40, 40], [50, 50, 50]], dtype=np.uint8)
    oran = ortu_oranlari(sinif, Affine(10, 0, 500_000, 0, -10, 4_000_000), hedef.crs, hedef)
    assert oran.sum() == np.float32(1.0) or abs(float(oran.sum()) - 1) < 1e-5
    assert abs(float(oran[0, 0, 0]) - 1 / 3) < 1e-5


def test_denizi_isle_acik_denizi_suya_cevirir():
    oran = np.zeros((7, 1, 2), dtype="float32")
    sonuc = denizi_isle(oran, np.array([[0.0, 50.0]]))
    assert sonuc[SU_KANALI, 0, 0] == 1
    assert sonuc[SU_KANALI, 0, 1] == 0


def test_rgba_dosyalari_kanallari_iki_dosyaya_boler():
    oran = np.ones((7, 4, 6), dtype="float32")
    oran[1] = 0.5
    oran[5] = 0.25
    bir, iki = rgba_dosyalari(oran)
    birinci = np.frombuffer(bir, dtype=np.uint8).reshape(4, 6, 4)
    ikinci = np.frombuffer(iki, dtype=np.uint8).reshape(4, 6, 4)
    assert birinci[0, 0].tolist() == [255, 128, 255, 255]
    assert ikinci[0, 0].tolist() == [255, 64, 255, 0]
