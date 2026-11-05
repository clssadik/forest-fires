import struct

import numpy as np

from orman.veri import doku


def test_yariya_indir_ortalar_ve_tek_kenari_atar():
    a = np.zeros((3, 3, 4), dtype=np.uint8)
    a[:, :, 0] = 100
    b = doku.yariya_indir(a)
    assert b.shape == (3, 1, 2)
    assert b[0, 0].tolist() == [50, 0]


def test_dds_basligi_ve_mip_zinciri():
    rgb = np.zeros((3, 10, 21), dtype=np.uint8)
    dosya = doku.bc1_dds(rgb)
    assert dosya[:4] == b"DDS "
    boyut, _, yukseklik, genislik = struct.unpack_from("<4I", dosya, 4)
    assert (boyut, yukseklik, genislik) == (124, 12, 24)
    assert struct.unpack_from("<I", dosya, 28)[0] == 5  # 24, 12, 6, 3, 1
    assert dosya[84:88] == b"DXT1"
    bloklar = [(6, 3), (3, 2), (2, 1), (1, 1), (1, 1)]  # kenar başına 4×4 blok
    assert len(dosya) == 128 + sum(g * y * 8 for g, y in bloklar)


def test_bc1_renk_kanallarini_karistirmaz():
    rgb = np.zeros((3, 8, 8), dtype=np.uint8)
    rgb[0] = 200  # kırmızı
    renk = struct.unpack_from("<H", doku.bc1_dds(rgb), 128)[0]  # RGB565
    assert renk >> 11 > 20 and renk & 0x1F == 0


def test_jpeg_baytlari():
    assert doku.jpeg(np.zeros((3, 16, 16), dtype=np.uint8))[:2] == b"\xff\xd8"
