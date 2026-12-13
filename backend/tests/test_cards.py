import pytest


@pytest.fixture
def get_board(alice, board_id):
    return lambda: alice.get(f"/api/boards/{board_id}").json()


def test_create_card_with_every_field(alice, board, get_board) -> None:
    fields = {
        "title": "Write docs",
        "details": "All of them",
        "priority": "high",
        "dueDate": "2026-03-04",
        "assigneeId": alice.user_id,
        "labelIds": [board["labels"][0]["id"]],
    }
    body = {"columnId": board["columns"][0]["id"], "position": 0, **fields}
    card_id = alice.post("/api/cards", json=body).json()["id"]

    updated = get_board()
    assert updated["columns"][0]["cardIds"][0] == card_id
    card = updated["cards"][str(card_id)]
    assert {key: card[key] for key in fields} == fields


@pytest.mark.parametrize(
    "change",
    [
        {"title": ""},
        {"title": None},
        {"priority": "extreme"},
        {"dueDate": "tomorrow"},
        {"position": -1},
        {"details": "x" * 10_001},
    ],
)
def test_card_fields_are_validated(alice, board, change) -> None:
    card_id = board["columns"][0]["cardIds"][0]
    assert alice.patch(f"/api/cards/{card_id}", json=change).status_code == 422


def test_update_changes_only_what_is_sent(alice, board, get_board) -> None:
    card_id = board["columns"][0]["cardIds"][0]
    path = f"/api/cards/{card_id}"
    alice.patch(path, json={"priority": "low", "dueDate": "2026-03-04"})
    alice.patch(path, json={"dueDate": None})
    card = get_board()["cards"][str(card_id)]
    assert card["title"] == "Align roadmap themes"
    assert (card["priority"], card["dueDate"]) == ("low", None)
    assert [entry["message"] for entry in alice.get(path).json()["activity"]] == [
        "changed the due date of “Align roadmap themes”",
        "changed the priority, due date of “Align roadmap themes”",
    ]


def test_saving_without_changes_is_not_logged(alice, board) -> None:
    card_id = board["columns"][0]["cardIds"][0]
    card = board["cards"][str(card_id)]
    body = {"title": card["title"], "details": card["details"], "labelIds": []}
    assert alice.patch(f"/api/cards/{card_id}", json=body).status_code == 200
    assert alice.get(f"/api/cards/{card_id}").json()["activity"] == []


def test_a_failed_update_changes_nothing(alice, board, get_board) -> None:
    card_id = board["columns"][0]["cardIds"][0]
    body = {"title": "Half saved", "columnId": 999}
    assert alice.patch(f"/api/cards/{card_id}", json=body).status_code == 400
    assert get_board() == board


@pytest.mark.parametrize(
    ("start", "position", "expected"),
    [
        (2, 0, [2, 0, 1]),
        (0, 1, [1, 0, 2]),
        (0, 2, [1, 2, 0]),
        (1, 1, [0, 1, 2]),
        (0, 99, [1, 2, 0]),
    ],
)
def test_reorder_within_column(alice, board, get_board, start, position, expected) -> None:
    column_id = board["columns"][0]["id"]
    alice.post("/api/cards", json={"columnId": column_id, "title": "Third"})
    ids = get_board()["columns"][0]["cardIds"]
    alice.patch(f"/api/cards/{ids[start]}", json={"position": position})
    assert get_board()["columns"][0]["cardIds"] == [ids[index] for index in expected]


@pytest.mark.parametrize(("position", "index"), [(0, 0), (1, 1), (None, 2)])
def test_move_between_columns(alice, board, get_board, position, index) -> None:
    source, target = board["columns"][0], board["columns"][2]
    card_id = source["cardIds"][0]
    body = {"columnId": target["id"]} | ({} if position is None else {"position": position})
    assert alice.patch(f"/api/cards/{card_id}", json=body).status_code == 200
    updated = get_board()
    assert updated["columns"][0]["cardIds"] == source["cardIds"][1:]
    assert updated["columns"][2]["cardIds"].index(card_id) == index


def test_archive_and_restore(alice, board, board_id, get_board) -> None:
    first, second = board["columns"][0]["cardIds"]
    path = f"/api/cards/{first}"
    assert alice.patch(path, json={"archived": True}).status_code == 200
    assert get_board()["columns"][0]["cardIds"] == [second]
    assert alice.get(f"/api/boards/{board_id}/archive").json() == [
        {"id": first, "title": "Align roadmap themes", "columnTitle": "Backlog"}
    ]
    assert alice.patch(path, json={"columnId": board["columns"][1]["id"]}).status_code == 400
    assert alice.patch(path, json={"archived": False}).status_code == 200
    assert get_board()["columns"][0]["cardIds"] == [second, first]


