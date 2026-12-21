"""Sanal İHA filo parametreleri ve veri modelleri."""

from dataclasses import dataclass

# İHA rota ve gövde renkleri (yüksek kontrastlı, koyu haritada okunur)
IHA_RENKLERI: tuple[str, ...] = (
    "#38bdf8",  # gök mavisi
    "#a78bfa",  # lavanta mor
    "#34d399",  # zümrüt yeşili
    "#f472b6",  # pembe
    "#fbbf24",  # kehribar
    "#fb7185",  # mercan
)


@dataclass(frozen=True)
class IhaProfili:
    """Orman yangını keşif İHA'sı (sabit kanatlı) fiziksel ve görev profili."""

    hiz_ms: float = 25.0  # seyir hızı (m/s, 90 km/sa)
    batarya_dk: float = 120.0  # tam şarjla uçuş süresi (dk, 2 saat)
    sarj_dk: float = 15.0  # üste dönüşte batarya değişim / şarj süresi (dk)
    yedek_batarya: float = 0.15  # güvenli dönüş payı (%15)
    gorus_genisligi_m: float = 500.0  # yerdeki sensör tarama şeridi genişliği (m)
    irtifa_m: float = 220.0  # arazi üstü uçuş irtifası (m)
    yeniden_planlama_dk: float = 60.0  # dinamik cephe yeniden planlama aralığı (dk)

    @property
    def hiz_km_dk(self) -> float:
        return self.hiz_ms * 60.0 / 1000.0

    @property
    def kullanilabilir_ucus_dk(self) -> float:
        return self.batarya_dk * (1.0 - self.yedek_batarya)

    @property
    def azami_sorti_km(self) -> float:
        return self.kullanilabilir_ucus_dk * self.hiz_km_dk


VARSAYILAN_PROFIL = IhaProfili()
