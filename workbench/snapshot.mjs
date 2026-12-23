import { claudeSessions, sessionTarget } from "./projects.mjs";
import * as NodeSqlite from "node:sqlite";
import * as NodeFS from "node:fs";
import * as NodeChildProcess from "node:child_process";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
const source = NodePath.join(
  process.env.T3CODE_HOME || NodePath.join(NodeOS.homedir(), ".t3"),
  "userdata",
);
const output = NodePath.join(NodeOS.homedir(), ".astra-workbench");
NodeFS.mkdirSync(output, { recursive: true, mode: 0o700 });
function publish(name, content) {
  const file = NodePath.join(output, name);
  NodeFS.writeFileSync(file + ".tmp", content, { mode: 0o600 });
  NodeFS.renameSync(file + ".tmp", file);
}
function diagnostics(path) {
  try {
    const status = NodeChildProcess.execFileSync(
      "/usr/bin/git",
      [
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.untrackedCache=false",
        "status",
        "--porcelain=v1",
        "--branch",
        "-z",
      ],
      {
        cwd: path,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 1800,
      },
    ).split("\0");
    const branch = status.shift().slice(3);
    let changed = 0,
      conflicts = 0;
    for (let i = 0; i < status.length - 1; i++) {
      const code = status[i].slice(0, 2);
      if (/U|AA|DD/.test(code)) conflicts++;
      if (/[RC]/.test(code)) i++;
      changed++;
    }
    return { branch, changed, conflicts };
  } catch {
    return null;
  }
}
export function snapshot() {
  const env = NodeFS.readFileSync(NodePath.join(source, "environment-id"), "utf8").trim();
  const db = new NodeSqlite.DatabaseSync(NodePath.join(source, "statev2.sqlite"), {
    readOnly: true,
  });
  let rows;
  try {
    db.exec("PRAGMA query_only=ON; PRAGMA busy_timeout=1000; BEGIN");
    rows = db
      .prepare(
        `select t.thread_id id,t.title,t.updated_at updated,t.archived_at archived,
 pt.driver, json_extract(pt.payload_json,'$.nativeThreadRef.nativeId') nativeId,
 json_extract(pt.payload_json,'$.nativeThreadRef.strength') strength,
 r.run_id runId, t.runtime_mode permissions,
 (select payload_json from orchestration_v2_projection_plans pl where pl.thread_id=t.thread_id and kind='todo_list' and status='active' order by rowid desc limit 1) todo,
 p.title project,p.workspace_root root,json_extract(t.payload_json,'$.worktreePath') folder,
 json_extract(t.payload_json,'$.settledAt') settled,
 coalesce(json_extract(r.payload_json,'$.modelSelection.model'),json_extract(t.payload_json,'$.modelSelection.model'),t.default_provider) model,
 r.status, (select count(*) from orchestration_v2_projection_runtime_requests q where q.thread_id=t.thread_id and q.status='pending') pending,
 (select substr(json_extract(m.payload_json,'$.text'),1,520) from orchestration_v2_projection_messages m where m.thread_id=t.thread_id and role='assistant' and streaming=0 and length(trim(json_extract(m.payload_json,'$.text')))>0 order by created_at desc limit 1) note
 from orchestration_v2_projection_threads t join projection_projects p using(project_id)
 left join orchestration_v2_projection_provider_threads pt on pt.provider_thread_id=t.active_provider_thread_id and pt.thread_id=t.thread_id
 left join orchestration_v2_projection_runs r on r.run_id=(select run_id from orchestration_v2_projection_runs where thread_id=t.thread_id order by ordinal desc limit 1)
 where t.deleted_at is null and p.deleted_at is null order by t.updated_at desc`,
      )
      .all();
    const runs = db
      .prepare(
        `select thread_id id,status,requested_at time from orchestration_v2_projection_runs where requested_at >= datetime('now','-8 days')`,
      )
      .all();
    const mapped = claudeSessions();
    for (const row of rows) {
      row.target = sessionTarget(row, mapped);
      row.nextStep = JSON.parse(row.todo ?? "null")?.steps?.find(
        (step) => step.status === "pending",
      )?.text;
      delete row.todo;
      row.link = "t3code://threads/" + [env, row.id].map(encodeURIComponent).join("/");
      row.runs = runs.filter((r) => r.id === row.id);
      if (row.folder && row.root.includes("/scratch")) {
        row.root = row.folder;
        row.project = NodePath.basename(row.folder);
      }
    }
  } finally {
    db.close();
  }
  const git = {};
  for (const path of new Set(rows.filter((t) => !t.archived).map((t) => t.folder || t.root)))
    git[path] = diagnostics(path);
  return { rows, git, time: Date.now() };
}
function refresh() {
  try {
    const data = snapshot();
    publish("sessions.json", JSON.stringify(data));
    publish("snapshot.js", "window.receive(" + JSON.stringify(data) + ")");
    console.log("Synced", data.rows.length, "sessions", new Date().toLocaleTimeString());
  } catch (e) {
    console.error("Snapshot failed:", e.message);
    if (process.argv.includes("--once")) process.exitCode = 1;
  }
}
for (const file of ["planner.css", "planner.js", "index.html"])
  publish(file, NodeFS.readFileSync(new URL(file, import.meta.url)));
refresh();
if (!process.argv.includes("--once")) {
  setInterval(refresh, 15000);
}
