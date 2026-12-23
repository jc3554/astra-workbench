// Keep the live T3 database out of the bridge. This process only reads exported snapshots.
import * as NodeChildProcess from "node:child_process";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import { connectors } from "./connectors.mjs";
import { createBridge, origin } from "./bridge.mjs";

const home = NodePath.join(NodeOS.homedir(), ".astra-workbench");
const dist = NodePath.join(home, "desktop");
const watch = NodeURL.fileURLToPath(new URL("./snapshot.mjs", import.meta.url));
if (process.argv.includes("--once")) {
  NodeChildProcess.execFileSync(process.execPath, [watch, "--once"], { stdio: "inherit" });
} else {
  NodeFS.mkdirSync(home, { recursive: true, mode: 0o700 });
  if (!NodeFS.existsSync(NodePath.join(dist, "astra.html")))
    throw Error("Build and install the Astra frontend with node workbench/install.mjs first.");
  const token = NodeCrypto.randomBytes(32).toString("hex");
  const server = createBridge({ home, token, sync: connectors({ ...process.env }) });
  // Keep connector secrets out of subprocess environments, including provider and Git tools.

  for (const name of ["NOTION_TOKEN", "NOTION_DATA_SOURCE_ID", "WHOOP_ACCESS_TOKEN"])
    delete process.env[name];
  server.on("error", (e) => {
    if (e.code === "EADDRINUSE") {
      console.error("Astra port is already in use. Close the previous launcher first.");
      process.exitCode = 1;
    } else throw e;
  });
  server.listen(47329, "127.0.0.1", () => {
    NodeFS.writeFileSync(NodePath.join(dist, "astra-local.json"), JSON.stringify({ token }), {
      mode: 0o600,
    });
    const child = NodeChildProcess.spawn(process.execPath, [watch], { stdio: "inherit" });
    child.on("exit", () => server.close());
    for (const sig of ["SIGINT", "SIGTERM"])
      process.on(sig, () => {
        child.kill();
        server.close();
      });
    process.on("exit", () => child.kill());
    console.log("Astra is running. Custom frontend directory:", dist);
    if (NodeOS.type() === "Darwin" && !process.argv.includes("--no-open"))
      NodeChildProcess.execFileSync("open", [origin + "/astra.html#" + token]);
  });
}
