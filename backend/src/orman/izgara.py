"""Ortak model ızgarası.

Tüm girdi katmanları (yükseklik, eğim, bitki örtüsü, yanmış alan...) aynı ızgaraya
oturtulur: aynı koordinat sistemi, aynı hücre boyutu, aynı satır/sütun sayısı.
Böylece `dizi[satir, sutun]` her katmanda aynı yeri gösterir.
"""

from dataclasses import dataclass

import numpy as np
from affine import Affine
from pyproj import Transformer
from rasterio.io import DatasetReader
from rasterio.warp import Resampling, reproject

BBox = tuple[float, float, float, float]  # (batı, güney, doğu, kuzey), WGS84 derece
EN_FAZLA_HUCRE = 400  # Olay ekranının kaba ızgarasının en uzun kenarı (hücre)


def kaba_carpan(sekil: tuple[int, int], en_fazla: int = EN_FAZLA_HUCRE) -> int:
    """Kaba ızgaranın bir hücresine düşen ince hücre sayısı (kenar başına)."""
    return max(1, int(np.ceil(max(sekil) / en_fazla)))


@dataclass(frozen=True)
class Izgara:
    ad: str
    crs: str
    transform: Affine
    genislik: int  # sütun sayısı
    yukseklik: int  # satır sayısı

    @classmethod
    def bboxtan(cls, ad: str, bbox: BBox, crs: str, cozunurluk: float) -> "Izgara":
        """WGS84 kutusunu verilen projeksiyona çevirir, kenarları hücre boyutuna hizalar."""
        donustur = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
        bati, guney, dogu, kuzey = bbox
        xs, ys = donustur.transform([bati, bati, dogu, dogu], [guney, kuzey, guney, kuzey])
        x0 = float(np.floor(min(xs) / cozunurluk) * cozunurluk)
        y1 = float(np.ceil(max(ys) / cozunurluk) * cozunurluk)
        x1 = float(np.ceil(max(xs) / cozunurluk) * cozunurluk)
        y0 = float(np.floor(min(ys) / cozunurluk) * cozunurluk)
        return cls(
            ad=ad,
            crs=crs,
            transform=Affine(cozunurluk, 0, x0, 0, -cozunurluk, y1),
            genislik=round((x1 - x0) / cozunurluk),
            yukseklik=round((y1 - y0) / cozunurluk),
        )

    @property
    def cozunurluk(self) -> float:
        return self.transform.a

    @property
    def sekil(self) -> tuple[int, int]:
        return (self.yukseklik, self.genislik)

    def wgs84_sinirlari(self) -> BBox:
        """Izgarayı kapsayan WGS84 kutusu (kaynak veriyi indirirken kullanılır)."""
        x0, y1 = self.transform @ (0, 0)
        x1, y0 = self.transform @ (self.genislik, self.yukseklik)
        geri = Transformer.from_crs(self.crs, "EPSG:4326", always_xy=True)
        lons, lats = geri.transform([x0, x0, x1, x1], [y0, y1, y0, y1])
        return (min(lons), min(lats), max(lons), max(lats))

    def rasterio_profili(self, dtype: str, nodata: float | None = None) -> dict:
        """GeoTIFF yazmak için rasterio profili (sıkıştırılmış, döşemeli)."""
        return {
            "driver": "GTiff",
            "crs": self.crs,
            "transform": self.transform,
            "width": self.genislik,
            "height": self.yukseklik,
            "count": 1,
            "dtype": dtype,
            "nodata": nodata,
            "compress": "deflate",
            "tiled": True,
            "blockxsize": 256,
            "blockysize": 256,
        }


def izgaraya_yansit(
    kaynak: DatasetReader,
    izgara: Izgara,
    yeniden_ornekleme: Resampling,
    dtype: str = "float32",
    nodata: float | None = None,
) -> np.ndarray:
    """Açık bir rasterio veri setinin ilk bandını ızgaraya yeniden örnekler.

    Sürekli veri (yükseklik) için `Resampling.bilinear`, sınıf verisi
    (bitki örtüsü) için `Resampling.nearest` veya `Resampling.mode` kullanın.
    """
    hedef = np.full(izgara.sekil, nodata if nodata is not None else 0, dtype=dtype)
    reproject(
        source=kaynak.read(1),
        destination=hedef,
        src_transform=kaynak.transform,
        src_crs=kaynak.crs,
        src_nodata=kaynak.nodata,
        dst_transform=izgara.transform,
        dst_crs=izgara.crs,
        dst_nodata=nodata,
        resampling=yeniden_ornekleme,
    )
    return hedef


