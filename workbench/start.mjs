import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join, basename } from "node:path";
const source = join(
  process.env.T3CODE_HOME || join(homedir(), ".t3"),
  "userdata",
);
const output = join(homedir(), ".astra-workbench");
mkdirSync(output, { recursive: true, mode: 0o700 });
function publish(name, content) {
  const file = join(output, name);
  writeFileSync(file + ".tmp", content, { mode: 0o600 });
  renameSync(file + ".tmp", file);
}
function diagnostics(path) {
  try {
    const status = execFileSync(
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
function snapshot() {
  const env = readFileSync(join(source, "environment-id"), "utf8").trim();
  const db = new DatabaseSync(join(source, "statev2.sqlite"), {
    readOnly: true,
  });
  let rows;
  try {
    db.exec("PRAGMA query_only=ON; PRAGMA busy_timeout=1000; BEGIN");
    rows = db
      .prepare(
        `select t.thread_id id,t.title,t.updated_at updated,t.archived_at archived,
 p.title project,p.workspace_root root,json_extract(t.payload_json,'$.worktreePath') folder,
 json_extract(t.payload_json,'$.settledAt') settled,
 coalesce(json_extract(r.payload_json,'$.modelSelection.model'),json_extract(t.payload_json,'$.modelSelection.model'),t.default_provider) model,
 r.status, (select count(*) from orchestration_v2_projection_runtime_requests q where q.thread_id=t.thread_id and q.status='pending') pending,
 (select substr(json_extract(m.payload_json,'$.text'),1,520) from orchestration_v2_projection_messages m where m.thread_id=t.thread_id and role='assistant' and streaming=0 and length(trim(json_extract(m.payload_json,'$.text')))>0 order by created_at desc limit 1) note
 from orchestration_v2_projection_threads t join projection_projects p using(project_id)
 left join orchestration_v2_projection_runs r on r.run_id=(select run_id from orchestration_v2_projection_runs where thread_id=t.thread_id order by ordinal desc limit 1)
 where t.deleted_at is null and p.deleted_at is null order by t.updated_at desc`,
      )
      .all();
    const runs = db
      .prepare(
        `select thread_id id,status,requested_at time from orchestration_v2_projection_runs where requested_at >= datetime('now','-8 days')`,
      )
      .all();
    for (const row of rows) {
      row.link =
        "t3code://threads/" + [env, row.id].map(encodeURIComponent).join("/");
      row.runs = runs.filter((r) => r.id === row.id);
      if (row.folder && row.root.includes("/scratch")) {
        row.root = row.folder;
        row.project = basename(row.folder);
      }
    }
  } finally {
    db.close();
  }
  const git = {};
  for (const path of new Set(
    rows.filter((t) => !t.archived).map((t) => t.folder || t.root),
  ))
    git[path] = diagnostics(path);
  return { rows, git, time: Date.now() };
}
function refresh() {
  try {
    const data = snapshot();
    publish("snapshot.js", "window.receive(" + JSON.stringify(data) + ")");
    console.log(
      "Synced",
      data.rows.length,
      "sessions",
      new Date().toLocaleTimeString(),
    );
  } catch (e) {
    console.error("Snapshot failed:", e.message);
    if (process.argv.includes("--once")) process.exitCode = 1;
  }
}
for (const file of ["planner.css", "planner.js", "index.html"])
  publish(file, readFileSync(new URL(file, import.meta.url)));
refresh();
if (!process.argv.includes("--once")) {
  if (process.platform === "darwin")
    execFileSync("open", [join(output, "index.html")]);
  setInterval(refresh, 15000);
}
