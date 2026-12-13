import sqlite3

DEFAULT_USER = "user"
DEFAULT_BOARD_TITLE = "My Board"
INITIAL_COLUMNS = [
    ("Backlog", [
        ("Align roadmap themes", "Draft quarterly themes with impact statements and metrics."),
        ("Gather customer signals", "Review support tags, sales notes, and churn feedback."),
    ]),
    ("Discovery", [
        ("Prototype analytics view", "Sketch initial dashboard layout and key drill-downs."),
    ]),
    ("In Progress", [
        ("Refine status language", "Standardize column labels and tone across the board."),
        ("Design card layout", "Add hierarchy and spacing for scanning dense lists."),
    ]),
    ("Review", [
        ("QA micro-interactions", "Verify hover, focus, and loading states."),
    ]),
    ("Done", [
        ("Ship marketing page", "Final copy approved and asset pack delivered."),
        ("Close onboarding sprint", "Document release notes and share internally."),
    ]),
]


def get_or_create_user(conn: sqlite3.Connection, username: str) -> int:
    row = conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
    if row:
        return int(row["id"])
    cursor = conn.execute(
        "INSERT INTO users (username) VALUES (?)",
        (username,),
    )
    conn.commit()
    return int(cursor.lastrowid)


def get_or_create_board(conn: sqlite3.Connection, user_id: int) -> int:
    row = conn.execute("SELECT id FROM boards WHERE user_id = ?", (user_id,)).fetchone()
    if row:
        return int(row["id"])
    cursor = conn.execute(
        "INSERT INTO boards (user_id, title) VALUES (?, ?)",
        (user_id, DEFAULT_BOARD_TITLE),
    )
    conn.commit()
    return int(cursor.lastrowid)


def _seed_if_empty(conn: sqlite3.Connection, board_id: int) -> None:
    column_count = conn.execute(
        "SELECT COUNT(*) AS count FROM columns WHERE board_id = ?",
        (board_id,),
    ).fetchone()["count"]
    if column_count:
        return

    for column_index, (column_title, cards) in enumerate(INITIAL_COLUMNS):
        column_cursor = conn.execute(
            "INSERT INTO columns (board_id, title, position) VALUES (?, ?, ?)",
            (board_id, column_title, column_index),
        )
        column_id = int(column_cursor.lastrowid)
        for card_index, (title, details) in enumerate(cards):
            conn.execute(
                """
                INSERT INTO cards (column_id, title, details, position)
                VALUES (?, ?, ?, ?)
                """,
                (column_id, title, details, card_index),
            )
    conn.commit()


def fetch_board(conn: sqlite3.Connection, board_id: int) -> dict:
    _seed_if_empty(conn, board_id)
    board_row = conn.execute(
        "SELECT id, title FROM boards WHERE id = ?",
        (board_id,),
    ).fetchone()

    column_rows = conn.execute(
        "SELECT id, title, position FROM columns WHERE board_id = ? ORDER BY position",
        (board_id,),
    ).fetchall()

    card_rows = conn.execute(
        """
        SELECT id, column_id, title, details, position
        FROM cards
        WHERE archived = 0 AND column_id IN (
            SELECT id FROM columns WHERE board_id = ?
        )
        ORDER BY column_id, position
        """,
        (board_id,),
    ).fetchall()

    cards_by_id = {
        str(row["id"]): {
            "id": str(row["id"]),
            "title": row["title"],
            "details": row["details"],
        }
        for row in card_rows
    }

    cards_by_column: dict[int, list[str]] = {int(row["id"]): [] for row in column_rows}
    for row in card_rows:
        cards_by_column[int(row["column_id"])].append(str(row["id"]))

    columns_payload = [
        {
            "id": str(row["id"]),
            "title": row["title"],
            "position": row["position"],
            "cardIds": cards_by_column.get(int(row["id"]), []),
        }
        for row in column_rows
    ]

    return {
        "board": {"id": str(board_row["id"]), "title": board_row["title"]},
        "columns": columns_payload,
        "cards": cards_by_id,
    }


# The functions below leave committing to the caller, so that several changes
# can be saved together.


def _column_ids(conn: sqlite3.Connection, board_id: int) -> list[int]:
    rows = conn.execute(
        "SELECT id FROM columns WHERE board_id = ? ORDER BY position",
        (board_id,),
    ).fetchall()
    return [row["id"] for row in rows]


