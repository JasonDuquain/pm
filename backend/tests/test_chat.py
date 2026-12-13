import json
from datetime import date

import httpx
import pytest

from backend.app import ai
from backend.app.models import ChatHistoryItem


@pytest.fixture
def ai_replies(monkeypatch):
    """Make the AI service return the given reply. Returns the list of requests sent to it."""
    sent: list[dict] = []

    def _ai_replies(content, status: int = 200, during=None) -> list[dict]:
        def _post(url: str, *, json: dict, **_kwargs) -> httpx.Response:
            sent.append(json)
            if during:
                during()
            body = {"choices": [{"message": {"content": content}}]}
            return httpx.Response(status, json=body, request=httpx.Request("POST", url))

        monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
        monkeypatch.setattr(ai.httpx, "post", _post)
        return sent

    return _ai_replies


@pytest.fixture
def chat(alice, board_id):
    def _chat(message: str = "Do it", client=alice, **body):
        return client.post(f"/api/boards/{board_id}/chat", json={"message": message, **body})

    return _chat


def _reply(*actions: dict, reply: str = "Done.") -> str:
    return json.dumps({"reply": reply, "actions": actions})


def test_missing_api_key(chat) -> None:
    response = chat()
    assert response.status_code == 503
    assert response.json()["detail"] == "OPENROUTER_API_KEY is not configured"


def test_create_card_with_details(alice, chat, ai_replies, board) -> None:
    ai_replies(
        _reply(
            {
                "type": "create_card",
                "columnId": board["columns"][1]["id"],
                "title": "From AI",
                "priority": "high",
                "dueDate": "2026-05-06",
                "assignee": "Alice",
                "labels": ["bug"],
                "position": 0,
            }
        )
    )
    payload = chat().json()
    assert (payload["response"], payload["appliedCount"], payload["skipped"]) == ("Done.", 1, [])
    card_id = payload["board"]["columns"][1]["cardIds"][0]
    card = payload["board"]["cards"][str(card_id)]
    bug = next(label["id"] for label in board["labels"] if label["name"] == "Bug")
    assert (card["title"], card["priority"], card["dueDate"]) == ("From AI", "high", "2026-05-06")
    assert (card["assigneeId"], card["labelIds"]) == (alice.user_id, [bug])


def test_every_other_action(alice, chat, ai_replies, board, board_id) -> None:
    (first, second), target = board["columns"][0]["cardIds"], board["columns"][1]
    third, fourth = board["columns"][2]["cardIds"]
    ai_replies(
        _reply(
            # Null means "leave alone".
            {"type": "update_card", "cardId": first, "title": "Renamed", "details": None},
            {"type": "move_card", "cardId": second, "columnId": target["id"], "position": None},
            {"type": "archive_card", "cardId": third},
            {"type": "delete_card", "cardId": fourth},
            {"type": "create_column", "title": "Icebox", "position": 0},
            {"type": "rename_column", "columnId": target["id"], "title": "Research"},
        )
    )
    payload = chat().json()
    assert payload["appliedCount"] == 6
    updated = payload["board"]
    assert updated["cards"][str(first)]["title"] == "Renamed"
    assert updated["cards"][str(first)]["details"] == board["cards"][str(first)]["details"]
    assert [c["title"] for c in updated["columns"]][:3] == ["Icebox", "Backlog", "Research"]
    assert updated["columns"][2]["cardIds"][-1] == second
    assert updated["columns"][3]["cardIds"] == []
    archived = alice.get(f"/api/boards/{board_id}/archive").json()
    assert [card["id"] for card in archived] == [third]
    assert alice.get(f"/api/boards/{board_id}/activity").json()[0]["viaAi"] is True


def test_impossible_actions_are_reported(chat, ai_replies, board) -> None:
    column_id, card_id = board["columns"][0]["id"], board["columns"][0]["cardIds"][0]
    ai_replies(
        _reply(
            {"type": "delete_card", "cardId": 9999},
            {"type": "create_card", "columnId": 9999, "title": "Lost"},
            {"type": "update_card", "cardId": card_id, "title": "No", "assignee": "zed"},
            {"type": "update_card", "cardId": card_id, "title": "No", "labels": ["Nope"]},
            {"type": "create_card", "columnId": column_id, "title": "Kept"},
        )
    )
    payload = chat().json()
    assert payload["appliedCount"] == 1
    assert payload["skipped"] == [
        "That card is not on this board",
        "That column is not on this board",
        "“zed” is not on this board",
        "There is no label called “Nope”",
    ]
    titles = [card["title"] for card in payload["board"]["cards"].values()]
    assert "Kept" in titles and "No" not in titles


