import * as NodeCrypto from "node:crypto";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeFS from "node:fs";

const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function sessionTarget(row, claudeIds = new Map()) {
  const id = row.nativeId;
  if (row.strength !== "strong" || !uuid.test(id)) return null;
  if (row.driver === "codex")
    return { app: "ChatGPT", url: "codex://threads/" + id, resume: "codex resume " + id };
  if (row.driver === "claudeAgent") {
    const local = claudeIds.get(id);
    const url =
      local && /^local_[a-zA-Z0-9-]{1,64}$/.test(local)
        ? "claude://code/continue?session=" + local
        : null;
    return { app: "Claude", url, resume: "claude --resume " + id };
  }
  if (row.driver === "antigravity")
    return { app: "Antigravity", url: null, resume: "agy --conversation " + id };
  return null;
}
export function claudeSessions() {
  const ids = new Map();
  const root = NodePath.join(
    NodeOS.homedir(),
    "Library/Application Support/Claude/claude-code-sessions",
  );
  if (!NodeFS.existsSync(root)) return ids;
  for (const file of NodeFS.globSync("*/*/local_*.json", { cwd: root })) {
    try {
      const { cliSessionId } = JSON.parse(NodeFS.readFileSync(NodePath.join(root, file), "utf8"));
      if (cliSessionId) ids.set(cliSessionId, NodePath.basename(file, ".json"));
    } catch {
      /* Unreadable or incomplete session. */
    }
  }
  return ids;
}
export function suggest(row, git) {
  if (row.archived || row.settled) return null;
  const name = row.title.slice(0, 95);
  if (row.pending)
    return { why: "Waiting for input", text: "Review the pending question in “" + name + "”" };
  if (row.status === "failed" || row.status === "error")
    return {
      why: "Last run failed",
      text: "Diagnose the failure in “" + name + "” and propose a fix.",
    };
  if (row.nextStep) return { why: "Pending plan step", text: row.nextStep.slice(0, 500) };
  if (git?.conflicts)
    return {
      why: "Merge conflicts",
      text:
        "Review the " +
        git.conflicts +
        " unresolved conflicts in “" +
        name +
        "” and suggest resolutions.",
    };
  if (git?.changed)
    return {
      why: git.changed + " changed files",
      text:
        "Review the local changes for “" + name + "” and flag any regressions or missing tests.",
    };
  if (["running", "queued", "starting"].includes(row.status))
    return {
      why: "In progress",
      text: "After the current run, verify the result for “" + name + "” and list remaining work.",
    };
  return {
    why: "Open session",
    text:
      "Check the progress of “" +
      name +
      "” against its original goal and identify the next unfinished step.",
  };
}
export function projects(snapshot, ids) {
  return snapshot.rows
    .filter((r) => !r.archived)
    .map((r) => {
      const git = snapshot.git[r.folder || r.root];
      return {
        id: r.id,
        key: NodeCrypto.createHash("sha256").update(r.id).digest("hex").slice(0, 32),
        title: r.title,
        model: r.model,
        project: r.project,
        note: r.note,
        status: r.status,
        updated: r.updated,
        runId: r.runId,
        permissions: r.permissions,
        pending: r.pending,
        git,
        link: r.link,
        target: r.target ?? sessionTarget(r, ids),
        suggestion: suggest(r, git),
      };
    });
}
