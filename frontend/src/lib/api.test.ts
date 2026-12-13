import { createBoard, fetchBoards, login, register, SESSION_ENDED, updateColumn } from "@/lib/api";
import { boardHref, parseRoute } from "@/lib/route";
import { fail, mockServer } from "@/test/fixtures";

describe("api", () => {
  it("sends JSON and returns the reply", async () => {
    const requests = mockServer({ "POST /boards": { id: 9 } });
    const board = { title: "New", description: "", template: "blank" } as const;
    expect(await createBoard(board)).toEqual({ id: 9 });
    expect(requests).toEqual([{ route: "POST /boards", body: board }]);
  });

  it("reports the server's message", async () => {
    mockServer({ "POST /auth/register": fail(409, "That username is taken") });
    await expect(register("bob", "Bob", "password")).rejects.toThrow("That username is taken");
  });

  it("names the invalid field", async () => {
    const invalid = (field: string) => fail(422, [{ loc: ["body", field], msg: "Too big" }]);
    mockServer({
      "PATCH /columns/1": invalid("wipLimit"),
      "POST /boards": invalid("title"),
      "POST /auth/register": invalid("username"),
    });
    await expect(updateColumn(1, { wipLimit: 1000 })).rejects.toThrow("Card limit: Too big");
    await expect(
      createBoard({ title: "", description: "", template: "blank" })
    ).rejects.toThrow("Title: Too big");
    await expect(register("b", "Bob", "password")).rejects.toThrow("Usernames need 3 to 32");
  });

  it("copes with errors that are not JSON, and with no connection", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(new Response("<html>", { status: 500 }));
    await expect(fetchBoards("2026-01-01")).rejects.toThrow("Something went wrong");
    fetchSpy.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(fetchBoards("2026-01-01")).rejects.toThrow("Unable to reach the server");
  });

  it("announces that the session ended, but not for a failed login", async () => {
    const handleEnded = vi.fn();
    window.addEventListener(SESSION_ENDED, handleEnded);
    mockServer({
      "POST /auth/login": fail(401, "Incorrect username or password"),
      "GET /boards": fail(401, "Please sign in"),
    });
    await expect(login("a", "b")).rejects.toThrow("Incorrect");
    expect(handleEnded).not.toHaveBeenCalled();
    await expect(fetchBoards("2026-01-01")).rejects.toThrow("Please sign in");
    expect(handleEnded).toHaveBeenCalledOnce();
    window.removeEventListener(SESSION_ENDED, handleEnded);
  });
});

describe("parseRoute", () => {
  it.each([
    ["", { page: "boards" }],
    ["#/", { page: "boards" }],
    ["#/nonsense", { page: "boards" }],
    ["#/account", { page: "account" }],
    ["#/admin", { page: "admin" }],
    [boardHref(5), { page: "board", boardId: 5, cardId: null }],
    [boardHref(5, 9), { page: "board", boardId: 5, cardId: 9 }],
  ])("reads %s", (hash, expected) => {
    expect(parseRoute(hash)).toEqual(expected);
  });
});
