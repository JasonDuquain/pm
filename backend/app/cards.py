"""Column and card operations, shared by the API and the AI assistant."""

import sqlite3

from .boards import BoardContext, InvalidChange, iso_utc, list_activity

CARD_FIELDS = ("title", "details", "priority", "due_date", "assignee_id")


def board_of_column(conn: sqlite3.Connection, column_id: int) -> int | None:
    row = conn.execute("SELECT board_id FROM columns WHERE id = ?", (column_id,)).fetchone()
    return row["board_id"] if row else None


def board_of_card(conn: sqlite3.Connection, card_id: int) -> int | None:
    row = conn.execute(
        "SELECT board_id FROM cards JOIN columns ON columns.id = column_id WHERE cards.id = ?",
        (card_id,),
    ).fetchone()
    return row["board_id"] if row else None


def _get_column(ctx: BoardContext, column_id: int) -> sqlite3.Row:
    row = ctx.conn.execute(
        "SELECT * FROM columns WHERE id = ? AND board_id = ?", (column_id, ctx.board_id)
    ).fetchone()
    if row is None:
        raise InvalidChange("That column is not on this board")
    return row


def _get_card(ctx: BoardContext, card_id: int) -> sqlite3.Row:
    row = ctx.conn.execute(
        """
        SELECT cards.*, columns.title AS column_title
        FROM cards JOIN columns ON columns.id = column_id
        WHERE cards.id = ? AND board_id = ?
        """,
        (card_id, ctx.board_id),
    ).fetchone()
    if row is None:
        raise InvalidChange("That card is not on this board")
    return row


def _column_ids(ctx: BoardContext) -> list[int]:
    rows = ctx.conn.execute(
        "SELECT id FROM columns WHERE board_id = ? ORDER BY position", (ctx.board_id,)
    ).fetchall()
    return [row["id"] for row in rows]


def _card_ids(ctx: BoardContext, column_id: int) -> list[int]:
    rows = ctx.conn.execute(
        "SELECT id FROM cards WHERE column_id = ? AND archived = 0 ORDER BY position",
        (column_id,),
    ).fetchall()
    return [row["id"] for row in rows]


def _insert_at(ids: list[int], item_id: int, position: int | None) -> None:
    ids.insert(len(ids) if position is None else position, item_id)


def _resequence(ctx: BoardContext, table: str, ids: list[int]) -> None:
    ctx.conn.executemany(
        f"UPDATE {table} SET position = ? WHERE id = ?",
        [(position, item_id) for position, item_id in enumerate(ids)],
    )


def create_column(ctx: BoardContext, title: str, position: int | None = None) -> int:
    ids = _column_ids(ctx)
    column_id = ctx.conn.execute(
        "INSERT INTO columns (board_id, title, position) VALUES (?, ?, ?)",
        (ctx.board_id, title, len(ids)),
    ).lastrowid
    _insert_at(ids, column_id, position)
    _resequence(ctx, "columns", ids)
    ctx.log(f"added the column “{title}”")
    return column_id


def update_column(ctx: BoardContext, column_id: int, changes: dict) -> None:
    column = _get_column(ctx, column_id)
    for field in ("title", "wip_limit", "is_done"):
        if field in changes:
            ctx.conn.execute(
                f"UPDATE columns SET {field} = ? WHERE id = ?", (changes[field], column_id)
            )
    if "position" in changes:
        ids = _column_ids(ctx)
        ids.remove(column_id)
        _insert_at(ids, column_id, changes["position"])
        _resequence(ctx, "columns", ids)
    if "title" in changes and changes["title"] != column["title"]:
        ctx.log(f"renamed the column “{column['title']}” to “{changes['title']}”")


def delete_column(ctx: BoardContext, column_id: int) -> None:
    """Delete the column with all its cards, including archived ones."""
    column = _get_column(ctx, column_id)
    ctx.conn.execute("DELETE FROM columns WHERE id = ?", (column_id,))
    _resequence(ctx, "columns", _column_ids(ctx))
    ctx.log(f"deleted the column “{column['title']}”")


