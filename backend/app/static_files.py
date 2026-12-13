from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from .config import resolve_static_dir

STATIC_DIR = resolve_static_dir()

router = APIRouter()


def mount_static_assets(app: FastAPI, static_dir: Path) -> None:
    next_assets = static_dir / "_next"
    if next_assets.exists():
        app.mount("/_next", StaticFiles(directory=next_assets), name="next-assets")
    static_assets = static_dir / "static"
    if static_assets.exists():
        app.mount("/static", StaticFiles(directory=static_assets), name="static-assets")


@router.get("/", response_class=HTMLResponse)
def root():
    if STATIC_DIR:
        index_path = STATIC_DIR / "index.html"
        if index_path.exists():
            return FileResponse(index_path)

    return """<!doctype html>
<html lang=\"en\">
  <head>
    <meta charset=\"utf-8\" />
    <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />
    <title>PM MVP</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; margin: 40px; color: #032147; }
      h1 { margin-bottom: 8px; }
      p { color: #888888; }
      code { background: #f7f8fb; padding: 2px 6px; border-radius: 6px; }
    </style>
  </head>
  <body>
    <h1>Project Management MVP</h1>
    <p>FastAPI backend is running.</p>
    <p>Try <code>/health</code> or <code>/docs</code>.</p>
  </body>
</html>"""


@router.get("/{full_path:path}", include_in_schema=False)
def static_fallback(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    if not STATIC_DIR:
        return HTMLResponse("Not found", status_code=404)

    requested_path = (STATIC_DIR / full_path).resolve()
    if not requested_path.is_relative_to(STATIC_DIR.resolve()):
        return HTMLResponse("Not found", status_code=404)

    if requested_path.is_dir():
        index_path = requested_path / "index.html"
        if index_path.exists():
            return FileResponse(index_path)

    if requested_path.exists():
        return FileResponse(requested_path)

    index_path = STATIC_DIR / "index.html"
    if index_path.exists():
        return FileResponse(index_path)

    return HTMLResponse("Not found", status_code=404)
