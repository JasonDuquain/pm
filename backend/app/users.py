import sqlite3

from .security import hash_password, hash_token, new_session_token

SESSION_DAYS = 7


def user_payload(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "username": row["username"],
        "displayName": row["display_name"],
        "isAdmin": bool(row["is_admin"]),
        "isActive": bool(row["is_active"]),
    }


def get_user(conn: sqlite3.Connection, user_id: int) -> sqlite3.Row | None:
    return conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()


def find_user(conn: sqlite3.Connection, username: str) -> sqlite3.Row | None:
    return conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()


def list_users(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        """
        SELECT users.*, (
            SELECT COUNT(*) FROM board_members
            WHERE user_id = users.id AND role = 'owner'
        ) AS board_count
        FROM users ORDER BY username
        """
    ).fetchall()
    return [{**user_payload(row), "boardCount": row["board_count"]} for row in rows]


def count_admins(conn: sqlite3.Connection) -> int:
    return conn.execute("SELECT COUNT(*) FROM users WHERE is_admin = 1").fetchone()[0]


def create_user(
    conn: sqlite3.Connection, username: str, display_name: str, password: str
) -> int:
    """Create an account. The first one registered becomes the admin."""
    cursor = conn.execute(
        "INSERT INTO users (username, display_name, password_hash, is_admin) VALUES (?, ?, ?, ?)",
        (username, display_name, hash_password(password), count_admins(conn) == 0),
    )
    return cursor.lastrowid


def set_password(conn: sqlite3.Connection, user_id: int, password: str) -> None:
    """Change the password and sign the user out everywhere."""
    conn.execute(
        "UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(password), user_id)
    )
    delete_sessions(conn, user_id)


def delete_user(conn: sqlite3.Connection, user_id: int) -> None:
    """Delete the account and every board it owns."""
    conn.execute(
        """
        DELETE FROM boards WHERE id IN (
            SELECT board_id FROM board_members WHERE user_id = ? AND role = 'owner'
        )
        """,
        (user_id,),
    )
    conn.execute("DELETE FROM users WHERE id = ?", (user_id,))


def create_session(conn: sqlite3.Connection, user_id: int) -> str:
    conn.execute("DELETE FROM sessions WHERE expires_at <= CURRENT_TIMESTAMP")
    token = new_session_token()
    conn.execute(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', ?))",
        (hash_token(token), user_id, f"+{SESSION_DAYS} days"),
    )
    return token


def get_session_user(conn: sqlite3.Connection, token: str) -> sqlite3.Row | None:
    return conn.execute(
        """
        SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
        WHERE token_hash = ? AND expires_at > CURRENT_TIMESTAMP AND is_active = 1
        """,
        (hash_token(token),),
    ).fetchone()


def delete_session(conn: sqlite3.Connection, token: str) -> None:
    conn.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(token),))


def delete_sessions(conn: sqlite3.Connection, user_id: int) -> None:
    conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
