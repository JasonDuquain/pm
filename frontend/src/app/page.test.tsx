import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "@/app/page";
import type { AdminUser, AssignedCard, BoardSummary } from "@/lib/api";
import { addDays, getToday } from "@/lib/kanban";
import { changesIn, fail, makeBoard, mockServer, user } from "@/test/fixtures";

const summary: BoardSummary = {
  id: 5,
  title: "Launch plan",
  description: "Everything for launch",
  role: "owner",
  memberCount: 2,
  cardCount: 8,
  doneCount: 2,
  overdueCount: 1,
};

const assigned: AssignedCard = {
  id: 1,
  title: "Write copy",
  priority: "high",
  dueDate: addDays(getToday(), -400),
  columnTitle: "Backlog",
  boardId: 5,
  boardTitle: "Launch plan",
};

const signedIn = {
  "GET /auth/me": user,
  "GET /boards": [summary],
  "GET /my-cards": [assigned],
};

const signedOut = { ...signedIn, "GET /auth/me": fail(401, "Please sign in") };

const admin = { ...user, isAdmin: true };

const openAt = (hash: string, replies: Record<string, unknown>) => {
  window.location.hash = hash;
  const requests = mockServer(replies);
  render(<Home />);
  return requests;
};

describe("signing in", () => {
  const fillIn = async (fields: Record<string, string>) => {
    for (const [label, value] of Object.entries(fields)) {
      await userEvent.type(screen.getByLabelText(label), value);
    }
  };

  it("signs in and shows the boards", async () => {
    const requests = openAt("", { ...signedOut, "POST /auth/login": user });
    expect(await screen.findByText("Welcome back")).toBeInTheDocument();
    await fillIn({ Username: " alice ", Password: " secret " });
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Boards" })).toBeInTheDocument();
    expect(changesIn(requests)[0].body).toEqual({ username: "alice", password: " secret " });
  });

  it("shows why signing in failed, and allows another try", async () => {
    openAt("", { ...signedOut, "POST /auth/login": fail(401, "Incorrect username or password") });
    await screen.findByText("Welcome back");
    await fillIn({ Username: "alice", Password: "wrong" });
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect username or password");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("creates an account", async () => {
    const requests = openAt("", { ...signedOut, "POST /auth/register": user });
    await userEvent.click(await screen.findByRole("button", { name: "Create an account" }));
    await fillIn({
      Username: "alice",
      Name: "Alice Smith",
      "Password (at least 8 characters)": "long-enough",
    });
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("heading", { name: "Boards" })).toBeInTheDocument();
    expect(changesIn(requests)[0].body).toEqual({
      username: "alice",
      displayName: "Alice Smith",
      password: "long-enough",
    });
  });

  it("offers to try again when the server cannot be reached", async () => {
    let isDown = true;
    openAt("", { ...signedIn, "GET /auth/me": () => (isDown ? fail(500, "Down")() : user) });
    expect(await screen.findByText("Unable to connect")).toBeInTheDocument();
    isDown = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Boards" })).toBeInTheDocument();
  });

  it("signs out", async () => {
    const requests = openAt("", { ...signedIn, "POST /auth/logout": {} });
    await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
    expect(await screen.findByText("Welcome back")).toBeInTheDocument();
    expect(changesIn(requests)[0].route).toBe("POST /auth/logout");
  });

  it("returns to the sign-in screen when the session ends", async () => {
    openAt("", { ...signedIn, "GET /boards": fail(401, "Please sign in") });
    expect(await screen.findByText("Welcome back")).toBeInTheDocument();
  });
});

