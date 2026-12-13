import pytest


@pytest.fixture
def requests_by_role(board_id, board) -> dict[str, list[tuple]]:
    """Requests grouped by the least powerful role that may make them."""
    column_id = board["columns"][0]["id"]
    card_id, other_card_id = board["columns"][0]["cardIds"]
    board_path, card = f"/api/boards/{board_id}", f"/api/cards/{card_id}"
    return {
        "viewer": [
            ("GET", board_path, None),
            ("GET", f"{board_path}/activity", None),
            ("GET", f"{board_path}/archive", None),
            ("GET", card, None),
        ],
        "editor": [
            ("POST", f"{board_path}/columns", {"title": "New"}),
            ("POST", f"{board_path}/labels", {"name": "New"}),
            ("DELETE", f"{board_path}/labels/999", None),
            ("PATCH", f"/api/columns/{column_id}", {"title": "New"}),
            ("POST", "/api/cards", {"columnId": column_id, "title": "New"}),
            ("PATCH", card, {"title": "New"}),
            ("POST", f"{card}/checklist", {"text": "New"}),
            ("PATCH", f"{card}/checklist/1", {"done": True}),
            ("DELETE", f"{card}/checklist/1", None),
            ("POST", f"{card}/comments", {"body": "New"}),
            ("DELETE", f"{card}/comments/1", None),
            ("DELETE", f"/api/cards/{other_card_id}", None),
            ("DELETE", f"/api/columns/{column_id}", None),
        ],
        "owner": [
            ("PATCH", board_path, {"title": "New"}),
            ("POST", f"{board_path}/members", {"username": "user"}),
            ("PATCH", f"{board_path}/members/999", {"role": "viewer"}),
            ("DELETE", f"{board_path}/members/999", None),
            ("DELETE", board_path, None),
        ],
    }


def _statuses(client, requests: list[tuple]) -> set[int]:
    return {client.request(method, path, json=body).status_code for method, path, body in requests}


def test_outsiders_cannot_see_the_board_exists(bob, client, requests_by_role) -> None:
    for requests in requests_by_role.values():
        assert _statuses(bob, requests) == {404}
        assert _statuses(client, requests) == {401}


def test_viewers_can_only_look(bob, share, requests_by_role) -> None:
    share("bob", "viewer")
    assert _statuses(bob, requests_by_role["viewer"]) == {200}
    assert _statuses(bob, requests_by_role["editor"]) == {403}
    assert _statuses(bob, requests_by_role["owner"]) == {403}


def test_editors_can_change_cards_but_not_the_board(bob, share, requests_by_role) -> None:
    share("bob", "editor")
    assert _statuses(bob, requests_by_role["viewer"]) == {200}
    assert _statuses(bob, requests_by_role["editor"]) <= {200, 201}
    assert _statuses(bob, requests_by_role["owner"]) == {403}


def test_add_member_errors(alice, bob, board_id, share) -> None:
    share("BOB", "editor")
    path = f"/api/boards/{board_id}/members"
    assert "already" in alice.post(path, json={"username": "bob"}).json()["detail"]
    assert "no user" in alice.post(path, json={"username": "zed"}).json()["detail"]
    assert alice.post(path, json={"username": "user", "role": "owner"}).status_code == 422


def test_change_role(alice, bob, board_id, board, share) -> None:
    share("bob", "viewer")
    members = f"/api/boards/{board_id}/members"
    assert alice.patch(f"{members}/{bob.user_id}", json={"role": "editor"}).status_code == 200
    body = {"columnId": board["columns"][0]["id"], "title": "Bob's"}
    assert bob.post("/api/cards", json=body).status_code == 201
    assert alice.patch(f"{members}/{alice.user_id}", json={"role": "viewer"}).status_code == 400


def test_removing_a_member_unassigns_their_cards(alice, bob, board_id, board, share) -> None:
    share("bob", "editor")
    card_id = board["columns"][0]["cardIds"][0]
    alice.patch(f"/api/cards/{card_id}", json={"assigneeId": bob.user_id})
    assert len(bob.get("/api/my-cards").json()) == 1

    members = f"/api/boards/{board_id}/members"
    assert alice.delete(f"{members}/{bob.user_id}").status_code == 200
    assert bob.get(f"/api/boards/{board_id}").status_code == 404
    updated = alice.get(f"/api/boards/{board_id}").json()
    assert updated["cards"][str(card_id)]["assigneeId"] is None
    assert alice.delete(f"{members}/{alice.user_id}").status_code == 400


def test_members_can_leave(bob, board_id, share) -> None:
    share("bob", "viewer")
    assert bob.delete(f"/api/boards/{board_id}/members/{bob.user_id}").status_code == 200
    assert board_id not in [b["id"] for b in bob.get("/api/boards").json()]


def test_cards_cannot_use_things_from_other_boards(alice, bob, board) -> None:
    bobs = bob.get(f"/api/boards/{bob.get('/api/boards').json()[0]['id']}").json()
    card_id = board["columns"][0]["cardIds"][0]
    for change in (
        {"assigneeId": bob.user_id},
        {"labelIds": [bobs["labels"][0]["id"]]},
        {"columnId": bobs["columns"][0]["id"]},
    ):
        assert alice.patch(f"/api/cards/{card_id}", json=change).status_code == 400, change
