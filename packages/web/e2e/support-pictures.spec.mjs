import { test, expect } from "@playwright/test";
import { ADMIN_ID, ADMIN_PASSWORD, login } from "./auth.mjs";
import { setAccountPrefs } from "./account-prefs.mjs";
import { standInBridge } from "./shell-pages.mjs";
function data(Z) {
const now = Date.now(), ago = (m) => new Date(now - m * 60000).toISOString();
const A = Z ? `在「设置 → 模型」里添加一个服务商，填写它的地址和密钥，再选要用的模型 [1](https://penguin.ooo/docs/models)。

1. 打开 **设置**，选择 **模型**。
2. 点「添加服务商」，类型选「OpenAI 兼容」。
3. 填写地址，例如 \`http://localhost:11434/v1\`，然后保存。

本地模型不需要密钥。保存后，对话里的模型菜单会立刻列出它 [2](https://github.com/Prism-Shadow/penguin-harness/blob/main/packages/core/src/models/local.ts#L12-L40)。` : `Add a provider under **Settings → Models**, enter its address and key, then choose the model [1](https://penguin.ooo/docs/models).

1. Open **Settings** and choose **Models**.
2. Press “Add provider” and choose “OpenAI compatible”.
3. Enter the address, such as \`http://localhost:11434/v1\`, and save.

A local model needs no key. The chat lists it as soon as you save [2](https://github.com/Prism-Shadow/penguin-harness/blob/main/packages/core/src/models/local.ts#L12-L40).`;
const t = (id, zh, en, status, m, extra = {}) => ({ id, title: Z ? zh : en, status, sessionId: "s-" + id, error: null, createdAt: ago(m + 3), updatedAt: ago(m), messages: [{ role: "user", text: Z ? zh : en, at: ago(m + 3) }, ...(["answered", "resolved"].includes(status) ? [{ role: "assistant", text: extra.a ?? A, at: ago(m) }] : [])], ...extra });
const many = [
  t("a1", "怎样让 Agent 每天早上自动整理潮汐表？", "How do I have an Agent tidy the tide table every morning?", "running", 0.7),
  t("a2", "怎样接入自己的模型？", "How do I add my own model?", "answered", 14),
  t("a3", "切换电脑后，原来的对话还能继续吗？", "Can I continue a chat on another computer?", "answered", 95, { unread: true, a: Z ? "可以。只要两台电脑连接同一个服务器，对话、文件和正在运行的任务都会保留 [1](https://example.com/a)。" : "Yes. As long as both computers use the same server, chats, files and running tasks stay [1](https://example.com/a)." }),
  t("a4", "上传大于 50 MB 的文件会怎样？", "What happens to a file larger than 50 MB?", "failed", 180, { error: Z ? "模型服务没有响应。" : "The model service did not respond." }),
  t("a5", "怎样把对话导出成 Markdown？", "How do I export a chat as Markdown?", "failed", 1500, { stopped: true, error: "Interrupted" }),
  t("a6", "公司模式里，员工之间怎样分工？", "How do employees share work in company mode?", "resolved", 3000),
  t("a7", "怎样限制一个 Agent 能用的工具？", "How do I limit the tools an Agent may use?", "resolved", 6000),
  t("a8", "Agent 的文件保存在哪里？", "Where does an Agent keep its files?", "resolved", 9000),
];
const talk = t("a2", "怎样接入自己的模型？", "How do I add my own model?", "answered", 14); talk.messages.push({ role: "user", text: Z ? "那本地的 Ollama 呢？它需要填密钥吗？" : "And a local Ollama? Does it need a key?", at: ago(3) }, { role: "assistant", text: Z ? "不需要。密钥一栏留空就可以 [1](https://github.com/Prism-Shadow/penguin-harness/blob/main/packages/core/src/models/local.ts#L12-L40)。" : "No. Leave the key empty [1](https://github.com/Prism-Shadow/penguin-harness/blob/main/packages/core/src/models/local.ts#L12-L40).", at: ago(2) });
const states = { empty: [[], ""], few: [many.slice(0, 3), ""], many: [many, ""], new: [many, "/new"], answered: [[many[0], many[1], many[2]], "/q/a2"], running: [many, "/q/a1"], failed: [many, "/q/a4"], stopped: [many, "/q/a5"], resolved: [many, "/q/a6"], sources: [many, "/q/a2"], card: [many, "/q/a2"], long: [[t("a1", "怎样让 Agent 每天早上自动整理潮汐表？", "How do I have an Agent tidy the tide table every morning?", "running", 9), ...many.slice(1)], "/q/a1"], talk: [[talk, ...many.slice(2)], "/q/a2"] };

return states;
}
test.use({ deviceScaleFactor: 1.5 });
test.describe.configure({ timeout: 600_000 });
const RUNS = [["zh","light",1440,860,"m"],["zh","dark",1440,860,"m"],["en","dark",1440,860,"m"],["zh","light",1000,860,"m"],["zh","light",390,844,"m"],["zh","light",1440,520,"m"],["zh","light",1000,860,"xl"]];
for (const [lang, themeMode, width, height, textSize] of RUNS)
  test(`pictures ${lang} ${themeMode} ${width}x${height} ${textSize}`, async ({ page }) => {
    const Z = lang === "zh", states = data(Z);
    await page.setViewportSize({ width, height });
    await page.addInitScript(standInBridge, "darwin");
    await login(page.request, ADMIN_ID, ADMIN_PASSWORD);
    await setAccountPrefs(page.request, { initialPasswordBannerDismissed: true, lang, themeMode, themeId: "frost", textSize });
    let tickets = [];
    await page.route(/\/workbenches\/support\/api\/tickets/, (r) => r.fulfill({ json: r.request().method() === "GET" ? { tickets } : tickets[0] }));
    for (const name of ["empty", "many", "sources", "card", "long", "failed", "resolved", "talk"]) {
      const at = states[name][1]; tickets = states[name][0];
      await page.goto("/apps?app=penguin_support%2Fsupport");
      const frame = page.frameLocator("[data-window]:not([inert]) iframe");
      if (name === "empty") await expect(frame.getByRole("textbox")).toBeVisible({ timeout: 90_000 });
      else {
        const id = at.startsWith("/q/") ? at.slice(3) : tickets[0].id, title = tickets.find((x) => x.id === id).title;
        const row = frame.getByRole("button", { name: title }).first();
        await expect(row).toBeVisible({ timeout: 90_000 });
        if (at) { await row.click(); await expect(frame.getByRole("log")).toBeVisible(); }
        if (name === "sources") await frame.getByText(Z ? /个来源/ : /\d sources/).first().click();
        if (name === "card") await frame.locator('[data-slot="citation-trigger"]').nth(1).click();
      }
      await page.waitForTimeout(900);
      await page.screenshot({ path: `test-results/pictures/${name}-${lang}-${themeMode}-${width}x${height}-${textSize}.png` });
    }
  });
test("the pictures are brought along", () => expect(1).toBe(2));
