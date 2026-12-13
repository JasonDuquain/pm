import { expect, test } from "@playwright/test";

const login = async (page) => {
  await page.goto("/");
  await page.getByPlaceholder("user").fill("user");
  await page.getByPlaceholder("password").fill("password");
  await page.getByRole("button", { name: /sign in/i }).click();
};

const getColumnByTitle = (page, title: string) =>
  page.locator('[data-testid^="column-"]').filter({
    has: page.locator(`input[aria-label="Column title"][value="${title}"]`),
  });

test("loads the kanban board", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
});

test("adds a card to a column", async ({ page }) => {
  await login(page);
  const firstColumn = getColumnByTitle(page, "Backlog");
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Playwright card");
  await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  await expect(firstColumn.getByText("Playwright card").first()).toBeVisible();
});

test("moves a card between columns", async ({ page }) => {
  await login(page);
  const card = page.locator("article", { hasText: "Align roadmap themes" }).first();
  const targetColumn = getColumnByTitle(page, "Review");
  await expect(card).toBeVisible();
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + 120,
    { steps: 12 }
  );
  await page.mouse.up();
  await expect(targetColumn.getByText("Align roadmap themes")).toBeVisible();
});

test("deletes a card with the icon button", async ({ page }) => {
  await login(page);
  const title = `Delete me ${Date.now()}`;
  const column = getColumnByTitle(page, "Discovery");
  await column.getByRole("button", { name: /add a card/i }).click();
  await column.getByPlaceholder("Card title").fill(title);
  await column.getByRole("button", { name: /add card/i }).click();
  const deleteButton = column.locator(`button[aria-label="Delete ${title}"]`);
  await expect(deleteButton.locator("svg")).toBeVisible();
  await deleteButton.click();
  await expect(column.getByText(title)).toHaveCount(0);
});

test("uses the full width and resizes columns when the assistant is hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await login(page);
  const board = page.getByRole("region", { name: "Board columns" });
  const column = getColumnByTitle(page, "Backlog");
  await expect(column).toBeVisible();

  const boardOverflow = await board.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(boardOverflow).toBe(0);
  const widthWithChat = (await column.boundingBox())!.width;

  await page.getByRole("button", { name: "AI assistant" }).click();
  await expect(page.getByLabel("Chat message")).toBeHidden();
  expect((await board.boundingBox())!.width).toBe(1280);
  expect((await column.boundingBox())!.width).toBeGreaterThan(widthWithChat);
});

test("keeps a half-typed chat message when the board changes", async ({ page }) => {
  await login(page);
  await page.getByLabel("Chat message").fill("Draft message");
  const column = getColumnByTitle(page, "Backlog");
  await column.getByRole("button", { name: /add a card/i }).click();
  await column.getByPlaceholder("Card title").fill("Keeps the draft");
  await column.getByRole("button", { name: /add card/i }).click();
  await expect(column.getByText("Keeps the draft").first()).toBeVisible();
  await expect(page.getByLabel("Chat message")).toHaveValue("Draft message");
});
