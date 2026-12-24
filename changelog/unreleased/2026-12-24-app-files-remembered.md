# An app answers faster on a busy computer

- **Date:** 2026-12-24
- **Type:** perf
- **Scope:** `library/workbench`, `server`

[中文版](2026-12-24-app-files-remembered.zh.md)

Each request of an app, for its list of tickets or decks for example, made the server read all the files of that app first, to see whether its code had changed. Now it looks only at their names, sizes and times, and reads the files again once one of them has changed. The larger the app, the more this saves.

## Details

- An app that an Agent is changing never answers with old code: for three seconds after a change, every request reads the files in full, as before.
- On a disk that keeps no change time, as some USB drives do, every request reads the files as before.
