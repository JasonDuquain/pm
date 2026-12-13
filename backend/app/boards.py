import sqlite3
from dataclasses import dataclass

from .users import find_user

ROLES = ["viewer", "editor", "owner"]
ACTIVITY_LIMIT = 100

DEFAULT_LABELS = [("Bug", "red"), ("Feature", "blue"), ("Design", "purple")]

# Each template is a list of column titles; the last column holds finished cards.
TEMPLATES = {
    "kanban": ["Backlog", "To Do", "In Progress", "Review", "Done"],
    "sprint": ["Product Backlog", "Sprint Backlog", "In Progress", "Testing", "Done"],
    "bugs": ["Reported", "Confirmed", "Fixing", "Verifying", "Closed"],
    "blank": [],
    "sample": ["Backlog", "Discovery", "In Progress", "Review", "Done"],
}

# Starter cards for the "sample" template, by column position.
SAMPLE_CARDS = [
    (0, "Align roadmap themes", "Draft quarterly themes with impact statements and metrics."),
    (0, "Gather customer signals", "Review support tags, sales notes, and churn feedback."),
    (1, "Prototype analytics view", "Sketch initial dashboard layout and key drill-downs."),
    (2, "Refine status language", "Standardize column labels and tone across the board."),
    (2, "Design card layout", "Add hierarchy and spacing for scanning dense lists."),
    (3, "QA micro-interactions", "Verify hover, focus, and loading states."),
    (4, "Ship marketing page", "Final copy approved and asset pack delivered."),
    (4, "Close onboarding sprint", "Document release notes and share internally."),
]


class InvalidChange(Exception):
    """A request that is well formed but not possible, with a message for the user."""


@dataclass
class BoardContext:
    """One user acting on one board. Changes made through it are logged as theirs."""

    conn: sqlite3.Connection
    board_id: int
    user_id: int
    role: str
    via_ai: bool = False

    def can(self, role: str) -> bool:
        return ROLES.index(self.role) >= ROLES.index(role)

    def log(self, message: str, card_id: int | None = None) -> None:
        self.conn.execute(
            """
            INSERT INTO activity (board_id, card_id, user_id, message, via_ai)
            VALUES (?, ?, ?, ?, ?)
            """,
            (self.board_id, card_id, self.user_id, message, self.via_ai),
        )


def iso_utc(timestamp: str) -> str:
    """Convert SQLite's "YYYY-MM-DD HH:MM:SS" to a form browsers read as UTC."""
    return timestamp.replace(" ", "T") + "Z"


def get_role(conn: sqlite3.Connection, board_id: int, user_id: int) -> str | None:
    row = conn.execute(
        "SELECT role FROM board_members WHERE board_id = ? AND user_id = ?",
        (board_id, user_id),
    ).fetchone()
    return row["role"] if row else None


def create_board(
    conn: sqlite3.Connection, user_id: int, title: str, description: str, template: str
) -> int:
    board_id = conn.execute(
        "INSERT INTO boards (title, description) VALUES (?, ?)", (title, description)
    ).lastrowid
    conn.execute(
        "INSERT INTO board_members (board_id, user_id, role) VALUES (?, ?, 'owner')",
        (board_id, user_id),
    )
    titles = TEMPLATES[template]
    column_ids = [
        conn.execute(
            "INSERT INTO columns (board_id, title, position, is_done) VALUES (?, ?, ?, ?)",
            (board_id, column_title, position, position == len(titles) - 1),
        ).lastrowid
        for position, column_title in enumerate(titles)
    ]
    conn.executemany(
        "INSERT INTO labels (board_id, name, color) VALUES (?, ?, ?)",
        [(board_id, name, color) for name, color in DEFAULT_LABELS],
    )
    if template == "sample":
        conn.executemany(
            "INSERT INTO cards (column_id, title, details, position) VALUES (?, ?, ?, ?)",
            [
                (column_ids[column], card_title, details, position)
                for position, (column, card_title, details) in enumerate(SAMPLE_CARDS)
            ],
        )
    BoardContext(conn, board_id, user_id, "owner").log("created the board")
    return board_id


