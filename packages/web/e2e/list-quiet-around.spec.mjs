/**
 * A conversation that comes into the sidebar's list or leaves it draws its folder again, and not the
 * list's own heading: its two buttons, their hints and the options menu do not change with it. They
 * were rendered every time, in the frame that has the most to do.
 *
 * React calls a hook for its developer tools at the end of each commit, in the shipped build too.
 * What a commit has drawn is marked in the tree it leaves.
 */
import { test, expect } from "@playwright/test";
import { provisionAndLogin } from "./auth.mjs";

const BASE = process.env.BASE_URL;
const MOCK = process.env.MOCK_URL;
const MODEL = { provider: "custom", modelId: "claude-4-8" };
const ROW = '[data-testid="session-row"]';
const STILL = "[data-session-list-head]";

const watch = (still) => {
  const DREW = 1;
  const elementOf = (fiber) => {
    if (fiber.stateNode instanceof Element) return fiber.stateNode;
    for (let child = fiber.child; child; child = child.sibling) {
      const found = elementOf(child);
      if (found) return found;
    }
    return null;
  };
  const drawn = (first, found) => {
    for (let fiber = first; fiber; fiber = fiber.sibling) {
      const before = fiber.alternate;
      if (before && typeof fiber.type !== "string" && fiber.flags & DREW) {
        const element = elementOf(fiber);
        const place = element?.closest(still);
        if (place && element !== place) found.push(element.outerHTML.slice(0, 90));
      }
      if (!before || fiber.child !== before.child) drawn(fiber.child, found);
    }
    return found;
  };
  window.__drawn = [];
  window.__commits = 0;
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    inject: () => 1,
    checkDCE() {},
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    onCommitFiberRoot(_id, root) {
      window.__commits += 1;
      window.__drawn.push(...drawn(root.current.child, []));
    },
  };
};

test("the list's heading rests while a conversation comes and leaves", async ({ page }) => {
  await provisionAndLogin(page.request, `quietlist${process.pid}${Date.now()}`, "password123");
  const { projects } = await (await page.request.get(`${BASE}/api/projects`)).json();
  const project = `${BASE}/api/projects/${projects[0].projectId}`;
  const put = await page.request.put(`${project}/models`, {
    data: {
      defaultModel: MODEL,
      models: [{ ...MODEL, apiKey: "sk-mock", baseUrl: MOCK, contextWindow: 1_000_000 }],
    },
  });
  expect(put.ok(), "put models").toBeTruthy();
  const add = async () => {
    const made = await page.request.post(`${project}/agents/default_agent/sessions`, {
      data: { ...MODEL, approvalMode: "allow-all" },
    });
    expect(made.ok(), await made.text()).toBeTruthy();
    return (await made.json()).session.sessionId;
  };
  for (let i = 0; i < 3; i += 1) await add();
  await page.addInitScript(watch, STILL);
  await page.goto(`${BASE}/chat`);
  await expect(page.locator(ROW)).toHaveCount(3);
  await page.mouse.move(900, 300);
  await page.waitForTimeout(1500);

  const during = async (act) => {
    await page.evaluate(() => {
      window.__drawn.length = 0;
      window.__commits = 0;
    });
    await act();
    await page.waitForTimeout(600);
    const seen = await page.evaluate(() => ({ drawn: window.__drawn, commits: window.__commits }));
    expect(seen.commits, "the hook has seen the change").toBeGreaterThan(0);
    return seen.drawn;
  };
  let id;
  const came = await during(async () => {
    id = await add();
    await expect(page.locator(ROW)).toHaveCount(4);
  });
  expect(came, "as one comes").toEqual([]);
  const left = await during(async () => {
    const gone = await page.request.patch(`${BASE}/api/sessions/${id}`, {
      data: { archived: true },
    });
    expect(gone.ok(), await gone.text()).toBeTruthy();
    await expect(page.locator(ROW)).toHaveCount(3);
  });
  expect(left, "as one leaves").toEqual([]);
});
