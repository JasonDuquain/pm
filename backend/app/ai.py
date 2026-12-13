import json
import sqlite3

import httpx
from fastapi import HTTPException

from . import board as board_store
from .config import OPENROUTER_BASE_URL, OPENROUTER_MODEL, get_openrouter_api_key
from .models import (
    ChatAction,
    ChatHistoryItem,
    CreateCardAction,
    DeleteCardAction,
    MoveCardAction,
    StructuredChatOutput,
    UpdateCardAction,
)


def parse_structured_output(content: str) -> StructuredChatOutput:
    try:
        data = json.loads(content)
    except json.JSONDecodeError as exc:
        trimmed = content.strip()
        start = trimmed.find("{")
        end = trimmed.rfind("}")
        if start != -1 and end != -1 and end > start:
            try:
                data = json.loads(trimmed[start : end + 1])
            except json.JSONDecodeError as inner_exc:
                raise HTTPException(
                    status_code=502, detail="OpenRouter returned invalid JSON"
                ) from inner_exc
        else:
            raise HTTPException(status_code=502, detail="OpenRouter returned invalid JSON") from exc
    return StructuredChatOutput.model_validate(data)


def call_openrouter(messages: list[dict[str, str]]) -> tuple[str, str | None]:
    api_key = get_openrouter_api_key()
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY not configured")

    payload = {
        "model": OPENROUTER_MODEL,
        "messages": messages,
        "temperature": 0,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    try:
        response = httpx.post(
            f"{OPENROUTER_BASE_URL}/chat/completions",
            json=payload,
            headers=headers,
            timeout=20,
        )
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail="OpenRouter request failed") from exc

    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="OpenRouter returned an error")

    data = response.json()
    choices = data.get("choices", [])
    if not choices:
        raise HTTPException(status_code=502, detail="OpenRouter response missing choices")
    message_data = choices[0].get("message")
    if not message_data or "content" not in message_data:
        raise HTTPException(status_code=502, detail="OpenRouter response missing content")
    return str(message_data["content"]).strip(), data.get("model")


def build_structured_messages(board: dict, history: list[ChatHistoryItem], message: str) -> list[dict[str, str]]:
    summary_parts = []
    column_titles = []
    columns = board.get("columns", [])
    cards = board.get("cards", {})
    for column in columns:
        column_titles.append(str(column.get("title")))
        card_titles = [cards[card_id]["title"] for card_id in column.get("cardIds", []) if card_id in cards]
        summary_parts.append(f"{column.get('title')}: {', '.join(card_titles) if card_titles else 'No cards'}")
    board_summary = " | ".join(summary_parts)
    column_summary = ", ".join(column_titles)
    schema_hint = (
        "You are a Kanban assistant. Reply only as JSON with this shape:\n"
        "{\"reply\": string, \"actions\": [action, ...]}\n"
        "Keep replies concise (1-2 sentences) unless the user requests detail.\n"
        "Board data is ALWAYS provided below. Never claim you lack board data.\n"
        "If asked to summarize the project or board, use ONLY the provided board data.\n"
        "List the columns exactly as provided and mention a few key cards. Do not invent columns or cards.\n"
        "Action types:\n"
        "- create_card: {\"type\": \"create_card\", \"columnId\": string, \"title\": string, "
        "\"details\": string, \"position\": number|null}\n"
        "- update_card: {\"type\": \"update_card\", \"cardId\": string, \"title\": string|null, "
        "\"details\": string|null}\n"
        "- move_card: {\"type\": \"move_card\", \"cardId\": string, \"columnId\": string, "
        "\"position\": number|null}\n"
        "- delete_card: {\"type\": \"delete_card\", \"cardId\": string}\n"
        "Do not include any extra keys or text.\n\n"
        f"Board columns (authoritative): {column_summary}\n"
        f"Board summary (authoritative): {board_summary}\n"
        f"Current board data (JSON):\n{json.dumps(board, indent=2)}"
    )
    messages = [{"role": "system", "content": schema_hint}]
    for item in history:
        messages.append({"role": item.role, "content": item.content})
    messages.append({"role": "user", "content": message})
    return messages


def apply_actions(conn: sqlite3.Connection, board_id: int, actions: list[ChatAction]) -> None:
    """Apply the AI's actions, skipping any that refer to a missing card or column."""
    for action in actions:
        if isinstance(action, CreateCardAction):
            column_id = int(action.columnId)
            if board_store.column_exists(conn, board_id, column_id):
                board_store.create_card(
                    conn, column_id, action.title, action.details, action.position
                )
            continue

        card_id = int(action.cardId)
        current_column_id = board_store.find_card_column(conn, board_id, card_id)
        if current_column_id is None:
            continue

        if isinstance(action, UpdateCardAction):
            board_store.update_card_text(conn, card_id, action.title, action.details)
        elif isinstance(action, MoveCardAction):
            target_column_id = int(action.columnId)
            if board_store.column_exists(conn, board_id, target_column_id):
                board_store.move_card(
                    conn, card_id, current_column_id, target_column_id, action.position
                )
        elif isinstance(action, DeleteCardAction):
            board_store.delete_card(conn, card_id, current_column_id)

    conn.commit()
