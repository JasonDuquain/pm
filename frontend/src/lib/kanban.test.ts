import {
  addDays,
  findCardLocation,
  formatDueDate,
  hasFilters,
  matchesFilters,
  moveCard,
  NO_FILTERS,
  type CardFilters,
  type DropTarget,
} from "@/lib/kanban";
import { makeCard, makeColumn } from "@/test/fixtures";

describe("moveCard", () => {
  const columns = [makeColumn(1, [11, 12, 13]), makeColumn(2, [21, 22]), makeColumn(3, [])];
  const move = (cardId: number, target: DropTarget) =>
    moveCard(columns, cardId, target).map((column) => column.cardIds);

  it.each([
    ["down onto a card", 11, { columnId: 1, cardId: 12 }, [12, 11, 13]],
    ["down onto the last card", 11, { columnId: 1, cardId: 13 }, [12, 13, 11]],
    ["up onto a card", 13, { columnId: 1, cardId: 11 }, [13, 11, 12]],
    ["onto its own column", 11, { columnId: 1 }, [12, 13, 11]],
  ])("reorders within a column: %s", (_name, cardId, target, expected) => {
    expect(move(cardId, target)).toEqual([expected, [21, 22], []]);
  });

  it.each([
    ["before a card", { columnId: 2, cardId: 21 }, [11, 21, 22]],
    ["after a card", { columnId: 2, cardId: 21, after: true }, [21, 11, 22]],
    ["after the last card", { columnId: 2, cardId: 22, after: true }, [21, 22, 11]],
    ["at the end of a column", { columnId: 2 }, [21, 22, 11]],
  ])("moves to another column: %s", (_name, target, expected) => {
    expect(move(11, target)).toEqual([[12, 13], expected, []]);
  });

  it("moves into an empty column", () => {
    expect(move(21, { columnId: 3 })).toEqual([[11, 12, 13], [22], [21]]);
  });

  it.each([
    ["dropped on itself", 11, { columnId: 1, cardId: 11 }],
    ["already last", 13, { columnId: 1 }],
    ["missing card", 99, { columnId: 1 }],
    ["missing column", 11, { columnId: 99 }],
  ])("returns the same columns when nothing changes: %s", (_name, cardId, target) => {
    expect(moveCard(columns, cardId, target)).toBe(columns);
  });

  it("finds where a card is", () => {
    expect(findCardLocation(columns, 22)).toEqual({ columnId: 2, index: 1 });
    expect(findCardLocation(columns, 99)).toBeNull();
  });
});

describe("matchesFilters", () => {
  const today = "2026-03-10";
  const card = makeCard(1, {
    title: "Fix Login",
    details: "Safari only",
    priority: "high",
    assigneeId: 2,
    labelIds: [7],
    dueDate: "2026-03-12",
  });
  const matches = (filters: Partial<CardFilters>, fields = {}, isDone = false) =>
    matchesFilters({ ...card, ...fields }, { ...NO_FILTERS, ...filters }, today, isDone);

  it.each<[Partial<CardFilters>, boolean]>([
    [{}, true],
    [{ text: " login " }, true],
    [{ text: "SAFARI" }, true],
    [{ text: "chrome" }, false],
    [{ priority: "high" }, true],
    [{ priority: "low" }, false],
    [{ assigneeId: 2 }, true],
    [{ assigneeId: 1 }, false],
    [{ assigneeId: "nobody" }, false],
    [{ labelId: 7 }, true],
    [{ labelId: 8 }, false],
    [{ due: "week" }, true],
    [{ due: "overdue" }, false],
    [{ text: "login", priority: "low" }, false],
  ])("%o gives %s", (filters, expected) => {
    expect(matches(filters)).toBe(expected);
  });

  it("handles cards without an assignee or due date", () => {
    expect(matches({ assigneeId: "nobody" }, { assigneeId: null })).toBe(true);
    expect(matches({ due: "week" }, { dueDate: null })).toBe(false);
  });

  it("uses whole days for due dates", () => {
    expect(matches({ due: "overdue" }, { dueDate: "2026-03-09" })).toBe(true);
    expect(matches({ due: "overdue" }, { dueDate: today })).toBe(false);
    expect(matches({ due: "week" }, { dueDate: today })).toBe(true);
    expect(matches({ due: "week" }, { dueDate: "2026-03-16" })).toBe(true);
    expect(matches({ due: "week" }, { dueDate: "2026-03-17" })).toBe(false);
  });

  it("does not count finished cards as due", () => {
    expect(matches({ due: "overdue" }, { dueDate: "2026-03-01" }, true)).toBe(false);
  });

  it("knows whether any filter is set", () => {
    expect(hasFilters(NO_FILTERS)).toBe(false);
    expect(hasFilters({ ...NO_FILTERS, labelId: 7 })).toBe(true);
  });
});

describe("dates", () => {
  it("adds days across months, years and clock changes", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-28", 3)).toBe("2026-03-31");
  });

  it("formats due dates relative to today", () => {
    expect(formatDueDate("2026-03-10", "2026-03-10")).toBe("Today");
    expect(formatDueDate("2026-03-11", "2026-03-10")).toBe("Tomorrow");
    expect(formatDueDate("2026-04-05", "2026-03-10")).toBe("5 Apr");
    expect(formatDueDate("2027-04-05", "2026-03-10")).toBe("5 Apr 2027");
  });
});
