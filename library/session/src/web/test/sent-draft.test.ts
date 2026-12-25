/**
 * What becomes of a draft whose message is on its way (sent-draft.ts), and how a page that never
 * heard the answer tells whether it arrived. The reload itself is in
 * packages/web/e2e/home-send-reload.spec.mjs.
 *
 * - Given a draft parked while its message was on its way, and a new one that begins with the same
 *   words, the message leaves the parked one; the new one stays whole.
 * - Given another window has written the new-chat slot since, nothing in it changes.
 * - Given letters typed into the middle of the message on its way, where the caret stood, only they
 *   are left of it. Given words put over a selection or by the app, all stay: they can begin and end
 *   like the message, and nobody can say which are new.
 * - Given text written after the message, it stays, unless it goes along to the conversation.
 * - Given a message sent into a conversation, it has arrived when the transcript holds its words
 *   and is newer than what was there when it was sent, or when they wait for the run; the same
 *   words said before do not count. Nobody can say while the loaded part of the transcript starts
 *   after the message was sent.
 * - Given the same words were sent just before, and wait for the run or are not to be seen yet, the
 *   message has arrived only when they are there once more than that.
 * - Given New chat opened again while its message is on its way, it learns where the message went,
 *   and the page that sent it knows that there is one to go on there; once left, there is none.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { ChatItem } from "@prismshadow/penguin-web/internal";
import {
  draftKey,
  loadDraft,
  saveDraft,
  type DraftStorage,
} from "@prismshadow/penguin-library-session/web/chat/draft-cache";
import {
  findDraftSession,
  parkActiveDraft,
} from "@prismshadow/penguin-library-session/web/chat/draft-sessions";
import {
  arrivedHere,
  before as foundThere,
  followSend,
  isUnderWay,
  latestMark,
  newestSent,
  noteEdit,
  notePosted,
  reachesBack,
  sendUnderWay,
  sendingMark,
  takeSentFromDraft,
  textAfterSend,
  whereArrived,
  whereUnsent,
} from "@prismshadow/penguin-library-session/web/chat/sent-draft";

const PROJECT = "proj";
const sent = { sentAt: "2026-12-22T10:00:00.000Z", text: "fix", skills: [], attachments: [] };
/** A user of its own for every case: the parked drafts are kept in memory by user and Project. */
let user = 0;
let USER = "";
let storage: DraftStorage;
const slot = () => loadDraft(draftKey(USER, PROJECT), storage);
const write = (text: string, sending = false) =>
  saveDraft(
    draftKey(USER, PROJECT),
    { id: `${USER}-${text}`, text, ...(sending ? { sending: sendingMark(sent) } : {}) },
    storage,
  );
const parked = () => findDraftSession(USER, PROJECT, () => true, storage);
/** The message has gone, and all of its box along, which last `saved` this. */
const take = (saved?: string) =>
  takeSentFromDraft(USER, PROJECT, undefined, sent, {
    ...(saved === undefined ? {} : { saved }),
    storage,
  });

beforeEach(() => {
  USER = `u${(user += 1)}`;
  const kept = new Map<string, string>();
  storage = {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
  };
});

describe("the draft a message is leaving", () => {
  it("is the one parked meanwhile, not a new one that begins with the same words", () => {
    write("fix", true);
    parkActiveDraft(USER, PROJECT, storage);
    write("fix the tests too");
    expect(whereUnsent(USER, PROJECT, undefined, sent, storage)).toBe("drafts");
    expect(take()).toBe(true);
    expect(slot().text).toBe("fix the tests too");
    expect(parked()).toBeNull();
  });

  it("is none once another window has written over it", () => {
    write("fix", true);
    write("fix it from window two");
    expect(take("fix")).toBe(false);
    expect(slot().text).toBe("fix it from window two");
  });

  it("keeps what was written after the message, unless that goes along", () => {
    write("fix and more", true);
    expect(take()).toBe(true);
    expect(slot()).toEqual({ id: expect.any(String), text: "and more" });

    write("fix and more", true);
    expect(take("fix and more")).toBe(true);
    expect(slot()).toEqual({});

    // Another window wrote as well, and the box has not shown it yet.
    write("from window two\nfix and more", true);
    expect(take("fix and more")).toBe(true);
    expect(slot()).toEqual({ id: expect.any(String), text: "from window two" });
  });
});

