import { expect, test, type Locator, type Page } from "@playwright/test";
import { addCard, column, expectCards, openNewBoard, saved } from "./helpers";

const ROADMAP = "Align roadmap themes";
const SIGNALS = "Gather customer signals";
const PROTOTYPE = "Prototype analytics view";

const card = (page: Page, title: string) => page.getByRole("group", { name: title, exact: true });

/** Drag a card to a point in the target, given as a fraction of its height. */
const drag = async (page: Page, source: Locator, target: Locator, yFraction: number) => {
  // Cards slide into place after a drop, so wait before measuring them.
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const from = (await source.boundingBox())!;
  const to = (await target.boundingBox())!;
  // Hold the card near its top, so that its own position is close to the pointer's.
  await page.mouse.move(from.x + from.width / 2, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height * yFraction, { steps: 12 });
  await saved(page, () => page.mouse.up());
};

test("drags cards within and between columns", async ({ page }) => {
  await openNewBoard(page);
  await expectCards(page, "Backlog", [ROADMAP, SIGNALS]);

  await test.step("down within a column", async () => {
    await drag(page, card(page, ROADMAP), card(page, SIGNALS), 0.7);
    await expectCards(page, "Backlog", [SIGNALS, ROADMAP]);
  });
  await test.step("up within a column", async () => {
    await drag(page, card(page, ROADMAP), card(page, SIGNALS), 0.3);
    await expectCards(page, "Backlog", [ROADMAP, SIGNALS]);
  });
  await test.step("before a card in another column", async () => {
    await drag(page, card(page, ROADMAP), card(page, PROTOTYPE), 0.2);
    await expectCards(page, "Discovery", [ROADMAP, PROTOTYPE]);
  });
  await test.step("after a card in another column", async () => {
    await drag(page, card(page, SIGNALS), card(page, PROTOTYPE), 0.8);
    await expectCards(page, "Discovery", [ROADMAP, PROTOTYPE, SIGNALS]);
  });
  await test.step("into an empty column", async () => {
    await drag(page, card(page, PROTOTYPE), column(page, "Backlog"), 0.5);
    await expectCards(page, "Backlog", [PROTOTYPE]);
  });

  await page.reload();
  await expectCards(page, "Backlog", [PROTOTYPE]);
  await expectCards(page, "Discovery", [ROADMAP, SIGNALS]);
});

