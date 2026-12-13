# Database model

SQLite. The schema is defined in `backend/app/migrations.py`, which is the source of truth. `kanban-schema.json` and `ai-structured-output.json` in this folder describe the original MVP and are kept for history.

| Table | Holds | Notes |
|---|---|---|
| `users` | Accounts | Usernames are unique, ignoring case. Passwords are hashed with scrypt |
| `sessions` | Sign-ins | Only a hash of the cookie's token is stored. They last 7 days |
| `boards` | Boards | |
| `board_members` | Who is on each board | Role is `owner`, `editor` or `viewer`. A board has one owner |
| `columns` | Columns | `is_done` marks cards in the column as finished. `wip_limit` is optional |
| `cards` | Cards | `archived` hides a card without deleting it |
| `labels`, `card_labels` | Labels, and which cards have them | Labels belong to a board |
| `checklist_items`, `comments` | Parts of a card | |
| `activity` | Log of changes to a board | `via_ai` marks changes made by the assistant |

## Rules
- **Order:** `position` starts at 0 within a board (columns) or column (cards), and is renumbered after each change. Archived cards are left out.
- **Deleting:** removing a board, column or card also removes what is inside it. Deleting a user removes the boards they own, but keeps their comments and activity on other boards, shown as "Deleted user".
- **Migrations:** `PRAGMA user_version` counts the scripts in `MIGRATIONS` that have run. New ones run at startup, in a single transaction.
