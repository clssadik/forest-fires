"""Yangın cephesinden İHA hedef noktalarının çıkarılması ve güvenli üs konumu."""

import math

import numpy as np


def cephe_noktalari(
    toa_dk: np.ndarray,
    hucre_m: float,
    dakika: float,
    genislik_km: float,
    yukseklik_km: float,
    adim_m: float = 350.0,
    aktif_pencere_dk: float = 240.0,
    en_fazla_nokta: int = 120,
) -> np.ndarray:
    """`dakika` anındaki yangın çevresinden sıralı hedef noktalarını (N, 2) km cinsinden çıkarır.

    Önce yanmış alanın sınır hücrelerini (4-komşusundan en az biri henüz yanmamış olanlar) bulur.
    Aktif (son `aktif_pencere_dk` içinde yanmış) cephe varsa ona odaklanır; yangın durmuşsa
    tüm yanık çevresini kullanır. Noktaları uzaysal olarak zincirleyip `adim_m` aralığıyla
    seyreltir.
    """
    yanmis = np.isfinite(toa_dk) & (toa_dk <= dakika)
    if int(np.count_nonzero(yanmis)) == 0:
        return np.empty((0, 2), dtype=np.float64)

    satir_n, sutun_n = toa_dk.shape
    # 4-komşusundan en az biri yanmamış (veya ızgara kenarında) olan hücreler = çevre
    ic = np.zeros_like(yanmis)
    if satir_n > 2 and sutun_n > 2:
        ic[1:-1, 1:-1] = (
            yanmis[:-2, 1:-1]
            & yanmis[2:, 1:-1]
            & yanmis[1:-1, :-2]
            & yanmis[1:-1, 2:]
        )
    cevre = yanmis & (~ic)
    aktif_cevre = cevre & ((dakika - toa_dk) <= aktif_pencere_dk)
    secilen = aktif_cevre if int(np.count_nonzero(aktif_cevre)) >= 4 else cevre

    rs, cs = np.nonzero(secilen)
    if rs.size == 0:
        return np.empty((0, 2), dtype=np.float64)

    xs = (cs + 0.5) * hucre_m / 1000.0 - genislik_km / 2.0
    zs = (rs + 0.5) * hucre_m / 1000.0 - yukseklik_km / 2.0
    ham = np.column_stack((xs, zs))

    if ham.shape[0] <= 2:
        return ham

    # En yakın komşu zinciriyle çevre sırası oluştur (kırık/dağınık adaları da tutarlı bağlar)
    sirali = _yakin_komsu_sirala(ham)

    # Sensör görüş genişliğine uygun aralıkla seyrelt
    adim_km = max(adim_m / 1000.0, 0.1)
    secilmis = [sirali[0]]
    biriken = 0.0
    for i in range(1, sirali.shape[0]):
        d = float(np.hypot(sirali[i, 0] - sirali[i - 1, 0], sirali[i, 1] - sirali[i - 1, 1]))
        biriken += d
        if biriken >= adim_km:
            secilmis.append(sirali[i])
            biriken = 0.0

    sonuc = np.asarray(secilmis, dtype=np.float64)
    if sonuc.shape[0] > en_fazla_nokta:
        indeksler = np.linspace(0, sonuc.shape[0] - 1, en_fazla_nokta, dtype=int)
        sonuc = sonuc[indeksler]
    return sonuc


def _yakin_komsu_sirala(noktalar: np.ndarray) -> np.ndarray:
    """Noktaları en batıdaki noktadan başlayarak açgözlü en yakın komşu sırasına dizer."""
    n = noktalar.shape[0]
    ziyaret = np.zeros(n, dtype=bool)
    bas = int(np.argmin(noktalar[:, 0]))
    sira = np.empty(n, dtype=np.intp)
    sira[0] = bas
    ziyaret[bas] = True
    mevcut = bas
    for k in range(1, n):
        dx = noktalar[:, 0] - noktalar[mevcut, 0]
        dz = noktalar[:, 1] - noktalar[mevcut, 1]
        d2 = dx * dx + dz * dz
        d2[ziyaret] = np.inf
        sonraki = int(np.argmin(d2))
        sira[k] = sonraki
        ziyaret[sonraki] = True
        mevcut = sonraki
    return noktalar[sira]


def guvenli_us_konumu(
    tutusma_xz: tuple[float, float],
    ruzgar_yonu_derece: float,
    genislik_km: float,
    yukseklik_km: float,
    mesafe_km: float = 1.8,
) -> tuple[float, float]:
    """Tutuşma noktasının rüzgâr üstünde (güvenli tarafta) sabit İHA üssü belirler.

    `ruzgar_yonu_derece` rüzgârın geldiği meteorolojik yöndür (0° kuzey, 90° doğu).
    Sahne koordinatında +x doğu, +z güneydir.
    """
    rad = math.radians(ruzgar_yonu_derece)
    # Rüzgârın geldiği yöne doğru (yangının gerisi / rüzgâr üstü)
    dx = math.sin(rad) * mesafe_km
    dz = -math.cos(rad) * mesafe_km
    ux = float(np.clip(tutusma_xz[0] + dx, -genislik_km * 0.45, genislik_km * 0.45))
    uz = float(np.clip(tutusma_xz[1] + dz, -yukseklik_km * 0.45, yukseklik_km * 0.45))
    return round(ux, 3), round(uz, 3)
