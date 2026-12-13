import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException

from . import ai, board
from .db import get_db
from .models import (
    CardCreate,
    CardUpdate,
    ChatRequest,
    ChatResponse,
    ColumnCreate,
    ColumnUpdate,
)

router = APIRouter()

Connection = Annotated[sqlite3.Connection, Depends(get_db)]


def _get_board_id(conn: Connection, x_user: Annotated[str | None, Header()] = None) -> int:
    user_id = board.get_or_create_user(conn, x_user or board.DEFAULT_USER)
    return board.get_or_create_board(conn, user_id)


BoardId = Annotated[int, Depends(_get_board_id)]


def _require_column(conn: sqlite3.Connection, board_id: int, column_id: int) -> None:
    if not board.column_exists(conn, board_id, column_id):
        raise HTTPException(status_code=404, detail="Column not found")


def _require_card(conn: sqlite3.Connection, board_id: int, card_id: int) -> int:
    column_id = board.find_card_column(conn, board_id, card_id)
    if column_id is None:
        raise HTTPException(status_code=404, detail="Card not found")
    return column_id


@router.get("/health")
def health_check() -> dict:
    return {"status": "ok"}


@router.get("/api/hello")
def hello() -> dict:
    return {"message": "Hello from FastAPI"}


@router.post("/api/chat", response_model=ChatResponse)
def chat(payload: ChatRequest, conn: Connection, board_id: BoardId) -> ChatResponse:
    board_data = board.fetch_board(conn, board_id)
    messages = ai.build_structured_messages(board_data, payload.history, payload.message)
    content, model = ai.call_openrouter(messages)
    structured = ai.parse_structured_output(content)

    if payload.apply_updates and structured.actions:
        ai.apply_actions(conn, board_id, structured.actions)
        board_data = board.fetch_board(conn, board_id)

    return ChatResponse(
        response=structured.reply,
        actions=structured.actions,
        board=board_data,
        model=model,
    )


@router.get("/api/board")
def get_board(conn: Connection, board_id: BoardId) -> dict:
    return board.fetch_board(conn, board_id)


@router.post("/api/columns")
def create_column(payload: ColumnCreate, conn: Connection, board_id: BoardId) -> dict:
    column_id = board.create_column(conn, board_id, payload.title, payload.position)
    conn.commit()
    return {"id": str(column_id)}


@router.patch("/api/columns/{column_id}")
def update_column(
    column_id: int, payload: ColumnUpdate, conn: Connection, board_id: BoardId
) -> dict:
    _require_column(conn, board_id, column_id)
    if payload.title is not None:
        board.rename_column(conn, column_id, payload.title)
    if payload.position is not None:
        board.move_column(conn, board_id, column_id, payload.position)
    conn.commit()
    return {"status": "ok"}


@router.delete("/api/columns/{column_id}")
def delete_column(column_id: int, conn: Connection, board_id: BoardId) -> dict:
    _require_column(conn, board_id, column_id)
    board.delete_column(conn, board_id, column_id)
    conn.commit()
    return {"status": "ok"}


@router.post("/api/cards")
def create_card(payload: CardCreate, conn: Connection, board_id: BoardId) -> dict:
    _require_column(conn, board_id, payload.column_id)
    card_id = board.create_card(
        conn, payload.column_id, payload.title, payload.details, payload.position
    )
    conn.commit()
    return {"id": str(card_id)}


@router.patch("/api/cards/{card_id}")
def update_card(card_id: int, payload: CardUpdate, conn: Connection, board_id: BoardId) -> dict:
    current_column_id = _require_card(conn, board_id, card_id)
    target_column_id = current_column_id
    if payload.column_id is not None:
        _require_column(conn, board_id, payload.column_id)
        target_column_id = payload.column_id

    board.update_card_text(conn, card_id, payload.title, payload.details)
    if payload.position is not None or target_column_id != current_column_id:
        board.move_card(conn, card_id, current_column_id, target_column_id, payload.position)
    conn.commit()
    return {"status": "ok"}


@router.delete("/api/cards/{card_id}")
def delete_card(card_id: int, conn: Connection, board_id: BoardId) -> dict:
    column_id = _require_card(conn, board_id, card_id)
    board.delete_card(conn, card_id, column_id)
    conn.commit()
    return {"status": "ok"}
