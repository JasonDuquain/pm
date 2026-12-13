import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BoardPage } from "@/components/BoardPage";
import type { CardExtras } from "@/lib/api";
import type { BoardData } from "@/lib/kanban";
import { changesIn, fail, makeBoard, makeCard, mockServer, user } from "@/test/fixtures";

const extras: CardExtras = {
  checklist: [{ id: 50, text: "Draft it", done: false }],
  comments: [
    { id: 60, userId: 2, user: "Bob Jones", body: "Nearly there", createdAt: "2026-01-02T03:04:05Z" },
  ],
  activity: [
    { id: 70, cardId: 1, message: "created it", viaAi: true, user: "Bob Jones", createdAt: "2026-01-02T03:04:05Z" },
  ],
};

const viewerBoard = () =>
  makeBoard({ board: { id: 5, title: "Launch plan", description: "", role: "viewer" } });

/** Show board 5, with the server returning whatever getBoard gives at the time. */
const openBoard = async (
  replies: Record<string, unknown> = {},
  getBoard: () => BoardData = makeBoard,
  openCardId: number | null = null
) => {
  const requests = mockServer({ "GET /boards/5": getBoard, "GET /cards/1": extras, ...replies });
  render(<BoardPage boardId={5} openCardId={openCardId} user={user} />);
  await screen.findByRole("heading", { name: "Launch plan" });
  return requests;
};

const column = (id: number) => screen.getByTestId(`column-${id}`);

describe("BoardPage", () => {
  it("shows the columns, cards and their details", async () => {
    await openBoard({}, () =>
      makeBoard({
        cards: {
          1: makeCard(1, { title: "Late", dueDate: "2020-01-01", commentCount: 4 }),
          2: makeCard(2, { priority: "urgent", labelIds: [7], assigneeId: 2 }),
          3: makeCard(3, { checklistDone: 1, checklistTotal: 3 }),
        },
      })
    );
    expect(within(column(10)).getByText("Overdue: 1 Jan 2020")).toBeInTheDocument();
    expect(within(column(10)).getByTitle("Comments")).toHaveTextContent("4");
    expect(within(column(10)).getByText("urgent")).toBeInTheDocument();
    expect(within(column(10)).getByText("Bug")).toBeInTheDocument();
    expect(within(column(10)).getByRole("img", { name: "Bob Jones" })).toHaveTextContent("BJ");
    expect(within(column(20)).getByText("1/3")).toBeInTheDocument();
    expect(within(column(30)).getByText("Drop a card here")).toBeInTheDocument();
  });

  it("adds a card", async () => {
    const board = makeBoard();
    const requests = await openBoard(
      {
        "POST /cards": () => {
          board.cards[4] = makeCard(4, { title: "New card" });
          board.columns[1].cardIds.push(4);
          return { id: 4 };
        },
      },
      () => board
    );
    const doing = within(column(20));
    await userEvent.click(doing.getByRole("button", { name: "Add a card" }));
    await userEvent.type(doing.getByPlaceholderText("Card title"), "New card");
    await userEvent.type(doing.getByPlaceholderText("Details"), "Notes");
    await userEvent.click(doing.getByRole("button", { name: "Add card" }));
    expect(await doing.findByText("New card")).toBeInTheDocument();
    expect(changesIn(requests)).toEqual([
      { route: "POST /cards", body: { columnId: 20, title: "New card", details: "Notes" } },
    ]);
  });

  it("renames a column once, when editing finishes", async () => {
    const requests = await openBoard({ "PATCH /columns/10": {} });
    const title = () => within(column(10)).getByLabelText("Column title");
    await userEvent.clear(title());
    await userEvent.type(title(), "Ideas{Enter}");
    expect(changesIn(requests)).toEqual([{ route: "PATCH /columns/10", body: { title: "Ideas" } }]);
  });

  it("keeps the old column title if the new one is empty or cancelled", async () => {
    const requests = await openBoard();
    const title = within(column(10)).getByLabelText("Column title");
    await userEvent.clear(title);
    await userEvent.tab();
    expect(title).toHaveValue("Backlog");
    await userEvent.type(title, " changed{Escape}");
    expect(title).toHaveValue("Backlog");
    expect(changesIn(requests)).toEqual([]);
  });

  it("keeps showing why a change failed after refreshing", async () => {
    const requests = await openBoard({ "POST /boards/5/columns": fail(400, "Too many columns") });
    await userEvent.type(screen.getByLabelText("New column title"), "Extra{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many columns");
    await waitFor(() => expect(requests.at(-1)?.route).toBe("GET /boards/5"));
    expect(screen.getByRole("alert")).toHaveTextContent("Too many columns");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers to try again when the board does not load", async () => {
    let isBroken = true;
    mockServer({
      "GET /boards/5": () => (isBroken ? fail(500, "Server on fire")() : makeBoard()),
    });
    render(<BoardPage boardId={5} openCardId={null} user={user} />);
    expect(await screen.findByText("Server on fire")).toBeInTheDocument();
    isBroken = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Launch plan" })).toBeInTheDocument();
  });

  it("explains when the board is not available", async () => {
    mockServer({});
    render(<BoardPage boardId={5} openCardId={null} user={user} />);
    expect(await screen.findByText(/no longer have access/)).toBeInTheDocument();
  });

  it("picks up other people's changes when the page is shown again", async () => {
    let board = makeBoard();
    await openBoard({}, () => board);
    board = makeBoard({ cards: { ...board.cards, 3: makeCard(3, { title: "Changed by Bob" }) } });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(await screen.findByText("Changed by Bob")).toBeInTheDocument();
  });

  it("ignores a refresh that was overtaken by a change", async () => {
    let finishOldRefresh = () => {};
    let board = makeBoard();
    let isSlow = false;
    await openBoard(
      {
        "POST /boards/5/columns": () => {
          board = makeBoard({ columns: [...board.columns, { ...board.columns[2], id: 40, title: "Extra" }] });
          return { id: 40 };
        },
        "GET /boards/5": () => {
          const snapshot = board;
          if (!isSlow) {
            return snapshot;
          }
          isSlow = false;
          return new Promise((resolve) => {
            finishOldRefresh = () => resolve(snapshot);
          });
        },
      }
    );
    isSlow = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await userEvent.type(screen.getByLabelText("New column title"), "Extra{Enter}");
    await waitFor(() => expect(screen.getByTestId("column-40")).toBeInTheDocument());
    await act(async () => finishOldRefresh());
    expect(screen.getByTestId("column-40")).toBeInTheDocument();
  });

  it("shows card limits", async () => {
    const board = makeBoard();
    board.columns[0].wipLimit = 1;
    await openBoard({}, () => board);
    expect(within(column(10)).getByLabelText("2 cards, limit 1")).toHaveAttribute(
      "title",
      "Over the card limit"
    );
  });
});

