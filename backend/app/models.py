from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
ShortName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
LongText = Annotated[str, StringConstraints(max_length=10_000)]
Username = Annotated[
    str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9_.-]{3,32}$")
]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
Position = Annotated[int, Field(ge=0)]
Priority = Literal["none", "low", "medium", "high", "urgent"]
LabelColor = Literal["red", "orange", "green", "blue", "purple", "gray"]
MemberRole = Literal["editor", "viewer"]


class ApiModel(BaseModel):
    """Accepts camelCase, as the frontend sends, or the Python field names.

    In update models, a field with a default of None but a type that excludes it
    may be left out, but may not be null.
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    def changes(self) -> dict:
        """Return only the fields that were sent, with dates as ISO strings."""
        fields = self.model_dump(exclude_unset=True)
        return {k: v.isoformat() if isinstance(v, date) else v for k, v in fields.items()}


class Login(ApiModel):
    username: str
    password: Annotated[str, Field(max_length=128)]


class Registration(ApiModel):
    username: Username
    display_name: ShortName
    password: Password


class ProfileUpdate(ApiModel):
    display_name: ShortName


class PasswordChange(ApiModel):
    current_password: Annotated[str, Field(max_length=128)]
    new_password: Password


class AccountDeletion(ApiModel):
    password: Annotated[str, Field(max_length=128)]


class AdminUserUpdate(ApiModel):
    is_admin: bool = None
    is_active: bool = None


class PasswordReset(ApiModel):
    password: Password


class BoardCreate(ApiModel):
    title: Title
    description: LongText = ""
    template: Literal["kanban", "sprint", "bugs", "blank"] = "kanban"


class BoardUpdate(ApiModel):
    title: Title = None
    description: LongText = None


class MemberAdd(ApiModel):
    username: str
    role: MemberRole = "editor"


class MemberUpdate(ApiModel):
    role: MemberRole


class LabelCreate(ApiModel):
    name: ShortName
    color: LabelColor = "gray"


class ColumnCreate(ApiModel):
    title: Title
    position: Position | None = None


class ColumnUpdate(ApiModel):
    title: Title = None
    position: Position = None
    wip_limit: Annotated[int, Field(ge=1, le=999)] | None = None
    is_done: bool = None


class CardCreate(ApiModel):
    column_id: int
    title: Title
    details: LongText = ""
    priority: Priority = "none"
    due_date: date | None = None
    assignee_id: int | None = None
    label_ids: list[int] = Field(default_factory=list)
    position: Position | None = None


class CardUpdate(ApiModel):
    title: Title = None
    details: LongText = None
    priority: Priority = None
    due_date: date | None = None
    assignee_id: int | None = None
    label_ids: list[int] = None
    archived: bool = None
    column_id: int = None
    position: Position = None


class ChecklistItemCreate(ApiModel):
    text: Title


class ChecklistItemUpdate(ApiModel):
    text: Title = None
    done: bool = None


class CommentCreate(ApiModel):
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]


class ChatHistoryItem(ApiModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(ApiModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    history: list[ChatHistoryItem] = Field(default_factory=list)


# AI actions. The model may send null for anything it does not want to set.


class CardDetails(ApiModel):
    details: LongText | None = None
    priority: Priority | None = None
    due_date: date | None = None
    assignee: str | None = None
    labels: list[str] | None = None


class CreateCardAction(CardDetails):
    type: Literal["create_card"]
    column_id: int
    title: Title
    position: Position | None = None


class UpdateCardAction(CardDetails):
    type: Literal["update_card"]
    card_id: int
    title: Title | None = None


class MoveCardAction(ApiModel):
    type: Literal["move_card"]
    card_id: int
    column_id: int
    position: Position | None = None


class ArchiveCardAction(ApiModel):
    type: Literal["archive_card"]
    card_id: int


class DeleteCardAction(ApiModel):
    type: Literal["delete_card"]
    card_id: int


class CreateColumnAction(ApiModel):
    type: Literal["create_column"]
    title: Title
    position: Position | None = None


class RenameColumnAction(ApiModel):
    type: Literal["rename_column"]
    column_id: int
    title: Title


ChatAction = Annotated[
    CreateCardAction
    | UpdateCardAction
    | MoveCardAction
    | ArchiveCardAction
    | DeleteCardAction
    | CreateColumnAction
    | RenameColumnAction,
    Field(discriminator="type"),
]


class StructuredChatOutput(ApiModel):
    reply: str
    actions: list[ChatAction] = Field(default_factory=list)
