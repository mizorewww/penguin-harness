# The sidebar slides with less work beside an open panel

- **Date:** 2026-12-25
- **Type:** perf
- **Scope:** `web`

[中文版](2026-12-25-panel-one-layer.zh.md)

With a panel open, hiding or showing the sidebar made the browser sort everything in that panel again in every frame. The panel now counts as one piece for as long as the slide runs.
