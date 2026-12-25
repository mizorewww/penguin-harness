# A draft keeps the words from both devices

- **Date:** 2026-12-24
- **Type:** fix
- **Scope:** `packages/web`, `packages/server`, `library/session`, `library/organization`, `library/auth`, `library/workspace`, `library/db`

[中文版](2026-12-24-drafts-keep-words.zh.md)

What you had typed on one device could vanish when you typed a letter into the same conversation, or only opened New chat, on another. A message you had already sent could come back into the box, or into the drafts in the sidebar. The last device to save replaced the whole draft.

## Details

- A message box now keeps what was written in the same draft on another device or in another window, and shows it. Where both wrote at the same place, the words that were saved first come first, and the others follow on a line of their own.
- This holds in conversations, New chat, draft conversations in the sidebar and channels, also when a device was offline in between.
- The server takes the words of a message out of its draft as soon as it accepts the message, also when the page is closed right after Send. A refused message stays in the box.
- What you type while the page changes to a new conversation, right after its first message, stays in one piece, also in the middle of a word. So does a waiting message that you take back and whose conversation you leave before it is there.
- A message goes out at once. It does not wait until its draft is saved.
- What you type directly behind a message that is on its way goes along to its conversation. No piece of it stays in New chat or in the sidebar, and no word of the message stays with it.
- If you change a message while it is on its way, the whole text stays in the box, with your change in it.
- Each draft in the sidebar is saved on its own. Parking, sending or deleting one no longer touches the others.
- Letters that an input method is still composing are not saved. The word is, once you confirm it.
- The box never changes while an input method is composing, also when the message in front of it is accepted in that moment. The caret and the selection stay with their words. When words from elsewhere come in, undo starts anew: what you typed before that can no longer be undone.
- While you type in a box, it does not change. Words from elsewhere come in once you have not pressed a key for ten seconds, or when you leave the box.
- With one conversation open in two windows, you can type in one while the message goes out of the other: the message leaves both boxes, and what you typed stays, once.
- When you send a message while another device writes in the same draft, only the lines of your message leave it. A line that the other device has changed since stays there whole.
- If both sides changed the same line, both versions of that line stay, one after the other.
- Known limit: if you press New chat on one device while the same words are being sent on another one, the message goes out and the draft stays in the sidebar as well. This can take several seconds when the Agent is still loading.
- After the update, reload browser windows that were open before it. Such a window can still write over a draft. The desktop app starts all its windows anew by itself.
- `PATCH /api/me/drafts` takes `browser` and `saves`, each naming the state of the draft it began at, and answers what became of each; `GET /api/me/drafts?browser=` lists the states as well. The event `drafts_changed` tells a user's pages which drafts have changed. Clients that send `drafts` alone save as before.
- The database has two new tables, `user_parked_drafts` and `user_draft_states`. Earlier versions open the same data: a copy of the sidebar's drafts stays where they look for it.
