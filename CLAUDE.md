# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A project management web app. Users register, create Kanban boards, share them with each other, and can ask an AI assistant to change a board.

**Stack:** Next.js 16 frontend (React 19, TypeScript, Tailwind v4, @dnd-kit) + Python FastAPI backend + SQLite database, all packaged in Docker. AI via OpenRouter using `openai/gpt-oss-120b`.

**Scope:** local Docker deployment only. The first user to register becomes the admin. The demo account (`user`/`password`) is not an admin.

## Commands

### Running the app (Docker)
```bash
scripts/start-windows.ps1   # or start-mac.sh / start-linux.sh
scripts/stop-windows.ps1    # or stop-mac.sh / stop-linux.sh
```
Serves the frontend and API at http://localhost:8000. Requires `.env` in the repo root with `OPENROUTER_API_KEY`. The start scripts rebuild the image and run in the foreground. Data is kept in the Docker volume `pm-data`.

### Frontend (from `frontend/` directory)
```bash
npm run dev           # Dev server; passes /api to a backend on port 8000 (or PM_API_URL)
npm run build         # Static export to frontend/out
npm run lint          # ESLint
npx tsc --noEmit      # Type check
npm run test:unit     # Vitest unit tests
npx vitest run src/lib/kanban.test.ts   # Single unit test file
npm run test:e2e      # Playwright
npx playwright test -g "keyboard"       # Single E2E test
```
E2E tests build the app and run it in a disposable container on port 8001, so they need Docker but do not touch your data. Set `PLAYWRIGHT_CHANNEL=chrome` to use the installed Chrome.

### Backend (from the repo root or `backend/`)
```bash
pip install -r backend/requirements.txt
pytest                           # All tests
pytest -k "test_name"            # Single test by name
pytest --cov=backend/app         # With coverage (from the repo root)
PM_BASE_URL=http://localhost:8000 pytest -k live   # Against a running app; add PM_TEST_AI=1 to call the real AI
```

## Architecture

FastAPI serves both `/api/*` and the static frontend. Signing in sets an HttpOnly session cookie, and every `/api` route other than signing in or up needs it.

**Frontend (`frontend/src/`):** `app/page.tsx` picks the page, `components/BoardPage.tsx` owns a board's state, and `lib/` has the API client, routes and pure board logic. See `frontend/AGENTS.md`.

**Backend (`backend/app/`):** see `backend/AGENTS.md` for the conventions.
- `main.py` - Assembles the app
- `routes/` - API routes: `accounts`, `admin`, `boards`, `cards` (and columns), `chat`
- `deps.py` - Current user, and board access checks
- `boards.py` - Boards, members, labels and activity
- `cards.py` - Columns and cards, shared by the API and the AI
- `users.py`, `security.py` - Accounts, sessions and password hashing
- `ai.py` - OpenRouter call, prompt, and applying AI actions
- `db.py`, `migrations.py` - Connections, transactions and schema; see `docs/DB_MODEL.md`
- `models.py` - Request and AI action models
- `static_files.py` - Serves the built frontend. Its catch-all route must stay last
- `config.py` - Environment settings and paths

**IDs** are plain numbers in the API and frontend. Only dnd-kit's element IDs have prefixes (`card-9`, `column-4`).

## Color Scheme
- Accent Yellow: `#ecad0a`
- Blue Primary: `#209dd7`
- Purple Secondary: `#753991` (submit buttons)
- Dark Navy: `#032147` (headings)
- Gray Text: `#888888`

## Development Guidelines

- Keep it simple. No over-engineering or unnecessary defensive programming.
- Identify root cause before fixing issues. Prove with evidence, then fix.
- Work incrementally with small steps. Validate each increment.
- Use latest library APIs.
- Use `uv` as Python package manager in Docker.
- Add tests with each change, covering failures and permissions as well as the normal case.
- `docs/code_review.md` lists known issues. `docs/PLAN.md` is the original MVP plan, kept for history.
