# Code review

Date: 2026-12-13. Scope: the whole repo at commit `cd26b1e` (backend, frontend, tests, Docker, scripts, docs). The findings describe the code at that commit.

**Status:** Everything is fixed except the unticked boxes: sending the AI schema (H1), dependency updates (M11), pinned Python and Node versions (M12), the gray text colour (M13) and the duplicate scripts (L7). The app was largely rewritten to add accounts and several boards, so some fixes differ from the action described, and file and line references are to the original code.

## Summary

The app works on the happy path: 23 backend, 12 frontend unit and 3 E2E tests pass, and live AI chat can create, move, rename and delete cards. SQL is parameterised, queries are scoped to the user's board, and the API key stays on the server and out of git.

Failures are the weak spot. Two problems need fixing first: the server hands out any file it can read (C1), and it returns errors when two requests overlap (C2). The existing tests catch neither.

| Severity | Count | Meaning |
|---|---|---|
| Critical | 2 | Security hole, or core function breaks in normal use |
| High | 7 | Lost data, hidden failures, or a missing requirement |
| Medium | 13 | Wrong behaviour in less common cases, or makes change risky |
| Low | 7 | Tidying |

How each finding was established:

- **Reproduced**: triggered against the running container, or the backend with a mocked AI reply.
- **By reading**: follows from the code or config, not triggered.

The hardcoded login and single board are agreed MVP limits (`AGENTS.md`), so they are not counted as defects. See "Accepted for the MVP".

## Critical

### C1. Anyone who can reach the server can read its files (fixed)
`backend/app/main.py:929-941`. Reproduced.

`static_fallback` joins the URL path to the static folder without checking that the result stays inside it. Encoded `../` segments and absolute paths both escape:

| Request | Returned |
|---|---|
| `/..%2f..%2fbackend/data/pm.db` | The whole SQLite database |
| `/..%2f..%2fbackend/app/main.py` | Source code |
| `//etc/passwd` | System file |
| `/..%2f..%2f.env` (backend run outside Docker, dummy key) | `OPENROUTER_API_KEY` |

In Docker, `.env` is not in the image, and reading the key through `/proc/self/environ` returned an empty body.

**Action**
- [x] Resolve the requested path and return 404 unless `is_relative_to(STATIC_DIR.resolve())`.
- [x] Add tests for encoded `../` and absolute paths.

### C2. Overlapping requests fail with a 500 (fixed)
`backend/app/main.py:148-153, 229-234`. Reproduced.

FastAPI can run the `_get_db` dependency and the route on different worker threads, but a SQLite connection refuses to be used outside the thread that created it (`sqlite3.ProgrammingError`). 200 calls to `GET /api/board`:

| Requests at a time | Failed |
|---|---|
| 1 | 0 |
| 2 | 31 (16%) |
| 4 | 115 (58%) |
| 10 | 163 (82%) |
| 20 | 181 (91%) |

One user can trigger this, since renaming a column sends a request per keystroke (M1).

**Action**
- [x] Open connections with `check_same_thread=False`. This is safe here because each request has its own connection.
- [x] Add a test that sends parallel requests.

## High

### H1. An unexpected AI reply causes a 500 (mostly fixed)
`backend/app/main.py:384, 415, 470-585`. Reproduced.

Each of these returned a bare `500 Internal Server Error`:

- an unknown action type, such as `rename_column`
- a missing `reply`
- a non-numeric ID, such as `"Backlog"` or `"card-1"`
- a non-JSON body from OpenRouter

The schema in `docs/ai-structured-output.json` is never sent to OpenRouter, so only the prompt keeps replies in shape.

**Action**
- [x] Use integer IDs in the action models, so bad IDs fail validation.
- [x] Turn `ValidationError` and JSON errors into a 502 with a clear message.
- [ ] Send the schema through `response_format`, after confirming that the model's provider supports it.
- [x] Add a test for each case above.

