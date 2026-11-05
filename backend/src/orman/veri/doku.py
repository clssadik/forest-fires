"""Sahne görüntüleri için doku dosyaları.

Ekran kartına çözülmüş RGBA görüntü piksel başına 4 bayt tutar. BC1 sıkıştırması 0,5 bayt tutar,
kart bunu doğrudan okur ve tarayıcıda çözülmüş kopya oluşmaz. Dosya biçimi DDS, mipmap'ler dahil.
"""

import struct
import warnings

import etcpak
import numpy as np
from rasterio.errors import NotGeoreferencedWarning
from rasterio.io import MemoryFile

JPEG_KALITESI = 88
_DDS_BASLIK = 124
_DDSD = 0x1 | 0x2 | 0x4 | 0x1000 | 0x20000 | 0x80000  # caps, yükseklik, genişlik, biçim, mip, boyut
_DDPF_FOURCC = 0x4
_DDSCAPS = 0x8 | 0x1000 | 0x400000  # karmaşık, doku, mipmap


def yariya_indir(rgb: np.ndarray) -> np.ndarray:
    """(3, satır, sütun) görüntüyü 2 × 2 ortalamayla küçültür; tek kenar 1'de kalır."""
    _, s, c = rgb.shape
    a = rgb.astype(np.float32)
    if s > 1:
        n = s // 2 * 2
        a = (a[:, 0:n:2] + a[:, 1:n:2]) / 2
    if c > 1:
        n = c // 2 * 2
        a = (a[:, :, 0:n:2] + a[:, :, 1:n:2]) / 2
    return np.round(a).astype(np.uint8)


def _bc1(rgb: np.ndarray) -> bytes:
    """Bir mip düzeyi; kenarlar 4'ün katına tekrarla tamamlanır (blok boyutu)."""
    _, s, c = rgb.shape
    dolu = np.pad(rgb, ((0, 0), (0, -s % 4), (0, -c % 4)), mode="edge")
    alfa = np.full(dolu.shape[1:], 255, dtype=np.uint8)
    rgba = np.dstack([dolu[0], dolu[1], dolu[2], alfa])
    return etcpak.compress_bc1(rgba.tobytes(), rgba.shape[1], rgba.shape[0])


def bc1_dds(rgb: np.ndarray) -> bytes:
    """(3, satır, sütun) uint8 görüntüyü tam mipmap zinciriyle BC1 DDS dosyasına çevirir."""
    # Ekran kartları sıkıştırılmış dokunun taban boyutunu 4'ün katı ister.
    a = np.pad(rgb, ((0, 0), (0, -rgb.shape[1] % 4), (0, -rgb.shape[2] % 4)), mode="edge")
    _, s, c = a.shape
    duzeyler = []
    while True:
        duzeyler.append(_bc1(a))
        if a.shape[1] == 1 and a.shape[2] == 1:
            break
        a = yariya_indir(a)
    baslik = struct.pack(
        "<4s7I44x2I4s20x2I12x",
        b"DDS ",
        _DDS_BASLIK,
        _DDSD,
        s,
        c,
        len(duzeyler[0]),
        0,
        len(duzeyler),
        32,
        _DDPF_FOURCC,
        b"DXT1",
        _DDSCAPS,
        0,
    )
    return baslik + b"".join(duzeyler)


def jpeg(rgb: np.ndarray) -> bytes:
    """(3, satır, sütun) uint8 görüntünün JPEG baytları."""
    # Konum sahne koordinatından geliyor; JPEG'in coğrafi bilgi taşımaması beklenen durum.
    warnings.filterwarnings("ignore", category=NotGeoreferencedWarning)
    with MemoryFile() as dosya:
        with dosya.open(
            driver="JPEG",
            width=rgb.shape[2],
            height=rgb.shape[1],
            count=3,
            dtype="uint8",
            QUALITY=JPEG_KALITESI,
        ) as ds:
            ds.write(rgb)
        return dosya.read()
