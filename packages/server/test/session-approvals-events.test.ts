/**
 * `session_approvals` on the user channel: how many tool calls of a Session wait for a
 * person, published whenever that count changes, so a list (or any client watching every
 * Session of a Project) sees which Session waits without subscribing to each one's stream.
 *
 * - Given an always-ask Session whose Task calls a tool, when the call is escalated, the
 *   owner's channel hears the count 1 and since when it waits; when the person answers it, the
 *   count 0.
 * - Given two calls waiting, the Session waits since the first asked, on the channel and on its
 *   row alike; once that one is answered, since the second.
 * - Given a Task waiting on two approvals, when it is interrupted, one event brings the count
 *   to 0 (the interrupt denies both).
 * - Given an allow-all Session, a call that nobody is asked about publishes nothing.
 * - A stranger with a live channel and no access to the Project hears nothing.
 * - Given an archived conversation that waits, the Project's batch names it beside the pages, as
 *   long as it waits; one a program opened and nobody kept, and one not archived, it does not.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  approvalDecision,
  assistantText,
  toolCall,
  userText,
  type ApproveFn,
  type AmspRecord,
} from "@prismshadow/penguin-core";
import type { ServerEvent } from "../src/api/types.js";
import { userChannelKey } from "@prismshadow/penguin-library-http/user-channel";
import type { RuntimeSession } from "@prismshadow/penguin-library-platform/session-manager";
import { adoptSession, fakeSession, uniqueSessionId } from "./fixtures/session.js";
import { apiClient, createTestApp, provisionUser, waitFor } from "./helpers.js";
import type { TestApp } from "./helpers.js";

const PROJECT = "owner-default_project";

/** A runtime whose Task asks to approve one call per id, in parallel, then answers. */
function approvingSession(
  sessionId: string,
  toolCallIds: string[],
  beforeEachAsk: () => void = () => undefined,
): RuntimeSession {
  return fakeSession(sessionId, {
    async *run(_input: AmspRecord[], opts: { approve: ApproveFn; signal: AbortSignal }) {
      const calls = toolCallIds.map((id) =>
        toolCall({ name: "exec_command", arguments: "{}", toolCallId: id }),
      );
      for (const tc of calls) yield tc;
      const decisions = await Promise.all(
        calls.map((tc) => {
          beforeEachAsk();
          return opts.approve(tc);
        }),
      );
      for (const [i, decision] of decisions.entries()) {
        yield approvalDecision(decision, toolCallIds[i]!);
      }
      yield assistantText("done");
    },
  });
}

/** The `session_approvals` events one user's live channel received. */
function inbox(t: TestApp, userId: string) {
  const events: ServerEvent[] = [];
  t.deps.channels.get(userChannelKey(userId)).subscribe((evt) => {
    if (evt.event === "server_event") events.push(JSON.parse(evt.data) as ServerEvent);
  });
  return {
    events,
    approvals: () => events.flatMap((e) => (e.type === "session_approvals" ? [e] : [])),
  };
}

let t: TestApp;
let api: ReturnType<typeof apiClient>;

beforeAll(async () => {
  t = await createTestApp();
  api = apiClient(t.app, (await provisionUser(t.app, "owner")).cookie);
  await provisionUser(t.app, "stranger");
});
afterAll(async () => {
  await t.cleanup();
});

