import pytest
from conftest import PASSWORD


def _login(client, username: str, password: str = PASSWORD) -> int:
    body = {"username": username, "password": password}
    return client.post("/api/auth/login", json=body).status_code


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/admin/users"),
        ("PATCH", "/api/admin/users/1"),
        ("POST", "/api/admin/users/1/password"),
        ("DELETE", "/api/admin/users/1"),
    ],
)
def test_only_admins_have_access(bob, client, method, path) -> None:
    body = None if method == "GET" else {"password": "long-enough"}
    assert bob.request(method, path, json=body).status_code == 403
    assert client.request(method, path, json=body).status_code == 401


def test_list_users(alice, bob) -> None:
    users = alice.get("/api/admin/users").json()
    assert [(u["username"], u["boardCount"]) for u in users] == [
        ("alice", 1),
        ("bob", 1),
        ("user", 1),
    ]
    assert not any("hash" in key.lower() for user in users for key in user)


def test_disabling_signs_out_and_blocks_login(alice, bob, client) -> None:
    path = f"/api/admin/users/{bob.user_id}"
    assert alice.patch(path, json={"isActive": False}).json()["isActive"] is False
    assert bob.get("/api/auth/me").status_code == 401
    assert _login(client, "bob") == 403
    alice.patch(path, json={"isActive": True})
    assert _login(client, "bob") == 200


def test_promoting_to_admin(alice, bob) -> None:
    alice.patch(f"/api/admin/users/{bob.user_id}", json={"isAdmin": True})
    assert bob.get("/api/admin/users").status_code == 200


def test_reset_password(alice, bob, client) -> None:
    path = f"/api/admin/users/{bob.user_id}/password"
    assert alice.post(path, json={"password": "brand-new-pass"}).status_code == 200
    assert bob.get("/api/auth/me").status_code == 401
    assert _login(client, "bob", "brand-new-pass") == 200


def test_delete_user_removes_their_boards(alice, bob) -> None:
    bobs_board = bob.get("/api/boards").json()[0]["id"]
    bob.post(f"/api/boards/{bobs_board}/members", json={"username": "alice"})
    assert len(alice.get("/api/boards").json()) == 2
    assert alice.delete(f"/api/admin/users/{bob.user_id}").status_code == 200
    assert len(alice.get("/api/boards").json()) == 1


def test_admins_cannot_act_on_themselves(alice) -> None:
    path = f"/api/admin/users/{alice.user_id}"
    assert alice.patch(path, json={"isAdmin": False}).status_code == 400
    assert alice.delete(path).status_code == 400


def test_missing_user_and_null_fields(alice, bob) -> None:
    assert alice.delete("/api/admin/users/999").status_code == 404
    response = alice.patch(f"/api/admin/users/{bob.user_id}", json={"isAdmin": None})
    assert response.status_code == 422
