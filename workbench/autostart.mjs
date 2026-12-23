import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

if (NodeOS.type() !== "Darwin") throw Error("This installer needs macOS.");
const home = NodeOS.homedir();
const base = NodePath.join(home, ".astra-workbench");
const runtime = NodePath.join(base, "runtime");
const label = "local.astra.workbench";
const agents = NodePath.join(home, "Library", "LaunchAgents");
const plist = NodePath.join(agents, label + ".plist");
const domain = "gui/" + process.getuid();
const command = NodeChildProcess.execFileSync;
const unload = () => {
  const service = domain + "/" + label;
  if (NodeChildProcess.spawnSync("/bin/launchctl", ["print", service]).status === 0)
    command("/bin/launchctl", ["bootout", service]);
};

if (process.argv.includes("--remove")) {
  unload();
  NodeFS.rmSync(plist, { force: true });
  console.log("Stopped automatic startup. Planner data and frontend retained.");
} else {
  if (!NodeFS.existsSync(NodePath.join(base, "desktop", "astra.html")))
    throw Error("Install the Astra frontend first.");
  const node = process.execPath;
  if (node.startsWith("/private/tmp/") || node.startsWith("/tmp/"))
    throw Error("Use a permanent Node installation, e.g. /usr/local/bin/node.");
  const source = NodeURL.fileURLToPath(new URL(".", import.meta.url));
  NodeFS.mkdirSync(agents, { recursive: true });
  const staging = NodeFS.mkdtempSync(NodePath.join(base, "runtime-"));
  try {
    // The job runs an installed copy, independent of future edits in a checkout.
    for (const file of [
      "start.mjs",
      "assistant.mjs",
      "snapshot.mjs",
      "bridge.mjs",
      "projects.mjs",
      "connectors.mjs",
      "planner.css",
      "planner.js",
      "index.html",
      "watch-t3.zsh",
    ])
      NodeFS.copyFileSync(NodePath.join(source, file), NodePath.join(staging, file));
    const config = {
      Label: label,
      ProgramArguments: ["/bin/zsh", "-f", NodePath.join(runtime, "watch-t3.zsh"), node],
      EnvironmentVariables: {
        PATH: [
          NodePath.dirname(node),
          "/opt/homebrew/bin",
          "/usr/local/bin",
          "/usr/bin",
          "/bin",
        ].join(":"),
      },
      LimitLoadToSessionType: "Aqua",
      RunAtLoad: true,
      KeepAlive: true,
      ProcessType: "Background",
    };
    const xml = command("/usr/bin/plutil", ["-convert", "xml1", "-o", "-", "--", "-"], {
      input: JSON.stringify(config),
    });
    unload();
    NodeFS.rmSync(runtime, { recursive: true, force: true });
    NodeFS.renameSync(staging, runtime);
    NodeFS.writeFileSync(plist, xml, { mode: 0o600 });
    command("/bin/launchctl", ["bootstrap", domain, plist]);
    console.log("Astra now follows T3 Code in this Mac login.");
  } finally {
    NodeFS.rmSync(staging, { recursive: true, force: true });
  }
}
