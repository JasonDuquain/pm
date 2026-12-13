from pathlib import Path
from urllib.parse import quote

import pytest
from fastapi import FastAPI

from backend.app import config, static_files


@pytest.fixture
def static_dir(tmp_path: Path, monkeypatch) -> Path:
    directory = tmp_path / "out"
    (directory / "nested").mkdir(parents=True)
    (directory / "index.html").write_text("Index content")
    (directory / "hello.txt").write_text("Hello file")
    (directory / "nested" / "index.html").write_text("Nested index")
    (tmp_path / "secret.txt").write_text("top secret")
    monkeypatch.setattr(static_files, "STATIC_DIR", directory)
    return directory


def test_health_check(client) -> None:
    assert client.get("/health").json() == {"status": "ok"}


def test_placeholder_page_without_a_built_frontend(client) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert "PM MVP" in response.text
    assert client.get("/missing").status_code == 404


@pytest.mark.parametrize(
    ("path", "content"),
    [
        ("/", "Index content"),
        ("/hello.txt", "Hello file"),
        ("/nested", "Nested index"),
        ("/unknown/path", "Index content"),
    ],
)
def test_serves_the_built_frontend(client, static_dir, path, content) -> None:
    response = client.get(path)
    assert response.status_code == 200
    assert response.text == content


def test_404_without_an_index(client, static_dir) -> None:
    (static_dir / "index.html").unlink()
    assert client.get("/no-index").status_code == 404


def test_unknown_api_paths_are_a_json_404(client, static_dir) -> None:
    response = client.get("/api/nope")
    assert response.status_code == 404
    assert response.json() == {"detail": "Not found"}


def test_cannot_read_files_outside_the_frontend(client, static_dir) -> None:
    absolute = quote(str(static_dir.parent / "secret.txt"), safe="")
    for path in ("/..%2fsecret.txt", f"/{absolute}"):
        response = client.get(path)
        assert response.status_code == 404
        assert "top secret" not in response.text


def test_static_dir_can_be_configured(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("PM_STATIC_DIR", str(tmp_path))
    assert config.resolve_static_dir() == tmp_path


def test_mounts_asset_folders(tmp_path) -> None:
    (tmp_path / "_next").mkdir()
    (tmp_path / "static").mkdir()
    app = FastAPI()
    static_files.mount_static_assets(app, tmp_path)
    assert {"next-assets", "static-assets"} <= {getattr(route, "name", "") for route in app.routes}
