# Frost's page lets a little of the desktop through on macOS

- **Date:** 2026-12-22
- **Type:** feature
- **Scope:** `ui`, `kit`, `web`

[中文版](2026-12-22-page-material.zh.md)

With the Frost theme on macOS, the content card is no longer solid: it lies over the sidebar's material as a second, denser layer, so the desktop shows faintly through the page. Menus, dialogs and cards on the page stay solid.

## Details

- The card is 70% opaque. In dark mode it is also a step darker while the material is on, so it stands apart from the sidebar over a black desktop.
- A theme pack sets the two colours with the new `--ui-shell-main-vibrant` and `--ui-shell-main-vibrant-solid` tokens. A pack built on Frost gets them from its own page colour.
- The page stays opaque in a browser, on Windows and Linux, under "Reduce transparency", with a background picture, and in Primer, Console and Doodle.
