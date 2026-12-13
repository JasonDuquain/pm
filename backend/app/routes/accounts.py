"""Signing up, signing in and managing your own account."""

import sqlite3

from fastapi import APIRouter, HTTPException, Response

from .. import boards, users
from ..boards import InvalidChange
from ..db import Connection
from ..deps import SESSION_COOKIE, CurrentUser, SessionToken
from ..models import AccountDeletion, Login, PasswordChange, ProfileUpdate, Registration
from ..security import verify_password

router = APIRouter(prefix="/api/auth")


def _start_session(conn: sqlite3.Connection, response: Response, user_id: int) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        users.create_session(conn, user_id),
        max_age=users.SESSION_DAYS * 24 * 60 * 60,
        httponly=True,
        samesite="lax",
    )


@router.post("/register", status_code=201)
def register(payload: Registration, conn: Connection, response: Response) -> dict:
    if users.find_user(conn, payload.username):
        raise HTTPException(status_code=409, detail="That username is taken")
    user_id = users.create_user(conn, payload.username, payload.display_name, payload.password)
    boards.create_board(conn, user_id, "My Board", "", "sample")
    _start_session(conn, response, user_id)
    return users.user_payload(users.get_user(conn, user_id))


@router.post("/login")
def login(payload: Login, conn: Connection, response: Response) -> dict:
    user = users.find_user(conn, payload.username.strip())
    if not verify_password(payload.password, user["password_hash"] if user else None):
        raise HTTPException(status_code=401, detail="Incorrect username or password")
    if not user["is_active"]:
        raise HTTPException(status_code=403, detail="This account has been disabled")
    _start_session(conn, response, user["id"])
    return users.user_payload(user)


@router.post("/logout")
def logout(conn: Connection, response: Response, token: SessionToken = None) -> dict:
    if token:
        users.delete_session(conn, token)
    response.delete_cookie(SESSION_COOKIE)
    return {"status": "ok"}


@router.get("/me")
def get_me(user: CurrentUser) -> dict:
    return users.user_payload(user)


@router.patch("/me")
def update_me(payload: ProfileUpdate, conn: Connection, user: CurrentUser) -> dict:
    conn.execute(
        "UPDATE users SET display_name = ? WHERE id = ?", (payload.display_name, user["id"])
    )
    return users.user_payload(users.get_user(conn, user["id"]))


@router.post("/password")
def change_password(
    payload: PasswordChange, conn: Connection, user: CurrentUser, response: Response
) -> dict:
    """Change the password, signing out every session but this one."""
    if not verify_password(payload.current_password, user["password_hash"]):
        raise InvalidChange("Your current password is incorrect")
    users.set_password(conn, user["id"], payload.new_password)
    _start_session(conn, response, user["id"])
    return {"status": "ok"}


@router.post("/delete-account")
def delete_account(
    payload: AccountDeletion, conn: Connection, user: CurrentUser, response: Response
) -> dict:
    if not verify_password(payload.password, user["password_hash"]):
        raise InvalidChange("Your password is incorrect")
    # Otherwise the next person to register would become the admin.
    if user["is_admin"] and users.count_admins(conn) == 1:
        raise InvalidChange("Make someone else an admin before deleting your account")
    users.delete_user(conn, user["id"])
    response.delete_cookie(SESSION_COOKIE)
    return {"status": "ok"}