# Manavgat 2021: FIRMS tespitlerinin kapsadığı alan + ~5 km tampon; UTM 36N, 30 m hücre.
MANAVGAT_2021 = Izgara.bboxtan(
    "manavgat_2021", (31.20, 36.70, 31.80, 37.12), crs="EPSG:32636", cozunurluk=30.0
)

# Marmaris 2022: FIRMS tespitlerinin kapsadığı alan (28,05–28,20 D, 36,82–36,89 K) + ~5 km tampon;
# UTM 35N (28° D, 35. dilimde), 30 m hücre.
MARMARIS_2022 = Izgara.bboxtan(
    "marmaris_2022", (27.99, 36.78, 28.26, 36.94), crs="EPSG:32635", cozunurluk=30.0
)

# Çanakkale 2023 (Damyeri / Kemel): FIRMS tespitleri (26,43–26,57 D, 40,06–40,15 K) + ~5 km tampon;
# UTM 35N, 30 m hücre.
CANAKKALE_2023 = Izgara.bboxtan(
    "canakkale_2023", (26.37, 40.00, 26.64, 40.21), crs="EPSG:32635", cozunurluk=30.0
)

# İzmir 2024 (Karşıyaka / Yamanlar): ana iz (27,07–27,19 D, 38,49–38,54 K) + ~4 km tampon;
# kuzeydoğudaki ilgisiz küçük izler ve güneydoğudaki sanayi noktası dışarıda. UTM 35N, 30 m hücre.
IZMIR_2024 = Izgara.bboxtan(
    "izmir_2024", (27.03, 38.45, 27.23, 38.59), crs="EPSG:32635", cozunurluk=30.0
)

# Mersin 2021 (Aydıncık): yalnızca Aydıncık izi (33,23–33,34 D, 36,13–36,25 K) + ~5 km tampon;
# ~25 km doğudaki ayrı Silifke yangını dışarıda. UTM 36N, 30 m hücre.
MERSIN_2021 = Izgara.bboxtan(
    "mersin_2021", (33.15, 36.08, 33.39, 36.30), crs="EPSG:32636", cozunurluk=30.0
)

# Hatay 2020 (Belen / İskenderun / Arsuz): ana iz (36,09–36,17 D, 36,50–36,55 K) + ~4–5 km tampon;
# kuzeydeki Payas sanayi noktaları ve 36,61 K'deki ikili dışarıda. UTM 37N, 30 m hücre.
HATAY_2020 = Izgara.bboxtan(
    "hatay_2020", (36.03, 36.46, 36.23, 36.59), crs="EPSG:32637", cozunurluk=30.0
)

# Adana 2021 (Aladağ / Boztahta): FIRMS tespitleri (35,42–35,56 D, 37,31–37,37 K) + ~5 km tampon;
# ~22 km kuzeydoğudaki ayrı Kozan yangını dışarıda. UTM 36N, 30 m hücre.
ADANA_2021 = Izgara.bboxtan(
    "adana_2021", (35.36, 37.26, 35.62, 37.42), crs="EPSG:32636", cozunurluk=30.0
)

# Bolu 2024 (Göynük / Bekirfakılar): FIRMS tespitleri (30,88–30,98 D, 40,32–40,39 K) + ~5 km tampon;
# çevrede ilgisiz yangın yok. UTM 36N, 30 m hücre.
BOLU_2024 = Izgara.bboxtan(
    "bolu_2024", (30.82, 40.28, 31.04, 40.44), crs="EPSG:32636", cozunurluk=30.0
)

# Manisa 2024 (Gördes / Salihli): ana iz (28,08–28,18 D, 38,69–38,84 K) + ~5 km tampon;
# ~10 km kuzeydoğudaki ilgisiz MODIS noktası dışarıda. UTM 35N, 30 m hücre.
MANISA_2024 = Izgara.bboxtan(
    "manisa_2024", (28.02, 38.65, 28.23, 38.88), crs="EPSG:32635", cozunurluk=30.0
)

# Köyceğiz 2021 (Yangı / Çayhisar): FIRMS tespitleri (28,72–28,92 D, 36,94–37,07 K) + ~5 km tampon;
# Muğla'daki diğer 2021 yangınları (>10 km uzakta) dışarıda. UTM 35N, 30 m hücre.
KOYCEGIZ_2021 = Izgara.bboxtan(
    "koycegiz_2021", (28.66, 36.89, 28.98, 37.12), crs="EPSG:32635", cozunurluk=30.0
)
