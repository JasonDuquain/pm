# Frontend overview

Next.js 16 (static export), React 19, TypeScript, Tailwind v4 and @dnd-kit. All data comes from the backend.

## Structure (`src/`)
- `app/page.tsx`: checks the session, then shows the sign-in screen or the page for the current route
- `lib/route.ts`: routes live in the URL hash (`#/boards/5/cards/9`), because the site is a static export
- `lib/api.ts`: one function per API call. Failures throw `ApiError` with a message fit to show
- `lib/kanban.ts`: types, `moveCard`, filters and dates, all pure functions
- `components/BoardPage.tsx`: owns the board's state. `KanbanBoard`, the dialogs and the chat are given data and callbacks
- `components/ui.tsx`: shared dialog, form, button and badge styles

## Conventions
- Make changes to a board through `save()` in `BoardPage`. It shows errors, then refreshes the board, and ignores refreshes that a newer change has overtaken.
- The board also refreshes every 15 seconds, to pick up other people's changes.
- Due dates are `YYYY-MM-DD` strings in the user's local time. Do not pass them to `new Date()`.
- Hide or disable editing controls when the user's role is `viewer`. The backend enforces this too.

## Tests
- Unit tests sit beside the code and use `mockServer` from `src/test/fixtures.ts`.
- Drag-and-drop does not work in jsdom, so it is covered by the E2E tests in `tests/`.