test("moves a card with the keyboard", async ({ page }) => {
  await openNewBoard(page);
  await card(page, ROADMAP).focus();
  await page.keyboard.press("Space");
  await expect(page.locator("article.cursor-grabbing")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(300);
  await saved(page, () => page.keyboard.press("Space"));
  await expectCards(page, "Backlog", [SIGNALS, ROADMAP]);
});

test("edits a card, and finds it by filtering", async ({ page }) => {
  const { url } = await openNewBoard(page);
  await card(page, ROADMAP).getByRole("button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title", { exact: true }).fill("Plan Q3");
  await dialog.getByLabel("Priority").selectOption("urgent");
  await dialog.getByLabel("Due date").fill("2020-02-03");
  await dialog.getByLabel("Assignee").selectOption("Tester");
  await dialog.getByLabel("Feature").check();
  await dialog.getByLabel("New checklist item").fill("Ask sales");
  await dialog.getByRole("button", { name: "Add item" }).click();
  // Not check(), because the box is only ticked once the server has saved it.
  await dialog.getByLabel("Ask sales", { exact: true }).click();
  await expect(dialog.getByLabel("Ask sales", { exact: true })).toBeChecked();
  await dialog.getByLabel("New comment").fill("On it");
  await dialog.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(dialog.getByText("On it")).toBeVisible();
  await dialog.getByRole("button", { name: "Save card" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  const edited = card(page, "Plan Q3");
  for (const text of ["urgent", "Overdue: 3 Feb 2020", "Feature", "1/1"]) {
    await expect(edited.getByText(text)).toBeVisible();
  }
  await page.getByLabel("Filter by due date").selectOption("overdue");
  await expect(page.locator("article")).toHaveCount(1);

  await page.goto("/#/");
  await expect(page.getByText("1 overdue")).toBeVisible();
  await page.getByRole("link", { name: /Plan Q3/ }).click();
  await expect(page.getByRole("dialog").getByLabel("Title", { exact: true })).toHaveValue("Plan Q3");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(url);
});

test("adds, archives, restores and deletes a card", async ({ page }) => {
  await openNewBoard(page);
  await addCard(page, "Review", "Temporary");
  await card(page, "Temporary").getByRole("button").click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(card(page, "Temporary")).toHaveCount(0);

  await page.getByRole("button", { name: "Board settings" }).click();
  await page.getByRole("button", { name: "Restore Temporary" }).click();
  await expect(page.getByText("There are no archived cards.")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(card(page, "Temporary")).toBeVisible();

  page.on("dialog", (dialog) => dialog.accept());
  await card(page, "Temporary").getByRole("button").click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(card(page, "Temporary")).toHaveCount(0);
  await page.reload();
  await expectCards(page, "Review", ["QA micro-interactions"]);
});

test("manages columns", async ({ page }) => {
  await openNewBoard(page);
  await page.getByLabel("New column title").fill("Icebox");
  await page.keyboard.press("Enter");
  await expect(column(page, "Icebox")).toBeVisible();

  await page.getByRole("button", { name: "Settings for Icebox" }).click();
  await saved(page, () => page.getByRole("button", { name: "Move left" }).click());
  await page.getByLabel("Card limit (optional)").fill("2");
  await page.getByRole("button", { name: "Save column" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const title = column(page, "Discovery").getByLabel("Column title");
  await title.fill("Research");
  await saved(page, () => title.press("Enter"));
  await page.reload();
  await expect(column(page, "Icebox").getByLabel("0 cards, limit 2")).toBeVisible();
  const titles = page.getByLabel("Column title", { exact: true });
  await expect(titles).toHaveCount(6);
  expect(await titles.evaluateAll((inputs) => inputs.map((i) => (i as HTMLInputElement).value)))
    .toEqual(["Backlog", "Research", "In Progress", "Review", "Icebox", "Done"]);

  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Settings for Icebox" }).click();
  await page.getByRole("button", { name: "Delete column" }).click();
  await expect(column(page, "Icebox")).toHaveCount(0);
});

test("creates, renames and deletes boards", async ({ page }) => {
  await openNewBoard(page);
  await page.getByRole("link", { name: "Boards", exact: true }).click();
  await page.getByRole("button", { name: "New board" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Bugs");
  await page.getByLabel("Template").selectOption("bugs");
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(column(page, "Confirmed")).toBeVisible();

  await page.getByRole("button", { name: "Board settings" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Defects");
  await page.getByRole("button", { name: "Save board" }).click();
  await expect(page.getByRole("heading", { name: "Defects" })).toBeVisible();

  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete this board" }).click();
  await expect(page.getByRole("link", { name: /My Board/ })).toBeVisible();
  await expect(page.getByText("Defects")).toHaveCount(0);
});

test("fits the board beside the assistant, and uses the space when it is hidden", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await openNewBoard(page);
  const board = page.getByRole("region", { name: "Board columns" });
  const widthWithChat = (await column(page, "Backlog").boundingBox())!.width;
  await page.getByRole("button", { name: "AI assistant" }).click();
  await expect(page.getByLabel("Chat message")).toBeHidden();
  expect((await board.boundingBox())!.width).toBe(1440);
  expect((await column(page, "Backlog").boundingBox())!.width).toBeGreaterThan(widthWithChat);
  expect(await board.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test("has no sideways page scrolling on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const { url } = await openNewBoard(page);
  for (const path of [url, "/#/", "/#/account"]) {
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, path).toBe(0);
  }
});

test("shows the assistant's reply and changes, keeping a half-typed message", async ({ page }) => {
  const { boardId } = await openNewBoard(page);
  // The AI service is faked, but the change it makes is saved for real.
  await page.route("**/chat", async (route) => {
    const path = `/api/boards/${boardId}`;
    const before = await (await page.request.get(path)).json();
    await page.request.post("/api/cards", {
      data: { columnId: before.columns[0].id, title: "From the assistant" },
    });
    const board = await (await page.request.get(path)).json();
    await route.fulfill({
      json: { response: "Added it.", appliedCount: 1, skipped: [], board },
    });
  });
  await page.getByLabel("Chat message").fill("Add a card");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Added it.")).toBeVisible();
  await expect(card(page, "From the assistant")).toBeVisible();

  await page.getByLabel("Chat message").fill("Half");
  await addCard(page, "Discovery", "Another");
  await expect(page.getByLabel("Chat message")).toHaveValue("Half");
});
