from affine import Affine

from orman.izgara import Izgara
from orman.veri.sahne_zemini import kaba_kutu_izgarasi


def _izgara(genislik=1580, yukseklik=1805) -> Izgara:
    return Izgara("d", "EPSG:32636", Affine(30, 0, 500_000, 0, -30, 4_000_000), genislik, yukseklik)


def test_kaba_kutu_artan_kenari_kirpar():
    k = kaba_kutu_izgarasi(_izgara(1583, 1808))
    assert (k.genislik, k.yukseklik) == (1580, 1805)
