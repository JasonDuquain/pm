from datetime import date

from fastapi import APIRouter

from .. import ai, boards
from ..db import Connection
from ..deps import CurrentUser, open_board
from ..models import ChatRequest

router = APIRouter(prefix="/api")


@router.post("/boards/{board_id}/chat")
def chat(board_id: int, payload: ChatRequest, conn: Connection, user: CurrentUser) -> dict:
    board = boards.fetch_board(open_board(conn, user, board_id))
    messages = ai.build_messages(
        board, payload.history, payload.message, user["username"], date.today()
    )

    # The reply can take many seconds, so let other requests write meanwhile.
    conn.commit()
    output = ai.parse_reply(ai.call_openrouter(messages))
    conn.execute("BEGIN IMMEDIATE")

    # Access may have changed while waiting.
    ctx = open_board(conn, user, board_id)
    ctx.via_ai = True
    skipped = ai.apply_actions(ctx, output.actions)
    return {
        "response": output.reply,
        "appliedCount": len(output.actions) - len(skipped),
        "skipped": skipped,
        "board": boards.fetch_board(ctx),
    }
