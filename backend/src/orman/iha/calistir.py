"""CLI: `uv --directory backend run orman-iha <yangin> [--iha 3]`

Seçilen yangın için Baseline (eşit açısal bölme) ve Optimize (dengeli mTSP + 2-opt)
çoklu İHA keşif rotalarını çalıştırır, karşılaştırma tablosunu ekrana basar ve
`data/islenmis/<ad>/iha/rapor.json` dosyasına yazar.
"""

import argparse
import json
from datetime import datetime

from orman.ayarlar import ISLENMIS_VERI_DIZINI
from orman.iha.planlayici import iha_gorev_simulasyonu
from orman.senaryo import SENARYOLAR


def _paket_yukle(ad: str):
    from orman.api import _guncel_olay_paketi

    return _guncel_olay_paketi(ad)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Sanal İHA keşif rotası karşılaştırması")
    parser.add_argument("ad", choices=sorted(SENARYOLAR), help="Yangın senaryosu adı")
    parser.add_argument("--iha", type=int, default=3, help="İHA sayısı (1–6, varsayılan 3)")
    args = parser.parse_args(argv)

    paket = _paket_yukle(args.ad)
    bilgi = paket.bilgi
    izg = bilgi["izgara"]
    tutusma = bilgi["tutusma"]
    ruzgar_yon = bilgi["seriler"]["ruzgar_yon"][0] if bilgi["seriler"].get("ruzgar_yon") else 0.0
    t0 = datetime.fromisoformat(bilgi["tutusma_utc"])
    t1 = datetime.fromisoformat(bilgi["bitis_utc"])
    bitis_saat = max((t1 - t0).total_seconds() / 3600.0, 1.0)

    sonuc = iha_gorev_simulasyonu(
        toa_dk=paket.bantlar["model_toa"],
        hucre_m=float(izg["hucre_m"]),
        genislik_km=float(izg["genislik_km"]),
        yukseklik_km=float(izg["yukseklik_km"]),
        tutusma_xz=(float(tutusma["x"]), float(tutusma["z"])),
        ruzgar_yonu_derece=float(ruzgar_yon),
        bitis_saat=bitis_saat,
        iha_sayisi=args.iha,
        algoritma="optimize",
    )

    k = sonuc["karsilastirma"]
    opt, bas = k["optimize"], k["baseline"]
    sure_fark = (
        ((opt["ort_tam_tarama_dk"] - bas["ort_tam_tarama_dk"]) / bas["ort_tam_tarama_dk"] * 100.0)
        if bas["ort_tam_tarama_dk"] > 0
        else 0.0
    )
    mesafe_fark = (
        ((opt["toplam_mesafe_km"] - bas["toplam_mesafe_km"]) / bas["toplam_mesafe_km"] * 100.0)
        if bas["toplam_mesafe_km"] > 0
        else 0.0
    )

    print(f"\n=== Sanal İHA Karşılaştırması: {bilgi['baslik']} ({args.iha} İHA) ===")
    print(f"{'Algoritma':<12} {'Kapsama':>9} {'Ort. tarama':>13} {'Maks. boşluk':>14} {'Mesafe':>11} {'Şarj':>6}")
    for ad_alg, oz in (("Baseline", bas), ("Optimize", opt)):
        print(
            f"{ad_alg:<12} {oz['kapsama_orani'] * 100:>8.1f}% "
            f"{oz['ort_tam_tarama_dk']:>10.1f} dk "
            f"{oz['en_uzun_bosluk_dk']:>11.1f} dk "
            f"{oz['toplam_mesafe_km']:>8.1f} km {oz['sarj_sayisi']:>6d}"
        )
    print(f"Fark (Optimize vs Baseline): tarama süresi {sure_fark:+.1f}%, mesafe {mesafe_fark:+.1f}%\n")

    hedef = ISLENMIS_VERI_DIZINI / args.ad / "iha"
    hedef.mkdir(parents=True, exist_ok=True)
    rapor = {
        "senaryo": args.ad,
        "iha_sayisi": args.iha,
        "profil": sonuc["profil"],
        "us": sonuc["us"],
        "karsilastirma": k,
        "sure_farki_yuzde": round(sure_fark, 1),
        "mesafe_farki_yuzde": round(mesafe_fark, 1),
    }
    (hedef / "rapor.json").write_text(json.dumps(rapor, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