describe("filters", () => {
  it("filters cards, and can be cleared", async () => {
    await openBoard();
    await userEvent.type(screen.getByLabelText("Search cards"), "homepage");
    expect(screen.getByText("Write copy")).toBeInTheDocument();
    expect(screen.queryByText("Fix login")).not.toBeInTheDocument();
    expect(within(column(20)).getByText("No matching cards")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Fix login")).toBeInTheDocument();
  });

  it.each([
    ["Filter by assignee", "Bob Jones", ["Fix login"]],
    ["Filter by assignee", "Unassigned", ["Write copy", "Draw logo"]],
    ["Filter by label", "Bug", ["Fix login"]],
    ["Filter by priority", "High", ["Fix login"]],
    ["Filter by due date", "Overdue", []],
  ])("%s: %s", async (filter, option, expected) => {
    await openBoard();
    await userEvent.selectOptions(screen.getByLabelText(filter), option);
    const titles = screen.queryAllByTestId(/^card-/).map((card) => card.getAttribute("aria-label"));
    expect(titles).toEqual(expected);
  });
});

describe("viewers", () => {
  it("cannot change the board", async () => {
    await openBoard({}, viewerBoard);
    expect(screen.queryByRole("button", { name: "Add a card" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("New column title")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Settings for/ })).not.toBeInTheDocument();
    expect(within(column(10)).getByLabelText("Column title")).toHaveAttribute("readonly");
  });

  it("can read cards but not change them", async () => {
    await openBoard({}, viewerBoard, 1);
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("Nearly there")).toBeInTheDocument();
    expect(dialog.getByLabelText("Title")).toBeDisabled();
    expect(dialog.getByLabelText("Draft it")).toBeDisabled();
    expect(dialog.queryByRole("button", { name: "Save card" })).not.toBeInTheDocument();
    expect(dialog.queryByLabelText("New comment")).not.toBeInTheDocument();
  });
});

