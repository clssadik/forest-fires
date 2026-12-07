"""Yayılım modeli parametreleri (Numba/rasterio bağımlılığı olmadan okunabilir)."""

from dataclasses import dataclass, replace

import numpy as np

YAKIT_SINIF_SAYISI = 5  # 0 yanmaz, 1 orman, 2 maki, 3 ot, 4 tarım
GUNCEL_MODEL = "model_v1"  # web simülasyonunun kullandığı model


@dataclass(frozen=True)
class Parametreler:
    """Varsayılanlar ek mekanizmaları (yakıt farkı, nem, söndürme) kapalı tutar; testler ve
    ablasyonlar bunlardan kurulur. Modelin kullandığı değerler `V1`."""

    p_h: float = 0.58  # temel tutuşma olasılığı
    c1: float = 0.045  # rüzgar hızının genel etkisi (1/(m/s))
    c2: float = 0.131  # rüzgar yönünün etkisi (1/(m/s))
    a: float = 0.078  # eğim etkisi (1/derece)
    hiz_olcegi: float = 0.06  # p = 1 iken tutuşturma hızı (1/dk); zaman ölçeği, kalibre edilecek
    yanma_suresi_dk: float = 120.0  # hücrenin komşularını tutuşturabildiği süre (dk)
    # Yakıt sınıfı kodu -> p_veg / p_den. Hepsi 0: yalnızca yanar / yanmaz ayrımı.
    p_veg: tuple[float, ...] = (0.0,) * YAKIT_SINIF_SAYISI
    p_den: tuple[float, ...] = (0.0,) * YAKIT_SINIF_SAYISI
    # Ölü ince yakıtın sönme nemi (oran); 0 = nem etkisi kapalı. Bkz. model/nem.py
    sonme_nemi: float = 0.0
    # Söndürme vekili: bu andan (dk) sonra p'si eşiğin altındaki geçişler olmaz; 0 = kapalı.
    sondurme_esigi: float = 0.0
    sondurme_baslangic_dk: float = 0.0
    # Eşik altı geçişin tutulma olasılığı; 1 = hepsi tutulur. Kaçan geçişler yangını gece
    # canlı tutar, gündüz yeniden koşabilir.
    sondurme_olasiligi: float = 1.0
    # Son `sondurme_pencere_dk` içindeki büyüme hızı (ha/sa) bu değere ulaşınca ekipler
    # etkisizleşir (etkin tutma 0). 0 = kapalı, tutma sabit.
    sondurme_doygunluk_ha_sa: float = 0.0
    sondurme_pencere_dk: float = 60.0
    # > 0: eşik çevresinde p'ye bağlı yumuşak lojistik geçiş genişliği; 0 = eski sert eşik.
    sondurme_gecis_genisligi: float = 0.0
    # Kıvılcım sıçraması (ember spotting): yanan orman hücresinin rüzgârla rüzgâr altına
    # kıvılcım fırlatma olasılığı; 0 = kapalı.
    sicrama_olasiligi: float = 0.0
    sicrama_min_ruzgar_ms: float = 5.0  # kıvılcım kaldırmak için en az rüzgâr hızı (m/s)
    sicrama_uzaklik_olcegi_m: float = 90.0  # eşik üstü m/s başına ortalama sıçrama uzaklığı (m)
    sicrama_azami_m: float = 1000.0  # kıvılcım uçuş mesafesi üst sınırı (m)


def yakit_carpani(parametreler: Parametreler) -> np.ndarray:
    """Yakıt sınıfı başına (1 + p_veg) · (1 + p_den); tutuşma hızının yakıt payı."""
    return (1.0 + np.array(parametreler.p_veg)) * (1.0 + np.array(parametreler.p_den))


def nbr_scar_yogunluk(
    yakit: np.ndarray,
    nbr_once: np.ndarray | None,
    esik: float = 0.15,
    taban: float = 0.25,
) -> np.ndarray:
    """Yangın öncesi NBR'den orman/maki yakıt yoğunluğu (eski yanık izi sönümü).

    `nbr_once` yoksa tüm hücreler 1,0 döner. Orman (1) ve maki (2) sınıflarında sonlu
    `nbr_once < esik` olan hücreler `clip(nbr_once / esik, taban, 1,0)` ile sönümlenir;
    diğer yakıt sınıfları ve NaN hücreler 1,0 kalır.
    """
    yogunluk = np.ones(yakit.shape, dtype=np.float32)
    if nbr_once is None:
        return yogunluk
    maske = ((yakit == 1) | (yakit == 2)) & np.isfinite(nbr_once)
    yogunluk[maske] = np.clip(nbr_once[maske] / esik, taban, 1.0).astype(np.float32)
    return yogunluk


# Yakıt tablosu, Alexandridis vd. (2008) Tablo 1'den:
# p_veg tarım −0,3 · çalılık/ot 0 · kızılçam +0,4; p_den seyrek −0,4 · hafif −0,1 · normal 0.
# Orman = kızılçam (1,40); maki = çalılık (1,00); ot = kuru yaz otu (0,90), tarımdan ayrılmış;
# tarım = seyrek tarla/sulu bahçe (0,42).
YAKIT_TABLOSU = Parametreler(
    p_veg=(0.0, 0.4, 0.0, 0.0, -0.3),
    p_den=(0.0, 0.0, 0.0, -0.1, -0.4),
)

# Model v1: yakıt tablosu, yakıt nemi, fiziksel rüzgâr (c2 > c1), aktif eğim (a > 0) ve
# yumuşak lojistik söndürme; Manavgat 2021'e ayarlı, Marmaris 2022 ayarsız (genelleme testi).
# Sert adım yerine `sondurme_gecis_genisligi = 0,10` ile eşik çevresinde sürekli geçiş kullanılır;
# büyüme hızı doygunluğu kapalıdır (0).
V1 = replace(
    YAKIT_TABLOSU,
    hiz_olcegi=0.165,
    c1=0.080,
    c2=0.110,
    a=0.022,
    sonme_nemi=0.17,
    sondurme_esigi=0.54,
    sondurme_baslangic_dk=360.0,
    sondurme_olasiligi=0.92,
    sondurme_gecis_genisligi=0.10,
    sicrama_olasiligi=0.003,
    sicrama_min_ruzgar_ms=4.0,
    sicrama_uzaklik_olcegi_m=90.0,
    sicrama_azami_m=1000.0,
)
