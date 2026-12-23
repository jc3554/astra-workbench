import * as NodeHttp from "node:http";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import { connectors } from "./connectors.mjs";
import { projects } from "./projects.mjs";
import { askAssistant } from "./assistant.mjs";
export const origin = "http://127.0.0.1:47329";
const origins = new Set([origin, "t3code://app", "t3code-dev://app"]);
const media = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".woff2": "font/woff2",
  ".svg": "image/svg",
  ".png": "image/png",
};
const call = (file, args, stdin) =>
  new Promise((resolve, reject) => {
    const child = NodeChildProcess.execFile(
      file,
      args,
      { timeout: 20000, maxBuffer: 2 ** 20 },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
    child.stdin.on("error", () => {});
    child.stdin.end(stdin);
  });
export async function sendTask(row, text, run = call) {
  const cli = NodePath.join(NodeOS.homedir(), ".t3/bin/t3");
  const { thread } = JSON.parse(
    await run(cli, ["thread", "show", "--json", "--messages", "1", row.id]),
  );
  if (
    thread.threadId !== row.id ||
    thread.pendingRequestCount !== 0 ||
    thread.activeRunId ||
    thread.archived ||
    thread.latestRunId !== row.runId ||
    thread.runtimeMode !== row.permissions ||
    thread.model !== row.model
  )
    throw Error("Session changed or busy");
  await run(cli, ["thread", "send", "--json", row.id, "-"], text);
}
const validId = (x) => typeof x === "string" && /^[\w-]{1,100}$/.test(x);
const validText = (x) => typeof x === "string" && x.trim() && x.length <= 500;
export function validPlan(p) {
  if (
    p?.version !== 1 ||
    !Array.isArray(p.sections) ||
    !p.sections.length ||
    !Array.isArray(p.blocks)
  )
    return false;
  const ids = new Set(p.sections.map((s) => s?.id));
  return (
    ids.size === p.sections.length &&
    p.sections.every((s) => validId(s?.id) && validText(s.name)) &&
    new Set(p.blocks.map((b) => b?.id)).size === p.blocks.length &&
    p.blocks.every(
      (b) =>
        validId(b?.id) &&
        ids.has(b.section) &&
        validText(b.text) &&
        validId(b.source) &&
        typeof b.done === "boolean" &&
        ["goal", "reminder"].includes(b.kind) &&
        /^\d{4}-\d{2}-\d{2}$/.test(b.date) &&
        !Number.isNaN(Date.parse(b.date)) &&
        new Date(b.date).toISOString().slice(0, 10) === b.date &&
        typeof b.time === "string" &&
        (b.time === "" || (b.kind === "reminder" && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time))),
    )
  );
}
export function calendarDraft(task) {
  const start = new Date(task.date + "T" + (task.time || "12:00") + ":00Z");
  const end = new Date(start.getTime() + (task.time ? 15 : 24 * 60) * 60000);
  // Floating local times keep the selected wall clock time in the Calendar editor.
  const format = (d) =>
    d
      .toISOString()
      .replace(/[-:]/g, "")
      .slice(0, task.time ? 15 : 8);
  const url = new URL("https://calendar.google.com/calendar/render");
  url.search = new URLSearchParams({
    action: "TEMPLATE",
    text: "Personal reminder",
    details: task.text,
    dates: format(start) + "/" + format(end),
    trp: "false",
    visibility: "private",
  });
  return url.href;
}