describe("the box a message is leaving", () => {
  /** What is left of `text` after one edit by hand, which put `put` in the place of `from` to `to`. */
  const left = (text: string, from: number, to: number, put: string, isByHand = true) => {
    const message = { sentAt: `${text} ${from} ${to} ${put} ${isByHand}`, text };
    const box = text.slice(0, from) + put + text.slice(to);
    noteEdit(message, box, isByHand ? { from, to } : undefined);
    return textAfterSend(box, message);
  };
  const [SENT, ALL] = ["before new after", "before new after".length];

  it.each([
    ["behind it", SENT, ALL, ALL, " and on", "and on"],
    ["right behind it", SENT, ALL, ALL, "and on", "and on"],
    ["in its middle", SENT, 10, 10, " and on", "and on"],
    ["in its middle, like what follows", SENT, 11, 11, "and on ", "and on "],
    ["in its middle, in Chinese", "今天潮汐", 2, 2, "看", "看"],
    ["in front of it", SENT, 0, 0, "on ", "on "],
    ["over a word of it", SENT, 7, 10, "on", "before on after"],
    ["over all of it", SENT, 0, ALL, "quite another", "quite another"],
    // Pasted over a selection, words can begin and end like the message.
    ["over its last word", "please ok", 7, 9, "oh look", "please oh look"],
    ["over all, much the same", "ok", 0, 2, "oh look", "oh look"],
    ["over a word, with that in it", "test the app", 9, 12, "web app", "test the web app"],
    ["over a word, in Chinese", "请看日志", 1, 4, "重启后再看日志", "请重启后再看日志"],
  ])("keeps what was typed since: %s", (_name, text, from, to, put, rest) => {
    expect(left(text, from, to, put)).toBe(rest);
  });

  it("keeps a text whole that the app has set there", () => {
    expect(left("ok", 0, 2, "oh look", false)).toBe("oh look");
  });

  it("goes on in its middle letter by letter, and keeps all once anything else is changed", () => {
    const message = { sentAt: "by letter", text: SENT };
    const type = (text: string, from: number, to = from) => noteEdit(message, text, { from, to });
    type("before new xafter", 11);
    type("before new xyafter", 12);
    expect(textAfterSend("before new xyafter", message)).toBe("xy");
    type("efore new xyafter", 1);
    type("before new xyafter", 0);
    expect(textAfterSend("before new xyafter", message)).toBe("before new xyafter");
  });
});

describe("words changed in a message that letters were typed into", () => {
  let sentAt = 0;
  /** What is left of `sent` after the edits, each `[from, to, put]`. */
  const left = (sent: string, ...edits: [number, number, string][]) => {
    const message = { sentAt: `into ${(sentAt += 1)}`, text: sent };
    let box = sent;
    for (const [from, to, put] of edits) {
      box = box.slice(0, from) + put + box.slice(to);
      const edited = { from, to };
      // The box notes it, and then its draft.
      noteEdit(message, box, edited);
      noteEdit(message, box, edited);
    }
    return textAfterSend(box, message);
  };

  it.each<[string, string, [number, number, string][], string]>([
    [
      "another word of it",
      "please ok",
      [
        [7, 7, "x "],
        [9, 11, "oh look"],
      ],
      "please x oh look",
    ],
    [
      "the rest, in Chinese",
      "请看日志",
      [
        [1, 1, "先"],
        [2, 5, "重启后再看日志"],
      ],
      "请先重启后再看日志",
    ],
    [
      "its end, with its own words in front",
      "ok",
      [
        [0, 0, "ok x "],
        [5, 7, "oh ok"],
      ],
      "ok x oh ok",
    ],
    [
      "the typed letters",
      "please ok",
      [
        [7, 7, "xy "],
        [7, 9, "a"],
      ],
      "a ",
    ],
    [
      "the last typed letter",
      "please ok",
      [
        [7, 7, "xy"],
        [9, 9, ""],
        [8, 9, ""],
      ],
      "x",
    ],
    [
      "all of the typed letters",
      "please ok",
      [
        [7, 7, "xy"],
        [7, 9, ""],
      ],
      "",
    ],
  ])("keeps what is new: %s", (_name, sent, edits, rest) => {
    expect(left(sent, ...edits)).toBe(rest);
  });

  it("keeps all once the app has set another text", () => {
    const message = { sentAt: "into, by the app", text: "please ok" };
    noteEdit(message, "please xok", { from: 7, to: 7 });
    noteEdit(message, "please xok");
    expect(textAfterSend("please xok", message)).toBe("x");
    noteEdit(message, "please xy ok");
    expect(textAfterSend("please xy ok", message)).toBe("please xy ok");
  });
});

