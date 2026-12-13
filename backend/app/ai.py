import json
from datetime import date

import httpx
from fastapi import HTTPException
from pydantic import ValidationError

from . import cards
from .boards import BoardContext, InvalidChange, list_labels, list_members
from .config import OPENROUTER_BASE_URL, OPENROUTER_MODEL, get_openrouter_api_key
from .models import (
    ArchiveCardAction,
    CardDetails,
    ChatAction,
    ChatHistoryItem,
    CreateCardAction,
    CreateColumnAction,
    DeleteCardAction,
    MoveCardAction,
    RenameColumnAction,
    StructuredChatOutput,
    UpdateCardAction,
)

HISTORY_LIMIT = 20

INSTRUCTIONS = """\
You are the assistant in a project management app, helping with one Kanban board.
Reply only with JSON in this shape, with no other text or keys:
{"reply": string, "actions": [action, ...]}

Keep replies to 1-2 sentences unless the user asks for detail. Use only the board data
below: never invent columns, cards, labels or people, and never say you lack the data.
Refer to cards and columns by title in the reply, not by ID.

Actions (IDs are the integers from the board data; leave out optional fields you are not setting):
- {"type": "create_card", "columnId": int, "title": string, <card fields>, "position"?: int}
- {"type": "update_card", "cardId": int, "title"?: string, <card fields>}
- {"type": "move_card", "cardId": int, "columnId": int, "position"?: int}
- {"type": "archive_card", "cardId": int}
- {"type": "delete_card", "cardId": int}
- {"type": "create_column", "title": string, "position"?: int}
- {"type": "rename_column", "columnId": int, "title": string}

Card fields, all optional:
- "details"?: string
- "priority"?: "none" | "low" | "medium" | "high" | "urgent"
- "dueDate"?: "YYYY-MM-DD"
- "assignee"?: the username of a member
- "labels"?: array of existing label names, replacing the card's labels

Positions start at 0; leave them out to use the end. Only act when the user asks for a
change. Prefer archiving to deleting unless the user says delete."""


def _bad_reply() -> HTTPException:
    return HTTPException(
        status_code=502, detail="The assistant gave an unusable reply. Please try again."
    )


def call_openrouter(messages: list[dict[str, str]]) -> str:
    api_key = get_openrouter_api_key()
    if not api_key:
        raise HTTPException(status_code=503, detail="OPENROUTER_API_KEY is not configured")

    try:
        response = httpx.post(
            f"{OPENROUTER_BASE_URL}/chat/completions",
            json={"model": OPENROUTER_MODEL, "messages": messages, "temperature": 0},
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=60,
        )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502, detail="The assistant is unavailable right now"
        ) from exc

    try:
        content = response.json()["choices"][0]["message"]["content"]
    except (ValueError, LookupError, TypeError) as exc:
        raise _bad_reply() from exc
    if not isinstance(content, str):
        raise _bad_reply()
    return content


def parse_reply(content: str) -> StructuredChatOutput:
    """Read the reply's JSON, ignoring any text or code fence around it."""
    start, end = content.find("{"), content.rfind("}")
    try:
        return StructuredChatOutput.model_validate_json(content[start : end + 1])
    except ValidationError as exc:
        raise _bad_reply() from exc


def build_messages(
    board: dict, history: list[ChatHistoryItem], message: str, username: str, today: date
) -> list[dict[str, str]]:
    labels = {label["id"]: label["name"] for label in board["labels"]}
    usernames = {member["id"]: member["username"] for member in board["members"]}

    def describe(card: dict) -> dict:
        described = {
            "id": card["id"],
            "title": card["title"],
            "details": card["details"],
            "priority": card["priority"],
            "dueDate": card["dueDate"],
            "assignee": usernames.get(card["assigneeId"]),
            "labels": [labels[label_id] for label_id in card["labelIds"]],
        }
        # Leaving out empty fields keeps the prompt short.
        return {
            key: value
            for key, value in described.items()
            if value and (key, value) != ("priority", "none")
        }

    data = {
        "title": board["board"]["title"],
        "description": board["board"]["description"],
        "members": list(usernames.values()),
        "labels": list(labels.values()),
        "columns": [
            {
                "id": column["id"],
                "title": column["title"],
                "cards": [describe(board["cards"][str(card_id)]) for card_id in column["cardIds"]],
            }
            for column in board["columns"]
        ],
    }
    system = (
        f"{INSTRUCTIONS}\n\nToday is {today:%A} {today.isoformat()}. The user is {username}."
        f"\n\nBoard data:\n{json.dumps(data, ensure_ascii=False)}"
    )
    return [
        {"role": "system", "content": system},
        *({"role": item.role, "content": item.content} for item in history[-HISTORY_LIMIT:]),
        {"role": "user", "content": message},
    ]


def _card_fields(ctx: BoardContext, action: CardDetails) -> dict:
    """Turn the AI's card fields, which use names, into ones that use IDs."""
    fields = {
        name: value
        for name, value in action.changes().items()
        if name in ("title", "details", "priority", "due_date") and value is not None
    }
    if action.assignee:
        member_ids = {member["username"].lower(): member["id"] for member in list_members(ctx)}
        if action.assignee.lower() not in member_ids:
            raise InvalidChange(f"“{action.assignee}” is not on this board")
        fields["assignee_id"] = member_ids[action.assignee.lower()]
    if action.labels is not None:
        label_ids = {label["name"].lower(): label["id"] for label in list_labels(ctx)}
        for name in action.labels:
            if name.lower() not in label_ids:
                raise InvalidChange(f"There is no label called “{name}”")
        fields["label_ids"] = [label_ids[name.lower()] for name in action.labels]
    return fields


def _apply_action(ctx: BoardContext, action: ChatAction) -> None:
    match action:
        case CreateCardAction():
            cards.create_card(ctx, action.column_id, _card_fields(ctx, action), action.position)
        case UpdateCardAction():
            cards.update_card(ctx, action.card_id, _card_fields(ctx, action))
        case MoveCardAction():
            cards.move_card(ctx, action.card_id, action.column_id, action.position)
        case ArchiveCardAction():
            cards.set_archived(ctx, action.card_id, True)
        case DeleteCardAction():
            cards.delete_card(ctx, action.card_id)
        case CreateColumnAction():
            cards.create_column(ctx, action.title, action.position)
        case RenameColumnAction():
            cards.update_column(ctx, action.column_id, {"title": action.title})


def apply_actions(ctx: BoardContext, actions: list[ChatAction]) -> list[str]:
    """Apply the AI's actions, returning the reasons for any that were not possible."""
    if not ctx.can("editor"):
        return ["You can only view this board"] * len(actions)
    skipped = []
    for action in actions:
        try:
            _apply_action(ctx, action)
        except InvalidChange as exc:
            skipped.append(str(exc))
    return skipped
