"""Managing other people's accounts."""

import sqlite3

from fastapi import APIRouter, HTTPException

from .. import users
from ..boards import InvalidChange
from ..db import Connection
from ..deps import AdminUser
from ..models import AdminUserUpdate, PasswordReset

router = APIRouter(prefix="/api/admin/users")


def _require_other_user(conn: sqlite3.Connection, admin: sqlite3.Row, user_id: int) -> None:
    """Admins cannot act on themselves here, so there is always one left."""
    if user_id == admin["id"]:
        raise InvalidChange("Use account settings to change your own account")
    if users.get_user(conn, user_id) is None:
        raise HTTPException(status_code=404, detail="User not found")


@router.get("")
def list_users(conn: Connection, admin: AdminUser) -> list[dict]:
    return users.list_users(conn)


@router.patch("/{user_id}")
def update_user(
    user_id: int, payload: AdminUserUpdate, conn: Connection, admin: AdminUser
) -> dict:
    _require_other_user(conn, admin, user_id)
    for field, value in payload.changes().items():
        conn.execute(f"UPDATE users SET {field} = ? WHERE id = ?", (value, user_id))
    if payload.is_active is False:
        users.delete_sessions(conn, user_id)
    return users.user_payload(users.get_user(conn, user_id))


@router.post("/{user_id}/password")
def reset_password(
    user_id: int, payload: PasswordReset, conn: Connection, admin: AdminUser
) -> dict:
    _require_other_user(conn, admin, user_id)
    users.set_password(conn, user_id, payload.password)
    return {"status": "ok"}


@router.delete("/{user_id}")
def delete_user(user_id: int, conn: Connection, admin: AdminUser) -> dict:
    _require_other_user(conn, admin, user_id)
    users.delete_user(conn, user_id)
    return {"status": "ok"}
