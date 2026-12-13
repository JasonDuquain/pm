# Backend overview

FastAPI, SQLite (plain `sqlite3`, no ORM) and Pytest. The modules are listed in the root CLAUDE.md, and the running app documents its API at `/docs`.

## Conventions
- **Transactions:** `get_db` runs each request in one transaction, saved on success and undone if anything raises. Do not commit in routes. The exception is chat, which must not hold the database lock during the AI call.
- **Permissions:** routes reach a board only through `open_board(conn, user, board_id, role)`. People who are not on the board get a 404, and those whose role is too low get a 403. It returns a `BoardContext`, which the functions in `boards.py` and `cards.py` take.
- **Errors:** raise `InvalidChange("message for the user")` for a request that cannot be done. The API turns it into a 400, and the AI reports it as a skipped action.
- **JSON:** camelCase, handled by `ApiModel`. In update models, `x: str = None` means the field may be left out but not null.
- **Schema changes:** append a script to `MIGRATIONS` in `migrations.py`. Never edit a released one. Statements are split on `;`, so do not use one inside a comment or string.

## Tests
- `conftest.py` gives every test its own database, and the fixtures `alice` (an admin), `bob`, `board` and `share`.
- `test_integration.py` needs a running app; see the root CLAUDE.md.