def _check_assignee(ctx: BoardContext, user_id: int | None) -> None:
    if user_id is None:
        return
    member = ctx.conn.execute(
        "SELECT 1 FROM board_members WHERE board_id = ? AND user_id = ?", (ctx.board_id, user_id)
    ).fetchone()
    if not member:
        raise InvalidChange("Cards can only be assigned to people on the board")


def _set_labels(ctx: BoardContext, card_id: int, label_ids: list[int]) -> None:
    ctx.conn.execute("DELETE FROM card_labels WHERE card_id = ?", (card_id,))
    for label_id in set(label_ids):
        cursor = ctx.conn.execute(
            """
            INSERT INTO card_labels (card_id, label_id)
            SELECT ?, id FROM labels WHERE id = ? AND board_id = ?
            """,
            (card_id, label_id, ctx.board_id),
        )
        if cursor.rowcount == 0:
            raise InvalidChange("That label is not on this board")


def create_card(
    ctx: BoardContext, column_id: int, fields: dict, position: int | None = None
) -> int:
    """Create a card. fields needs a title, and may have any CARD_FIELDS or label_ids."""
    column = _get_column(ctx, column_id)
    _check_assignee(ctx, fields.get("assignee_id"))
    ids = _card_ids(ctx, column_id)
    names = [name for name in CARD_FIELDS if name in fields]
    placeholders = ", ".join("?" for _ in names)
    card_id = ctx.conn.execute(
        f"""
        INSERT INTO cards (column_id, position, {', '.join(names)})
        VALUES (?, ?, {placeholders})
        """,
        (column_id, len(ids), *(fields[name] for name in names)),
    ).lastrowid
    _set_labels(ctx, card_id, fields.get("label_ids", []))
    _insert_at(ids, card_id, position)
    _resequence(ctx, "cards", ids)
    ctx.log(f"created “{fields['title']}” in {column['title']}", card_id)
    return card_id


def update_card(ctx: BoardContext, card_id: int, changes: dict) -> None:
    """Change any of CARD_FIELDS or label_ids."""
    card = _get_card(ctx, card_id)
    _check_assignee(ctx, changes.get("assignee_id"))
    changed = [name for name in CARD_FIELDS if name in changes and changes[name] != card[name]]
    for name in changed:
        ctx.conn.execute(
            f"UPDATE cards SET {name} = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (changes[name], card_id),
        )
    if "label_ids" in changes and set(changes["label_ids"]) != set(_label_ids(ctx, card_id)):
        _set_labels(ctx, card_id, changes["label_ids"])
        changed.append("labels")
    if changed:
        labels = {"due_date": "due date", "assignee_id": "assignee"}
        what = ", ".join(labels.get(name, name) for name in changed)
        ctx.log(f"changed the {what} of “{changes.get('title', card['title'])}”", card_id)


def move_card(
    ctx: BoardContext, card_id: int, column_id: int | None, position: int | None = None
) -> None:
    """Move a card to a position, or to the end, of the given column or its current one."""
    card = _get_card(ctx, card_id)
    target = _get_column(ctx, card["column_id"] if column_id is None else column_id)
    if card["archived"]:
        raise InvalidChange("Restore the card before moving it")

    source_ids = _card_ids(ctx, card["column_id"])
    source_ids.remove(card_id)
    same_column = target["id"] == card["column_id"]
    target_ids = source_ids if same_column else _card_ids(ctx, target["id"])
    _insert_at(target_ids, card_id, position)

    ctx.conn.execute("UPDATE cards SET column_id = ? WHERE id = ?", (target["id"], card_id))
    _resequence(ctx, "cards", source_ids)
    _resequence(ctx, "cards", target_ids)
    if not same_column:
        ctx.log(f"moved “{card['title']}” from {card['column_title']} to {target['title']}", card_id)


