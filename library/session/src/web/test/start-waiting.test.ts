// @vitest-environment jsdom
/**
 * The new-chat page's row about the conversations that wait for the person.
 *
 * - Given several wait, one of them on no loaded page, the row says how many and names the one that
 *   has waited longest, whichever was active last: what the sidebar's line says too.
 */
import { createElement as h } from "react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { SessionInfo } from "@prismshadow/penguin-server/api";
import { S, en, setActiveStrings, zh } from "@prismshadow/penguin-web/internal";
import {
  AGENT_ID,
  PROJECT_ID,
  agentServer,
  mountAgentApp,
} from "@prismshadow/penguin-web/test-helpers/agent-app";
import { unmountAll, waitFor } from "@prismshadow/penguin-web/test-helpers/dom";
import { StartDashboard } from "../chat/start-dashboard";

/** Last active at `active`, and waiting since `since` (minutes past ten). */
const waits = (title: string, active: number, since: number, over: Partial<SessionInfo> = {}) =>
  ({
    sessionId: title,
    projectId: PROJECT_ID,
    agentId: AGENT_ID,
    title,
    workspace: "/w",
    createdAt: "2026-12-23T09:00:00.000Z",
    lastActiveAt: `2026-12-23T10:${active}:00.000Z`,
    waitingSince: `2026-12-23T10:${since}:00.000Z`,
    status: "running",
    pendingApprovalCount: 1,
    hasTrace: true,
    archived: false,
    ...over,
  }) as SessionInfo;

beforeAll(() => setActiveStrings(en));
afterAll(() => setActiveStrings(zh));
afterEach(unmountAll);

it("counts them all and names the one that has waited longest", async () => {
  agentServer(undefined, {
    sessions: [
      waits("Newest", 50, 51),
      waits("Middle", 40, 41),
      waits("Oldest", 30, 31, { archived: true, source: "user" }),
    ],
  });
  await mountAgentApp(
    h(StartDashboard, {
      composer: null,
      skillsLoaded: true,
      fill: () => undefined,
      readComposerText: () => "",
    }),
    { route: "/chat/:sessionId", at: "/chat/new" },
  );
  const row = () => document.querySelector('[data-slot="waiting"] button');
  await waitFor(() => row() !== null);
  expect(row()!.getAttribute("aria-label")).toBe(`${S.chat.start.waitingCount(3)}: Oldest`);
});
