from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi.testclient import TestClient

from backend.app import main as main_module


def test_parallel_requests_succeed(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("PM_DB_PATH", str(tmp_path / "test.db"))
    with TestClient(main_module.app, raise_server_exceptions=False) as client:
        assert client.get("/api/board").status_code == 200
        with ThreadPoolExecutor(10) as executor:
            statuses = list(
                executor.map(lambda _: client.get("/api/board").status_code, range(100))
            )
    assert set(statuses) == {200}
