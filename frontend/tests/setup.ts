import { request, type FullConfig } from "@playwright/test";
import { ADMIN, PASSWORD } from "./helpers";

/** Register the admin before any test runs, because the first user to register becomes one. */
export default async function setup(config: FullConfig) {
  const context = await request.newContext({ baseURL: config.projects[0].use.baseURL });
  const response = await context.post("/api/auth/register", {
    data: { username: ADMIN, displayName: "Ada Admin", password: PASSWORD },
  });
  if (!response.ok()) {
    throw new Error(`Unable to register the admin: ${await response.text()}`);
  }
  await context.dispose();
}