### H2. Failures are hidden from the user (fixed)
`frontend/src/app/page.tsx:38-49, 102-105, 124-127, 138-141, 168-171, 278`. Reproduced.

- When a save fails, the handler sets an error and then calls `refreshBoard()`, which clears it at once. The user never sees it.
- When the first board load fails, the page shows "Loading your board" forever, with no error or retry.

**Action**
- [x] Do not clear the error when refreshing after a failure.
- [x] Show an error with a retry button when the board cannot load.
- [x] Add a test for each.

### H3. Stopping the app deletes the board (fixed)
`scripts/start-*`, `scripts/stop-*`. By reading.

The database lives inside the container and no volume is mounted. The stop scripts run `docker rm -f`, and so do the start scripts before launching, so either one discards all data.

**Action**
- [x] Mount a named volume at `/app/backend/data` in all three start scripts.
- [x] Document how to reset the data.

### H4. Every card change replaces the page with a loading screen (fixed)
`frontend/src/app/page.tsx:39, 278`. Reproduced.

Adding, moving or deleting a card calls `refreshBoard()`, which sets `isLoading` and unmounts the whole board and chat. The screen flashes and any half-typed chat message is lost.

**Action**
- [x] Show the loading screen only when there is no board yet, and refresh in the background otherwise.

### H5. Cards cannot be edited in the UI (fixed)
`frontend/src/components/KanbanCard.tsx`. Reproduced: there is no edit control.

`AGENTS.md` requires cards to be editable. The API and `updateCard` support it, but today only the AI can change a card's text.

**Action**
- [x] Add inline editing of title and details, with unit and E2E tests.

### H6. The app is exposed to the local network (fixed)
`scripts/start-*` (`-p 8000:8000`). The all-interfaces binding was observed in `docker ps`; access from another device was not tested.

The port is published on every network interface, and the API has no authentication: it trusts whatever the `X-User` header says. Firewall permitting, other devices on the network could read and change boards, spend OpenRouter credit, and exploit C1.

**Action**
- [x] Publish as `127.0.0.1:8000:8000`, matching the "runs locally" requirement.

### H7. Reordering a card within its column is saved wrongly (fixed)
`move_card` in `backend/app/board.py` (originally `main.py:554-573` and `844-863`). Reproduced through the API.

The list of cards in the target column still contained the card being moved, so it ended up in the list twice and the later position won:

| Column 1, 2, 3 | Expected | Saved |
|---|---|---|
| Move 3 to the top | 3, 1, 2 | 1, 2, 3 (no change) |
| Move 1 to the end | 2, 3, 1 | 2, 1, 3 |

Moves between columns were not affected.

**Action**
- [x] Remove the card from the target list before inserting it.
- [x] Add tests for moving up, down and to the end of the same column.

## Medium

### M1. Column rename saves on every keystroke (fixed)
`frontend/src/components/KanbanColumn.tsx:48-53`, `page.tsx:94`. Reproduced: 7 keys sent 7 PATCH requests.

Overlapping requests can hit C2 or arrive out of order and save an old title. Clearing the field saves an empty title.

- [x] Save on blur or Enter, and restore the old title if it is empty.

### M2. A chat reply can bring back old board state (fixed)
`backend/app/main.py:621-633`, `page.tsx:201`. Reproduced in the UI with a mocked reply.

When the AI takes no action, the backend returns the board as it was before the AI call, and the frontend always applies it. A card deleted while waiting reappeared on screen. The database stays correct.

- [x] Re-read the board after the AI call, or return it only when actions were applied.

### M3. The AI can claim success when nothing happened (fixed)
`backend/app/main.py:472, 509, 533, 540, 586`. Reproduced: deleting card 9999 returned "Done!".

- [x] Report skipped actions in the response and show them in the chat.

### M4. Input is not validated (fixed)
`backend/app/main.py:23-54`. Reproduced for empty titles; the rest by reading.

Empty card and column titles are accepted. Titles, details, chat messages and history have no length limit, and the full history is sent to the paid AI service each time.