def test_delete_card(alice, board, get_board) -> None:
    card_id = board["columns"][0]["cardIds"][0]
    assert alice.delete(f"/api/cards/{card_id}").status_code == 200
    assert str(card_id) not in get_board()["cards"]
    assert alice.delete(f"/api/cards/{card_id}").status_code == 404


def test_checklist(alice, board, get_board) -> None:
    card_id = board["columns"][0]["cardIds"][0]
    path = f"/api/cards/{card_id}/checklist"
    first = alice.post(path, json={"text": "One"}).json()["id"]
    second = alice.post(path, json={"text": "Two"}).json()["id"]
    alice.patch(f"{path}/{first}", json={"done": True})
    alice.patch(f"{path}/{second}", json={"text": "Second"})
    assert alice.get(f"/api/cards/{card_id}").json()["checklist"] == [
        {"id": first, "text": "One", "done": True},
        {"id": second, "text": "Second", "done": False},
    ]
    card = get_board()["cards"][str(card_id)]
    assert (card["checklistDone"], card["checklistTotal"]) == (1, 2)
    alice.delete(f"{path}/{first}")
    assert get_board()["cards"][str(card_id)]["checklistTotal"] == 1


def test_checklist_items_belong_to_their_card(alice, board) -> None:
    card_id, other_id = board["columns"][0]["cardIds"]
    item = alice.post(f"/api/cards/{card_id}/checklist", json={"text": "One"}).json()["id"]
    alice.patch(f"/api/cards/{other_id}/checklist/{item}", json={"done": True})
    alice.delete(f"/api/cards/{other_id}/checklist/{item}")
    assert alice.get(f"/api/cards/{card_id}").json()["checklist"] == [
        {"id": item, "text": "One", "done": False}
    ]


def test_comments(alice, bob, board, share, get_board) -> None:
    share("bob", "editor")
    card_id = board["columns"][0]["cardIds"][0]
    path = f"/api/cards/{card_id}/comments"
    alices = alice.post(path, json={"body": "First"}).json()["id"]
    bobs = bob.post(path, json={"body": "Second"}).json()["id"]
    comments = alice.get(f"/api/cards/{card_id}").json()["comments"]
    assert [(c["user"], c["body"]) for c in comments] == [("Alice", "First"), ("Bob", "Second")]
    assert get_board()["cards"][str(card_id)]["commentCount"] == 2

    assert bob.delete(f"{path}/{alices}").status_code == 400
    assert alice.delete(f"{path}/{bobs}").status_code == 200, "owners can moderate"


def test_comments_outlive_their_author(alice, bob, board, share) -> None:
    share("bob", "editor")
    card_id = board["columns"][0]["cardIds"][0]
    bob.post(f"/api/cards/{card_id}/comments", json={"body": "Hello"})
    alice.delete(f"/api/admin/users/{bob.user_id}")
    card = alice.get(f"/api/cards/{card_id}").json()
    assert card["comments"][0]["user"] == "Deleted user"
    assert card["activity"][0]["user"] == "Deleted user"


def test_columns(alice, board_id, get_board) -> None:
    created = alice.post(f"/api/boards/{board_id}/columns", json={"title": "Triage", "position": 1})
    column_id = created.json()["id"]
    assert [c["title"] for c in get_board()["columns"]][:3] == ["Backlog", "Triage", "Discovery"]

    change = {"title": "Sorting", "wipLimit": 3, "isDone": True, "position": 0}
    alice.patch(f"/api/columns/{column_id}", json=change)
    assert get_board()["columns"][0] == {
        "id": column_id,
        "title": "Sorting",
        "wipLimit": 3,
        "isDone": True,
        "cardIds": [],
    }
    alice.patch(f"/api/columns/{column_id}", json={"wipLimit": None})
    assert get_board()["columns"][0]["wipLimit"] is None


@pytest.mark.parametrize("change", [{"title": " "}, {"wipLimit": 0}, {"position": None}])
def test_column_fields_are_validated(alice, board, change) -> None:
    path = f"/api/columns/{board['columns'][0]['id']}"
    assert alice.patch(path, json=change).status_code == 422


def test_delete_column_removes_its_cards(alice, board, get_board) -> None:
    column = board["columns"][0]
    assert alice.delete(f"/api/columns/{column['id']}").status_code == 200
    updated = get_board()
    assert len(updated["columns"]) == 4
    assert not {str(card_id) for card_id in column["cardIds"]} & set(updated["cards"])
    assert alice.delete(f"/api/columns/{column['id']}").status_code == 404