def _card_ids(conn: sqlite3.Connection, column_id: int) -> list[int]:
    rows = conn.execute(
        "SELECT id FROM cards WHERE column_id = ? AND archived = 0 ORDER BY position",
        (column_id,),
    ).fetchall()
    return [row["id"] for row in rows]


def _insert_at(ids: list[int], item_id: int, position: int | None) -> None:
    if position is None:
        position = len(ids)
    ids.insert(max(0, position), item_id)


def _resequence(conn: sqlite3.Connection, table: str, ids: list[int]) -> None:
    for index, item_id in enumerate(ids):
        conn.execute(
            f"UPDATE {table} SET position = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (index, item_id),
        )


def column_exists(conn: sqlite3.Connection, board_id: int, column_id: int) -> bool:
    row = conn.execute(
        "SELECT id FROM columns WHERE id = ? AND board_id = ?",
        (column_id, board_id),
    ).fetchone()
    return row is not None


def find_card_column(conn: sqlite3.Connection, board_id: int, card_id: int) -> int | None:
    """Return the ID of the column holding the card, or None if it is not on the board."""
    row = conn.execute(
        """
        SELECT cards.column_id
        FROM cards
        JOIN columns ON cards.column_id = columns.id
        WHERE cards.id = ? AND columns.board_id = ?
        """,
        (card_id, board_id),
    ).fetchone()
    return row["column_id"] if row else None


def create_column(
    conn: sqlite3.Connection, board_id: int, title: str, position: int | None
) -> int:
    ids = _column_ids(conn, board_id)
    cursor = conn.execute(
        "INSERT INTO columns (board_id, title, position) VALUES (?, ?, ?)",
        (board_id, title, len(ids)),
    )
    column_id = int(cursor.lastrowid)
    _insert_at(ids, column_id, position)
    _resequence(conn, "columns", ids)
    return column_id


def rename_column(conn: sqlite3.Connection, column_id: int, title: str) -> None:
    conn.execute(
        "UPDATE columns SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (title, column_id),
    )


def move_column(conn: sqlite3.Connection, board_id: int, column_id: int, position: int) -> None:
    ids = _column_ids(conn, board_id)
    ids.remove(column_id)
    _insert_at(ids, column_id, position)
    _resequence(conn, "columns", ids)


def delete_column(conn: sqlite3.Connection, board_id: int, column_id: int) -> None:
    conn.execute("DELETE FROM cards WHERE column_id = ?", (column_id,))
    conn.execute("DELETE FROM columns WHERE id = ?", (column_id,))
    _resequence(conn, "columns", _column_ids(conn, board_id))


def create_card(
    conn: sqlite3.Connection, column_id: int, title: str, details: str, position: int | None
) -> int:
    ids = _card_ids(conn, column_id)
    cursor = conn.execute(
        "INSERT INTO cards (column_id, title, details, position) VALUES (?, ?, ?, ?)",
        (column_id, title, details, len(ids)),
    )
    card_id = int(cursor.lastrowid)
    _insert_at(ids, card_id, position)
    _resequence(conn, "cards", ids)
    return card_id


def update_card_text(
    conn: sqlite3.Connection, card_id: int, title: str | None, details: str | None
) -> None:
    if title is not None:
        conn.execute(
            "UPDATE cards SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (title, card_id),
        )
    if details is not None:
        conn.execute(
            "UPDATE cards SET details = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (details, card_id),
        )


def move_card(
    conn: sqlite3.Connection,
    card_id: int,
    source_column_id: int,
    target_column_id: int,
    position: int | None,
) -> None:
    source_ids = _card_ids(conn, source_column_id)
    source_ids.remove(card_id)
    if target_column_id == source_column_id:
        target_ids = source_ids
    else:
        target_ids = _card_ids(conn, target_column_id)
    _insert_at(target_ids, card_id, position)

    conn.execute(
        "UPDATE cards SET column_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (target_column_id, card_id),
    )
    _resequence(conn, "cards", source_ids)
    _resequence(conn, "cards", target_ids)


def delete_card(conn: sqlite3.Connection, card_id: int, column_id: int) -> None:
    conn.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    _resequence(conn, "cards", _card_ids(conn, column_id))
