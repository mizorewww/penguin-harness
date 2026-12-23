# A reply keeps together when you fold the sidebar while it is written

- **Date:** 2026-12-23
- **Type:** fix
- **Scope:** `web`, `ui`, `kit`

[中文版](2026-12-23-fold-while-writing.zh.md)

If you folded or unfolded the sidebar while a reply was still coming in, its newest paragraphs jumped up to 270 px to the side, lay over each other or left a gap above the reply's figures, and part of each line was cut off at the side. All paragraphs now move together and stay whole, and the text ends where it ended. On a busy machine too, nothing of the page lies over the sidebar on the way. If you read further up and opened the sidebar again before it had folded, you also lost your place in the conversation; now the text you read stays where it was.