- [x] Add `Field(min_length=1, max_length=...)` to titles and limits to the other fields.
- [x] Send only the most recent chat messages.

### M5. `main.py` mixes everything and repeats its core logic (fixed)
`backend/app/main.py` (947 lines). By reading.

Models, schema, queries, AI client, prompt, routes and static files share one file. Card create, move, update and delete are each written twice: once for the API and once for AI actions (`463-596` and `748-898`).

- [x] Split into `config.py`, `models.py`, `db.py`, `board.py`, `ai.py`, `routes.py` and `static_files.py`, with `main.py` only assembling the app.
- [x] Have the API and AI actions share one function per card operation.

### M6. First load can race for a new user (fixed)
`backend/app/main.py:237-285`. Reproduced: 3 `UNIQUE constraint failed: boards.user_id` errors across 8 rounds of parallel first loads.

Users, boards and sample cards are created inside `GET /api/board`. Deleting every column also makes the sample data return on the next load (reproduced through the API; the UI cannot delete columns).

- [x] Create the user, board and sample data in one transaction, only when the board is first created.

### M7. Saving happens inside a React state updater (fixed)
`frontend/src/components/KanbanBoard.tsx:107-114`. By reading.

`onMoveCard` makes an API call from within `setBoard((prev) => ...)`. Updaters must be pure, and React may run them twice in development, which would send the move twice.

- [x] Work out the new columns first, then set state and call `onMoveCard` separately.

### M8. Unknown API paths return the web page (fixed)
`backend/app/main.py:929`. Reproduced: `GET /api/nope` returns 200 with HTML.

- [x] Return a JSON 404 for unmatched `/api/` paths.

### M9. Schema does not match the design (fixed)
`backend/app/main.py:148-211`, `docs/DB_MODEL.md`, `docs/kanban-schema.json`. By reading.

SQLite ignores foreign keys unless told otherwise, and the code never runs `PRAGMA foreign_keys = ON`. The documented indexes and `user_version` tracking do not exist. This matters more once H3 makes databases long-lived.

- [x] Turn on foreign keys for each connection.
- [x] Add the indexes and version number, or remove them from the docs.

### M10. Tests are fragile and miss the failure paths (fixed)
`backend/tests/`, `frontend/playwright.config.ts`, `frontend/tests/kanban.spec.ts`. Reproduced where noted.

- Tests set `PM_DB_PATH` in `os.environ` and never restore it. `test_chat_api.py` fails when run alone on an empty database (reproduced).
- `pytest` from `backend/`, as `CLAUDE.md` documents, fails with `No module named 'backend'` (reproduced).
- Playwright always starts `start-mac.sh`, so it cannot start the app on Windows.
- E2E tests share one board and never clean up. The move test does not reload to check that the move was saved.
- There are no tests for 404s, other users' data, AI errors, logout, wrong password or failed saves.
- `npx tsc --noEmit` fails on the test files because the Vitest global types are not configured (reproduced).

Actions:

- [x] Add a `conftest.py` with a client fixture that uses `monkeypatch` and a temporary database.
- [x] Add a pytest config so one documented command works.
- [x] Pick the Playwright start script by platform, or expect a running server.
- [x] Reset data for E2E runs, and reload after the move before asserting.
- [x] Add `vitest/globals` to the TypeScript types.

### M11. Dependencies have known vulnerabilities
`frontend/package.json`. Reproduced with `npm audit`: 26 in total (5 critical, 14 high, 6 moderate, 1 low), of which 6 are in production dependencies, including `next` 16.1.6.

Production serves a static export and no Next.js server, so server-side Next.js issues do not apply to the container. They can still affect the development and build tools.

- [ ] Update `next` and `eslint-config-next` together (audit suggests 16.5.1), run `npm audit fix`, then retest.

### M12. Docker image is not reproducible or minimal (mostly fixed)
`Dockerfile`, `backend/requirements.txt`, `.dockerignore`. Running as root and the test tools were confirmed in the container; the rest by reading.

