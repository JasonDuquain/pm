# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A Project Management MVP web app with a Kanban board and AI chat assistant. Users sign in, view/manage a Kanban board with drag-and-drop, and interact with an AI that can create/edit/move/delete cards.

**Stack:** Next.js 16 frontend (React 19, TypeScript, Tailwind v4, @dnd-kit) + Python FastAPI backend + SQLite database, all packaged in Docker. AI via OpenRouter using `openai/gpt-oss-120b`.

**MVP constraints:** Hardcoded login (`user`/`password`), one board per user, local Docker deployment only.

## Commands

### Running the app (Docker)
```bash
scripts/start-mac.sh        # or start-linux.sh / start-windows.ps1
scripts/stop-mac.sh         # or stop-linux.sh / stop-windows.ps1
```
Serves frontend and API at http://localhost:8000. Requires `.env` in the repo root with `OPENROUTER_API_KEY`. Start scripts rebuild the image and run in the foreground; for a detached container see the Part 8 testing notes in `docs/PLAN.md`.

The database lives inside the container (no volume), so every start resets the board to seed data.

### Frontend (from `frontend/` directory)
```bash
npm run build         # Static export to frontend/out
npm run lint          # ESLint
npm run test:unit     # Vitest unit tests
npx vitest run src/lib/kanban.test.ts        # Single unit test file
npm run test:e2e      # Playwright, against the app on port 8000
npx playwright test -g "adds a card"         # Single E2E test
```
- Start the container before running E2E tests. They exercise the built static export, so rebuild the image to pick up frontend changes.
- `npm run dev` serves the UI only: there is no API proxy, and the backend has no CORS setup, so board calls fail. To work on the full app, use Docker, or run `npm run build` and serve it from a local backend.

### Backend (from `backend/` directory)
```bash
python -m pytest                           # All tests
python -m pytest tests/test_main.py        # Single test file
python -m pytest -k "test_name"            # Single test by name
PM_BASE_URL=http://localhost:8000 python -m pytest tests/test_integration.py  # Against a running server
python -m uvicorn app.main:app --reload    # Local server; serves frontend/out if it exists
```
- Use `python -m pytest`, not bare `pytest`: imports are `app.*`, so `backend/` must be on `sys.path`. (The repo-root `PYTHONPATH` in `docs/PLAN.md` predates this and fails.)
- `tests/test_chat_api.py` relies on a database initialized by earlier tests and fails on a fresh checkout when run alone.
- `test_root_html` expects the fallback page, so it fails if `frontend/out` exists.

## Architecture

**Request flow:** FastAPI serves both `/api/*` and the static Next.js export. `routes/static.py` has a catch-all GET route, so `static_router` must stay registered last in `main.py`. The static directory is resolved once at import time.

**Auth is frontend-only:** `page.tsx` checks the hardcoded credentials and sends the username as an `X-User` header. The backend trusts it (defaulting to `user`) and creates the user on first request. `GET /api/board` and `/api/chat` also create and seed the board. All queries are scoped to that user's board.

**Frontend (`frontend/src/`):**
- `app/page.tsx` owns all state (auth, board, chat) and makes every API call. `KanbanBoard.tsx` is controlled: it applies optimistic changes via `onBoardChange`, then calls `on*` handlers that persist and refetch the board.
- `lib/api.ts` is the API client; `lib/kanban.ts` holds types and the pure `moveCard` logic.
- **ID prefixing:** `toBoardData` adds `col-`/`card-` prefixes for drag-and-drop stability; `fromColumnId`/`fromCardId` strip them before API calls.

**Backend (`backend/app/`):**
- `database.py` uses raw `sqlite3`, no ORM. `init_db` only runs `CREATE TABLE IF NOT EXISTS`; the versioned migrations described in `docs/DB_MODEL.md` are not implemented.
- **Ordering:** `position` is a contiguous 0-based integer. After any insert, move, or delete, rebuild the ID list and call `resequence_positions`.
- `config.py` holds env vars (`PM_DB_PATH`, `PM_STATIC_DIR`, `OPENROUTER_*`) and seed data.

**AI chat (`routes/chat.py` -> `ai.py`):** The full board JSON, history, and a hand-written schema prompt go to OpenRouter. The reply is parsed as JSON into `StructuredChatOutput`, its actions are applied, and the updated board is returned. Things to know:
- The schema is enforced by prompt text plus Pydantic, not OpenRouter's structured output mode. Changing an action means updating `models.py`, the prompt in `build_structured_messages`, and `apply_actions` together.
- `apply_actions` duplicates the card SQL in `routes/board.py`; keep the two in sync. It silently skips actions whose IDs are not on the user's board.
- Tests mock the model by patching `app.ai.httpx.post`.

`backend/AGENTS.md` is current; `frontend/AGENTS.md` still describes the original in-memory demo.

## Color Scheme
- Accent Yellow: `#ecad0a`
- Blue Primary: `#209dd7`
- Purple Secondary: `#753991` (submit buttons)
- Dark Navy: `#032147` (headings)
- Gray Text: `#888888`

Use the CSS variables in `frontend/src/app/globals.css` rather than raw hex values.

## Development Guidelines

- Keep it simple. No over-engineering or unnecessary defensive programming.
- Identify root cause before fixing issues. Prove with evidence, then fix.
- Work incrementally with small steps. Validate each increment.
- Use latest library APIs.
- Use `uv` as Python package manager in Docker.
- Keep the README minimal. No emojis anywhere.
- Planning docs are in `docs/` - review `docs/PLAN.md` for context.


## DETAILED PLAN

@docs/PLAN.md
