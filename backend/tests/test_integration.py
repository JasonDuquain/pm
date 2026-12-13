"""Tests against a running app. Set PM_BASE_URL to run them, and PM_TEST_AI=1 to include the AI."""

import os
from collections.abc import Iterator

import httpx
import pytest

BASE_URL = os.getenv("PM_BASE_URL", "")

pytestmark = pytest.mark.skipif(not BASE_URL, reason="PM_BASE_URL not set")


@pytest.fixture
def live() -> Iterator[httpx.Client]:
    with httpx.Client(base_url=BASE_URL, timeout=90) as client:
        yield client


@pytest.fixture
def live_board(live) -> Iterator[int]:
    """A temporary board owned by the demo user."""
    login = live.post("/api/auth/login", json={"username": "user", "password": "password"})
    assert login.status_code == 200
    board_id = live.post("/api/boards", json={"title": "Integration test"}).json()["id"]
    yield board_id
    live.delete(f"/api/boards/{board_id}")


def test_live_health(live) -> None:
    assert live.get("/health").json() == {"status": "ok"}


def test_live_frontend_is_served(live) -> None:
    response = live.get("/")
    assert response.status_code == 200
    assert "Kanban Studio" in response.text


def test_live_board(live, live_board) -> None:
    path = f"/api/boards/{live_board}"
    column_id = live.get(path).json()["columns"][0]["id"]
    card_id = live.post("/api/cards", json={"columnId": column_id, "title": "Hi"}).json()["id"]
    assert live.get(path).json()["columns"][0]["cardIds"] == [card_id]


@pytest.mark.skipif(not os.getenv("PM_TEST_AI"), reason="PM_TEST_AI not set")
def test_live_chat(live, live_board) -> None:
    message = (
        "Create a card called 'Pay rent' in To Do, with high priority, the Bug label, "
        "due 2030-01-31 and assigned to me. Also add a column called Icebox at the end."
    )
    response = live.post(f"/api/boards/{live_board}/chat", json={"message": message})
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["skipped"] == []
    board = payload["board"]
    assert board["columns"][-1]["title"] == "Icebox"
    (card,) = board["cards"].values()
    assert card["title"] == "Pay rent"
    assert (card["priority"], card["dueDate"]) == ("high", "2030-01-31")
    assert card["assigneeId"] == board["members"][0]["id"]
    assert len(card["labelIds"]) == 1
