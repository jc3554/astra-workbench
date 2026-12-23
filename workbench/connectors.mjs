// Read-only adapters. No provider payload or credential is persisted in the planner.
export function notionTasks(pages) {
  return pages.flatMap((page) => {
    const props = Object.values(page.properties ?? {});
    const title = props
      .find((p) => p.type === "title")
      ?.title?.map((s) => s.plain_text)
      .join("")
      .trim();
    const finished = props.some(
      (p) =>
        p.type === "status" &&
        /^(done|complete|completed|closed|cancelled|canceled)$/i.test(p.status?.name),
    );
    const checked = Object.entries(page.properties ?? {}).some(
      ([k, p]) => /^(done|completed?|finished)$/i.test(k) && p.checkbox === true,
    );
    if (!title || finished || checked || page.in_trash || page.archived) return [];
    return [
      {
        id: page.id,
        text: title.slice(0, 500),
        source: "notion",
        date: props.find((p) => p.type === "date")?.date?.start?.slice(0, 10) ?? null,
      },
    ];
  });
}
export function whoopSummary(recovery, sleep) {
  const latest = (records) => records.find((r) => r.score_state === "SCORED");
  const r = latest(recovery),
    s = latest(sleep.filter((v) => !v.nap));
  return {
    recovery: r?.score?.recovery_score ?? null,
    recoveredAt: r?.updated_at ?? null,
    sleep: s?.score?.sleep_performance_percentage ?? null,
    sleptAt: s?.end ?? null,
  };
}
export function connectors(config = process.env, request = fetch) {
  async function get(url, token, body) {
    const response = await request(url, {
      headers: {
        Authorization: "Bearer " + token,
        ...(body ? { "Notion-Version": "2026-12-01", "Content-Type": "application/json" } : {}),
      },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error(String(response.status));
    return response.json();
  }
  async function load(name, configured, read) {
    if (!configured) return { name, status: "Not configured" };
    try {
      return { name, status: "Connected", ...(await read()) };
    } catch (e) {
      return { name, status: ["401", "403"].includes(e.message) ? "Check access" : "Sync failed" };
    }
  }
  return () =>
    Promise.all([
      load(
        "Notion",
        config.NOTION_TOKEN && /^[a-f0-9-]{32,36}$/i.test(config.NOTION_DATA_SOURCE_ID),
        async () => {
          const data = await get(
            "https://api.notion.com/v1/data_sources/" + config.NOTION_DATA_SOURCE_ID + "/query",
            config.NOTION_TOKEN,
            { page_size: 100, sorts: [{ timestamp: "last_edited_time", direction: "descending" }] },
          );
          return { tasks: notionTasks(data.results), hasMore: Boolean(data.has_more) };
        },
      ),
      load("WHOOP", config.WHOOP_ACCESS_TOKEN, async () => {
        const [recovery, sleep] = await Promise.all(
          ["recovery", "activity/sleep"].map((p) =>
            get(
              "https://api.prod.whoop.com/developer/v2/" + p + "?limit=7",
              config.WHOOP_ACCESS_TOKEN,
            ),
          ),
        );
        return whoopSummary(recovery.records, sleep.records);
      }),
    ]);
}
