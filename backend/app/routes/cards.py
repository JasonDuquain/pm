"""Columns, and cards with their checklists and comments."""

import sqlite3

from fastapi import APIRouter

from .. import cards
from ..boards import BoardContext
from ..db import Connection
from ..deps import CurrentUser, open_board
from ..models import (
    CardCreate,
    CardUpdate,
    ChecklistItemCreate,
    ChecklistItemUpdate,
    ColumnUpdate,
    CommentCreate,
)

router = APIRouter(prefix="/api")


def _edit_column(conn: sqlite3.Connection, user: sqlite3.Row, column_id: int) -> BoardContext:
    return open_board(conn, user, cards.board_of_column(conn, column_id), "editor")


def _edit_card(conn: sqlite3.Connection, user: sqlite3.Row, card_id: int) -> BoardContext:
    return open_board(conn, user, cards.board_of_card(conn, card_id), "editor")


@router.patch("/columns/{column_id}")
def update_column(
    column_id: int, payload: ColumnUpdate, conn: Connection, user: CurrentUser
) -> dict:
    cards.update_column(_edit_column(conn, user, column_id), column_id, payload.changes())
    return {"status": "ok"}


@router.delete("/columns/{column_id}")
def delete_column(column_id: int, conn: Connection, user: CurrentUser) -> dict:
    cards.delete_column(_edit_column(conn, user, column_id), column_id)
    return {"status": "ok"}


@router.post("/cards", status_code=201)
def create_card(payload: CardCreate, conn: Connection, user: CurrentUser) -> dict:
    ctx = _edit_column(conn, user, payload.column_id)
    return {"id": cards.create_card(ctx, payload.column_id, payload.changes(), payload.position)}


@router.get("/cards/{card_id}")
def get_card(card_id: int, conn: Connection, user: CurrentUser) -> dict:
    ctx = open_board(conn, user, cards.board_of_card(conn, card_id))
    return cards.fetch_card_extras(ctx, card_id)


@router.patch("/cards/{card_id}")
def update_card(card_id: int, payload: CardUpdate, conn: Connection, user: CurrentUser) -> dict:
    ctx = _edit_card(conn, user, card_id)
    changes = payload.changes()
    cards.update_card(ctx, card_id, changes)
    if "archived" in changes:
        cards.set_archived(ctx, card_id, changes["archived"])
    if "column_id" in changes or "position" in changes:
        cards.move_card(ctx, card_id, changes.get("column_id"), changes.get("position"))
    return {"status": "ok"}


@router.delete("/cards/{card_id}")
def delete_card(card_id: int, conn: Connection, user: CurrentUser) -> dict:
    cards.delete_card(_edit_card(conn, user, card_id), card_id)
    return {"status": "ok"}


@router.post("/cards/{card_id}/checklist", status_code=201)
def add_checklist_item(
    card_id: int, payload: ChecklistItemCreate, conn: Connection, user: CurrentUser
) -> dict:
    ctx = _edit_card(conn, user, card_id)
    return {"id": cards.add_checklist_item(ctx, card_id, payload.text)}


@router.patch("/cards/{card_id}/checklist/{item_id}")
def update_checklist_item(
    card_id: int,
    item_id: int,
    payload: ChecklistItemUpdate,
    conn: Connection,
    user: CurrentUser,
) -> dict:
    ctx = _edit_card(conn, user, card_id)
    cards.update_checklist_item(ctx, card_id, item_id, payload.changes())
    return {"status": "ok"}


@router.delete("/cards/{card_id}/checklist/{item_id}")
def delete_checklist_item(
    card_id: int, item_id: int, conn: Connection, user: CurrentUser
) -> dict:
    cards.delete_checklist_item(_edit_card(conn, user, card_id), card_id, item_id)
    return {"status": "ok"}


@router.post("/cards/{card_id}/comments", status_code=201)
def add_comment(
    card_id: int, payload: CommentCreate, conn: Connection, user: CurrentUser
) -> dict:
    ctx = _edit_card(conn, user, card_id)
    return {"id": cards.add_comment(ctx, card_id, payload.body)}


@router.delete("/cards/{card_id}/comments/{comment_id}")
def delete_comment(card_id: int, comment_id: int, conn: Connection, user: CurrentUser) -> dict:
    cards.delete_comment(_edit_card(conn, user, card_id), card_id, comment_id)
    return {"status": "ok"}
