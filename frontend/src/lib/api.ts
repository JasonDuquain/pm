import type { BoardData, Card, Column, LabelColor, Priority, Role } from "@/lib/kanban";

export type User = {
  id: number;
  username: string;
  displayName: string;
  isAdmin: boolean;
  isActive: boolean;
};

export type AdminUser = User & { boardCount: number };

export type BoardSummary = {
  id: number;
  title: string;
  description: string;
  role: Role;
  memberCount: number;
  cardCount: number;
  doneCount: number;
  overdueCount: number;
};

export type AssignedCard = {
  id: number;
  title: string;
  priority: Priority;
  dueDate: string | null;
  columnTitle: string;
  boardId: number;
  boardTitle: string;
};

export type Template = "kanban" | "sprint" | "bugs" | "blank";

export type ChecklistItem = { id: number; text: string; done: boolean };

export type Comment = {
  id: number;
  userId: number | null;
  user: string;
  body: string;
  createdAt: string;
};

export type Activity = {
  id: number;
  cardId: number | null;
  message: string;
  viaAi: boolean;
  user: string;
  createdAt: string;
};

export type CardExtras = {
  checklist: ChecklistItem[];
  comments: Comment[];
  activity: Activity[];
};

export type ArchivedCard = { id: number; title: string; columnTitle: string };

export type CardChanges = Partial<
  Pick<Card, "title" | "details" | "priority" | "dueDate" | "assigneeId" | "labelIds">
> & { archived?: boolean; columnId?: number; position?: number };

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ChatResponse = {
  response: string;
  appliedCount: number;
  skipped: string[];
  board: BoardData;
};

/** Dispatched on window when the server says the session has ended. */
export const SESSION_ENDED = "pm:session-ended";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

const FIELD_NAMES: Record<string, string> = {
  displayName: "Name",
  newPassword: "New password",
  wipLimit: "Card limit",
};

/** Read FastAPI's error, which is a message or a list of invalid fields. */
const readError = async (response: Response) => {
  const fallback = "Something went wrong. Please try again.";
  const body = await response.json().catch(() => null);
  if (typeof body?.detail === "string") {
    return body.detail;
  }
  const problem = body?.detail?.[0];
  if (!problem) {
    return fallback;
  }
  const field = String(problem.loc.at(-1));
  if (field === "username") {
    return "Usernames need 3 to 32 letters, numbers, dots, dashes or underscores";
  }
  const name = FIELD_NAMES[field] ?? field.charAt(0).toUpperCase() + field.slice(1);
  return `${name}: ${problem.msg}`;
};

const request = async <T = void>(method: string, path: string, body?: unknown): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Unable to reach the server");
  }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/")) {
      window.dispatchEvent(new Event(SESSION_ENDED));
    }
    throw new ApiError(response.status, await readError(response));
  }
  return (await response.json()) as T;
};

type Created = { id: number };

export const fetchMe = () => request<User>("GET", "/auth/me");
export const login = (username: string, password: string) =>
  request<User>("POST", "/auth/login", { username, password });
export const register = (username: string, displayName: string, password: string) =>
  request<User>("POST", "/auth/register", { username, displayName, password });
export const logout = () => request("POST", "/auth/logout");
export const updateProfile = (displayName: string) =>
  request<User>("PATCH", "/auth/me", { displayName });
export const changePassword = (currentPassword: string, newPassword: string) =>
  request("POST", "/auth/password", { currentPassword, newPassword });
export const deleteAccount = (password: string) =>
  request("POST", "/auth/delete-account", { password });

export const fetchUsers = () => request<AdminUser[]>("GET", "/admin/users");
export const updateUser = (id: number, changes: { isAdmin?: boolean; isActive?: boolean }) =>
  request<User>("PATCH", `/admin/users/${id}`, changes);
export const resetPassword = (id: number, password: string) =>
  request("POST", `/admin/users/${id}/password`, { password });
export const deleteUser = (id: number) => request("DELETE", `/admin/users/${id}`);

export const fetchBoards = (today: string) =>
  request<BoardSummary[]>("GET", `/boards?today=${today}`);
export const fetchMyCards = () => request<AssignedCard[]>("GET", "/my-cards");
export const createBoard = (board: { title: string; description: string; template: Template }) =>
  request<Created>("POST", "/boards", board);
export const fetchBoard = (id: number) => request<BoardData>("GET", `/boards/${id}`);
export const updateBoard = (id: number, changes: { title?: string; description?: string }) =>
  request("PATCH", `/boards/${id}`, changes);
export const deleteBoard = (id: number) => request("DELETE", `/boards/${id}`);
export const fetchActivity = (id: number) => request<Activity[]>("GET", `/boards/${id}/activity`);
export const fetchArchive = (id: number) =>
  request<ArchivedCard[]>("GET", `/boards/${id}/archive`);
export const sendChat = (id: number, message: string, history: ChatMessage[]) =>
  request<ChatResponse>("POST", `/boards/${id}/chat`, { message, history });

export const addMember = (boardId: number, username: string, role: Role) =>
  request("POST", `/boards/${boardId}/members`, { username, role });
export const updateMember = (boardId: number, userId: number, role: Role) =>
  request("PATCH", `/boards/${boardId}/members/${userId}`, { role });
export const removeMember = (boardId: number, userId: number) =>
  request("DELETE", `/boards/${boardId}/members/${userId}`);

export const createLabel = (boardId: number, name: string, color: LabelColor) =>
  request<Created>("POST", `/boards/${boardId}/labels`, { name, color });
export const deleteLabel = (boardId: number, labelId: number) =>
  request("DELETE", `/boards/${boardId}/labels/${labelId}`);

export const createColumn = (boardId: number, title: string) =>
  request<Created>("POST", `/boards/${boardId}/columns`, { title });
export const updateColumn = (
  id: number,
  changes: Partial<Pick<Column, "title" | "wipLimit" | "isDone">> & { position?: number }
) => request("PATCH", `/columns/${id}`, changes);
export const deleteColumn = (id: number) => request("DELETE", `/columns/${id}`);

export const createCard = (columnId: number, title: string, details: string) =>
  request<Created>("POST", "/cards", { columnId, title, details });
export const fetchCard = (id: number) => request<CardExtras>("GET", `/cards/${id}`);
export const updateCard = (id: number, changes: CardChanges) =>
  request("PATCH", `/cards/${id}`, changes);
export const deleteCard = (id: number) => request("DELETE", `/cards/${id}`);

export const addChecklistItem = (cardId: number, text: string) =>
  request<Created>("POST", `/cards/${cardId}/checklist`, { text });
export const updateChecklistItem = (cardId: number, itemId: number, done: boolean) =>
  request("PATCH", `/cards/${cardId}/checklist/${itemId}`, { done });
export const deleteChecklistItem = (cardId: number, itemId: number) =>
  request("DELETE", `/cards/${cardId}/checklist/${itemId}`);

export const addComment = (cardId: number, body: string) =>
  request<Created>("POST", `/cards/${cardId}/comments`, { body });
export const deleteComment = (cardId: number, commentId: number) =>
  request("DELETE", `/cards/${cardId}/comments/${commentId}`);
