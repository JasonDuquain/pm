import sqlite3
from typing import Annotated

from fastapi import Cookie, Depends, HTTPException

from . import users
from .boards import BoardContext, get_role
from .db import Connection

SESSION_COOKIE = "pm_session"

SessionToken = Annotated[str | None, Cookie(alias=SESSION_COOKIE)]


def _current_user(conn: Connection, token: SessionToken = None) -> sqlite3.Row:
    user = users.get_session_user(conn, token) if token else None
    if user is None:
        raise HTTPException(status_code=401, detail="Please sign in")
    return user


CurrentUser = Annotated[sqlite3.Row, Depends(_current_user)]


def _admin_user(user: CurrentUser) -> sqlite3.Row:
    if not user["is_admin"]:
        raise HTTPException(status_code=403, detail="Only admins can do this")
    return user


AdminUser = Annotated[sqlite3.Row, Depends(_admin_user)]


def open_board(
    conn: sqlite3.Connection, user: sqlite3.Row, board_id: int | None, role: str = "viewer"
) -> BoardContext:
    """Return the board for this user, if they have at least the given role on it.

    Boards they are not on give the same 404 as boards that do not exist.
    """
    actual_role = get_role(conn, board_id, user["id"]) if board_id else None
    if actual_role is None:
        raise HTTPException(status_code=404, detail="Not found")
    ctx = BoardContext(conn, board_id, user["id"], actual_role)
    if not ctx.can(role):
        raise HTTPException(status_code=403, detail=f"Only a board {role} can do this")
    return ctx
