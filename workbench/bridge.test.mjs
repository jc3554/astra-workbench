import * as NodeTest from "node:test";
import * as NodeAssert from "node:assert/strict";
import { projects, sessionTarget, suggest } from "./projects.mjs";
import { parseAdvice } from "./assistant.mjs";
import { calendarDraft, validPlan, sendTask } from "./bridge.mjs";
import { connectors } from "./connectors.mjs";
import * as NodeCrypto from "node:crypto";

NodeTest.test("strong provider references are distinct from the workbench thread", () => {
  const nativeId = NodeCrypto.randomUUID(),
    row = {
      id: "child:" + NodeCrypto.randomUUID().repeat(4),
      strength: "strong",
      driver: "codex",
      nativeId,
      title: "Student portal",
      nextStep: "Verify dates",
    };
  const [session] = projects({ git: {}, rows: [row] });
  NodeAssert.equal(session.target.url, "codex://threads/" + nativeId);
  NodeAssert.equal(session.suggestion.text, "Verify dates");
  NodeAssert.equal(sessionTarget({ ...row, strength: "weak" }), null);
  NodeAssert.equal(sessionTarget({ ...row, driver: "claudeAgent" }).url, null);
  NodeAssert.equal(
    sessionTarget({ ...row, driver: "claudeAgent" }, new Map([[nativeId, "local_123"]])).url,
    "claude://code/continue?session=local_123",
  );
  NodeAssert.equal(
    sessionTarget({ ...row, driver: "antigravity" }).resume,
    "agy --conversation " + nativeId,
  );
  NodeAssert.equal(suggest({ ...row, settled: true }), null);
  const block = {
    id: "goal",
    section: "work",
    kind: "goal",
    source: "project-" + session.key,
    date: "2026-12-23",
    done: false,
    time: "",
    text: session.suggestion.text,
  };
  const plan = { version: 1, blocks: [block], sections: [{ id: "work", name: "Work" }] };
  NodeAssert.equal(validPlan(plan), true);
  NodeAssert.equal(validPlan({ ...plan, blocks: [block, block] }), false);
});
NodeTest.test("only a reviewed, unchanged idle thread receives the message on stdin", async () => {
  const row = {
    id: NodeCrypto.randomUUID(),
    model: "model A",
    runId: "old",
    permissions: "approval-required",
  };
  const thread = {
    threadId: row.id,
    pendingRequestCount: 0,
    latestRunId: row.runId,
    model: row.model,
    runtimeMode: row.permissions,
  };
  const sent = [];
  const run = async (file, args, stdin) => {
    if (args[1] === "show") return JSON.stringify({ thread });
    sent.push({ args, stdin });
  };
  await sendTask(row, "Review tests", run);
  NodeAssert.deepEqual(sent, [
    { args: ["thread", "send", "--json", row.id, "-"], stdin: "Review tests" },
  ]);
  for (const overrides of [
    { pendingRequestCount: 1 },
    { archived: true },
    { activeRunId: "new" },
    { latestRunId: "changed" },
    { model: "other" },
    { runtimeMode: "full-access" },
  ]) {
    await NodeAssert.rejects(
      sendTask(row, "Do not send", async (file, args) => {
        NodeAssert.equal(args[1], "show");
        return JSON.stringify({ thread: { ...thread, ...overrides } });
      }),
      /changed/,
    );
  }
});
NodeTest.test(
  "read-only Notion and WHOOP adapters exclude finished pages, unscored recovery and naps",
  async () => {
    const id = NodeCrypto.randomUUID();
    const page = { id, properties: { Task: { type: "title", title: [{ plain_text: "Study" }] } } };
    const output = await connectors(
      { NOTION_TOKEN: "sample", NOTION_DATA_SOURCE_ID: id, WHOOP_ACCESS_TOKEN: "sample" },
      async (url, opts) => {
        if (url.includes("notion.com")) {
          NodeAssert.equal(url, "https://api.notion.com/v1/data_sources/" + id + "/query");
          return Response.json({
            results: [
              page,
              { ...page, properties: { ...page.properties, Done: { checkbox: true } } },
            ],
          });
        }
        NodeAssert.equal(opts.method, "GET");
        return Response.json({
          records: [
            { score_state: "PENDING_SCORE" },
            {
              score_state: "SCORED",
              nap: true,
              score: { sleep_performance_percentage: 36, recovery_score: 72 },
            },
            { score_state: "SCORED", score: { sleep_performance_percentage: 83 } },
          ],
        });
      },
    )();
    NodeAssert.equal(output[0].tasks.length, 1);
    NodeAssert.equal(output[1].recovery, 72);
    NodeAssert.equal(output[1].sleep, 83);
    const unavailable = await connectors({}, () => NodeAssert.fail("unexpected network call"))();
    NodeAssert.ok(unavailable.every((x) => x.status === "Not configured"));
  },
);

NodeTest.test("Calendar drafts preserve dates, private text and midnight rollover", () => {
  const text = "A&B #1 / café + 日本語";
  const draft = new URL(calendarDraft({ date: "2028-02-29", time: "", text }));
  NodeAssert.equal(draft.origin, "https://calendar.google.com");
  NodeAssert.equal(draft.searchParams.get("dates"), "20280229/20280301");
  NodeAssert.equal(draft.searchParams.get("details"), text);
  NodeAssert.equal(draft.searchParams.get("text"), "Personal reminder");
  NodeAssert.equal(draft.searchParams.get("trp"), "false");
  NodeAssert.equal(draft.searchParams.get("visibility"), "private");
  const timed = new URL(calendarDraft({ date: "2026-12-31", time: "23:55", text }));
  NodeAssert.equal(timed.searchParams.get("dates"), "20261231T235500/20270101T001000");
});
NodeTest.test("Astra outputs are limited to three distinct, usable goals", () => {
  NodeAssert.throws(() => parseAdvice('{"actions": ["missing summary"]}'));
  NodeAssert.deepEqual(
    parseAdvice(
      JSON.stringify({
        summary: "  Try this  ",
        actions: [42, null, "  ", "a".repeat(501), " One", "One", "Two", "Three", "Four"],
      }),
    ),
    { summary: "Try this", actions: ["One", "Two", "Three"] },
  );
});