def test_ai_cannot_touch_other_boards(alice, bob, chat, ai_replies) -> None:
    bobs_path = f"/api/boards/{bob.get('/api/boards').json()[0]['id']}"
    bobs = bob.get(bobs_path).json()
    card_id = bobs["columns"][0]["cardIds"][0]
    ai_replies(
        _reply(
            {"type": "delete_card", "cardId": card_id},
            {"type": "rename_column", "columnId": bobs["columns"][0]["id"], "title": "Hacked"},
        )
    )
    assert chat().json()["appliedCount"] == 0
    assert bob.get(bobs_path).json() == bobs


def test_viewers_can_ask_but_not_change(bob, chat, ai_replies, board, share) -> None:
    share("bob", "viewer")
    ai_replies(_reply({"type": "delete_card", "cardId": board["columns"][0]["cardIds"][0]}))
    payload = chat(client=bob).json()
    assert payload["skipped"] == ["You can only view this board"]
    assert payload["board"]["cards"] == board["cards"]


def test_outsiders_cannot_chat(bob, chat, ai_replies) -> None:
    sent = ai_replies(_reply())
    assert chat(client=bob).status_code == 404
    assert sent == []


@pytest.mark.parametrize(
    "content",
    [
        "Sure, I did that!",
        "",
        "}{",
        None,
        json.dumps({"actions": []}),
        _reply({"type": "explode"}),
        _reply({"type": "delete_card", "cardId": "Backlog"}),
        _reply({"type": "create_card", "columnId": 1, "title": ""}),
    ],
)
def test_unusable_replies_are_a_clear_error(chat, ai_replies, content) -> None:
    ai_replies(content)
    response = chat()
    assert response.status_code == 502
    assert "unusable reply" in response.json()["detail"]


def test_reply_in_a_code_fence_is_understood() -> None:
    parsed = ai.parse_reply(f"Here you go:\n```json\n{_reply(reply='Hi')}\n```")
    assert parsed.reply == "Hi"


def test_service_errors(chat, ai_replies, monkeypatch) -> None:
    ai_replies("", status=500)
    assert chat().status_code == 502

    def _fail(*_args, **_kwargs):
        raise httpx.ConnectError("offline")

    monkeypatch.setattr(ai.httpx, "post", _fail)
    response = chat()
    assert response.status_code == 502
    assert response.json()["detail"] == "The assistant is unavailable right now"


def test_non_json_response_from_service(chat, monkeypatch) -> None:
    def _post(url: str, **_kwargs) -> httpx.Response:
        return httpx.Response(200, text="<html>", request=httpx.Request("POST", url))

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(ai.httpx, "post", _post)
    assert chat().status_code == 502


def test_board_changes_made_while_waiting_are_kept(alice, chat, ai_replies, board) -> None:
    """Other requests can write during the AI call, and the reply shows the result."""
    card_id = board["columns"][0]["cardIds"][0]
    statuses = []

    def _delete_card() -> None:
        statuses.append(alice.delete(f"/api/cards/{card_id}").status_code)

    ai_replies(_reply(), during=_delete_card)
    payload = chat().json()
    assert statuses == [200]
    assert str(card_id) not in payload["board"]["cards"]


def test_prompt_describes_the_board(alice, chat, ai_replies, board) -> None:
    card_id = board["columns"][0]["cardIds"][0]
    label_id = next(label["id"] for label in board["labels"] if label["name"] == "Bug")
    alice.patch(
        f"/api/cards/{card_id}",
        json={"priority": "urgent", "assigneeId": alice.user_id, "labelIds": [label_id]},
    )
    sent = ai_replies(_reply())
    chat("What is urgent?", history=[{"role": "user", "content": f"m{i}"} for i in range(30)])

    messages = sent[0]["messages"]
    assert [m["content"] for m in messages[1:]] == [
        *(f"m{i}" for i in range(10, 30)),
        "What is urgent?",
    ]
    data = json.loads(messages[0]["content"].split("Board data:\n")[1])
    assert data["members"] == ["alice"]
    cards = data["columns"][0]["cards"]
    assert cards[0]["priority"] == "urgent"
    assert (cards[0]["assignee"], cards[0]["labels"]) == ("alice", ["Bug"])
    assert "priority" not in cards[1]


def test_prompt_includes_the_date(board) -> None:
    history = [ChatHistoryItem(role="assistant", content="Hi")]
    messages = ai.build_messages(board, history, "Hello", "alice", date(2026, 1, 2))
    assert "Today is Friday 2026-01-02. The user is alice." in messages[0]["content"]


@pytest.mark.parametrize("message", ["", "   ", "x" * 4001])
def test_message_length_is_limited(chat, message) -> None:
    assert chat(message).status_code == 422
