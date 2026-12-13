# The Project Management MVP web app

## Business Requirements

This project is building a Project Management App. Key features:
- Users register and sign in. Admins can manage other users' accounts
- Each user can have several Kanban boards, and share them with others as editors or viewers
- Columns can be added, renamed, reordered and deleted
- Cards can be moved with drag and drop, and edited. They have a priority, due date, assignee, labels, checklist and comments
- There is an AI chat feature in a sidebar; the AI is able to create / edit / move / archive / delete cards, and add or rename columns

## Limitations

The app runs locally, in a docker container. It is not hardened for the internet: there is no HTTPS or limit on sign-in attempts, and the demo account has a public password.

## Technical Decisions

- NextJS frontend
- Python FastAPI backend, including serving the static NextJS site at /
- Everything packaged into a Docker container
- Use "uv" as the package manager for python in the Docker container
- Use OpenRouter for the AI calls. An OPENROUTER_API_KEY is in .env in the project root
- Use `openai/gpt-oss-120b` as the model
- Use SQLLite local database for the database, creating a new db if it doesn't exist
- Start and Stop server scripts for Mac, PC, Linux in scripts/

## Color Scheme

- Accent Yellow: `#ecad0a` - accent lines, highlights
- Blue Primary: `#209dd7` - links, key sections
- Purple Secondary: `#753991` - submit buttons, important actions
- Dark Navy: `#032147` - main headings
- Gray Text: `#888888` - supporting text, labels

## Coding standards

1. Use latest versions of libraries and idiomatic approaches as of today
2. Keep it simple - NEVER over-engineer, ALWAYS simplify, NO unnecessary defensive programming. No extra features - focus on simplicity.
3. Be concise. Keep README minimal. IMPORTANT: no emojis ever
4. When hitting issues, always identify root cause before trying a fix. Do not guess. Prove with evidence, then fix the root cause.

## Working documentation

All documents for planning and executing this project will be in the docs/ directory.
Please review the docs/PLAN.md document before proceeding.