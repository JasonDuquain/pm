import sqlite3
from collections.abc import Generator
from typing import Annotated

from fastapi import Depends, Request

from .config import get_db_path
from .migrations import migrate


def connect_db() -> sqlite3.Connection:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    # FastAPI may run a request's dependencies and route on different threads.
    # isolation_level=None means transactions start only where we say BEGIN.
    conn = sqlite3.connect(db_path, check_same_thread=False, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    conn = connect_db()
    try:
        migrate(conn)
    finally:
        conn.close()


def get_db(request: Request) -> Generator[sqlite3.Connection, None, None]:
    """Run each request in one transaction: saved if it succeeds, undone if it raises."""
    conn = connect_db()
    try:
        conn.execute("BEGIN" if request.method == "GET" else "BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        conn.close()


# scope="function" commits before the response is sent, so the client's next
# request always sees the change.
Connection = Annotated[sqlite3.Connection, Depends(get_db, scope="function")]
