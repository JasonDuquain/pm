import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const ADMIN = "e2e-admin";
export const PASSWORD = "correct-horse";

let userCount = 0;

/** Register a new user, with their own starter board, so that tests do not affect each other. */
export const registerUser = async (request: APIRequestContext, name = "Tester") => {
  const username = `e2e-${Date.now().toString(36)}-${process.pid}-${userCount++}`;
  const response = await request.post("/api/auth/register", {
    data: { username, displayName: name, password: PASSWORD },
  });
  expect(response.status()).toBe(201);
  return username;
};

/** Sign in as a new user and open their starter board. Returns its URL and their username. */
export const openNewBoard = async (page: Page, name?: string) => {
  const username = await registerUser(page.request, name);
  const [board] = await (await page.request.get("/api/boards")).json();
  const url = `/#/boards/${board.id}`;
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "My Board" })).toBeVisible();
  return { username, url, boardId: board.id as number };
};

export const column = (page: Page, title: string) =>
  page.locator('[data-testid^="column-"]').filter({
    has: page.locator(`input[aria-label="Column title"][value="${title}"]`),
  });

/** The titles of the cards in a column, in order. */
export const expectCards = (page: Page, columnTitle: string, titles: string[]) =>
  expect(column(page, columnTitle).locator("article h3")).toHaveText(titles);

export const addCard = async (page: Page, columnTitle: string, title: string) => {
  const target = column(page, columnTitle);
  await target.getByRole("button", { name: "Add a card" }).click();
  await target.getByPlaceholder("Card title").fill(title);
  await target.getByRole("button", { name: "Add card" }).click();
  await expect(target.getByRole("button", { name: title })).toBeVisible();
};

/** Run an action that saves a change, and wait for the server to accept it. */
export const saved = async (page: Page, action: () => Promise<unknown>) => {
  const response = page.waitForResponse((item) => item.request().method() === "PATCH");
  await action();
  expect((await response).ok()).toBe(true);
};
