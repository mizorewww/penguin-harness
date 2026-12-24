# A draft keeps the words from both devices

- **Date:** 2026-12-23
- **Type:** fix
- **Scope:** `packages/web`, `packages/server`, `library/session`, `library/organization`, `library/auth`

[中文版](2026-12-23-drafts-keep-words.zh.md)

What you had typed on one device could vanish when you typed a letter into the same conversation, or only opened New chat, on another. The last device to save replaced the whole draft.

## Details

- A message box now keeps what was written in the same draft on another device or in another window, and shows it. Where both wrote at the same place, the words that were saved first come first, and the others follow on a line of their own.
- This holds in conversations, New chat, draft conversations in the sidebar and channels, also when a device was offline in between.
- A message you sent or a draft you emptied stays gone everywhere. If you typed something after it on another device, only that is left. A window you open meanwhile, or a device that was offline, can no longer bring a sent message back into the box.
- The box never changes while an input method is composing. The caret and the selection stay with their words. When words from elsewhere come in, undo starts anew: what you typed before that can no longer be undone.
- If both sides changed the same word, both versions stay, one after the other.
- Sending takes out only the words that were sent. What another window or device wrote beside them stays.
- After the update, reload browser windows that were open before it. Such a window can still write over a draft of the same browser. The desktop app starts all its windows anew by itself.
- If a device that still has the old page open sends a draft you wrote on an updated one, the words stay in the box there. Nothing is lost.
- `PATCH /api/me/drafts` takes `known` and `ended` and answers with the drafts it left alone in `held`; `GET /api/me/drafts` takes `?key=` and lists `emptied` and `ended`; the event `drafts_changed` tells a user's pages which drafts have changed. Clients that send no `known` save as before.
- The database has a new table, `user_draft_ends`, for which words of a draft were sent. Earlier versions open the same data and leave the table alone.
