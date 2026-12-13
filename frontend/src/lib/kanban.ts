export const PRIORITIES = ["none", "low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const LABEL_COLORS = ["red", "orange", "green", "blue", "purple", "gray"] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];

export type Role = "owner" | "editor" | "viewer";

export type Card = {
  id: number;
  title: string;
  details: string;
  priority: Priority;
  dueDate: string | null;
  assigneeId: number | null;
  labelIds: number[];
  commentCount: number;
  checklistTotal: number;
  checklistDone: number;
};

export type Column = {
  id: number;
  title: string;
  wipLimit: number | null;
  isDone: boolean;
  cardIds: number[];
};

export type Label = { id: number; name: string; color: LabelColor };

export type Member = { id: number; username: string; displayName: string; role: Role };

export type BoardData = {
  board: { id: number; title: string; description: string; role: Role };
  members: Member[];
  labels: Label[];
  columns: Column[];
  cards: Record<string, Card>;
};

/** Where a card was dropped: on a column, or before or after one of its cards. */
export type DropTarget = { columnId: number; cardId?: number; after?: boolean };

export const findCardLocation = (columns: Column[], cardId: number) => {
  const column = columns.find((item) => item.cardIds.includes(cardId));
  return column ? { columnId: column.id, index: column.cardIds.indexOf(cardId) } : null;
};

const dropIndex = (column: Column, cardId: number, target: DropTarget) => {
  const others = column.cardIds.filter((id) => id !== cardId);
  const overIndex = target.cardId === undefined ? -1 : others.indexOf(target.cardId);
  if (overIndex === -1) {
    return others.length;
  }
  // Within a column, the card takes the place of the one it is dropped on.
  const oldIndex = column.cardIds.indexOf(cardId);
  const after = oldIndex === -1 ? target.after : oldIndex <= overIndex;
  return after ? overIndex + 1 : overIndex;
};

/** Return the columns with the card moved, or the same array if nothing changes. */
export const moveCard = (columns: Column[], cardId: number, target: DropTarget): Column[] => {
  const from = findCardLocation(columns, cardId);
  const targetColumn = columns.find((column) => column.id === target.columnId);
  if (!from || !targetColumn || target.cardId === cardId) {
    return columns;
  }
  const index = dropIndex(targetColumn, cardId, target);
  if (from.columnId === target.columnId && from.index === index) {
    return columns;
  }
  return columns.map((column) => {
    if (column.id !== from.columnId && column.id !== target.columnId) {
      return column;
    }
    const cardIds = column.cardIds.filter((id) => id !== cardId);
    if (column.id === target.columnId) {
      cardIds.splice(index, 0, cardId);
    }
    return { ...column, cardIds };
  });
};

export type DueFilter = "any" | "overdue" | "week";

export type CardFilters = {
  text: string;
  priority: Priority | "any";
  assigneeId: number | "any" | "nobody";
  labelId: number | "any";
  due: DueFilter;
};

export const NO_FILTERS: CardFilters = {
  text: "",
  priority: "any",
  assigneeId: "any",
  labelId: "any",
  due: "any",
};

export const hasFilters = (filters: CardFilters) =>
  (Object.keys(NO_FILTERS) as (keyof CardFilters)[]).some(
    (key) => filters[key] !== NO_FILTERS[key]
  );

/** Whether the card passes every filter. today is a YYYY-MM-DD date. */
export const matchesFilters = (
  card: Card,
  filters: CardFilters,
  today: string,
  isDone = false
) => {
  const text = filters.text.trim().toLowerCase();
  if (text && !`${card.title}\n${card.details}`.toLowerCase().includes(text)) {
    return false;
  }
  if (filters.priority !== "any" && card.priority !== filters.priority) {
    return false;
  }
  if (filters.assigneeId === "nobody" ? card.assigneeId !== null :
    filters.assigneeId !== "any" && card.assigneeId !== filters.assigneeId) {
    return false;
  }
  if (filters.labelId !== "any" && !card.labelIds.includes(filters.labelId)) {
    return false;
  }
  if (filters.due === "any") {
    return true;
  }
  if (!card.dueDate || isDone) {
    return false;
  }
  return filters.due === "overdue"
    ? card.dueDate < today
    : card.dueDate >= today && card.dueDate <= addDays(today, 6);
};

const pad = (value: number) => String(value).padStart(2, "0");

const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Parse YYYY-MM-DD as a local date, where new Date(string) would assume UTC. */
const fromIsoDate = (isoDate: string) => {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(year, month - 1, day);
};

export const getToday = () => toIsoDate(new Date());

export const addDays = (isoDate: string, days: number) => {
  const date = fromIsoDate(isoDate);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
};

/** Describe a due date briefly, such as "Today" or "5 Mar". */
export const formatDueDate = (isoDate: string, today: string) => {
  if (isoDate === today) {
    return "Today";
  }
  if (isoDate === addDays(today, 1)) {
    return "Tomorrow";
  }
  const sameYear = isoDate.slice(0, 4) === today.slice(0, 4);
  return fromIsoDate(isoDate).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
  });
};

export const formatDateTime = (timestamp: string) =>
  new Date(timestamp).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
