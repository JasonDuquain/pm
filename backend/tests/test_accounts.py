import pytest
from conftest import PASSWORD

from backend.app import db, security


def _login(client, username: str, password: str = PASSWORD):
    return client.post("/api/auth/login", json={"username": username, "password": password})


def test_demo_account_can_sign_in(client) -> None:
    assert client.get("/api/auth/me").status_code == 401
    response = _login(client, "user", "password")
    assert response.status_code == 200
    assert response.json()["username"] == "user"
    assert response.json()["isAdmin"] is False
    assert client.get("/api/auth/me").json() == response.json()


def test_session_cookie_is_hidden_from_scripts(client) -> None:
    cookie = _login(client, "user", "password").headers["set-cookie"]
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie


@pytest.mark.parametrize(
    ("username", "password"), [("user", "wrong"), ("nobody", "password"), ("", "")]
)
def test_login_rejects_bad_credentials(client, username, password) -> None:
    response = _login(client, username, password)
    assert response.status_code == 401
    assert response.json()["detail"] == "Incorrect username or password"


def test_register_signs_in_with_a_starter_board(alice) -> None:
    assert alice.get("/api/auth/me").json()["displayName"] == "Alice"
    boards = alice.get("/api/boards").json()
    assert [(b["title"], b["role"], b["cardCount"], b["doneCount"]) for b in boards] == [
        ("My Board", "owner", 8, 2)
    ]


def test_first_registered_user_is_admin(alice, bob) -> None:
    assert alice.get("/api/auth/me").json()["isAdmin"] is True
    assert bob.get("/api/auth/me").json()["isAdmin"] is False


def test_usernames_are_unique_ignoring_case(alice, client) -> None:
    response = client.post(
        "/api/auth/register",
        json={"username": "ALICE", "displayName": "Impostor", "password": PASSWORD},
    )
    assert response.status_code == 409
    assert _login(client, "Alice").status_code == 200


@pytest.mark.parametrize(
    "change",
    [{"username": "a"}, {"username": "has space"}, {"password": "short"}, {"displayName": "  "}],
)
def test_register_validates_input(client, change) -> None:
    valid = {"username": "carol", "displayName": "Carol", "password": PASSWORD}
    assert client.post("/api/auth/register", json=valid | change).status_code == 422


def test_logout_ends_the_session_on_the_server(alice) -> None:
    token = alice.cookies["pm_session"]
    assert alice.post("/api/auth/logout").status_code == 200
    alice.cookies.clear()
    assert alice.get("/api/auth/me").status_code == 401
    assert alice.get("/api/auth/me", headers={"Cookie": f"pm_session={token}"}).status_code == 401


def test_expired_session_is_rejected(alice) -> None:
    conn = db.connect_db()
    conn.execute("UPDATE sessions SET expires_at = datetime('now', '-1 second')")
    conn.close()
    assert alice.get("/api/auth/me").status_code == 401


def test_update_display_name(alice) -> None:
    response = alice.patch("/api/auth/me", json={"displayName": "Alice B"})
    assert response.json()["displayName"] == "Alice B"


def test_change_password_signs_out_other_sessions(alice, client) -> None:
    _login(client, "alice")
    wrong = alice.post(
        "/api/auth/password", json={"currentPassword": "nope", "newPassword": "new-password"}
    )
    assert wrong.status_code == 400
    assert client.get("/api/auth/me").status_code == 200

    changed = alice.post(
        "/api/auth/password", json={"currentPassword": PASSWORD, "newPassword": "new-password"}
    )
    assert changed.status_code == 200
    assert alice.get("/api/auth/me").status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert _login(client, "alice").status_code == 401
    assert _login(client, "alice", "new-password").status_code == 200


def test_delete_account(bob, client) -> None:
    assert bob.post("/api/auth/delete-account", json={"password": "nope"}).status_code == 400
    assert bob.post("/api/auth/delete-account", json={"password": PASSWORD}).status_code == 200
    assert bob.get("/api/auth/me").status_code == 401
    assert _login(client, "bob").status_code == 401


def test_last_admin_cannot_delete_their_account(alice, bob) -> None:
    body = {"password": PASSWORD}
    assert alice.post("/api/auth/delete-account", json=body).status_code == 400
    alice.patch(f"/api/admin/users/{bob.user_id}", json={"isAdmin": True})
    assert alice.post("/api/auth/delete-account", json=body).status_code == 200


def test_password_hashes_are_salted_and_verifiable() -> None:
    first, second = security.hash_password("secret"), security.hash_password("secret")
    assert first != second
    assert security.verify_password("secret", first)
    assert not security.verify_password("other", first)
    assert not security.verify_password("", None)


def test_session_tokens_are_not_stored_in_the_clear(alice) -> None:
    conn = db.connect_db()
    stored = [row["token_hash"] for row in conn.execute("SELECT token_hash FROM sessions")]
    conn.close()
    assert stored and alice.cookies["pm_session"] not in stored
