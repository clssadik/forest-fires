"""Model senaryoları: bir yangın için ızgara, zaman aralığı ve tutuşma bilgisi."""

from dataclasses import dataclass
from datetime import UTC, date, datetime

from orman.izgara import CANAKKALE_2023 as CANAKKALE_2023_IZGARASI
from orman.izgara import IZMIR_2024 as IZMIR_2024_IZGARASI
from orman.izgara import MANAVGAT_2021 as MANAVGAT_2021_IZGARASI
from orman.izgara import MARMARIS_2022 as MARMARIS_2022_IZGARASI
from orman.izgara import MERSIN_2021 as MERSIN_2021_IZGARASI
from orman.izgara import Izgara


@dataclass(frozen=True)
class Senaryo:
    izgara: Izgara
    baslangic: date  # veri aralığının ilk günü (UTC)
    bitis: date  # veri aralığının son günü (UTC)
    tutusma_utc: datetime
    tutusma_konumu: tuple[float, float]  # (enlem, boylam), WGS84
    model_bitis_utc: datetime | None = None  # simülasyonun duracağı an (yaklaşık söndürme)
    # Sonradan başlayan ayrı yangınlar: (UTC an, enlem, boylam). Kayıtlı kundaklamalar ve yayılmayla
    # açıklanamayacak kadar uzakta beliren uydu tespitleri; model bunları o anda tutuşturur.
    ek_tutusmalar: tuple[tuple[datetime, float, float], ...] = ()
    baslik: str = ""  # arayüzde görünen ad
    konum: str = ""  # arayüzde görünen yer adı

    @property
    def ad(self) -> str:
        return self.izgara.ad


# Tutuşma: FIRMS'in ilk güçlü tespiti (MODIS, 28 Tem 2021 12:00 yerel = 09:00 UTC).
# Ayrıntı: docs/06-dogrulama-yanginlari.md (yalnızca yerelde).
MANAVGAT_2021 = Senaryo(
    izgara=MANAVGAT_2021_IZGARASI,
    baslangic=date(2021, 7, 26),
    bitis=date(2021, 8, 8),
    tutusma_utc=datetime(2021, 7, 28, 9, 0, tzinfo=UTC),
    tutusma_konumu=(36.9313, 31.3838),
    # FIRMS tespitlerinin %94'ü bu andan önce; sonrası dağınık, söner hâldeki noktalar.
    model_bitis_utc=datetime(2021, 8, 4, 0, 0, tzinfo=UTC),
    # Manavgat yangını tek yangın değil, ayrı kundaklamalardan oluşan bir küme (Nature npj Natural
    # Hazards 2025, "Up in flames": 28 Tem'de birden çok kundaklama, 29 Tem'de baraj yakınında yeni
    # bir kundaklama). İlk ikisi: ana tespitten 72 dk sonraki VIIRS geçişinde (10:12 UTC) gerçek
    # yanık izinin içinde ve çok pikselli yüksek FRP kümesiyle doğrulanan iki güneybatı odağı
    # (10:11'deki skar dışı 4,5 MW tekil piksel ve yerleşik alandaki skar dışı nokta elendi).
    # Sonuncusu: 29 Tem Saraçlı kundaklaması (476 MW, 02:22 yerel).
    ek_tutusmalar=(
        (datetime(2021, 7, 28, 10, 12, tzinfo=UTC), 36.86535, 31.31508),
        (datetime(2021, 7, 28, 10, 12, tzinfo=UTC), 36.87107, 31.35931),
        (datetime(2021, 7, 28, 23, 22, tzinfo=UTC), 36.88373, 31.56738),
    ),
    baslik="Manavgat 2021",
    konum="Manavgat, Antalya",
)

# Genelleme testi: kalibrasyonda hiç kullanılmaz. Tutuşma zamanı haberlerden (21 Haz 2022 20:02
# yerel = 17:02 UTC; FIRMS'in ilk geçişi 3,7 sa sonra, 20:45 UTC). Konum: o ilk geçişin
# (MODIS) en güçlü tespiti; yer adı Hisarönü, Bördübet mevkii. Ayrıntı: docs/06 (yalnızca yerelde).
MARMARIS_2022 = Senaryo(
    izgara=MARMARIS_2022_IZGARASI,
    baslangic=date(2022, 6, 19),
    bitis=date(2022, 6, 28),
    tutusma_utc=datetime(2022, 6, 21, 17, 2, tzinfo=UTC),
    tutusma_konumu=(36.8529, 28.0941),
    # Son FIRMS tespiti 24 Haz 00:25 UTC; yangın 24–25 Haz'da kontrol altına alındı.
    model_bitis_utc=datetime(2022, 6, 24, 6, 0, tzinfo=UTC),
    baslik="Marmaris 2022",
    konum="Marmaris, Muğla",
)

# Çanakkale 2023 (Damyeri / Kemel): 22 Ağu 2023 ~12:00 yerel (09:00 UTC); ilk VIIRS geçişi
# 10:07 UTC, en güçlü yüksek güvenli tespit 40,1409 K 26,5641 D (165 MW).
CANAKKALE_2023 = Senaryo(
    izgara=CANAKKALE_2023_IZGARASI,
    baslangic=date(2023, 8, 20),
    bitis=date(2023, 8, 26),
    tutusma_utc=datetime(2023, 8, 22, 9, 0, tzinfo=UTC),
    tutusma_konumu=(40.1409, 26.5641),
    model_bitis_utc=datetime(2023, 8, 24, 12, 0, tzinfo=UTC),
    baslik="Çanakkale 2023",
    konum="Damyeri, Çanakkale",
)

# İzmir 2024 (Karşıyaka / Yamanlar): 15 Ağu 2024 ~21:00 yerel (18:00 UTC, ilk ana küme
# 38,5274 K 27,1805 D); 16 Ağu'da şiddetli poyrazla büyüyüp 17 Ağu gece kontrol altına alındı.
IZMIR_2024 = Senaryo(
    izgara=IZMIR_2024_IZGARASI,
    baslangic=date(2024, 8, 12),
    bitis=date(2024, 8, 20),
    tutusma_utc=datetime(2024, 8, 15, 18, 0, tzinfo=UTC),
    tutusma_konumu=(38.5274, 27.1805),
    model_bitis_utc=datetime(2024, 8, 17, 18, 0, tzinfo=UTC),
    baslik="İzmir 2024",
    konum="Karşıyaka, İzmir",
)

# Mersin 2021 (Aydıncık): 28 Tem 2021 ~12:30 yerel (09:30 UTC; ilk MODIS 10:42 UTC 287 MW,
# ilk VIIRS 11:01 UTC 36,2387 K 33,2473 D 112 MW); 31 Tem sabahı %99,8+ yanmıştı.
MERSIN_2021 = Senaryo(
    izgara=MERSIN_2021_IZGARASI,
    baslangic=date(2021, 7, 26),
    bitis=date(2021, 8, 2),
    tutusma_utc=datetime(2021, 7, 28, 9, 30, tzinfo=UTC),
    tutusma_konumu=(36.2387, 33.2473),
    model_bitis_utc=datetime(2021, 7, 31, 6, 0, tzinfo=UTC),
    baslik="Mersin 2021",
    konum="Aydıncık, Mersin",
)

SENARYOLAR: dict[str, Senaryo] = {
    s.ad: s for s in (MANAVGAT_2021, MARMARIS_2022, CANAKKALE_2023, IZMIR_2024, MERSIN_2021)
}
