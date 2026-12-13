from datetime import date

from fastapi import APIRouter

from .. import boards, cards
from ..db import Connection
from ..deps import CurrentUser, open_board
from ..models import BoardCreate, BoardUpdate, ColumnCreate, LabelCreate, MemberAdd, MemberUpdate

router = APIRouter(prefix="/api")


@router.get("/boards")
def list_boards(conn: Connection, user: CurrentUser, today: date | None = None) -> list[dict]:
    """List the user's boards. today is their local date, used to count overdue cards."""
    return boards.list_boards(conn, user["id"], (today or date.today()).isoformat())


@router.get("/my-cards")
def list_my_cards(conn: Connection, user: CurrentUser) -> list[dict]:
    return boards.list_assigned_cards(conn, user["id"])


@router.post("/boards", status_code=201)
def create_board(payload: BoardCreate, conn: Connection, user: CurrentUser) -> dict:
    board_id = boards.create_board(
        conn, user["id"], payload.title, payload.description, payload.template
    )
    return {"id": board_id}


@router.get("/boards/{board_id}")
def get_board(board_id: int, conn: Connection, user: CurrentUser) -> dict:
    return boards.fetch_board(open_board(conn, user, board_id))


@router.patch("/boards/{board_id}")
def update_board(
    board_id: int, payload: BoardUpdate, conn: Connection, user: CurrentUser
) -> dict:
    boards.update_board(open_board(conn, user, board_id, "owner"), payload.changes())
    return {"status": "ok"}


@router.delete("/boards/{board_id}")
def delete_board(board_id: int, conn: Connection, user: CurrentUser) -> dict:
    boards.delete_board(open_board(conn, user, board_id, "owner"))
    return {"status": "ok"}


@router.get("/boards/{board_id}/activity")
def list_activity(board_id: int, conn: Connection, user: CurrentUser) -> list[dict]:
    return boards.list_activity(open_board(conn, user, board_id))


@router.get("/boards/{board_id}/archive")
def list_archived(board_id: int, conn: Connection, user: CurrentUser) -> list[dict]:
    return cards.list_archived(open_board(conn, user, board_id))


@router.post("/boards/{board_id}/columns", status_code=201)
def create_column(
    board_id: int, payload: ColumnCreate, conn: Connection, user: CurrentUser
) -> dict:
    ctx = open_board(conn, user, board_id, "editor")
    return {"id": cards.create_column(ctx, payload.title, payload.position)}


@router.post("/boards/{board_id}/members", status_code=201)
def add_member(board_id: int, payload: MemberAdd, conn: Connection, user: CurrentUser) -> dict:
    ctx = open_board(conn, user, board_id, "owner")
    boards.add_member(ctx, payload.username.strip(), payload.role)
    return {"status": "ok"}


@router.patch("/boards/{board_id}/members/{member_id}")
def update_member(
    board_id: int, member_id: int, payload: MemberUpdate, conn: Connection, user: CurrentUser
) -> dict:
    boards.set_member_role(open_board(conn, user, board_id, "owner"), member_id, payload.role)
    return {"status": "ok"}


@router.delete("/boards/{board_id}/members/{member_id}")
def remove_member(board_id: int, member_id: int, conn: Connection, user: CurrentUser) -> dict:
    """Remove someone from the board. Anyone but the owner may remove themselves."""
    role = "viewer" if member_id == user["id"] else "owner"
    boards.remove_member(open_board(conn, user, board_id, role), member_id)
    return {"status": "ok"}


@router.post("/boards/{board_id}/labels", status_code=201)
def create_label(
    board_id: int, payload: LabelCreate, conn: Connection, user: CurrentUser
) -> dict:
    ctx = open_board(conn, user, board_id, "editor")
    return {"id": boards.create_label(ctx, payload.name, payload.color)}


@router.delete("/boards/{board_id}/labels/{label_id}")
def delete_label(board_id: int, label_id: int, conn: Connection, user: CurrentUser) -> dict:
    boards.delete_label(open_board(conn, user, board_id, "editor"), label_id)
    return {"status": "ok"}
