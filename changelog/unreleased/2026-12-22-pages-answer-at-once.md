# Switching pages and conversations answers in the first frame

- **Date:** 2026-12-22
- **Type:** feature
- **Scope:** `web`, `session`, `workspace`, `settings`, `plugin`, `kit`

[中文版](2026-12-22-pages-answer-at-once.zh.md)

The page on screen, the last few pages left (Agents, Settings and its categories) and the last three conversations now stay as they were while another has their place, so going back to one shows it whole in the first frame, at the scroll position it had, instead of building it again. The page then learns that it is on screen in the frames after, while it fades in; a key or a press inside it does not wait for that. A page that waits draws nothing and runs nothing. A page or a conversation opened for the first time, and a plugin's detail, answer the click first and are built right after, before they have faded in; opening a file beside a conversation no longer draws the file tree and the conversation again with it. Leaving Settings shows the conversation list as it was, and the Appearance page opens with its first card and draws the others below it one after another. Every fade is as it was.