describe("card dialog", () => {
  const openCard = async (replies: Record<string, unknown> = {}) => {
    const requests = await openBoard(replies, makeBoard, 1);
    await screen.findByText("Nearly there");
    return { requests, dialog: within(screen.getByRole("dialog")) };
  };

  it("opens from the board", async () => {
    await openBoard();
    await userEvent.click(screen.getByRole("button", { name: "Write copy" }));
    expect(window.location.hash).toBe("#/boards/5/cards/1");
  });

  it("saves every field and closes", async () => {
    window.location.hash = "#/boards/5/cards/1";
    const { requests, dialog } = await openCard({ "PATCH /cards/1": {} });
    await userEvent.clear(dialog.getByLabelText("Title"));
    await userEvent.type(dialog.getByLabelText("Title"), "Edit copy");
    await userEvent.selectOptions(dialog.getByLabelText("Priority"), "Urgent");
    await userEvent.type(dialog.getByLabelText("Due date"), "2026-05-06");
    await userEvent.selectOptions(dialog.getByLabelText("Assignee"), "Bob Jones");
    await userEvent.click(dialog.getByLabelText("Bug"));
    await userEvent.click(dialog.getByLabelText("Docs"));
    await userEvent.click(dialog.getByLabelText("Bug"));
    await userEvent.click(dialog.getByRole("button", { name: "Save card" }));
    await waitFor(() => expect(window.location.hash).toBe("#/boards/5"));
    expect(changesIn(requests)).toEqual([
      {
        route: "PATCH /cards/1",
        body: {
          title: "Edit copy",
          details: "For the homepage",
          priority: "urgent",
          dueDate: "2026-05-06",
          assigneeId: 2,
          labelIds: [8],
        },
      },
    ]);
  });

  it("stays open with the reason when saving fails", async () => {
    window.location.hash = "#/boards/5/cards/1";
    const { dialog } = await openCard({ "PATCH /cards/1": fail(400, "Not allowed") });
    await userEvent.click(dialog.getByRole("button", { name: "Save card" }));
    expect(await dialog.findByText("Not allowed")).toBeInTheDocument();
    expect(window.location.hash).toBe("#/boards/5/cards/1");
  });

  it("archives, and deletes only after confirming", async () => {
    const { requests, dialog } = await openCard({ "PATCH /cards/1": {}, "DELETE /cards/1": {} });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
    expect(changesIn(requests)).toEqual([]);
    confirm.mockReturnValue(true);
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
    await userEvent.click(dialog.getByRole("button", { name: "Archive" }));
    expect(changesIn(requests)).toEqual([
      { route: "DELETE /cards/1", body: undefined },
      { route: "PATCH /cards/1", body: { archived: true } },
    ]);
  });

  it("edits the checklist", async () => {
    const { requests, dialog } = await openCard({
      "POST /cards/1/checklist": { id: 51 },
      "PATCH /cards/1/checklist/50": {},
      "DELETE /cards/1/checklist/50": {},
    });
    await userEvent.click(dialog.getByLabelText("Draft it"));
    await userEvent.type(dialog.getByLabelText("New checklist item"), "Send it{Enter}");
    await waitFor(() => expect(dialog.getByLabelText("New checklist item")).toHaveValue(""));
    await userEvent.click(dialog.getByRole("button", { name: "Delete Draft it" }));
    expect(changesIn(requests)).toEqual([
      { route: "PATCH /cards/1/checklist/50", body: { done: true } },
      { route: "POST /cards/1/checklist", body: { text: "Send it" } },
      { route: "DELETE /cards/1/checklist/50", body: undefined },
    ]);
  });

  it("adds and deletes comments, and shows activity", async () => {
    const { requests, dialog } = await openCard({
      "POST /cards/1/comments": { id: 61 },
      "DELETE /cards/1/comments/60": {},
    });
    expect(dialog.getByRole("region", { name: "Activity" })).toHaveTextContent(
      "Bob Jones (using the AI assistant) created it"
    );
    await userEvent.type(dialog.getByLabelText("New comment"), "Great");
    await userEvent.click(dialog.getByRole("button", { name: "Comment" }));
    await userEvent.click(dialog.getByRole("button", { name: "Delete comment by Bob Jones" }));
    expect(changesIn(requests)).toEqual([
      { route: "POST /cards/1/comments", body: { body: "Great" } },
      { route: "DELETE /cards/1/comments/60", body: undefined },
    ]);
  });
});

