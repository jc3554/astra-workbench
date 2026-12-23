# Astra Workbench

An unofficial desktop companion prototype in a source fork of [T3 Code](https://github.com/pingdotgg/t3code). Independent of T3 Tools, Inc. This project is not affiliated with, endorsed by, or maintained by T3 Tools, Inc.

## Try the prototype

On macOS with Node 22.21 or newer and an existing local T3 Code installation, double-click [Launch.command](workbench/Launch.command) in Finder, or run `node workbench/start.mjs`. Keep the terminal open for live updates. Stop with Control-C. For a single snapshot without opening a browser, run `node workbench/start.mjs --once`.

The launcher opens a local dashboard. Select a session, inspect its latest run and Git workspace, then open the session in the registered desktop app. The browser may ask before opening the link. Use Preferences to define shared conventions. Each project's notes and assistant excerpts travel together when you copy a brief into another chat. Review the brief before sharing.

## Data boundary

- Reads the local v2 T3 session database in read-only mode. Set T3CODE_HOME to select another base directory. The schema is version-dependent. External provider histories and remote environments are outside this prototype.
- Every 15 seconds, writes a private snapshot under `~/.astra-workbench` including archived session metadata, workspace paths and up to 520 characters of the latest completed assistant message per session. No server or model calls. Stop the launcher and remove that directory to erase the snapshot.
- Design, communication and engineering preferences and project notes are stored in this browser's local storage. Clear the fields to remove them. Use the same browser and file location to keep them.
- A completed run doesn't imply a finished project. Git status shows current local files, including changes by other tools. Scratch sessions are grouped by workspace path. No modifications to the installed app or automatic messages to agents.

Only the companion in [workbench](workbench) is intended to run from this branch. The rest of this checkout is upstream source for development, not a rebranded desktop distribution. See [license](LICENSE) and [trademark policy](TRADEMARK.md).

## Daily planner

Select **Daily planner** and press Enter in a section to add a goal. Click a goal to edit it, change its date or move it to a different section. Click a section name to rename it across dates. Add all-day notes or timed reminders under **Keep in mind**. Times use the local clock. In-app notices work while the page is running. Browser suspension may delay them. No background notifications are scheduled.

Planner data lives separately in browser storage under `astra.planner.v1`. It stays out of session briefs and the T3 database. **Planner data** exports all dates in plaintext. Keep that file private. Import accepts the same format, adds unseen IDs, and leaves matching IDs unchanged.

A connector can generate this version 1 document. Use stable identifiers of up to 100 letters, digits, underscores or hyphens. Dates represent local days. Only reminders may have a time, in 24-hour HH:mm format. Text is limited to 500 characters.

```json
{
  "version": 1,
  "sections": [{"id":"school","name":"School"}],
  "blocks": [
    {"id":"example-1","kind":"goal","section":"school","date":"2026-12-23","time":"","text":"Review lecture notes","done":false,"source":"local"},
    {"id":"example-2","kind":"reminder","section":"school","date":"2026-12-23","time":"14:30","text":"Library closes early","done":false,"source":"local"}
  ]
}
```
