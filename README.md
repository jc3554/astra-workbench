# Astra Workbench

Unofficial local planner built on the [T3 Code source](https://github.com/pingdotgg/t3code). This project is independent of T3 Tools, Inc. It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. The custom frontend is for local development. See the [license](LICENSE) and [trademark policy](TRADEMARK.md) before distributing any derivative build.

## Open the planner

On macOS, use a local T3 desktop installation with the matching frontend version and the T3 CLI at `~/.t3/bin/t3`. For a new checkout follow the [development guide](docs/operations/00_development.md) to install Vite+ and dependencies. Run these commands from the repository root.

```sh
(cd apps/web && vp build)
node workbench/install.mjs
node workbench/start.mjs
```

After installation, double-click [Launch.command](workbench/Launch.command) in Finder. Keep its terminal running for local updates. Stop it with Control-C. The same planner runs in two places.

- **Browser** opens through the launcher with a temporary local access key. Keep the launch URL private.
- **T3 desktop** uses the planner in the sidebar. Save drafts, choose **View → Use Custom Frontend…**, select `~/.astra-workbench/desktop`, then choose **Trust and Use** only for a checkout you trust. This reloads the window. The frontend has access to your connected environments. Return to the bundled UI through the same menu. See the [custom frontend guide](docs/user/custom-frontends.md).

## Plan and delegate

Type a goal under a section and press Enter. Select any entry to edit its date, section or text. Click a section name to rename it across dates. Pin all-day notes or set a time under **Keep in mind**. Alerts use local time and appear while the planner is open. They are not background notifications.

**From your projects** offers one suggestion per open, unsettled T3 session. Rules consider pending input, failed runs, unfinished plan steps and local Git status. Generic follow-ups are suggestions, not verified project requirements. Add an item to the day, dismiss it, or choose **Run agent**. Review the message, destination, model and permissions before **Send to agent**. The existing T3 thread receives that message as a new turn with its existing permissions, which may include full access. Sending can consume model credits. Busy threads and pending questions are blocked. Check the thread before retrying an unconfirmed send. Completing a run never checks off a goal automatically.

**Sessions** shows the last assistant excerpt, run status and Git diagnostics. A ChatGPT link uses the native Codex thread UUID. Claude links require an existing desktop mapping for the CLI session. Antigravity and unmapped sessions offer a provider resume command where possible. A T3-managed provider profile can be separate from a personal CLI profile. An ID alone does not guarantee access in a different installation. T3 links are labeled separately. The optional Codex Terminal action uses `~/.local/bin/codex` and opens an interactive resume without sending a message.

## Local data and connections

- The launcher binds only to `127.0.0.1:47329`. An independent reader takes a read-only snapshot of local T3 v2 session data every 15 seconds. This depends on T3's schema. Local snapshots include workspace paths, session IDs, archived metadata, a pending plan step and excerpts of up to 520 characters. Claude desktop metadata is used to match CLI IDs. No external chat histories are imported.
- The browser and desktop share plaintext planner data in `~/.astra-workbench/daily.json`. Export covers all dates. Import merges unseen IDs from planner v1 JSON. The earlier browser-only planner is still available under **Sessions → Mission control & project memory**. Export there and import in the new planner to transfer existing entries. Previous preferences and notes remain in that browser profile.
- Connection settings are optional environment variables for the launcher. Keep secrets outside Git. **Notion** reads the latest 100 pages of one shared data source with `NOTION_TOKEN` and `NOTION_DATA_SOURCE_ID`. It uses common done statuses and checkboxes to exclude finished tasks. Verify custom statuses in your workspace. **WHOOP** uses `WHOOP_ACCESS_TOKEN` with read:recovery and read:sleep to show the latest scored recovery and non-nap sleep from the last seven results. Refresh expired tokens manually. See [Notion setup](https://developers.notion.com/guides/notion-api/quick-start) and [WHOOP OAuth](https://developer.whoop.com/docs/developing/oauth/).
- Connections refresh while the planner is visible. There is no upstream writeback or automatic submission to agents. A Notion title persists when you add it to your day. Health data stays in memory. Restart without the variables to disconnect.

Run `node --test workbench/bridge.test.mjs` for adapter, session and dispatch checks using synthetic inputs.
