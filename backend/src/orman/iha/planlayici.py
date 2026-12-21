"""Çoklu İHA keşif rotası planlama (Baseline ve Dengeli mTSP + 2-opt) ve görev simülasyonu."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from orman.iha.cephe import cephe_noktalari, guvenli_us_konumu
from orman.iha.parametreler import IHA_RENKLERI, VARSAYILAN_PROFIL, IhaProfili

# Durum kodları (ön yüzde kompakt dizi için): 0 = görevde, 1 = üsse dönüş, 2 = üste şarj
DURUM_GOREV = 0
DURUM_DONUS = 1
DURUM_SARJ = 2


@dataclass
class IhaRotaSonucu:
    iha_id: int
    ad: str
    renk: str
    mesafe_km: float
    sure_dk: float
    batarya_son: float
    sarj_sayisi: int
    taranan_indeksler: list[int]
    yol: list[list[float]]  # [x, z, dk, batarya_yuzde, durum_kodu]


def _mesafe_matrisi(noktalar: np.ndarray) -> np.ndarray:
    diff = noktalar[:, None, :] - noktalar[None, :, :]
    return np.hypot(diff[:, :, 0], diff[:, :, 1])


def _us_mesafe(noktalar: np.ndarray, us: tuple[float, float]) -> np.ndarray:
    return np.hypot(noktalar[:, 0] - us[0], noktalar[:, 1] - us[1])


def _tur_uzunlugu(indeksler: list[int], d_mat: np.ndarray, d_us: np.ndarray) -> float:
    """Üs -> indeksler[0] -> ... -> indeksler[-1] -> Üs toplam mesafesi (km)."""
    if not indeksler:
        return 0.0
    toplam = float(d_us[indeksler[0]] + d_us[indeksler[-1]])
    for i in range(len(indeksler) - 1):
        toplam += float(d_mat[indeksler[i], indeksler[i + 1]])
    return toplam


def _iki_opt(
    indeksler: list[int],
    d_mat: np.ndarray,
    d_us: np.ndarray,
    en_fazla_tur: int = 40,
) -> list[int]:
    """Tek İHA rotası için 2-opt yerel iyileştirme (üs uçları dahil)."""
    n = len(indeksler)
    if n < 3:
        return indeksler
    rota = list(indeksler)
    for _ in range(en_fazla_tur):
        iyilesti = False
        for i in range(n - 1):
            for j in range(i + 1, n):
                a_once = d_us[rota[i]] if i == 0 else d_mat[rota[i - 1], rota[i]]
                b_sonra = d_us[rota[j]] if j == n - 1 else d_mat[rota[j], rota[j + 1]]
                yeni_a = d_us[rota[j]] if i == 0 else d_mat[rota[i - 1], rota[j]]
                yeni_b = d_us[rota[i]] if j == n - 1 else d_mat[rota[i], rota[j + 1]]
                if (yeni_a + yeni_b) + 1e-6 < (a_once + b_sonra):
                    rota[i : j + 1] = reversed(rota[i : j + 1])
                    iyilesti = True
        if not iyilesti:
            break
    return rota


def _global_iki_opt_zincir(noktalar: np.ndarray) -> list[int]:
    """Tüm cephe noktalarını en kısa açık zincire sokar (kümeler arası geçişi temizler)."""
    n = noktalar.shape[0]
    if n <= 3:
        return list(range(n))
    d_mat = _mesafe_matrisi(noktalar)
    rota = list(range(n))
    for _ in range(25):
        iyilesti = False
        for i in range(1, n - 1):
            for j in range(i + 1, n):
                eski = d_mat[rota[i - 1], rota[i]] + (
                    d_mat[rota[j], rota[j + 1]] if j + 1 < n else 0.0
                )
                yeni = d_mat[rota[i - 1], rota[j]] + (
                    d_mat[rota[i], rota[j + 1]] if j + 1 < n else 0.0
                )
                if yeni + 1e-6 < eski:
                    rota[i : j + 1] = reversed(rota[i : j + 1])
                    iyilesti = True
        if not iyilesti:
            break
    return rota


def baseline_bol(
    noktalar: np.ndarray,
    us: tuple[float, float],
    iha_sayisi: int,
) -> list[list[int]]:
    """Taban çizgisi: cephe noktalarını merkezden açıya göre N eşit dilime böler.

    Basit, dengesiz ve 2-opt'suz sektörel bölme (karşılaştırma tabanı).
    """
    n = noktalar.shape[0]
    if n == 0:
        return [[] for _ in range(iha_sayisi)]
    merkez = noktalar.mean(axis=0)
    acilar = np.arctan2(noktalar[:, 1] - merkez[1], noktalar[:, 0] - merkez[0])
    sirali = np.argsort(acilar).tolist()
    dilimler: list[list[int]] = []
    for k in range(iha_sayisi):
        bas = (k * n) // iha_sayisi
        son = ((k + 1) * n) // iha_sayisi
        dilimler.append(sirali[bas:son])
    return dilimler


def optimize_bol(
    noktalar: np.ndarray,
    us: tuple[float, float],
    iha_sayisi: int,
) -> list[list[int]]:
    """Dengeli min-max mTSP + 2-opt: en geç bitiren İHA'nın görev mesafesini en aza indirir.

    1. Cephe noktalarını global 2-opt zincirine dizer.
    2. İkili arama (binary search) ile zinciri `iha_sayisi` parçaya min-max mesafede böler.
    3. Her parçayı 2-opt ile kısaltır ve komşu parçalar arasında sınır kaydırma ile
       en uzun turu daha da düşürür.
    """
    n = noktalar.shape[0]
    if n == 0:
        return [[] for _ in range(iha_sayisi)]

    zincir = _global_iki_opt_zincir(noktalar)
    d_mat = _mesafe_matrisi(noktalar)
    d_us = _us_mesafe(noktalar, us)

    if iha_sayisi == 1 or n <= 1:
        bolumler = [_iki_opt(zincir, d_mat, d_us)]
        while len(bolumler) < iha_sayisi:
            bolumler.append([])
        return bolumler

    # Tek İHA'nın en az taşıması gereken mesafe ve üst sınır
    alt = float(np.max(d_us) * 2.0)
    ust = _tur_uzunlugu(zincir, d_mat, d_us) + 1e-3

    def _sigiyor_mu(limit: float) -> list[list[int]] | None:
        parcalar: list[list[int]] = []
        i = 0
        while i < n and len(parcalar) < iha_sayisi:
            parca = [zincir[i]]
            ic_uzunluk = 0.0
            i += 1
            while i < n:
                aday = zincir[i]
                ek = float(d_mat[parca[-1], aday])
                yeni_toplam = float(d_us[parca[0]]) + ic_uzunluk + ek + float(d_us[aday])
                if yeni_toplam <= limit:
                    parca.append(aday)
                    ic_uzunluk += ek
                    i += 1
                else:
                    break
            parcalar.append(parca)
        if i < n:
            return None
        while len(parcalar) < iha_sayisi:
            parcalar.append([])
        return parcalar

    en_iyi = _sigiyor_mu(ust) or [zincir] + [[] for _ in range(iha_sayisi - 1)]
    for _ in range(24):
        orta = 0.5 * (alt + ust)
        deneme = _sigiyor_mu(orta)
        if deneme is not None:
            en_iyi = deneme
            ust = orta
        else:
            alt = orta

    # Her İHA rotasını 2-opt ile iyileştir
    rotalar = [_iki_opt(p, d_mat, d_us) for p in en_iyi]

    # Komşu İHA'lar arasında sınır kaydırma (en uzun turu düşürür)
    for _ in range(20):
        uzunluklar = [_tur_uzunlugu(r, d_mat, d_us) for r in rotalar]
        en_uzun_i = int(np.argmax(uzunluklar))
        mevcut_max = uzunluklar[en_uzun_i]
        degisti = False
        for komsu in (en_uzun_i - 1, en_uzun_i + 1):
            if not (0 <= komsu < iha_sayisi) or len(rotalar[en_uzun_i]) <= 1:
                continue
            r_uzun = list(rotalar[en_uzun_i])
            r_komsu = list(rotalar[komsu])
            if komsu < en_uzun_i:
                tasinan = r_uzun.pop(0)
                r_komsu.append(tasinan)
            else:
                tasinan = r_uzun.pop()
                r_komsu.insert(0, tasinan)
            r_uzun_opt = _iki_opt(r_uzun, d_mat, d_us, en_fazla_tur=12)
            r_komsu_opt = _iki_opt(r_komsu, d_mat, d_us, en_fazla_tur=12)
            yeni_max = max(
                _tur_uzunlugu(r_uzun_opt, d_mat, d_us),
                _tur_uzunlugu(r_komsu_opt, d_mat, d_us),
            )
            if yeni_max + 1e-4 < mevcut_max:
                rotalar[en_uzun_i] = r_uzun_opt
                rotalar[komsu] = r_komsu_opt
                degisti = True
                break
        if not degisti:
            break

    return rotalar


def _rotayi_simule_et(
    iha_id: int,
    indeksler: list[int],
    noktalar: np.ndarray,
    us: tuple[float, float],
    profil: IhaProfili,
    pencere_dk: float,
) -> tuple[IhaRotaSonucu, list[list[float]]]:
    """Tek İHA'nın görevini batarya/şarj kısıtıyla adım adım simüle eder.

    Döner: (IhaRotaSonucu, sicak_noktalar [[x, z, dk, iha_id], ...]).
    """
    renk = IHA_RENKLERI[iha_id % len(IHA_RENKLERI)]
    ad = f"İHA-{iha_id + 1}"
    ux, uz = us
    if not indeksler:
        return (
            IhaRotaSonucu(
                iha_id=iha_id,
                ad=ad,
                renk=renk,
                mesafe_km=0.0,
                sure_dk=0.0,
                batarya_son=100.0,
                sarj_sayisi=0,
                taranan_indeksler=[],
                yol=[[ux, uz, 0.0, 100.0, DURUM_SARJ]],
            ),
            [],
        )

    hiz = profil.hiz_km_dk
    min_bat = profil.yedek_batarya * 100.0
    bat_tuketim_dk = 100.0 / profil.batarya_dk

    t_dk = 0.0
    bat = 100.0
    mesafe_km = 0.0
    sarj_sayisi = 0
    mevcut_x, mevcut_z = ux, uz
    yol: list[list[float]] = [[round(ux, 3), round(uz, 3), 0.0, 100.0, DURUM_GOREV]]
    taranan: list[int] = []
    sicak_noktalar: list[list[float]] = []

    def _usse_don_ve_sarj() -> None:
        nonlocal t_dk, bat, mesafe_km, sarj_sayisi, mevcut_x, mevcut_z
        d_don = float(math.hypot(ux - mevcut_x, uz - mevcut_z))
        if d_don > 1e-4:
            dt = d_don / hiz
            t_dk += dt
            mesafe_km += d_don
            bat = max(0.0, bat - dt * bat_tuketim_dk)
            mevcut_x, mevcut_z = ux, uz
            yol.append([round(ux, 3), round(uz, 3), round(t_dk, 2), round(bat, 1), DURUM_DONUS])
        sarj_sayisi += 1
        t_dk += profil.sarj_dk
        bat = 100.0
        yol.append([round(ux, 3), round(uz, 3), round(t_dk, 2), 100.0, DURUM_SARJ])

    for idx in indeksler:
        nx, nz = float(noktalar[idx, 0]), float(noktalar[idx, 1])
        d_git = float(math.hypot(nx - mevcut_x, nz - mevcut_z))
        d_don_sonra = float(math.hypot(ux - nx, uz - nz))
        gereken_bat = ((d_git + d_don_sonra) / hiz) * bat_tuketim_dk

        # Bu noktaya gidip üsse dönecek kadar batarya yoksa önce üsse dönüp şarj ol
        if bat - gereken_bat < min_bat and (mevcut_x != ux or mevcut_z != uz):
            _usse_don_ve_sarj()
            d_git = float(math.hypot(nx - mevcut_x, nz - mevcut_z))

        dt = d_git / hiz
        t_dk += dt
        mesafe_km += d_git
        bat = max(0.0, bat - dt * bat_tuketim_dk)
        mevcut_x, mevcut_z = nx, nz
        yol.append([round(nx, 3), round(nz, 3), round(t_dk, 2), round(bat, 1), DURUM_GOREV])
        if t_dk <= pencere_dk:
            taranan.append(idx)
            sicak_noktalar.append([round(nx, 3), round(nz, 3), round(t_dk, 2), iha_id])

    # Görev bitince üsse dönüş
    d_son = float(math.hypot(ux - mevcut_x, uz - mevcut_z))
    if d_son > 1e-4:
        dt = d_son / hiz
        t_dk += dt
        mesafe_km += d_son
        bat = max(0.0, bat - dt * bat_tuketim_dk)
        yol.append([round(ux, 3), round(uz, 3), round(t_dk, 2), round(bat, 1), DURUM_DONUS])

    return (
        IhaRotaSonucu(
            iha_id=iha_id,
            ad=ad,
            renk=renk,
            mesafe_km=round(mesafe_km, 2),
            sure_dk=round(t_dk, 1),
            batarya_son=round(bat, 1),
            sarj_sayisi=sarj_sayisi,
            taranan_indeksler=taranan,
            yol=yol,
        ),
        sicak_noktalar,
    )


def _tek_algoritma_simulasyonu(
    pencere_hedefleri: list[tuple[float, np.ndarray]],
    us: tuple[float, float],
    iha_sayisi: int,
    algoritma: str,
    profil: IhaProfili,
    pencere_araligi_dk: float,
) -> tuple[dict, list[dict]]:
    bolucu = optimize_bol if algoritma == "optimize" else baseline_bol
    pencereler: list[dict] = []

    kapsamalar: list[float] = []
    tarama_sureleri: list[float] = []
    bosluklar: list[float] = []
    toplam_mesafe = 0.0
    toplam_sarj = 0
    toplam_tespit = 0

    for saat, noktalar in pencere_hedefleri:
        bolumler = bolucu(noktalar, us, iha_sayisi)
        ihalar_sonuc: list[IhaRotaSonucu] = []
        tum_sicak: list[list[float]] = []
        taranan_kume: set[int] = set()

        for k in range(iha_sayisi):
            sonuc, sicak = _rotayi_simule_et(
                k, bolumler[k], noktalar, us, profil, pencere_araligi_dk
            )
            ihalar_sonuc.append(sonuc)
            tum_sicak.extend(sicak)
            taranan_kume.update(sonuc.taranan_indeksler)

        hedef_n = int(noktalar.shape[0])
        kapsama = (len(taranan_kume) / hedef_n) if hedef_n > 0 else 1.0
        tam_tarama_dk = max((r.sure_dk for r in ihalar_sonuc), default=0.0)
        # En uzun görülmeden geçen süre: bir turun en geç tamamlanma süresi (tam kapsanamadıysa pencere)
        en_uzun_bosluk_dk = tam_tarama_dk if kapsama >= 0.999 else max(tam_tarama_dk, pencere_araligi_dk)

        mesafe_pencere = sum(r.mesafe_km for r in ihalar_sonuc)
        sarj_pencere = sum(r.sarj_sayisi for r in ihalar_sonuc)

        if hedef_n > 0:
            kapsamalar.append(kapsama)
            tarama_sureleri.append(tam_tarama_dk)
            bosluklar.append(en_uzun_bosluk_dk)
        toplam_mesafe += mesafe_pencere
        toplam_sarj += sarj_pencere
        toplam_tespit += len(tum_sicak)

        pencereler.append(
            {
                "saat": round(saat, 2),
                "hedef_sayisi": hedef_n,
                "kapsama_orani": round(kapsama, 4),
                "tam_tarama_dk": round(tam_tarama_dk, 1),
                "en_uzun_bosluk_dk": round(en_uzun_bosluk_dk, 1),
                "ihalar": [
                    {
                        "id": r.iha_id,
                        "ad": r.ad,
                        "renk": r.renk,
                        "mesafe_km": r.mesafe_km,
                        "sure_dk": r.sure_dk,
                        "batarya_son": r.batarya_son,
                        "sarj_sayisi": r.sarj_sayisi,
                        "yol": r.yol,
                    }
                    for r in ihalar_sonuc
                ],
                "sicak_noktalar": tum_sicak,
            }
        )

    ozet = {
        "kapsama_orani": round(float(np.mean(kapsamalar)), 4) if kapsamalar else 0.0,
        "ort_tam_tarama_dk": round(float(np.mean(tarama_sureleri)), 1) if tarama_sureleri else 0.0,
        "en_uzun_bosluk_dk": round(float(np.max(bosluklar)), 1) if bosluklar else 0.0,
        "toplam_mesafe_km": round(toplam_mesafe, 1),
        "sarj_sayisi": int(toplam_sarj),
        "tespit_sayisi": int(toplam_tespit),
        "pencere_sayisi": len(pencereler),
    }
    return ozet, pencereler


def iha_gorev_simulasyonu(
    toa_dk: np.ndarray,
    hucre_m: float,
    genislik_km: float,
    yukseklik_km: float,
    tutusma_xz: tuple[float, float],
    ruzgar_yonu_derece: float,
    bitis_saat: float,
    iha_sayisi: int = 3,
    algoritma: str = "optimize",
    profil: IhaProfili = VARSAYILAN_PROFIL,
) -> dict:
    """Bir yangın olayı için dinamik çoklu İHA keşif simülasyonu çalıştırır.

    Hem seçili algoritmanın tam pencere yörüngelerini hem de Optimize vs. Baseline özet
    karşılaştırmasını birlikte döndürür.
    """
    if not (1 <= iha_sayisi <= 6):
        raise ValueError("İHA sayısı 1 ile 6 arasında olmalı.")
    if algoritma not in ("optimize", "baseline"):
        raise ValueError(f"Geçersiz algoritma: {algoritma}")

    us = guvenli_us_konumu(tutusma_xz, ruzgar_yonu_derece, genislik_km, yukseklik_km)

    # Uzun yangınlarda ~24-36 pencereyi geçmeyecek şekilde yeniden planlama adımı seç
    adim_saat = max(profil.yeniden_planlama_dk / 60.0, 1.0)
    if bitis_saat > 48:
        adim_saat = math.ceil(bitis_saat / 36.0)
    pencere_araligi_dk = adim_saat * 60.0

    # İlk anlamlı cephe: en erken 1. saat (veya bitiş daha kısaysa bitişin yarısı)
    saatler: list[float] = []
    s = min(adim_saat, max(bitis_saat, 1.0))
    while s <= bitis_saat + 1e-6:
        saatler.append(s)
        s += adim_saat
    if not saatler or abs(saatler[-1] - bitis_saat) > 0.25:
        saatler.append(max(bitis_saat, 1.0))

    pencere_hedefleri = [
        (
            saat,
            cephe_noktalari(
                toa_dk,
                hucre_m=hucre_m,
                dakika=saat * 60.0,
                genislik_km=genislik_km,
                yukseklik_km=yukseklik_km,
                adim_m=profil.gorus_genisligi_m * 0.9,
            ),
        )
        for saat in saatler
    ]

    secili_ozet, secili_pencereler = _tek_algoritma_simulasyonu(
        pencere_hedefleri, us, iha_sayisi, algoritma, profil, pencere_araligi_dk
    )
    diger = "baseline" if algoritma == "optimize" else "optimize"
    diger_ozet, _ = _tek_algoritma_simulasyonu(
        pencere_hedefleri, us, iha_sayisi, diger, profil, pencere_araligi_dk
    )

    karsilastirma = {
        algoritma: secili_ozet,
        diger: diger_ozet,
    }

    return {
        "algoritma": algoritma,
        "iha_sayisi": iha_sayisi,
        "us": {"x": us[0], "z": us[1]},
        "profil": {
            "hiz_ms": profil.hiz_ms,
            "batarya_dk": profil.batarya_dk,
            "sarj_dk": profil.sarj_dk,
            "gorus_genisligi_m": profil.gorus_genisligi_m,
            "irtifa_m": profil.irtifa_m,
            "yeniden_planlama_dk": pencere_araligi_dk,
        },
        "ozet": secili_ozet,
        "karsilastirma": karsilastirma,
        "pencereler": secili_pencereler,
    }