- Python dependencies have no versions, so a rebuild can break without a code change.
- `node:20` reached end of life in April 2026.
- The app runs as root, which widens what C1 can read.
- pytest and the tests ship in the image.
- `backend/data` is not excluded, so a local database would be copied in.

Actions:

- [ ] Pin Python dependencies with a `uv` lock file, and separate the test dependencies.
- [ ] Move to a supported Node LTS image.
- [x] Run as a non-root user that owns the data folder.
- [x] Exclude `backend/data`, `backend/tests`, `frontend/out` and `.env*` in `.dockerignore`.

### M13. Accessibility gaps (mostly fixed)
By reading, except the label colour, which was measured.

- The "Assistant" label in chat is 70% white on a white bubble, so it cannot be read (`ChatSidebar.tsx:64`).
- Cards can only be dragged with a pointer; there is no keyboard sensor (`KanbanBoard.tsx:46`).
- Login labels are not linked to their inputs (`page.tsx:235, 246`).
- `#888888` on white is about 3.5:1 contrast, below the 4.5:1 guideline for small text.

Actions:

- [x] Fix the label colour.
- [x] Link the login labels.
- [x] Add dnd-kit's `KeyboardSensor`.
- [ ] Decide whether to darken the gray, as it is part of the agreed colour scheme.

## Low

- [x] **L1. Failed chats pollute history.** "Something went wrong" is stored as an assistant message and sent to the AI next time, and the error is also shown twice (`page.tsx:205-209`).
- [x] **L2. Chat does not scroll** to the newest message (`ChatSidebar.tsx:49`).
- [x] **L3. The prompt repeats the board.** Columns and cards are sent as a summary and again as indented JSON, which costs extra tokens (`main.py:425-455`).
- [x] **L4. Unused or redundant code.** `/api/hello`, the pointless `useMemo` calls (`page.tsx:174`, `KanbanBoard.tsx:52`), and `initialData` and `createId`, which are only needed by tests and the no-API fallback.
- [x] **L5. Warnings.** Six unused `err` variables in `page.tsx`, and the deprecated `@app.on_event` (`main.py:599`), which should become a lifespan handler.
- [x] **L6. Stale docs.** `frontend/AGENTS.md` says the app is in-memory only, `backend/AGENTS.md` omits the board and chat routes, and the README does not mention `.env`.
- [ ] **L7. Repo hygiene.** `frontend/test-results/.last-run.json` is committed and should be ignored. The Mac and Linux scripts are identical and could be shared.

## Accepted for the MVP

Not defects now, but they must change before the app is used beyond one local machine:

- Credentials are hardcoded in the browser code and the API has no authentication (see H6).
- Reloading the page signs the user out.
- Card text goes into the AI prompt, so a card could contain instructions to the AI. The damage is limited to the user's own board.

## Found later

- [ ] **The board can scroll sideways by itself during a drag.** A card dropped on the top half of a card in another column then sometimes lands at the end of the column instead. In failing runs the board had scrolled 85 px during the drag, with the pointer nowhere near its edge. dnd-kit's auto-scroll is the likely cause, but that is not confirmed. It makes the E2E test "drags cards within and between columns" fail in roughly 1 run in 5.

## Suggested order

1. **Safety:** C1, C2, H6. Done.
2. **Test foundation:** M10, so later changes are protected.
3. **Data and failures:** H4 and H7 are done; H1, H2, H3, M1, M2, M3.
4. **Backend cleanup:** M5 is done; M4, M6, M8 and M9 can now be done in the new modules.
5. **Missing feature:** H5, with M7 and M13.
6. **Upkeep:** M11, M12, then the Low items.

Rerun all tests against the container after each step.

## Not covered

- Load testing beyond the parallel requests in C2.
- Browsers other than Chrome, and mobile layouts.
- The Mac and Linux scripts, which were read but not run.
- Python dependency vulnerabilities, which were not scanned.
