"""Üretilmiş ön yüz (`frontend/dist`) dosyalarını isteğe bağlı olarak FastAPI üzerinden sunar."""

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .ayarlar import PROJE_DIZINI

ON_YUZ_DIZINI = PROJE_DIZINI / "frontend" / "dist"


def statik_bagla(app: FastAPI, dizin: Path | None = None) -> bool:
    """`dizin/index.html` varsa statik varlıkları ve SPA geri dönüş rotasını bağlar."""
    kok = (dizin or ON_YUZ_DIZINI).resolve()
    index_dosyasi = kok / "index.html"
    if not index_dosyasi.is_file():
        return False

    varlik_dizini = kok / "assets"
    if varlik_dizini.is_dir():
        app.mount("/assets", StaticFiles(directory=varlik_dizini), name="statik-varliklar")

    @app.get("/{yol:path}", include_in_schema=False)
    def spa_sun(yol: str) -> FileResponse:
        if yol == "api" or yol.startswith("api/"):
            raise HTTPException(status_code=404, detail="Bulunamadı")
        if yol:
            aday = (kok / yol).resolve()
            if not aday.is_relative_to(kok):
                raise HTTPException(status_code=404, detail="Bulunamadı")
            if aday.is_file():
                return FileResponse(aday)
        return FileResponse(index_dosyasi)

    return True
