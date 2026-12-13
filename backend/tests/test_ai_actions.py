import json
import os
from pathlib import Path

from backend.app import ai, db, models
from backend.app import board as board_store


def test_parse_structured_output() -> None:
    content = json.dumps(
        {
            "reply": "All set.",
            "actions": [
                {
                    "type": "create_card",
                    "columnId": "1",
                    "title": "New card",
                    "details": "Details",
                    "position": 0,
                }
            ],
        }
    )

    parsed = ai.parse_structured_output(content)
    assert parsed.reply == "All set."
    assert parsed.actions
    assert parsed.actions[0].type == "create_card"


def test_apply_actions_updates_board(tmp_path: Path) -> None:
    os.environ["PM_DB_PATH"] = str(tmp_path / "test.db")
    db.init_db()

    conn = db.connect_db()
    user_id = board_store.get_or_create_user(conn, "user")
    board_id = board_store.get_or_create_board(conn, user_id)
    board = board_store.fetch_board(conn, board_id)

    first_column = board["columns"][0]
    second_column = board["columns"][1]
    first_card_id = board["columns"][0]["cardIds"][0]

    actions = [
        models.CreateCardAction(
            type="create_card",
            columnId=first_column["id"],
            title="AI card",
            details="",
            position=0,
        ),
        models.MoveCardAction(
            type="move_card",
            cardId=first_card_id,
            columnId=second_column["id"],
            position=0,
        ),
        models.UpdateCardAction(
            type="update_card",
            cardId=first_card_id,
            title="Updated title",
        ),
        models.DeleteCardAction(
            type="delete_card",
            cardId=first_card_id,
        ),
    ]

    ai.apply_actions(conn, board_id, actions)
    updated = board_store.fetch_board(conn, board_id)

    assert any(card["title"] == "AI card" for card in updated["cards"].values())
    assert first_card_id not in updated["cards"]
    conn.close()
