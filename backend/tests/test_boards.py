import pytest


def _create(client, **fields) -> int:
    response = client.post("/api/boards", json={"title": "Launch", **fields})
    assert response.status_code == 201, response.text
    return response.json()["id"]


@pytest.mark.parametrize(
    ("template", "count", "last"),
    [("kanban", 5, "Done"), ("sprint", 5, "Done"), ("bugs", 5, "Closed"), ("blank", 0, None)],
)
def test_create_board_from_template(alice, template, count, last) -> None:
    new_id = _create(alice, template=template, description="Q3")
    board = alice.get(f"/api/boards/{new_id}").json()
    assert board["board"] == {
        "id": new_id,
        "title": "Launch",
        "description": "Q3",
        "role": "owner",
    }
    assert len(board["columns"]) == count
    assert [c["title"] for c in board["columns"] if c["isDone"]] == ([last] if last else [])
    assert board["cards"] == {}
    assert {label["name"] for label in board["labels"]} == {"Bug", "Feature", "Design"}


def test_board_with_every_column_deleted_stays_empty(alice, board_id, board) -> None:
    for column in board["columns"]:
        assert alice.delete(f"/api/columns/{column['id']}").status_code == 200
    emptied = alice.get(f"/api/boards/{board_id}").json()
    assert emptied["columns"] == []
    assert emptied["cards"] == {}


def test_users_have_several_boards(alice) -> None:
    _create(alice, title="Zebra")
    _create(alice, title="apple")
    assert [b["title"] for b in alice.get("/api/boards").json()] == ["apple", "My Board", "Zebra"]


def test_update_and_delete_board(alice, board_id) -> None:
    path = f"/api/boards/{board_id}"
    assert alice.patch(path, json={"title": "Renamed", "description": "New"}).status_code == 200
    board = alice.get(path).json()["board"]
    assert (board["title"], board["description"]) == ("Renamed", "New")
    assert alice.delete(path).status_code == 200
    assert alice.get(path).status_code == 404
    assert alice.get("/api/boards").json() == []


@pytest.mark.parametrize("title", ["", "   ", None, "x" * 201])
def test_board_title_is_validated(alice, board_id, title) -> None:
    assert alice.post("/api/boards", json={"title": title}).status_code == 422
    assert alice.patch(f"/api/boards/{board_id}", json={"title": title}).status_code == 422


def test_board_summary_counts_overdue_cards(alice, board) -> None:
    backlog, done = board["columns"][0], board["columns"][-1]
    for card_id, due in [
        (backlog["cardIds"][0], "2026-01-09"),
        (backlog["cardIds"][1], "2026-01-10"),
        (done["cardIds"][0], "2026-01-01"),
    ]:
        alice.patch(f"/api/cards/{card_id}", json={"dueDate": due})
    summary = alice.get("/api/boards", params={"today": "2026-01-10"}).json()[0]
    assert summary["overdueCount"] == 1
    assert (summary["cardCount"], summary["doneCount"], summary["memberCount"]) == (8, 2, 1)


def test_my_cards_lists_unfinished_work_across_boards(alice, board) -> None:
    other = alice.get(f"/api/boards/{_create(alice)}").json()

    def add(column: dict, title: str, **fields) -> None:
        body = {"columnId": column["id"], "title": title, "assigneeId": alice.user_id, **fields}
        assert alice.post("/api/cards", json=body).status_code == 201

    add(board["columns"][0], "No date")
    add(board["columns"][0], "Urgent, no date", priority="urgent")
    add(other["columns"][0], "Later", dueDate="2026-02-02")
    add(other["columns"][0], "Sooner", dueDate="2026-02-01")
    add(other["columns"][-1], "Finished")

    mine = alice.get("/api/my-cards").json()
    assert [c["title"] for c in mine] == ["Sooner", "Later", "Urgent, no date", "No date"]
    assert (mine[0]["boardTitle"], mine[0]["columnTitle"]) == ("Launch", "Backlog")


def test_labels(alice, board_id, board) -> None:
    path = f"/api/boards/{board_id}/labels"
    label_id = alice.post(path, json={"name": "Docs", "color": "green"}).json()["id"]
    assert alice.post(path, json={"name": "docs"}).status_code == 400
    assert alice.post(path, json={"name": "Odd", "color": "plaid"}).status_code == 422

    card_id = board["columns"][0]["cardIds"][0]
    alice.patch(f"/api/cards/{card_id}", json={"labelIds": [label_id]})
    board = alice.get(f"/api/boards/{board_id}").json()
    assert board["cards"][str(card_id)]["labelIds"] == [label_id]

    assert alice.delete(f"{path}/{label_id}").status_code == 200
    board = alice.get(f"/api/boards/{board_id}").json()
    assert board["cards"][str(card_id)]["labelIds"] == []
    assert "Docs" not in {label["name"] for label in board["labels"]}


def test_activity_records_who_did_what(alice, bob, board_id, board, share) -> None:
    share("bob", "editor")
    card_id = board["columns"][0]["cardIds"][0]
    bob.patch(f"/api/cards/{card_id}", json={"columnId": board["columns"][1]["id"]})
    activity = alice.get(f"/api/boards/{board_id}/activity").json()
    assert activity[0]["user"] == "Bob"
    assert activity[0]["message"] == "moved “Align roadmap themes” from Backlog to Discovery"
    assert activity[0]["createdAt"].endswith("Z")
    assert activity[-1]["message"] == "created the board"