describe("session_approvals on the user channel", () => {
  let SID: string;
  let owner: ReturnType<typeof inbox>;
  let stranger: ReturnType<typeof inbox>;

  beforeEach(() => {
    SID = uniqueSessionId();
    owner = inbox(t, "owner");
    stranger = inbox(t, "stranger");
  });

  it("an escalated call publishes the count 1, and the person's answer the count 0", async () => {
    adoptSession(t.deps, approvingSession(SID, ["tc-1"]), {
      projectId: PROJECT,
      approvalMode: "always-ask",
    });
    await t.deps.manager.startTask(SID, [userText("go")]);
    await waitFor(() => owner.approvals().length === 1);
    expect(owner.approvals()).toEqual([
      { type: "session_approvals", sessionId: SID, count: 1, since: expect.any(String) },
    ]);

    const res = await api.post(`/api/sessions/${SID}/approvals/tc-1`, { decision: "allow" });
    expect(res.status).toBe(204);
    expect(owner.approvals().at(-1)).toEqual({
      type: "session_approvals",
      sessionId: SID,
      count: 0,
    });
    await waitFor(() => t.deps.manager.statusOf(SID) === "idle");
    expect(owner.approvals()).toHaveLength(2);
    expect(stranger.events).toEqual([]);
  });

  it("waits since its oldest open call asked, however late it runs or is read", async () => {
    const start = Date.now();
    const [first, second] = [1, 2].map((n) => new Date(start + n * 60_000).toISOString());
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    try {
      adoptSession(
        t.deps,
        approvingSession(SID, ["tc-1", "tc-2"], () => {
          vi.setSystemTime(Date.now() + 60_000);
        }),
        { projectId: PROJECT, approvalMode: "always-ask" },
      );
      await t.deps.manager.startTask(SID, [userText("go")]);
      await waitFor(() => owner.approvals().length === 2);
      const row = async () => (await api.get(`/api/sessions/${SID}`)).json();
      expect(owner.approvals().map((e) => e.since)).toEqual([first, first]);
      expect((await row()).session).toMatchObject({ pendingApprovalCount: 2, waitingSince: first });

      await api.post(`/api/sessions/${SID}/approvals/tc-1`, { decision: "allow" });
      expect(owner.approvals().at(-1)).toMatchObject({ count: 1, since: second });
      await api.post(`/api/sessions/${SID}/approvals/tc-2`, { decision: "allow" });
      await waitFor(() => t.deps.manager.statusOf(SID) === "idle");
      expect((await row()).session).not.toHaveProperty("waitingSince");
    } finally {
      vi.useRealTimers();
    }
  });

  it("a list read later is told of the archived conversation that waits, and of no other", async () => {
    const waits = async (source: "user" | "schedule", archived: boolean) => {
      const sessionId = uniqueSessionId();
      const row = { projectId: PROJECT, approvalMode: "always-ask" as const };
      adoptSession(t.deps, approvingSession(sessionId, ["tc-1"]), row);
      t.deps.sessionSources.set(sessionId, source);
      if (archived) t.deps.sessionsRepo.setListing([sessionId], "archived", "2026-12-23T08:00:00Z");
      await t.deps.manager.startTask(sessionId, [userText("go")]);
      await waitFor(() => t.deps.manager.pendingApprovalCount(sessionId) === 1);
      return sessionId;
    };
    const mine = await waits("user", true);
    const others = [await waits("schedule", false), await waits("user", false)];
    const batch = async () =>
      (await api.post(`/api/projects/${PROJECT}/sessions/batch`, { requests: [] })).json();
    expect((await batch()).waiting).toEqual([
      expect.objectContaining({
        sessionId: mine,
        archived: true,
        pendingApprovalCount: 1,
        waitingSince: expect.any(String),
      }),
    ]);

    for (const id of [mine, ...others]) {
      await api.post(`/api/sessions/${id}/approvals/tc-1`, { decision: "allow" });
    }
    expect((await batch()).waiting).toEqual([]);
  });

  it("an interrupt that denies two waiting calls publishes one event, with the count 0", async () => {
    adoptSession(t.deps, approvingSession(SID, ["tc-a", "tc-b"]), {
      projectId: PROJECT,
      approvalMode: "always-ask",
    });
    await t.deps.manager.startTask(SID, [userText("go")]);
    await waitFor(() => t.deps.manager.pendingApprovalCount(SID) === 2);
    expect(owner.approvals().map((e) => e.count)).toEqual([1, 2]);

    t.deps.manager.abortTask(SID);
    await waitFor(() => t.deps.manager.statusOf(SID) === "idle");
    expect(owner.approvals().map((e) => e.count)).toEqual([1, 2, 0]);
  });

  it("a call nobody is asked about (allow-all) publishes nothing", async () => {
    adoptSession(t.deps, approvingSession(SID, ["tc-auto"]), {
      projectId: PROJECT,
      approvalMode: "allow-all",
    });
    await t.deps.manager.startTask(SID, [userText("go")]);
    await waitFor(() => t.deps.manager.statusOf(SID) === "idle");
    expect(owner.approvals()).toEqual([]);
  });
});
