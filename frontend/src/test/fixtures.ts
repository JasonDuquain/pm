import { vi } from "vitest";
import type { User } from "@/lib/api";
import type { BoardData, Card, Column } from "@/lib/kanban";

export const user: User = {
  id: 1,
  username: "alice",
  displayName: "Alice Smith",
  isAdmin: false,
  isActive: true,
};

export const makeCard = (id: number, fields: Partial<Card> = {}): Card => ({
  id,
  title: `Card ${id}`,
  details: "",
  priority: "none",
  dueDate: null,
  assigneeId: null,
  labelIds: [],
  commentCount: 0,
  checklistTotal: 0,
  checklistDone: 0,
  ...fields,
});

export const makeColumn = (id: number, cardIds: number[], fields: Partial<Column> = {}) => ({
  id,
  title: `Column ${id}`,
  wipLimit: null,
  isDone: false,
  cardIds,
  ...fields,
});

/** A board with cards 1 and 2 in column 10, card 3 in column 20 and none in column 30. */
export const makeBoard = (fields: Partial<BoardData> = {}): BoardData => ({
  board: { id: 5, title: "Launch plan", description: "", role: "owner" },
  members: [
    { id: 1, username: "alice", displayName: "Alice Smith", role: "owner" },
    { id: 2, username: "bob", displayName: "Bob Jones", role: "editor" },
  ],
  labels: [
    { id: 7, name: "Bug", color: "red" },
    { id: 8, name: "Docs", color: "green" },
  ],
  columns: [
    makeColumn(10, [1, 2], { title: "Backlog" }),
    makeColumn(20, [3], { title: "Doing" }),
    makeColumn(30, [], { title: "Done", isDone: true }),
  ],
  cards: {
    1: makeCard(1, { title: "Write copy", details: "For the homepage" }),
    2: makeCard(2, { title: "Fix login", priority: "high", assigneeId: 2, labelIds: [7] }),
    3: makeCard(3, { title: "Draw logo" }),
  },
  ...fields,
});

type Reply = unknown | ((body: unknown) => unknown);

/** Throw this from a reply to make the fake server return an error. */
export class ServerError {
  constructor(
    readonly status: number,
    readonly detail: unknown
  ) {}
}

/**
 * Replace fetch with a fake server. Replies are keyed by "METHOD /path", and anything
 * else is a 404. Returns the list of requests made, which can be emptied between steps.
 */
export const mockServer = (replies: Record<string, Reply>) => {
  const requests: { route: string; body: unknown }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const route = `${init?.method} ${String(input).replace(/^\/api|\?.*$/g, "")}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ route, body });
    try {
      if (!(route in replies)) {
        throw new ServerError(404, `No fake reply for ${route}`);
      }
      const reply = replies[route];
      return Response.json(typeof reply === "function" ? await reply(body) : reply);
    } catch (error) {
      if (error instanceof ServerError) {
        return Response.json({ detail: error.detail }, { status: error.status });
      }
      throw error;
    }
  });
  return requests;
};

/** The requests that were sent to change something. */
export const changesIn = (requests: { route: string; body: unknown }[]) =>
  requests.filter(({ route }) => !route.startsWith("GET"));

export const fail = (status: number, detail: unknown) => () => {
  throw new ServerError(status, detail);
};
