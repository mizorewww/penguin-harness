# Less work in the sidebar as a conversation comes or leaves

- **Date:** 2026-12-24
- **Type:** perf
- **Scope:** `web`

[中文版](2026-12-24-list-heading-rests.zh.md)

Each conversation that came into the sidebar's list or left it also drew the list's heading, with its two buttons and its menu, and the closed delete dialogs again. They now stay as they are until something in them changes.