describe("boards page", () => {
  it("summarises boards and lists assigned cards", async () => {
    openAt("", signedIn);
    const tile = await screen.findByRole("link", { name: /Everything for launch/ });
    expect(tile).toHaveAttribute("href", "#/boards/5");
    expect(tile).toHaveTextContent("2 of 8 done");
    expect(tile).toHaveTextContent("1 overdue");
    const card = screen.getByRole("link", { name: /Write copy/ });
    expect(card).toHaveAttribute("href", "#/boards/5/cards/1");
    expect(card).toHaveTextContent("Overdue");
  });

  it("says when there is nothing to show", async () => {
    openAt("", { ...signedIn, "GET /boards": [], "GET /my-cards": [] });
    expect(await screen.findByText(/no boards yet/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing to do/)).toBeInTheDocument();
  });

  it("shows why boards could not be loaded", async () => {
    openAt("", { ...signedIn, "GET /boards": fail(500, "Database is busy") });
    expect(await screen.findByText("Database is busy")).toBeInTheDocument();
  });

  it("creates a board and opens it", async () => {
    const requests = openAt("", {
      ...signedIn,
      "POST /boards": { id: 5 },
      "GET /boards/5": makeBoard(),
    });
    await userEvent.click(await screen.findByRole("button", { name: "New board" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Title"), "Launch plan");
    await userEvent.selectOptions(dialog.getByLabelText("Template"), "sprint");
    await userEvent.click(dialog.getByRole("button", { name: "Create board" }));
    expect(await screen.findByTestId("column-10")).toBeInTheDocument();
    expect(changesIn(requests)[0].body).toEqual({
      title: "Launch plan",
      description: "",
      template: "sprint",
    });
  });

  it("shows why a board could not be created", async () => {
    openAt("", { ...signedIn, "POST /boards": fail(400, "Too many boards") });
    await userEvent.click(await screen.findByRole("button", { name: "New board" }));
    await userEvent.type(screen.getByLabelText("Title"), "One more{Enter}");
    expect(await screen.findByText("Too many boards")).toBeInTheDocument();
  });
});

describe("links", () => {
  it("opens a board, and the boards page when going back", async () => {
    openAt("#/boards/5", { ...signedIn, "GET /boards/5": makeBoard() });
    expect(await screen.findByTestId("column-10")).toBeInTheDocument();
    act(() => {
      window.location.hash = "#/";
    });
    expect(await screen.findByRole("heading", { name: "Boards" })).toBeInTheDocument();
  });
});

describe("account page", () => {
  const form = (name: string) => within(screen.getByRole("form", { name }));

  it("changes the name shown in the header", async () => {
    openAt("#/account", { ...signedIn, "PATCH /auth/me": { ...user, displayName: "Al" } });
    const name = await screen.findByLabelText("Name");
    expect(name).toHaveValue("Alice Smith");
    await userEvent.clear(name);
    await userEvent.type(name, "Al{Enter}");
    expect(await screen.findByRole("link", { name: "Al" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Profile saved.");
    expect(screen.getByLabelText("Name")).toHaveValue("Al");
  });

  it("changes the password", async () => {
    const requests = openAt("#/account", { ...signedIn, "POST /auth/password": {} });
    await userEvent.type(await screen.findByLabelText("Current password"), "old-password");
    const change = form("Change password");
    await userEvent.type(change.getByLabelText(/^New password/), "new-password");
    await userEvent.click(change.getByRole("button"));
    expect(await change.findByRole("status")).toHaveTextContent("Password changed");
    expect(changesIn(requests)[0].body).toEqual({
      currentPassword: "old-password",
      newPassword: "new-password",
    });
  });

  it("deletes the account only after confirming", async () => {
    const requests = openAt("#/account", {
      ...signedIn,
      "POST /auth/delete-account": fail(400, "Your password is incorrect"),
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await screen.findByRole("heading", { name: "Account" });
    const remove = form("Delete account");
    await userEvent.type(remove.getByLabelText(/Confirm/), "secret");
    await userEvent.click(remove.getByRole("button"));
    expect(changesIn(requests)).toEqual([]);

    confirm.mockReturnValue(true);
    await userEvent.type(remove.getByLabelText(/Confirm/), "wrong");
    await userEvent.click(remove.getByRole("button"));
    expect(await remove.findByRole("alert")).toHaveTextContent("Your password is incorrect");

    mockServer({ ...signedIn, "POST /auth/delete-account": {} });
    await userEvent.click(remove.getByRole("button"));
    expect(await screen.findByText("Welcome back")).toBeInTheDocument();
  });
});

describe("users page", () => {
  const bob: AdminUser = {
    id: 2,
    username: "bob",
    displayName: "Bob Jones",
    isAdmin: false,
    isActive: true,
    boardCount: 3,
  };
  const asAdmin = {
    ...signedIn,
    "GET /auth/me": admin,
    "GET /admin/users": [{ ...admin, boardCount: 1 }, bob],
  };

  it("is only for admins", async () => {
    openAt("#/admin", signedIn);
    expect(await screen.findByRole("heading", { name: "Boards" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Users" })).not.toBeInTheDocument();
  });

  it("changes access, but not your own", async () => {
    const requests = openAt("#/admin", { ...asAdmin, "PATCH /admin/users/2": bob });
    await userEvent.click(await screen.findByLabelText("Bob Jones is an admin"));
    await userEvent.click(screen.getByLabelText("Bob Jones is active"));
    expect(changesIn(requests).map(({ body }) => body)).toEqual([
      { isAdmin: true },
      { isActive: false },
    ]);
    expect(screen.getByLabelText("Alice Smith is an admin")).toBeDisabled();
    expect(screen.getByText("This is you")).toBeInTheDocument();
  });

  it("resets a password", async () => {
    const requests = openAt("#/admin", { ...asAdmin, "POST /admin/users/2/password": {} });
    await userEvent.click(await screen.findByRole("button", { name: "Reset password" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText(/^New password/), "brand-new-pass{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(changesIn(requests)[0].body).toEqual({ password: "brand-new-pass" });
  });

  it("deletes a user after confirming, and shows errors", async () => {
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const requests = openAt("#/admin", {
      ...asAdmin,
      "DELETE /admin/users/2": fail(404, "User not found"),
    });
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(changesIn(requests)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("User not found");
  });
});