def list_boards(conn: sqlite3.Connection, user_id: int, today: str) -> list[dict]:
    rows = conn.execute(
        """
        SELECT boards.id, boards.title, boards.description, mine.role,
               (SELECT COUNT(*) FROM board_members WHERE board_id = boards.id) AS members,
               COUNT(cards.id) AS total,
               COALESCE(SUM(columns.is_done AND cards.id IS NOT NULL), 0) AS done,
               COALESCE(SUM(NOT columns.is_done AND cards.due_date < :today), 0) AS overdue
        FROM board_members mine
        JOIN boards ON boards.id = mine.board_id
        LEFT JOIN columns ON columns.board_id = boards.id
        LEFT JOIN cards ON cards.column_id = columns.id AND cards.archived = 0
        WHERE mine.user_id = :user_id
        GROUP BY boards.id
        ORDER BY boards.title COLLATE NOCASE, boards.id
        """,
        {"user_id": user_id, "today": today},
    ).fetchall()
    return [
        {
            "id": row["id"],
            "title": row["title"],
            "description": row["description"],
            "role": row["role"],
            "memberCount": row["members"],
            "cardCount": row["total"],
            "doneCount": row["done"],
            "overdueCount": row["overdue"],
        }
        for row in rows
    ]


def list_assigned_cards(conn: sqlite3.Connection, user_id: int) -> list[dict]:
    """Unfinished cards assigned to the user on any board, most pressing first."""
    rows = conn.execute(
        """
        SELECT cards.id, cards.title, cards.priority, cards.due_date,
               columns.title AS column_title, boards.id AS board_id, boards.title AS board_title
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        JOIN boards ON boards.id = columns.board_id
        WHERE cards.assignee_id = ? AND cards.archived = 0 AND columns.is_done = 0
        ORDER BY cards.due_date IS NULL, cards.due_date,
                 CASE cards.priority
                     WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2
                     WHEN 'low' THEN 3 ELSE 4 END,
                 cards.id
        """,
        (user_id,),
    ).fetchall()
    return [
        {
            "id": row["id"],
            "title": row["title"],
            "priority": row["priority"],
            "dueDate": row["due_date"],
            "columnTitle": row["column_title"],
            "boardId": row["board_id"],
            "boardTitle": row["board_title"],
        }
        for row in rows
    ]


def fetch_board(ctx: BoardContext) -> dict:
    board = ctx.conn.execute("SELECT * FROM boards WHERE id = ?", (ctx.board_id,)).fetchone()
    columns = ctx.conn.execute(
        "SELECT * FROM columns WHERE board_id = ? ORDER BY position", (ctx.board_id,)
    ).fetchall()
    cards = ctx.conn.execute(
        """
        SELECT cards.*,
            (SELECT COUNT(*) FROM comments WHERE card_id = cards.id) AS comment_count,
            (SELECT COUNT(*) FROM checklist_items WHERE card_id = cards.id) AS checklist_total,
            (SELECT COUNT(*) FROM checklist_items WHERE card_id = cards.id AND done)
                AS checklist_done,
            (SELECT group_concat(label_id) FROM card_labels WHERE card_id = cards.id)
                AS label_ids
        FROM cards JOIN columns ON columns.id = cards.column_id
        WHERE columns.board_id = ? AND cards.archived = 0
        ORDER BY cards.position
        """,
        (ctx.board_id,),
    ).fetchall()

    cards_by_column: dict[int, list[int]] = {row["id"]: [] for row in columns}
    for row in cards:
        cards_by_column[row["column_id"]].append(row["id"])

    return {
        "board": {
            "id": board["id"],
            "title": board["title"],
            "description": board["description"],
            "role": ctx.role,
        },
        "members": list_members(ctx),
        "labels": list_labels(ctx),
        "columns": [
            {
                "id": row["id"],
                "title": row["title"],
                "wipLimit": row["wip_limit"],
                "isDone": bool(row["is_done"]),
                "cardIds": cards_by_column[row["id"]],
            }
            for row in columns
        ],
        "cards": {
            str(row["id"]): {
                "id": row["id"],
                "title": row["title"],
                "details": row["details"],
                "priority": row["priority"],
                "dueDate": row["due_date"],
                "assigneeId": row["assignee_id"],
                "labelIds": sorted(int(i) for i in (row["label_ids"] or "").split(",") if i),
                "commentCount": row["comment_count"],
                "checklistTotal": row["checklist_total"],
                "checklistDone": row["checklist_done"],
            }
            for row in cards
        },
    }


