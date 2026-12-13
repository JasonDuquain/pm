import sqlite3

import pytest

from backend.app import db, migrations, security


def _make_original_database() -> None:
    """Recreate a database as the single-board version of the app left it."""
    conn = sqlite3.connect(db.get_db_path())
    conn.executescript(migrations.INITIAL_SCHEMA)
    conn.executescript(
        """
        INSERT INTO users (id, username) VALUES (1, 'user'), (2, 'Sam'), (3, 'sam');
        INSERT INTO boards (id, user_id, title) VALUES (5, 1, 'My Board'), (6, 2, 'Sam''s');
        INSERT INTO columns (id, board_id, title, position)
        VALUES (10, 5, 'Backlog', 0), (11, 5, 'Done', 1), (12, 6, 'Only', 0);
        INSERT INTO cards (id, column_id, title, details, position, archived)
        VALUES (20, 10, 'Second', 'b', 1, 0), (21, 10, 'First', 'a', 0, 0),
               (22, 11, 'Old', '', 0, 1);
        """
    )
    conn.close()


def test_original_database_is_upgraded_without_losing_data(client_for_existing) -> None:
    client = client_for_existing(_make_original_database)
    login = client.post("/api/auth/login", json={"username": "user", "password": "password"})
    assert login.status_code == 200

    assert [b["id"] for b in client.get("/api/boards").json()] == [5]
    board = client.get("/api/boards/5").json()
    assert board["board"]["role"] == "owner"
    assert [(c["title"], c["isDone"], c["cardIds"]) for c in board["columns"]] == [
        ("Backlog", False, [21, 20]),
        ("Done", True, []),
    ]
    assert board["cards"]["21"]["details"] == "a"
    assert [c["id"] for c in client.get("/api/boards/5/archive").json()] == [22]


def test_upgrade_keeps_usernames_unique(client_for_existing) -> None:
    client_for_existing(_make_original_database)
    conn = db.connect_db()
    names = [row["username"] for row in conn.execute("SELECT username FROM users ORDER BY id")]
    assert names == ["user", "Sam", "sam-3"]
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    conn.close()


def test_starting_again_changes_nothing(client) -> None:
    conn = db.connect_db()
    conn.execute("DELETE FROM users WHERE username = 'user'")
    conn.close()
    db.init_db()
    conn = db.connect_db()
    assert conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0
    assert conn.execute("PRAGMA user_version").fetchone()[0] == len(migrations.MIGRATIONS)
    conn.close()


def test_failed_upgrade_is_rolled_back(monkeypatch) -> None:
    _make_original_database()
    monkeypatch.setattr(
        migrations, "MIGRATIONS", [*migrations.MIGRATIONS, "DROP TABLE cards; nonsense"]
    )
    with pytest.raises(sqlite3.OperationalError):
        db.init_db()
    conn = db.connect_db()
    assert conn.execute("PRAGMA user_version").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM cards").fetchone()[0] == 3
    conn.close()


def test_demo_password_is_not_reset(client) -> None:
    conn = db.connect_db()
    conn.execute(
        "UPDATE users SET password_hash = ?", (security.hash_password("changed-it"),)
    )
    conn.close()
    db.init_db()
    body = {"username": "user", "password": "password"}
    assert client.post("/api/auth/login", json=body).status_code == 401
