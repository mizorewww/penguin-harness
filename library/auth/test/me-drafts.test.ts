/**
 * GET|PATCH /api/me/drafts: a user's unsent drafts, kept on the server so they follow the account.
 *
 * Mounted standalone (standalone-app.ts): the /api/me group over the real user_drafts repo,
 * with the workspace domain's real parser and bounds injected as the server injects them.
 * The deletion-cascade case (drafts dropped when the Session or Project that owns them is
 * deleted) stays with the server suite's me-drafts.test.ts — it needs the sessions/projects
 * routes. Migrated from packages/server/test/me-drafts.test.ts unchanged in its assertions.
 *
 * - Given two users, when one writes and removes drafts, then GET reads back exactly what that
 *   user wrote and the other user sees none of it.
 * - Given a patch with one bad entry (an unknown kind, a value over the cap, too many entries),
 *   when it is sent, then it is refused whole and nothing in it is stored.
 * - Given a patch that names the states it knows, when the account holds another one, then that
 *   draft stays as it is and comes back, and the rest is written; an emptied draft counts as a
 *   state, and one that is not there, never written or dropped to make room, as none. Every
 *   applied change is announced to the user's pages, once.
 * - Given a save that names the writers it ended, then what the drafts contain decides: one that
 *   contains the stored draft replaces it, unknown or not; words of an ended writer never get in,
 *   from whatever page and however late; and that is known of a draft that was never stored too.
 * - Given a page from before the ended writers, then the marks alone decide, and what it writes is
 *   there for the others.
 * - Given an account at its draft bound, when a patch writes one more, then the least recently
 *   written draft outside that patch goes and the new one stays.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DRAFT_VALUE_MAX_CHARS,
  DRAFTS_PATCH_MAX_ENTRIES,
  draftMark,
} from "@prismshadow/penguin-library-workspace/drafts";
import { DRAFTS_MAX_COUNT } from "@prismshadow/penguin-library-workspace/user-drafts";
import type { DraftsPatchResponse, DraftsResponse } from "../src/me-routes.js";
import { apiClient, provisionUser } from "./helpers.js";
import { createAuthTestApp } from "./standalone-app.js";
import type { AuthTestApp } from "./standalone-app.js";

type Client = ReturnType<typeof apiClient>;

async function draftsOf(api: Client): Promise<Record<string, unknown>> {
  const res = await api.get("/api/me/drafts");
  expect(res.status).toBe(200);
  return ((await res.json()) as DraftsResponse).drafts;
}

describe("/api/me/drafts", () => {
  let t: AuthTestApp;
  let ann: Client;
  let ben: Client;

  beforeEach(async () => {
    t = await createAuthTestApp();
    ann = apiClient(t.app, (await provisionUser(t.app, "ann")).cookie);
    ben = apiClient(t.app, (await provisionUser(t.app, "ben")).cookie);
  });
  afterEach(async () => {
    await t.cleanup();
  });

  it("stores and removes one user's drafts, out of every other user's sight", async () => {
    const written = await ann.patch("/api/me/drafts", {
      drafts: {
        "chat:ann-default_project": {
          text: "half a sentence",
          modelRef: { provider: "a", modelId: "m" },
        },
        "session:session-1": { text: "reply" },
        "parked:ann-default_project": [{ id: "draft-0000aaaa", savedAt: "", draft: { text: "x" } }],
      },
    });
    expect(written.status).toBe(204);
    expect(
      (await ann.patch("/api/me/drafts", { drafts: { "session:session-1": null } })).status,
    ).toBe(204);

    expect(await draftsOf(ann)).toEqual({
      "chat:ann-default_project": {
        text: "half a sentence",
        modelRef: { provider: "a", modelId: "m" },
      },
      "parked:ann-default_project": [{ id: "draft-0000aaaa", savedAt: "", draft: { text: "x" } }],
    });
    expect(await draftsOf(ben)).toEqual({});
  });

  it("refuses a patch with one bad entry whole, storing none of it", async () => {
    const fine = { "chat:ann-default_project": { text: "kept out" } };
    for (const bad of [
      { "notes:anything": { text: "an unknown kind" } },
      { "session:": { text: "no id" } },
      { "session:session-1": { text: "x".repeat(DRAFT_VALUE_MAX_CHARS) } },
    ]) {
      const res = await ann.patch("/api/me/drafts", { drafts: { ...fine, ...bad } });
      expect(res.status).toBe(400);
    }
    const tooMany = Object.fromEntries(
      Array.from({ length: DRAFTS_PATCH_MAX_ENTRIES + 1 }, (_, i) => [
        `session:s-${i}`,
        { text: "" },
      ]),
    );
    expect((await ann.patch("/api/me/drafts", { drafts: tooMany })).status).toBe(400);
    expect((await ann.patch("/api/me/drafts", { drafts: [] })).status).toBe(400);
    expect(await draftsOf(ann)).toEqual({});
  });

  it("leaves a draft that was changed elsewhere, and answers with it", async () => {
    const mark = (value: unknown) => draftMark(JSON.stringify(value));
    const save = async (drafts: object, known: object) => {
      const res = await ann.patch("/api/me/drafts", { drafts, known });
      expect(res.status).toBe(200);
      return ((await res.json()) as DraftsPatchResponse).held;
    };
    const [one, two] = [{ text: "one" }, { text: "two" }];
    await ann.patch("/api/me/drafts", { drafts: { "session:s": one } });
    // Typed into a box that had nothing, beside a new draft.
    expect(
      await save({ "session:s": two, "session:t": two }, { "session:s": [""], "session:t": [""] }),
    ).toEqual({ "session:s": one });
    expect(await draftsOf(ann)).toEqual({ "session:s": one, "session:t": two });
    expect(await save({ "session:s": two }, { "session:s": ["", mark(one)] })).toEqual({});

    // Sent there: gone for a page that still knows its words, and nothing new to one that doesn't.
    expect(await save({ "session:s": null }, { "session:s": [mark(two)] })).toEqual({});
    expect(await save({ "session:s": one }, { "session:s": [mark(two)] })).toEqual({
      "session:s": null,
    });
    const read = (await (await ann.get("/api/me/drafts?key=session:s")).json()) as DraftsResponse;
    expect(read).toEqual({ drafts: {}, emptied: ["session:s"], ended: {} });
    expect(await save({ "session:s": one }, { "session:s": [""] })).toEqual({});
    // Never there, or dropped: nothing says that its words were sent.
    expect(await save({ "session:u": one }, { "session:u": [mark(two)] })).toEqual({});
    for (const known of [{ "session:u": "x" }, { "session:u": Array(17).fill("x") }, []]) {
      const res = await ann.patch("/api/me/drafts", { drafts: { "session:u": two }, known });
      expect(res.status).toBe(400);
    }
    expect(t.announced).toEqual([
      ["session:s", mark(one)],
      ["session:t", mark(two)],
      ["session:s", mark(two)],
      ["session:s", ""],
      ["session:s", mark(one)],
      ["session:u", mark(one)],
    ]);
  });

  it("takes a draft that contains the stored one, and never words that were sent", async () => {
    const key = "session:s";
    const save = async (value: object | null, ended: object = {}, known: string[] = ["other"]) => {
      const patch = { drafts: { [key]: value }, known: { [key]: known }, ended: { [key]: ended } };
      const res = await ann.patch("/api/me/drafts", patch);
      expect(res.status).toBe(200);
      const { held, ended: over } = (await res.json()) as DraftsPatchResponse;
      return key in held ? { held: held[key], ended: over![key] ?? {} } : "taken";
    };
    const draft = (text: string, v: object) => ({ text, v });
    expect(await save(draft("one", { a: 1 }))).toBe("taken");
    // Two pages went on from it; the second one has not seen what the first one wrote.
    const both = draft("one two", { a: 1, b: 1 });
    expect(await save(both)).toBe("taken");
    expect(await save(draft("one x", { a: 2 }))).toEqual({ held: both, ended: {} });
    expect(await save(draft("one two x", { b: 1, a: 2 }))).toBe("taken");

    // Sent by a page that saw all of it, and by one that didn't: what it lacks stays.
    expect(await save(null, { a: -2 })).toMatchObject({ ended: { a: -2 } });
    expect(await save(null, { a: -2, b: -1 })).toBe("taken");
    const over = { held: null, ended: { a: -2, b: -1 } };
    expect(await save(draft("one two x", { b: 1, a: 2 }))).toEqual(over);
    expect(await save(draft("one two x y", { b: 1, a: 3 }), {}, [""])).toEqual(over);
    // New words get in once their page has heard that the draft was emptied.
    const anew = draft("y", { a: -2, b: -1, c: 1 });
    expect(await save(anew)).toEqual(over);
    expect(await save(anew, {}, [""])).toBe("taken");

    // Emptied before the account ever had it: a save that comes late finds that written down.
    const late = { drafts: { "session:t": null }, known: { "session:t": [""] } };
    await ann.patch("/api/me/drafts", { ...late, ended: { "session:t": { d: -1 } } });
    const read = (await (await ann.get("/api/me/drafts?key=session:t")).json()) as DraftsResponse;
    expect(read).toEqual({ drafts: {}, emptied: ["session:t"], ended: { "session:t": { d: -1 } } });
  });

  it("judges a list of parked drafts by each entry", async () => {
    const key = "parked:ann-default_project";
    const entry = (id: string, v: object) => ({ id, savedAt: "", draft: { text: id, v } });
    const save = async (value: unknown, ended: object, known: string[]) => {
      const patch = { drafts: { [key]: value }, known: { [key]: known }, ended: { [key]: ended } };
      return ((await (await ann.patch("/api/me/drafts", patch)).json()) as DraftsPatchResponse)
        .held;
    };
    const [one, two] = [entry("draft-1", { a: 1 }), entry("draft-2", { b: 1 })];
    expect(await save([one, two], {}, [""])).toEqual({});
    const mark = draftMark(JSON.stringify([one, two]));
    expect(await save([two], { a: -1 }, [mark])).toEqual({});
    expect(await save([one, two], {}, [draftMark(JSON.stringify([two]))])).toEqual({
      [key]: [two],
    });
  });

  it("goes by the marks alone for a page that names no ended writers", async () => {
    const key = "session:s";
    const save = async (value: object | null, more: object) =>
      (await ann.patch("/api/me/drafts", { drafts: { [key]: value }, ...more })).status;
    const known = (value: object | null) => ({
      known: { [key]: [draftMark(value && JSON.stringify(value))] },
    });
    const sent = { text: "one", v: { a: 1 } };
    await save(sent, { ...known(null), ended: { [key]: {} } });
    await save(null, { ...known(sent), ended: { [key]: { a: -1 } } });
    expect(await save(sent, known(null))).toBe(200);
    expect(await draftsOf(ann)).toEqual({ [key]: sent });
    expect(await save({ text: "two" }, {})).toBe(204);
    expect(await draftsOf(ann)).toEqual({ [key]: { text: "two" } });
    for (const ended of [[], { [key]: [] }, { [key]: "x" }]) {
      expect(await save(sent, { ...known(null), ended })).toBe(400);
    }
  });

  it("keeps an account within its bound by dropping its least recently written drafts", async () => {
    const key = (i: number) => `session:s-${String(i).padStart(4, "0")}`;
    for (let start = 0; start < DRAFTS_MAX_COUNT; start += DRAFTS_PATCH_MAX_ENTRIES) {
      const batch = Array.from({ length: DRAFTS_PATCH_MAX_ENTRIES }, (_, i) => [
        key(start + i),
        { text: "t" },
      ]);
      expect(
        (await ann.patch("/api/me/drafts", { drafts: Object.fromEntries(batch) })).status,
      ).toBe(204);
    }
    await ann.patch("/api/me/drafts", { drafts: { [key(DRAFTS_MAX_COUNT)]: { text: "newest" } } });

    const kept = await draftsOf(ann);
    expect(Object.keys(kept)).toHaveLength(DRAFTS_MAX_COUNT);
    expect(kept[key(0)]).toBeUndefined();
    expect(kept[key(1)]).toEqual({ text: "t" });
    expect(kept[key(DRAFTS_MAX_COUNT)]).toEqual({ text: "newest" });
  });

  it("takes the rows an earlier version left for emptied drafts for none", async () => {
    const insert = t.db.prepare(
      `INSERT INTO user_drafts (user_id, draft_key, session_id, project_id, value_json, updated_at)
       VALUES (?, ?, NULL, NULL, ?, ?)`,
    );
    insert.run("ann", "session:kept", JSON.stringify({ text: "old words" }), "2026-01-01");
    for (let i = 0; i < DRAFTS_MAX_COUNT; i += 1)
      insert.run("ann", `session:gone-${i}`, "null", "2026-01-02");

    expect(await draftsOf(ann)).toEqual({ "session:kept": { text: "old words" } });
    await ann.patch("/api/me/drafts", { drafts: { "session:new": { text: "new" } } });
    expect(await draftsOf(ann)).toEqual({
      "session:kept": { text: "old words" },
      "session:new": { text: "new" },
    });
  });
});
