import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
const source = NodeURL.fileURLToPath(new URL("../apps/web/dist", import.meta.url));
const home = NodePath.join(NodeOS.homedir(), ".astra-workbench");
if (!NodeFS.existsSync(NodePath.join(source, "astra.html")))
  throw Error("Run vp build inside apps/web first");
NodeFS.mkdirSync(home, { recursive: true, mode: 0o700 });
const dist = NodePath.join(home, "desktop");
const staging = dist + ".staging";
NodeFS.rmSync(staging, { force: true, recursive: true });
NodeFS.cpSync(source, staging, { recursive: true });
// Only this installed custom frontend should take over the desktop landing page.
const entry = NodePath.join(staging, "index.html");
NodeFS.writeFileSync(
  entry,
  NodeFS.readFileSync(entry, "utf8").replace("<html ", "<html data-astra-workbench "),
);
if (NodeFS.existsSync(NodePath.join(dist, "astra-local.json")))
  NodeFS.cpSync(
    NodePath.join(dist, "astra-local.json"),
    NodePath.join(staging, "astra-local.json"),
  );
NodeFS.rmSync(dist, { force: true, recursive: true });
NodeFS.renameSync(staging, dist);
console.log("Installed", dist);
