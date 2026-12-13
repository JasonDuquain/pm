from collections.abc import Callable, Iterator
from contextlib import ExitStack
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app import security, static_files
from backend.app.main import app

PASSWORD = "correct-horse"


@pytest.fixture(autouse=True)
def isolated_app(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Give every test an empty database, no built frontend and no real AI key."""
    monkeypatch.setenv("PM_DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.setattr(static_files, "STATIC_DIR", None)
    # Real password hashing is slow on purpose.
    monkeypatch.setattr(security, "SCRYPT_N", 2)


@pytest.fixture
def client() -> Iterator[TestClient]:
    """A client that is not signed in."""
    with TestClient(app) as client:
        yield client


@pytest.fixture
def client_for_existing() -> Iterator[Callable[[Callable[[], None]], TestClient]]:
    """Start the app on a database prepared by the given function."""
    with ExitStack() as stack:

        def _start(prepare: Callable[[], None]) -> TestClient:
            prepare()
            return stack.enter_context(TestClient(app))

        yield _start


@pytest.fixture
def sign_up(client: TestClient) -> Callable[[str], TestClient]:
    """Register a user and return a client signed in as them, with their ID as user_id."""

    def _sign_up(username: str) -> TestClient:
        # Uses the database that the client fixture set up.
        user_client = TestClient(app)
        response = user_client.post(
            "/api/auth/register",
            json={
                "username": username,
                "displayName": username.title(),
                "password": PASSWORD,
            },
        )
        assert response.status_code == 201, response.text
        user_client.user_id = response.json()["id"]
        return user_client

    return _sign_up


@pytest.fixture
def alice(sign_up) -> TestClient:
    """The first user to register, so also the admin."""
    return sign_up("alice")


@pytest.fixture
def bob(alice, sign_up) -> TestClient:
    return sign_up("bob")


@pytest.fixture
def board_id(alice) -> int:
    """Alice's starter board, which has sample cards."""
    return alice.get("/api/boards").json()[0]["id"]


@pytest.fixture
def board(alice, board_id) -> dict:
    return alice.get(f"/api/boards/{board_id}").json()


@pytest.fixture
def share(alice, board_id) -> Callable[[str, str], None]:
    """Add someone to Alice's starter board."""

    def _share(username: str, role: str) -> None:
        response = alice.post(
            f"/api/boards/{board_id}/members", json={"username": username, "role": role}
        )
        assert response.status_code == 201, response.text

    return _share
