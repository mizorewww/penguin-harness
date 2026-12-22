# Leaving a long conversation no longer makes the next page wait

- **Date:** 2026-12-23
- **Type:** perf
- **Scope:** `web`, `kit`, `session`, `setting`

[中文版](2026-12-23-pages-open-lighter.zh.md)

Opening Settings, or any other page, from a long conversation is smoother. The longest frame takes about half as long as before: 22 to 28 ms of work instead of 38 to 47 ms, measured from a conversation of 4,500 elements.

## Details

- The conversation left behind is no longer styled again as a whole while the next page appears. Once hidden it is at rest and runs nothing.
- The sidebar and the window's frame are not drawn again when a conversation, an app or an Appearance setting opens, unless something in them changed.
- The Appearance page opens with its first card; the others follow frame by frame.
- Opening a file draws the file, not the folder tree beside it.
