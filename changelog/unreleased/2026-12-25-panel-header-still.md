# A panel's header takes no part in the sidebar's slide

- **Date:** 2026-12-25
- **Type:** perf
- **Scope:** `web`

[中文版](2026-12-25-panel-header-still.zh.md)

While the sidebar was hidden or shown, the header of an open panel had its styles worked out again in every frame, though nothing in it moved. Now only a panel in full screen does that, as its header follows the sidebar's edge.
