# A window you can't see stops drawing the conversation

- **Date:** 2026-12-22
- **Type:** perf
- **Scope:** `session`, `ui`

[中文版](2026-12-22-hidden-window-idle.zh.md)

While the window is hidden or minimized, a running conversation is still received in full but no longer drawn, so the app uses far less CPU. When you come back, what you missed is on screen in a moment, and the window answers clicks and keys while it fills in.

## Details

- Text you missed appears as it stands. It no longer types itself out, and new text after it arrives at the usual pace.
- After a long run, the newest steps come first and earlier ones fill in above them, a few in each frame. A step waiting for your approval is there at once.
- The elapsed time of a running Task stops ticking while the window is hidden and is right when you come back.
- A change that arrived just before you switched to another conversation is there when you switch back.
