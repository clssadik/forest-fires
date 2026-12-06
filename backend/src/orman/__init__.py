"""Orman yangını yayılım modelleme sistemi: arka uç paketi."""

__version__ = "0.1.0"


def main(argv: list[str] | None = None) -> None:
    """Sunucuyu başlatır (`uv run orman [--no-reload]`)."""
    import argparse

    import uvicorn

    ayristirici = argparse.ArgumentParser(prog="orman", description="Orman yangını sunucusu")
    ayristirici.add_argument(
        "--no-reload", action="store_true", help="Otomatik yeniden yüklemeyi kapat"
    )
    ayristirici.add_argument("--host", default="127.0.0.1", help="Dinlenecek adres")
    ayristirici.add_argument("--port", type=int, default=8000, help="Dinlenecek port")
    secenekler = ayristirici.parse_args(argv)

    uvicorn.run(
        "orman.api:app",
        host=secenekler.host,
        port=secenekler.port,
        reload=not secenekler.no_reload,
    )