def set_archived(ctx: BoardContext, card_id: int, archived: bool) -> None:
    """Archive a card, or restore it to the end of its column."""
    card = _get_card(ctx, card_id)
    if bool(card["archived"]) == archived:
        return
    end = len(_card_ids(ctx, card["column_id"]))
    ctx.conn.execute(
        "UPDATE cards SET archived = ?, position = ? WHERE id = ?", (archived, end, card_id)
    )
    _resequence(ctx, "cards", _card_ids(ctx, card["column_id"]))
    ctx.log(f"{'archived' if archived else 'restored'} “{card['title']}”", card_id)


def delete_card(ctx: BoardContext, card_id: int) -> None:
    card = _get_card(ctx, card_id)
    ctx.conn.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    _resequence(ctx, "cards", _card_ids(ctx, card["column_id"]))
    ctx.log(f"deleted “{card['title']}”")


def list_archived(ctx: BoardContext) -> list[dict]:
    rows = ctx.conn.execute(
        """
        SELECT cards.id, cards.title, columns.title AS column_title
        FROM cards JOIN columns ON columns.id = column_id
        WHERE board_id = ? AND archived = 1 ORDER BY cards.title
        """,
        (ctx.board_id,),
    ).fetchall()
    return [
        {"id": row["id"], "title": row["title"], "columnTitle": row["column_title"]}
        for row in rows
    ]


def _label_ids(ctx: BoardContext, card_id: int) -> list[int]:
    rows = ctx.conn.execute(
        "SELECT label_id FROM card_labels WHERE card_id = ? ORDER BY label_id", (card_id,)
    ).fetchall()
    return [row["label_id"] for row in rows]


def fetch_card_extras(ctx: BoardContext, card_id: int) -> dict:
    """Return the parts of a card that the board itself does not include."""
    checklist = ctx.conn.execute(
        "SELECT id, text, done FROM checklist_items WHERE card_id = ? ORDER BY id", (card_id,)
    ).fetchall()
    comments = ctx.conn.execute(
        """
        SELECT comments.id, user_id, display_name, body, comments.created_at
        FROM comments LEFT JOIN users ON users.id = user_id
        WHERE card_id = ? ORDER BY comments.id
        """,
        (card_id,),
    ).fetchall()
    return {
        "checklist": [
            {"id": row["id"], "text": row["text"], "done": bool(row["done"])} for row in checklist
        ],
        "comments": [
            {
                "id": row["id"],
                "userId": row["user_id"],
                "user": row["display_name"] or "Deleted user",
                "body": row["body"],
                "createdAt": iso_utc(row["created_at"]),
            }
            for row in comments
        ],
        "activity": list_activity(ctx, card_id),
    }


def add_checklist_item(ctx: BoardContext, card_id: int, text: str) -> int:
    return ctx.conn.execute(
        "INSERT INTO checklist_items (card_id, text) VALUES (?, ?)", (card_id, text)
    ).lastrowid


def update_checklist_item(ctx: BoardContext, card_id: int, item_id: int, changes: dict) -> None:
    for field in ("text", "done"):
        if field in changes:
            ctx.conn.execute(
                f"UPDATE checklist_items SET {field} = ? WHERE id = ? AND card_id = ?",
                (changes[field], item_id, card_id),
            )


def delete_checklist_item(ctx: BoardContext, card_id: int, item_id: int) -> None:
    ctx.conn.execute(
        "DELETE FROM checklist_items WHERE id = ? AND card_id = ?", (item_id, card_id)
    )


def add_comment(ctx: BoardContext, card_id: int, body: str) -> int:
    card = _get_card(ctx, card_id)
    comment_id = ctx.conn.execute(
        "INSERT INTO comments (card_id, user_id, body) VALUES (?, ?, ?)",
        (card_id, ctx.user_id, body),
    ).lastrowid
    ctx.log(f"commented on “{card['title']}”", card_id)
    return comment_id


def delete_comment(ctx: BoardContext, card_id: int, comment_id: int) -> None:
    """Delete a comment. Only its author and the board owner may."""
    cursor = ctx.conn.execute(
        "DELETE FROM comments WHERE id = ? AND card_id = ? AND (user_id = ? OR ?)",
        (comment_id, card_id, ctx.user_id, ctx.can("owner")),
    )
    if cursor.rowcount == 0:
        raise InvalidChange("You can only delete your own comments")