describe("a message sent into a conversation, its answer never heard", () => {
  let id = 0;
  const said = (text: string, atMs: number, kind = "user_text") =>
    ({ kind, id: (id += 1), text, atMs }) as ChatItem;
  const before = [said("yes", 1_000), said("go on", 2_000)];
  const mark = sendingMark(sent, { body: "yes", after: newestSent(before) });

  it.each([
    ["is not there while only an older message says the same", before, [], false],
    ["has arrived once a newer one does", [...before, said("yes", 3_000)], [], true],
    ["has arrived as a steer", [...before, said("yes", 3_000, "user_steering")], [], true],
    ["is not there because of a newer one that says more", [said("yes, but", 3_000)], [], false],
    ["has arrived when it waits for the run", before, [{ text: "yes" }], true],
  ])("%s", (_, items, waiting, arrived) => {
    expect(arrivedHere(mark, items, waiting)).toBe(arrived);
  });

  it("counts the first message of a conversation with nothing in it", () => {
    const first = sendingMark(sent, { body: "yes", after: newestSent([]) });
    expect(arrivedHere(first, [said("yes", 10)], [])).toBe(true);
    // Never posted here: there is nothing to look for.
    expect(arrivedHere(sendingMark(sent), [said("fix", 10)], [])).toBe(false);
  });

  it("is a picture alone when it had no words, and no picture that came with any", () => {
    const pictures = sendingMark(sent, { body: "", after: 2_000 });
    const picture = (atMs: number): ChatItem => ({
      kind: "user_image",
      id: atMs,
      imageUrl: "/a.png",
      atMs,
    });
    expect(arrivedHere(pictures, [picture(2_000)], [])).toBe(false);
    expect(arrivedHere(pictures, [said("look", 3_000), picture(3_000), picture(3_001)], [])).toBe(
      false,
    );
    expect(arrivedHere(pictures, [picture(3_000), picture(3_001)], [])).toBe(true);
    expect(newestSent([said("look", 1_000), picture(4_000)])).toBe(4_000);
  });

  it("is not there because of the same words sent just before it", () => {
    const waiting = [{ text: "yes" }];
    const twice = (...found: Parameters<typeof foundThere>) =>
      sendingMark(sent, { body: "yes", ...foundThere(...found) });
    // The first one waits for the run, and then goes into the transcript.
    const second = twice("yes", before, waiting, null);
    expect(second).toMatchObject({ after: 2_000, already: 1 });
    expect(arrivedHere(second, before, waiting)).toBe(false);
    expect(arrivedHere(second, [...before, said("yes", 3_000)], [])).toBe(false);
    expect(arrivedHere(second, [...before, said("yes", 3_000)], waiting)).toBe(true);
    expect(arrivedHere(second, before, [...waiting, ...waiting])).toBe(true);
    // The server took the first one a moment ago, and the page has yet to see it.
    const unseen = twice("yes", before, [], mark);
    expect(arrivedHere(unseen, before, waiting)).toBe(false);
    expect(arrivedHere(unseen, before, [...waiting, ...waiting])).toBe(true);
    // Seen by now, or other words: nothing to wait for.
    expect(foundThere("yes", [...before, said("yes", 3_000)], [], mark).already).toBe(0);
    expect(foundThere("no", before, waiting, mark).already).toBe(0);
  });

  it("can lie above the loaded part, until that goes back to where it was sent", () => {
    const rounds = [said("go on with the goal", 5_000), said("go on with the goal", 6_000)];
    expect(reachesBack(mark, rounds)).toBe(false);
    expect(reachesBack(mark, [said("go on", 2_000), ...rounds])).toBe(true);
    // The first message of a conversation: only its very beginning is far enough.
    expect(reachesBack(sendingMark(sent, { body: "yes", after: 0 }), rounds)).toBe(false);
  });
});

describe("New chat opened again while its message is on its way", () => {
  it("goes on with the message, unless it was left again", async () => {
    write("fix and more", true);
    const mark = slot().sending!;
    expect(isUnderWay(mark)).toBe(false);
    const sending = sendUnderWay(sent, null);
    expect(isUnderWay(mark)).toBe(true);
    expect(sending.followed()).toBe(false);
    const release = followSend(mark);
    expect(sending.followed()).toBe(true);
    const where = whereArrived(mark);

    // Posted meanwhile: what this page writes from its older mark must not forget where.
    const posted = sendingMark(sent, { to: "session-1" });
    notePosted(USER, PROJECT, undefined, posted, storage);
    expect(latestMark(mark)).toEqual(posted);

    const landed = { sessionId: "session-1", attachments: ["tray-1"] };
    sending.end(landed);
    expect(await where).toEqual(landed);
    expect(isUnderWay(mark)).toBe(false);
    release();
    expect(sending.followed()).toBe(false);
  });

  it("keeps the text when the message was never created", async () => {
    const never = { ...sent, sentAt: "2026-12-22T11:00:00.000Z" };
    const sending = sendUnderWay(never, null);
    const where = whereArrived(sendingMark(never));
    sending.end(null);
    expect(await where).toBe("not-taken");
  });
});