def update_board(ctx: BoardContext, changes: dict) -> None:
    for field in ("title", "description"):
        if field in changes:
            ctx.conn.execute(
                f"UPDATE boards SET {field} = ? WHERE id = ?", (changes[field], ctx.board_id)
            )
    ctx.log("updated the board details")


def delete_board(ctx: BoardContext) -> None:
    ctx.conn.execute("DELETE FROM boards WHERE id = ?", (ctx.board_id,))


def list_members(ctx: BoardContext) -> list[dict]:
    rows = ctx.conn.execute(
        """
        SELECT users.id, username, display_name, role
        FROM board_members JOIN users ON users.id = user_id
        WHERE board_id = ?
        ORDER BY role = 'owner' DESC, username
        """,
        (ctx.board_id,),
    ).fetchall()
    return [
        {
            "id": row["id"],
            "username": row["username"],
            "displayName": row["display_name"],
            "role": row["role"],
        }
        for row in rows
    ]


def add_member(ctx: BoardContext, username: str, role: str) -> None:
    user = find_user(ctx.conn, username)
    if user is None:
        raise InvalidChange(f"There is no user called “{username}”")
    if get_role(ctx.conn, ctx.board_id, user["id"]):
        raise InvalidChange(f"{user['display_name']} is already on this board")
    ctx.conn.execute(
        "INSERT INTO board_members (board_id, user_id, role) VALUES (?, ?, ?)",
        (ctx.board_id, user["id"], role),
    )
    ctx.log(f"added {user['display_name']} as {role}")


def _require_removable_member(ctx: BoardContext, user_id: int) -> None:
    role = get_role(ctx.conn, ctx.board_id, user_id)
    if role is None:
        raise InvalidChange("That person is not on this board")
    if role == "owner":
        raise InvalidChange("The board owner cannot be changed or removed")


def set_member_role(ctx: BoardContext, user_id: int, role: str) -> None:
    _require_removable_member(ctx, user_id)
    ctx.conn.execute(
        "UPDATE board_members SET role = ? WHERE board_id = ? AND user_id = ?",
        (role, ctx.board_id, user_id),
    )


def remove_member(ctx: BoardContext, user_id: int) -> None:
    """Take someone off the board and unassign their cards on it."""
    _require_removable_member(ctx, user_id)
    ctx.conn.execute(
        """
        UPDATE cards SET assignee_id = NULL
        WHERE assignee_id = ? AND column_id IN (SELECT id FROM columns WHERE board_id = ?)
        """,
        (user_id, ctx.board_id),
    )
    ctx.conn.execute(
        "DELETE FROM board_members WHERE board_id = ? AND user_id = ?", (ctx.board_id, user_id)
    )


def list_labels(ctx: BoardContext) -> list[dict]:
    rows = ctx.conn.execute(
        "SELECT id, name, color FROM labels WHERE board_id = ? ORDER BY name", (ctx.board_id,)
    ).fetchall()
    return [dict(row) for row in rows]


def create_label(ctx: BoardContext, name: str, color: str) -> int:
    try:
        return ctx.conn.execute(
            "INSERT INTO labels (board_id, name, color) VALUES (?, ?, ?)",
            (ctx.board_id, name, color),
        ).lastrowid
    except sqlite3.IntegrityError as exc:
        raise InvalidChange(f"There is already a label called “{name}”") from exc


def delete_label(ctx: BoardContext, label_id: int) -> None:
    ctx.conn.execute(
        "DELETE FROM labels WHERE id = ? AND board_id = ?", (label_id, ctx.board_id)
    )


def list_activity(ctx: BoardContext, card_id: int | None = None) -> list[dict]:
    """Return recent changes, newest first, for the board or one of its cards."""
    rows = ctx.conn.execute(
        """
        SELECT activity.id, card_id, message, via_ai, activity.created_at, display_name
        FROM activity LEFT JOIN users ON users.id = user_id
        WHERE board_id = :board_id AND (:card_id IS NULL OR card_id = :card_id)
        ORDER BY activity.id DESC LIMIT :limit
        """,
        {"board_id": ctx.board_id, "card_id": card_id, "limit": ACTIVITY_LIMIT},
    ).fetchall()
    return [
        {
            "id": row["id"],
            "cardId": row["card_id"],
            "message": row["message"],
            "viaAi": bool(row["via_ai"]),
            "user": row["display_name"] or "Deleted user",
            "createdAt": iso_utc(row["created_at"]),
        }
        for row in rows
    ]
