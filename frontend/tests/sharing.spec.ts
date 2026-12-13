import { expect, test } from "@playwright/test";
import { addCard, ADMIN, column, openNewBoard, PASSWORD, registerUser, saved } from "./helpers";

test("two people work on a shared board", async ({ page, browser, baseURL }) => {
  const { url } = await openNewBoard(page, "Olive Owner");
  const guestContext = await browser.newContext({ baseURL });
  const guest = await guestContext.newPage();
  const guestName = await registerUser(guest.request, "Gus Guest");

  await guest.goto(url);
  await expect(guest.getByText(/no longer have access/)).toBeVisible();

  await page.getByRole("button", { name: "Board settings" }).click();
  await page.getByLabel("Username to add").fill(guestName);
  await page.getByLabel("Role", { exact: true }).selectOption("viewer");
  await page.getByRole("form", { name: "Add a person" }).getByRole("button").click();
  await expect(page.getByLabel("Role for Gus Guest")).toHaveValue("viewer");

  await guest.getByRole("button", { name: "Try again" }).click();
  await expect(column(guest, "Backlog")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Add a card" })).toHaveCount(0);

  await saved(page, () => page.getByLabel("Role for Gus Guest").selectOption("editor"));
  await guest.reload();
  await addCard(guest, "Backlog", "Added by Gus");

  // The owner's page picks up the change on its own.
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(column(page, "Backlog").getByText("Added by Gus")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Activity" }).click();
  await expect(page.getByRole("dialog")).toContainText("Gus Guest created “Added by Gus”");
  await guestContext.close();
});

test("an admin disables a user", async ({ page, request }) => {
  const username = await registerUser(request, "Dana Disabled");
  await page.goto("/");
  await page.getByLabel("Username").fill(ADMIN);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Users" }).click();

  const active = page.getByRole("row", { name: username }).getByLabel("Dana Disabled is active");
  await active.click();
  await expect(active).not.toBeChecked();
  const login = await request.post("/api/auth/login", { data: { username, password: PASSWORD } });
  expect(login.status()).toBe(403);
});