describe("column dialog", () => {
  const openColumn = async (title: string, replies: Record<string, unknown>) => {
    const requests = await openBoard(replies);
    await userEvent.click(screen.getByRole("button", { name: `Settings for ${title}` }));
    return { requests, dialog: within(screen.getByRole("dialog")) };
  };

  it("saves the limit and whether cards are finished", async () => {
    const { requests, dialog } = await openColumn("Backlog", { "PATCH /columns/10": {} });
    await userEvent.type(dialog.getByLabelText("Card limit (optional)"), "4");
    await userEvent.click(dialog.getByLabelText("Cards in this column are finished"));
    await userEvent.click(dialog.getByRole("button", { name: "Save column" }));
    expect(changesIn(requests)[0].body).toEqual({ wipLimit: 4, isDone: true });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("moves the column", async () => {
    const { requests, dialog } = await openColumn("Backlog", { "PATCH /columns/10": {} });
    expect(dialog.getByRole("button", { name: "Move left" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("button", { name: "Move right" }));
    expect(changesIn(requests)[0].body).toEqual({ position: 1 });
  });

  it("deletes the column after confirming", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { requests, dialog } = await openColumn("Done", { "DELETE /columns/30": {} });
    expect(dialog.getByRole("button", { name: "Move right" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("button", { name: "Delete column" }));
    expect(changesIn(requests)).toEqual([]);
    confirm.mockReturnValue(true);
    await userEvent.click(dialog.getByRole("button", { name: "Delete column" }));
    expect(changesIn(requests)).toHaveLength(1);
  });
});

describe("board settings", () => {
  const openSettings = async (
    replies: Record<string, unknown> = {},
    getBoard: () => BoardData = makeBoard
  ) => {
    const archive = [{ id: 9, title: "Old card", columnTitle: "Done" }];
    const requests = await openBoard({ "GET /boards/5/archive": archive, ...replies }, getBoard);
    await userEvent.click(screen.getByRole("button", { name: "Board settings" }));
    await screen.findByText("Old card");
    return { requests, dialog: within(screen.getByRole("dialog")) };
  };

  it("changes the title and description", async () => {
    const { requests, dialog } = await openSettings({ "PATCH /boards/5": {} });
    await userEvent.clear(dialog.getByLabelText("Title"));
    await userEvent.type(dialog.getByLabelText("Title"), "Relaunch");
    await userEvent.type(dialog.getByLabelText("Description"), "Again");
    await userEvent.click(dialog.getByRole("button", { name: "Save board" }));
    expect(changesIn(requests)[0].body).toEqual({ title: "Relaunch", description: "Again" });
  });

  it("manages people", async () => {
    const { requests, dialog } = await openSettings({
      "POST /boards/5/members": {},
      "PATCH /boards/5/members/2": {},
      "DELETE /boards/5/members/2": {},
    });
    await userEvent.type(dialog.getByLabelText("Username to add"), "carol");
    await userEvent.selectOptions(dialog.getByLabelText("Role"), "Can view");
    const addPerson = within(dialog.getByRole("form", { name: "Add a person" }));
    await userEvent.click(addPerson.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(dialog.getByLabelText("Username to add")).toHaveValue(""));
    await userEvent.selectOptions(dialog.getByLabelText("Role for Bob Jones"), "Can view");
    await userEvent.click(dialog.getByRole("button", { name: "Remove Bob Jones" }));
    expect(changesIn(requests)).toEqual([
      { route: "POST /boards/5/members", body: { username: "carol", role: "viewer" } },
      { route: "PATCH /boards/5/members/2", body: { role: "viewer" } },
      { route: "DELETE /boards/5/members/2", body: undefined },
    ]);
  });

  it("shows why someone could not be added, and keeps what was typed", async () => {
    const { dialog } = await openSettings({ "POST /boards/5/members": fail(400, "No such user") });
    await userEvent.type(dialog.getByLabelText("Username to add"), "zed{Enter}");
    expect(await dialog.findByText("No such user")).toBeInTheDocument();
    expect(dialog.getByLabelText("Username to add")).toHaveValue("zed");
  });

  it("manages labels", async () => {
    const { requests, dialog } = await openSettings({
      "POST /boards/5/labels": { id: 11 },
      "DELETE /boards/5/labels/7": {},
    });
    await userEvent.selectOptions(dialog.getByLabelText("Label color"), "Orange");
    await userEvent.type(dialog.getByLabelText("New label name"), "Ops{Enter}");
    await userEvent.click(dialog.getByRole("button", { name: "Delete label Bug" }));
    expect(changesIn(requests)).toEqual([
      { route: "POST /boards/5/labels", body: { name: "Ops", color: "orange" } },
      { route: "DELETE /boards/5/labels/7", body: undefined },
    ]);
  });

  it("restores archived cards", async () => {
    const { requests, dialog } = await openSettings({ "PATCH /cards/9": {} });
    await userEvent.click(dialog.getByRole("button", { name: "Restore Old card" }));
    expect(changesIn(requests)).toEqual([{ route: "PATCH /cards/9", body: { archived: false } }]);
  });

  it("deletes the board after confirming", async () => {
    window.location.hash = "#/boards/5";
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { requests, dialog } = await openSettings({ "DELETE /boards/5": {} });
    await userEvent.click(dialog.getByRole("button", { name: "Delete this board" }));
    await waitFor(() => expect(window.location.hash).toBe("#/"));
    expect(changesIn(requests)).toHaveLength(1);
  });

  it("lets a viewer leave but not manage", async () => {
    window.location.hash = "#/boards/5";
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { requests, dialog } = await openSettings({ "DELETE /boards/5/members/1": {} }, () => ({
      ...viewerBoard(),
      members: [
        { id: 1, username: "alice", displayName: "Alice Smith", role: "viewer" },
        { id: 2, username: "bob", displayName: "Bob Jones", role: "owner" },
      ],
    }));
    for (const name of ["Save board", "Add", "Restore Old card", "Delete this board"]) {
      expect(dialog.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    await userEvent.click(dialog.getByRole("button", { name: "Leave board" }));
    await waitFor(() => expect(window.location.hash).toBe("#/"));
    expect(changesIn(requests)).toHaveLength(1);
  });
});

describe("activity dialog", () => {
  it("lists recent changes and closes", async () => {
    await openBoard({ "GET /boards/5/activity": extras.activity });
    await userEvent.click(screen.getByRole("button", { name: "Activity" }));
    expect(await screen.findByText(/created it/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("assistant", () => {
  const ask = (text: string) =>
    userEvent.type(screen.getByLabelText("Chat message"), `${text}{Enter}`);

  it("shows the reply, what was skipped, and the updated board", async () => {
    let board = makeBoard();
    const requests = await openBoard(
      {
        "POST /boards/5/chat": () => {
          board = makeBoard({ cards: { ...board.cards, 1: makeCard(1, { title: "By AI" }) } });
          return { response: "Renamed it.", appliedCount: 1, skipped: ["No such label"], board };
        },
      },
      () => board
    );
    await ask("Rename it");
    expect(await screen.findByText(/Renamed it\.\s+Not done: No such label\./)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "By AI" })).toBeInTheDocument();

    await ask("Thanks");
    await waitFor(() => expect(changesIn(requests)).toHaveLength(2));
    expect(changesIn(requests)[1].body).toEqual({
      message: "Thanks",
      history: [
        { role: "user", content: "Rename it" },
        { role: "assistant", content: "Renamed it.\nNot done: No such label." },
      ],
    });
  });

  it("gives the message back when the assistant is unavailable", async () => {
    await openBoard({ "POST /boards/5/chat": fail(502, "The assistant is unavailable") });
    await ask("Hello");
    expect(await screen.findByRole("alert")).toHaveTextContent("The assistant is unavailable");
    await waitFor(() => expect(screen.getByLabelText("Chat message")).toHaveValue("Hello"));
    expect(screen.queryByText("You")).not.toBeInTheDocument();
  });

  it("can be hidden without losing a half-typed message", async () => {
    await openBoard();
    await userEvent.type(screen.getByLabelText("Chat message"), "Half");
    await userEvent.click(screen.getByRole("button", { name: "AI assistant" }));
    expect(screen.getByLabelText("Chat message")).not.toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "AI assistant" }));
    expect(screen.getByLabelText("Chat message")).toHaveValue("Half");
  });
});
