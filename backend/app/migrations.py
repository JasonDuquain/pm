"""Database schema, as a list of forward-only steps tracked by PRAGMA user_version."""

import sqlite3

from .boards import create_board
from .security import hash_password

DEMO_USERNAME = "user"
DEMO_PASSWORD = "password"

# Version 1 is the original single-board schema. Databases from before version
# tracking already have these tables, so it must leave existing ones alone.
INITIAL_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT 'My Board',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    UNIQUE (user_id)
);
CREATE TABLE IF NOT EXISTS columns (
    id INTEGER PRIMARY KEY,
    board_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    position INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (board_id) REFERENCES boards(id)
);
CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY,
    column_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (column_id) REFERENCES columns(id)
);
"""

# Version 2 adds accounts, several boards per user, sharing and richer cards.
# Existing tables are rebuilt because SQLite cannot alter their constraints.
MULTI_BOARD_SCHEMA = """
CREATE TABLE new_users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT,
    is_admin INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Names that differ only by case would now clash, so later ones get a suffix.
INSERT INTO new_users (id, username, display_name, password_hash, created_at)
SELECT id,
       CASE WHEN EXISTS (
           SELECT 1 FROM users other
           WHERE lower(other.username) = lower(users.username) AND other.id < users.id
       ) THEN username || '-' || id ELSE username END,
       username, password_hash, COALESCE(created_at, CURRENT_TIMESTAMP)
FROM users;

CREATE TABLE board_members (
    board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
    PRIMARY KEY (board_id, user_id)
);
INSERT INTO board_members (board_id, user_id, role) SELECT id, user_id, 'owner' FROM boards;

CREATE TABLE new_boards (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO new_boards (id, title, created_at)
SELECT id, title, COALESCE(created_at, CURRENT_TIMESTAMP) FROM boards;

CREATE TABLE new_columns (
    id INTEGER PRIMARY KEY,
    board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    position INTEGER NOT NULL,
    wip_limit INTEGER,
    is_done INTEGER NOT NULL DEFAULT 0
);
INSERT INTO new_columns (id, board_id, title, position, is_done)
SELECT id, board_id, title, position, lower(trim(title)) = 'done' FROM columns;

CREATE TABLE new_cards (
    id INTEGER PRIMARY KEY,
    column_id INTEGER NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    priority TEXT NOT NULL DEFAULT 'none'
        CHECK (priority IN ('none', 'low', 'medium', 'high', 'urgent')),
    due_date TEXT,
    assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO new_cards (id, column_id, title, details, position, archived, created_at, updated_at)
SELECT id, column_id, title, details, position, archived,
       COALESCE(created_at, CURRENT_TIMESTAMP), COALESCE(updated_at, CURRENT_TIMESTAMP)
FROM cards;

DROP TABLE cards;
DROP TABLE columns;
DROP TABLE boards;
DROP TABLE users;
ALTER TABLE new_users RENAME TO users;
ALTER TABLE new_boards RENAME TO boards;
ALTER TABLE new_columns RENAME TO columns;
ALTER TABLE new_cards RENAME TO cards;

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);
CREATE TABLE labels (
    id INTEGER PRIMARY KEY,
    board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE,
    color TEXT NOT NULL,
    UNIQUE (board_id, name)
);
CREATE TABLE card_labels (
    card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    label_id INTEGER NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
    PRIMARY KEY (card_id, label_id)
);
CREATE TABLE checklist_items (
    id INTEGER PRIMARY KEY,
    card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE comments (
    id INTEGER PRIMARY KEY,
    card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE activity (
    id INTEGER PRIMARY KEY,
    board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    card_id INTEGER REFERENCES cards(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    message TEXT NOT NULL,
    via_ai INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_board_members_user ON board_members(user_id);
CREATE INDEX idx_columns_board ON columns(board_id, position);
CREATE INDEX idx_cards_column ON cards(column_id, position);
CREATE INDEX idx_cards_assignee ON cards(assignee_id);
CREATE INDEX idx_card_labels_label ON card_labels(label_id);
CREATE INDEX idx_checklist_card ON checklist_items(card_id);
CREATE INDEX idx_comments_card ON comments(card_id);
CREATE INDEX idx_activity_board ON activity(board_id);
CREATE INDEX idx_activity_card ON activity(card_id);
CREATE INDEX idx_sessions_user ON sessions(user_id);
"""


def _create_demo_account(conn: sqlite3.Connection) -> None:
    """Give the demo user a password, creating the account and a board if needed."""
    conn.execute(
        "INSERT OR IGNORE INTO users (username, display_name) VALUES (?, 'Demo User')",
        (DEMO_USERNAME,),
    )
    conn.execute(
        "UPDATE users SET password_hash = ? WHERE username = ? AND password_hash IS NULL",
        (hash_password(DEMO_PASSWORD), DEMO_USERNAME),
    )
    user_id = conn.execute(
        "SELECT id FROM users WHERE username = ?", (DEMO_USERNAME,)
    ).fetchone()["id"]
    has_board = conn.execute(
        "SELECT 1 FROM board_members WHERE user_id = ?", (user_id,)
    ).fetchone()
    if not has_board:
        create_board(conn, user_id, "My Board", "", "sample")


def _run_script(conn: sqlite3.Connection, script: str) -> None:
    # Not executescript(), which would commit the open transaction.
    for statement in script.split(";"):
        if statement.strip():
            conn.execute(statement)


MIGRATIONS = [INITIAL_SCHEMA, MULTI_BOARD_SCHEMA]


def migrate(conn: sqlite3.Connection) -> None:
    # Rebuilding a table needs foreign keys off, which only works outside a transaction.
    conn.execute("PRAGMA foreign_keys = OFF")
    conn.execute("BEGIN IMMEDIATE")
    try:
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        for script in MIGRATIONS[version:]:
            _run_script(conn, script)
        # Only once, so that an admin can delete the demo account for good.
        if version < 2:
            _create_demo_account(conn)
        conn.execute(f"PRAGMA user_version = {len(MIGRATIONS)}")
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        conn.execute("PRAGMA foreign_keys = ON")
