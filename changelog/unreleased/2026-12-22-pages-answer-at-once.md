# Switching pages and conversations answers in the first frame

- **Date:** 2026-12-22
- **Type:** feature
- **Scope:** `web`, `session`, `workspace`, `settings`, `plugin`, `kit`

[中文版](2026-12-22-pages-answer-at-once.zh.md)

The last three conversations and pages left, and the conversation list behind Settings, now stay as they were while another page has their place, so going back to one shows it whole in the first frame, at the scroll position it had, instead of building it again. A page that waits draws nothing and nothing in it moves; a reply that runs on meanwhile is up to date when its conversation is seen again. A page opened for the first time, Agents, Settings and its categories, and a plugin's detail answer the click first and are built right after, while they fade in; opening a file beside a conversation no longer draws the file tree and the conversation again with it. The Appearance page opens with its first card and draws the others below it one after another.