export function createBridge({
  home,
  token,
  send = sendTask,
  advise = askAssistant,
  sync = connectors(),
  open = (url) => call("/usr/bin/open", [url]),
}) {
  const saved = NodePath.join(home, "daily.json");
  const read = (f) => JSON.parse(NodeFS.readFileSync(f, "utf8"));
  let state = NodeFS.existsSync(saved)
    ? read(saved)
    : {
        revision: "new",
        plan: {
          version: 1,
          sections: ["Personal", "School", "Work"].map((name) => ({
            name,
            id: name.toLowerCase(),
          })),
          blocks: [],
        },
      };
  let lastSnapshot,
    rows = [],
    links,
    lastSync = 0,
    loading;
  const sent = new Set();
  let planning = false;
  return NodeHttp.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
    );
    const reply = (status, value) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    };
    const fail = (status, message) => reply(status, { error: message });
    if (req.headers.host !== new URL(origin).host) return fail(403, "Wrong host");
    try {
      const path = req.url;
      if (path === "/favicon.ico") {
        res.writeHead(204);
        return res.end();
      }
      if (
        req.method === "GET" &&
        (path === "/astra.html" || /^\/assets\/[\w.-]+$/.test(path)) &&
        media[NodePath.extname(path)]
      ) {
        const file = NodeFS.readFileSync(NodePath.join(home, "desktop", path));
        res.writeHead(200, { "Content-Type": media[NodePath.extname(path)] });
        return res.end(file);
      }
      // T3's production Electron window removes its synthetic Origin and Sec-Fetch-*.
      // Keep the explicit desktop CORS response and require the launch token on every POST.
      const caller = req.headers.origin ?? "t3code://app";
      if (!origins.has(caller)) return fail(403, "Origin denied");
      res.setHeader("Access-Control-Allow-Origin", caller);
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "POST");
      if (req.method === "OPTIONS") {
        res.writeHead(204);
        return res.end();
      }
      if (req.method !== "POST" || req.headers.authorization !== "Bearer " + token)
        return fail(403, "Relaunch Astra to reconnect.");
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2 ** 20) return fail(413, "Planner file exceeds 1 MB.");
      }
      const input = JSON.parse(body);
      if (path === "/plan") {
        if (state.revision !== input.revision)
          return fail(409, "Another window changed this list. Refresh and try again.");
        if (!validPlan(input.plan)) return fail(400, "Invalid planner format.");
        const next = { revision: NodeCrypto.randomUUID(), plan: input.plan };
        NodeFS.writeFileSync(saved + ".tmp", JSON.stringify(next), { mode: 0o600 });
        NodeFS.renameSync(saved + ".tmp", saved);
        state = next;
        return reply(200, next);
      }
      if (path === "/calendar") {
        const task = state.plan.blocks.find((b) => b.id === input.id && b.kind === "reminder");
        if (!task || input.revision !== state.revision)
          return fail(409, "Reminder changed. Refresh and review it first.");
        await open(calendarDraft(task));
        return reply(200, { ok: true });
      }
      if (path === "/dot") {
        // Never pass the brief in a URL. It stays on the clipboard for review.
        try {
          await open(input.web === true ? "https://chatgpt.com/dots" : "codex://dots");
        } catch {
          await open("https://chatgpt.com/dots");
        }
        return reply(200, { ok: true });
      }
      if (path === "/assistant") {
        if (
          input.confirmed !== true ||
          typeof input.text !== "string" ||
          !input.text.trim() ||
          input.text.length > 8000
        )
          return fail(400, "Review the brief before asking Astra.");
        if (planning) return fail(409, "A briefing is already in progress.");
        planning = true;
        const abort = new AbortController();
        res.once("close", () => abort.abort());
        try {
          return reply(200, await advise(input.text, abort.signal));
        } catch {
          return fail(503, "Could not finish the brief. Check Codex CLI and sign-in or try Dot.");
        } finally {
          planning = false;
        }
      }
      if (path === "/connections") {
        if (!loading && (!links || Date.now() - lastSync > (input.force ? 10000 : 300000))) {
          loading = sync()
            .then((result) => {
              links = result;
              lastSync = Date.now();
            })
            .finally(() => {
              loading = null;
            });
        }
        await loading;
        return reply(200, { links, lastSync });
      }
      const snapshot = read(NodePath.join(home, "sessions.json"));
      if (lastSnapshot !== snapshot.time) {
        rows = projects(snapshot);
        lastSnapshot = snapshot.time;
      }
      if (path === "/state") return reply(200, { ...state, rows, time: lastSnapshot });
      if (path === "/dashboard") {
        await open(NodePath.join(home, "index.html"));
        return reply(200, { ok: true });
      }
      const row = rows.find((t) => t.id === input.id);
      if (!row) return fail(404, "Session unavailable.");
      if (path === "/terminal") {
        const record = snapshot.rows.find((r) => r.id === row.id);
        if (
          !record ||
          record.driver !== "codex" ||
          row.target?.app !== "ChatGPT" ||
          row.pending ||
          row.runId !== input.runId ||
          !["completed", "failed", "cancelled", "canceled", "interrupted"].includes(row.status) ||
          Date.now() - lastSnapshot > 60000
        )
          return fail(409, "Wait for an idle Codex session.");
        // Only a validated UUID is inserted into the executable file. No project text or shell arguments from the browser.
        if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(record.nativeId))
          return fail(400, "Missing native ID.");
        const file = NodePath.join(home, "Codex-" + record.nativeId + ".command");
        NodeFS.writeFileSync(
          file + ".tmp",
          '#!/bin/zsh\nexec "$HOME/.local/bin/codex" resume ' + record.nativeId + "\n",
          { mode: 0o700 },
        );
        NodeFS.renameSync(file + ".tmp", file);
        await call("/usr/bin/open", ["-a", "Terminal", file]);
        return reply(200, { ok: true });
      }
      if (path === "/open") {
        if (input.runId !== row.runId)
          return fail(409, "Session changed. Reopen it from the list.");
        const target = input.t3 ? row.link : row.target?.url;
        if (!target) return fail(404, "No desktop session mapping.");
        try {
          await open(target);
        } catch {
          return fail(409, "No app opened this session. Use the provider resume command.");
        }
        return reply(200, { ok: true });
      }
      if (path !== "/send" || input.confirmed !== true || !validText(input.text))
        return fail(400, "Review a task first.");
      const key = row.id + ":" + row.runId;
      if (
        input.runId !== row.runId ||
        input.model !== row.model ||
        input.permissions !== row.permissions ||
        row.pending ||
        !["completed", "failed", "cancelled", "interrupted", "canceled"].includes(row.status) ||
        Date.now() - lastSnapshot > 60000 ||
        sent.has(key)
      )
        return fail(409, "Session busy, already sent, or changed. Refresh and check its status.");
      sent.add(key);
      try {
        await send(row, input.text.trim());
      } catch {
        sent.delete(key);
        return fail(
          409,
          "Send unconfirmed. Check the session and its permissions before retrying.",
        );
      }
      reply(200, { ok: true });
    } catch {
      fail(500, "Local data unavailable. Check the Astra launcher.");
    }
  });
}
