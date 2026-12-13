from pathlib import Path
from urllib.parse import quote

from fastapi.testclient import TestClient

from backend.app import main as main_module
from backend.app import static_files

client = TestClient(main_module.app)


def _make_static_dir(tmp_path: Path, monkeypatch) -> Path:
    static_dir = tmp_path / "out"
    static_dir.mkdir()
    (static_dir / "index.html").write_text("Index content")
    monkeypatch.setattr(static_files, "STATIC_DIR", static_dir)
    secret = tmp_path / "secret.txt"
    secret.write_text("top secret")
    return secret


def test_static_fallback_blocks_parent_paths(tmp_path, monkeypatch) -> None:
    _make_static_dir(tmp_path, monkeypatch)
    response = client.get("/..%2fsecret.txt")
    assert response.status_code == 404
    assert "top secret" not in response.text


def test_static_fallback_blocks_absolute_paths(tmp_path, monkeypatch) -> None:
    secret = _make_static_dir(tmp_path, monkeypatch)
    response = client.get("/" + quote(str(secret), safe=""))
    assert response.status_code == 404
    assert "top secret" not in response.text
