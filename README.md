# Kanban Studio

A project management app with shared Kanban boards and an AI assistant.

## Run it

You need Docker, and a `.env` file in this folder containing `OPENROUTER_API_KEY=<your key>` for the assistant.

| | Start | Stop |
|---|---|---|
| Windows | `scripts/start-windows.ps1` | `scripts/stop-windows.ps1` |
| Mac | `scripts/start-mac.sh` | `scripts/stop-mac.sh` |
| Linux | `scripts/start-linux.sh` | `scripts/stop-linux.sh` |

Then open http://localhost:8000 and create an account. **The first person to register becomes the admin.** There is also a demo account, `user` / `password`, which is not an admin.

## Your data

Data is kept in a Docker volume called `pm-data`, so it survives restarts. To delete everything and start again, stop the app and run `docker volume rm pm-data`.

## Development

See [CLAUDE.md](CLAUDE.md) for the commands, tests and architecture.
