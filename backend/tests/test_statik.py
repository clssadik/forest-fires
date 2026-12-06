"""Statik ön yüz sunumu (`orman.statik`) birim testleri."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from orman.statik import statik_bagla


def _ornek_dist_olustur(kok: Path) -> Path:
    dist = kok / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><html><body>SPA</body></html>", encoding="utf-8")
    (dist / "favicon.svg").write_text("<svg></svg>", encoding="utf-8")
    (dist / "assets" / "app.js").write_text("console.log('ok')", encoding="utf-8")
    (kok / "gizli.txt").write_text("gizli-icerik", encoding="utf-8")
    return dist


def test_dist_yoksa_baglanmaz(tmp_path: Path) -> None:
    app = FastAPI()
    assert statik_bagla(app, tmp_path / "olmayan") is False

    bos = tmp_path / "bos"
    bos.mkdir()
    assert statik_bagla(app, bos) is False


def test_statik_ve_spa_sunumu(tmp_path: Path) -> None:
    dist = _ornek_dist_olustur(tmp_path)
    app = FastAPI()

    @app.get("/api/saglik")
    def saglik() -> dict[str, str]:
        return {"durum": "tamam"}

    assert statik_bagla(app, dist) is True
    istemci = TestClient(app)

    # Kök yol index.html döner
    kok_yanit = istemci.get("/")
    assert kok_yanit.status_code == 200
    assert "SPA" in kok_yanit.text

    # Doğrudan statik dosya ve /assets altındaki dosya sunulur
    assert istemci.get("/favicon.svg").text == "<svg></svg>"
    assert "console.log" in istemci.get("/assets/app.js").text

    # SPA alt rotaları index.html'e düşer
    spa_yanit = istemci.get("/olay/manavgat-2021/analiz")
    assert spa_yanit.status_code == 200
    assert "SPA" in spa_yanit.text

    # Mevcut API rotası çalışır, bilinmeyen /api/... rotası 404 döner
    assert istemci.get("/api/saglik").json() == {"durum": "tamam"}
    assert istemci.get("/api/bilinmeyen").status_code == 404
    assert istemci.get("/api").status_code == 404


def test_dizin_disina_cikis_engellenir(tmp_path: Path) -> None:
    dist = _ornek_dist_olustur(tmp_path)
    app = FastAPI()
    assert statik_bagla(app, dist) is True
    istemci = TestClient(app)

    # Yüzde kodlu ../ ile dist dışındaki dosyaya erişim engellenir
    yanit = istemci.get("/%2e%2e/gizli.txt")
    assert yanit.status_code == 404
    assert "gizli-icerik" not in yanit.text

    # dist içinden dışarıya bakan sembolik bağ da engellenir
    bag = dist / "disari.txt"
    bag.symlink_to(tmp_path / "gizli.txt")
    bag_yanit = istemci.get("/disari.txt")
    assert bag_yanit.status_code == 404
    assert "gizli-icerik" not in bag_yanit.text


def test_main_no_reload_bayragi(monkeypatch) -> None:
    import uvicorn

    from orman import main

    cagrilar: list[tuple[tuple, dict]] = []
    monkeypatch.setattr(uvicorn, "run", lambda *a, **kw: cagrilar.append((a, kw)))

    main([])
    assert cagrilar[-1] == (("orman.api:app",), {"host": "127.0.0.1", "port": 8000, "reload": True})

    main(["--no-reload", "--host", "0.0.0.0", "--port", "9000"])
    assert cagrilar[-1] == (("orman.api:app",), {"host": "0.0.0.0", "port": 9000, "reload": False})
