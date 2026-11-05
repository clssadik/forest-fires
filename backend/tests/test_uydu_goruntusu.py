import numpy as np
from affine import Affine

from orman.izgara import Izgara, kaba_carpan
from orman.veri.uydu_goruntusu import (
    CIKTI_M,
    DENIZ_RENGI,
    denizi_boya,
    gercek_renk,
    goruntu_izgarasi,
)


def _izgara(genislik: int, yukseklik: int) -> Izgara:
    return Izgara(
        "deneme", "EPSG:32636", Affine(30, 0, 500_000, 0, -30, 4_000_000), genislik, yukseklik
    )


def test_goruntu_kaba_izgaranin_kutusunu_kaplar():
    izgara = _izgara(1583, 1808)
    k = kaba_carpan(izgara.sekil)
    hedef = goruntu_izgarasi(izgara)
    assert (hedef.transform.c, hedef.transform.f) == (500_000, 4_000_000)
    assert hedef.cozunurluk == CIKTI_M
    # Kaba ızgarada artan kenar kırpılır; görüntü de aynı yerde biter (yarım hücre yuvarlama payı).
    assert abs(hedef.genislik * CIKTI_M - 1583 // k * k * 30) <= CIKTI_M / 2
    assert abs(hedef.yukseklik * CIKTI_M - 1808 // k * k * 30) <= CIKTI_M / 2


def test_gercek_renk_kirpar_ve_nan_siyah_olur():
    rgb = np.array([[[0.0, 0.30, 0.9, np.nan]]] * 3, dtype="float32")
    sonuc = gercek_renk(rgb)
    assert sonuc.dtype == np.uint8
    assert sonuc[0, 0].tolist() == [0, 255, 255, 0]


def test_gercek_renk_koyu_tonlari_acar():
    assert gercek_renk(np.full((3, 1, 1), 0.03, dtype="float32"))[0, 0, 0] > 0.1 * 255


def test_denizi_boya_kiyidan_uzakta_tek_renk_karada_dokunmaz():
    rgb = np.full((3, 1, 400), 200, dtype=np.uint8)
    deniz = np.zeros((1, 400), dtype=bool)
    deniz[0, 100:] = True
    sonuc = denizi_boya(rgb, deniz, 30.0)
    assert sonuc[:, 0, 50].tolist() == [200, 200, 200]
    assert sonuc[:, 0, 399].tolist() == list(DENIZ_RENGI)
    assert 22 < sonuc[0, 0, 150] < 200
