import { execSync } from "node:child_process";

/** Stopping "docker run" does not always stop the container, so remove it here. */
export default function teardown() {
  execSync("docker rm -f pm-app-e2e", { stdio: "ignore" });
}
