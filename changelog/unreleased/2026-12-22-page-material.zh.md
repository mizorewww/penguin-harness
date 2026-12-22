# Frost 的页面在 macOS 上淡淡透出桌面

- **Date:** 2026-12-22
- **Type:** feature
- **Scope:** `ui`, `kit`, `web`

[English](2026-12-22-page-material.md)

在 macOS 上使用 Frost 主题时，内容卡片不再完全不透明：它作为更实的第二层铺在侧边栏的材质上，桌面会从页面里淡淡地透出来。菜单、对话框和页面上的卡片保持不透明。

## 细节

- 内容卡片的不透明度为 70%。在深色模式下，材质启用时它还会加深一级，因此在黑色桌面上也能和侧边栏分开。
- 主题包可以用新的 `--ui-shell-main-vibrant` 和 `--ui-shell-main-vibrant-solid` Token 设置这两种颜色。基于 Frost 的主题包会由自己的页面颜色得到它们。
- 以下情况中页面仍然不透明：浏览器、Windows 和 Linux、开启“减少透明度”、设置了背景图片，以及 Primer、Console 和 Doodle 主题。
