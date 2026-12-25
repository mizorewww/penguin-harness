// @vitest-environment jsdom
/**
 * What is written while a message is on its way (chat/sent-draft.ts) is another message: in a
 * conversation opened since, whose draft the same hook stores (chat/use-session-draft.ts), and in a
 * box that stores no draft.
 *
 * - Given steering went out of the first conversation, with or without a Skill picked beside it, and
 *   the second one is being typed in as the answer comes, each keeps its own draft: the first loses
 *   what was sent and nothing else, the second has its words and its Skill.
 * - Given what is typed in the second one begins with the very words that were sent, they stay.
 * - Given a subagent's box, and "google it" typed or pasted over "go" before "go" has gone, it stays.
 * - Given the run ends as "go" is steered into it, so that it goes out again as a message, the same.
 * - Given the same words pasted over themselves, they stay; given a key that changes nothing, they go.
 * - Given words are composed inside the message, all of it stays; composed beside the message
 *   of another window, the draft keeps its name.
 * - Given a word is composed as the message is taken, the box changes once that word is confirmed.
 * - Given another window sends the message while words are composed or typed behind it, these stay
 *   and the message goes, once no word is being composed.
 * - Given a queued message is taken back and another conversation opened before it comes, it is in
 *   the box of its own conversation, once: opened again before or after that, or loaded again.
 * - Given it comes while a word is composed, it is put in front once that word is confirmed.
 * - Given two messages with a clip each are taken back and both come while another conversation is
 *   open, their own one has the words and the clips of both.
 */
import { createElement as h, useState, type ComponentProps } from "react";
import { afterEach, expect, it } from "vitest";
import type { RecalledMessageResponse } from "@prismshadow/penguin-server/api";
import { ChatInput } from "@prismshadow/penguin-library-session/web/chat/chat-input";
import {
  loadDraft,
  saveDraft,
  sessionDraftKey,
} from "@prismshadow/penguin-library-session/web/chat/draft-cache";
import {
  resetAllSessionUiSnapshots,
  SessionUiStateProvider,
} from "@prismshadow/penguin-library-session/web/chat/session-ui-state";
import { afterEdit, sendingMark } from "@prismshadow/penguin-library-session/web/chat/sent-draft";
import { composed } from "@prismshadow/penguin-library-session/web/chat/type-ahead";
import { useSessionDraft } from "@prismshadow/penguin-library-session/web/chat/use-session-draft";
import { S } from "@prismshadow/penguin-web/internal";
import { ADMIN_ME } from "@prismshadow/penguin-web/test-helpers/admin-settings";
import {
  click,
  compose,
  pasteOver,
  run,
  type,
  unmountAll,
  waitFor,
} from "@prismshadow/penguin-web/test-helpers/dom";
import { draftWorld, mountInWorld } from "@prismshadow/penguin-web/test-helpers/draft-world";

type Props = ComponentProps<typeof ChatInput>;
type Answer = Awaited<ReturnType<NonNullable<Props["onSteer"]>>>;

const keyOf = (id: string) => sessionDraftKey(ADMIN_ME.user.userId, id);
const box = () => document.querySelector("textarea")!;

const enter = () =>
  run(() =>
    box().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    ),
  );

let open: (id: string) => void;
let answer: (answer: Answer) => void;
let steered: string[];
let takenBack: (message: RecalledMessageResponse) => void;

const QUEUED = { id: "f1", text: "the queued one", imageCount: 0, fileCount: 0 };
const later = (ms: number) => run(() => new Promise((resolve) => setTimeout(resolve, ms)));

/** What another window of this browser says once its message has gone. */
const ELSEWHERE = {
  sentAt: "2026-01-01T00:00:00.000Z",
  text: "看潮汐表，",
  key: "message",
  body: "看潮汐表，",
  after: 0,
  to: "a",
};

/** The page of a running conversation; `open` shows another in its place, as the route does. */
function Page() {
  const [id, setId] = useState("a");
  open = setId;
  const draft = useSessionDraft(id);
  const composer = h(ChatInput, {
    key: id,
    status: "running",
    sessionId: id,
    agents: [],
    skills: ["one", "two"].map((name) => ({ name, description: name })),
    approvalMode: "always-ask",
    approvalModes: ["always-ask"],
    modelRef: { provider: "openai", modelId: "gpt-4o" },
    contextNow: 0,
    onSend: async () => true,
    onStop: async () => {},
    onSteer: async (...[text, , , sent]: Parameters<NonNullable<Props["onSteer"]>>) => {
      steered.push(text);
      draft.markSending(sendingMark(sent, { to: id }));
      const came = await new Promise<Answer>((resolve) => (answer = resolve));
      await composed(sent.box);
      if (came === "queued") draft.discard(sent);
      else draft.refuse(sent);
      return came;
    },
    initialText: draft.initial.text ?? "",
    onTextChange: draft.onTextChange,
    outsideWords: draft.outside,
    // Another window's message, as the transcript finds it (main-chat-transcript.tsx).
    alreadySent: draft.unanswered?.sentAt === ELSEWHERE.sentAt ? draft.unanswered : null,
    onAlreadySent: draft.discard,
    initialSkills: draft.initial.skills,
    onSkillsChange: draft.onSkillsChange,
    pendingFollowUps: id === "a" ? [QUEUED] : [],
    onRecallFollowUp: () =>
      new Promise<RecalledMessageResponse>((resolve) => (takenBack = resolve)),
  } as unknown as Props);
  return h(SessionUiStateProvider, { scopeKey: "scope", sessionId: id, children: composer });
}

afterEach(async () => {
  await unmountAll();
  resetAllSessionUiSnapshots();
  localStorage.clear();
});

it.each<[string[], string, Answer]>([
  [["one"], "in the other one", "queued"],
  [[], "in the other one", "queued"],
  [["one"], "Plan the migration of the other one", "queued"],
  [["one"], "in the other one", "failed"],
])("with the Skills %j, %j typed elsewhere, answered %s", async (skills, words, came) => {
  draftWorld();
  steered = [];
  saveDraft(keyOf("a"), { text: "Plan the migration", skills });
  saveDraft(keyOf("b"), { text: "", skills: ["two"] });
  await mountInWorld(h(Page));
  await waitFor(() => document.querySelector("textarea")?.value === "Plan the migration", 40);
  await enter();
  await waitFor(() => steered.length === 1, 40);

  await run(() => open("b"));
  await waitFor(() => box().value === "", 40);
  await type(box(), words);
  await run(() => answer(came));
  await run(() => new Promise((resolve) => setTimeout(resolve, 400)));
  await unmountAll();

  expect(loadDraft(keyOf("b"))).toMatchObject({ text: words, skills: ["two"] });
  const first = loadDraft(keyOf("a"));
  expect(first.text ?? "").toBe(came === "queued" ? "" : "Plan the migration");
  expect(first.skills ?? []).toEqual(skills);
  expect(first.sending).toBeUndefined();
});

it.each(["typed", "pasted"])("a subagent's box keeps what is %s over the message", async (how) => {
  draftWorld();
  steered = [];
  await mountInWorld(
    h(ChatInput, {
      variant: "subagent",
      status: "running",
      agents: [],
      skills: [],
      approvalMode: "always-ask",
      approvalModes: ["always-ask"],
      modelRef: null,
      contextNow: 0,
      onSend: async () => true,
      onStop: async () => {},
      onSteer: (text: string) => {
        steered.push(text);
        return new Promise<Answer>((resolve) => (answer = resolve));
      },
    } as unknown as Props),
  );
  await waitFor(() => document.querySelector("textarea") !== null, 40);
  await type(box(), "go");
  await enter();
  await waitFor(() => steered.length === 1, 40);
  if (how === "typed") {
    await type(box(), "");
    await type(box(), "google it");
  } else await pasteOver(box(), "google it");
  await run(() => answer("queued"));
  await run(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(box().value).toBe("google it");
  expect(steered).toEqual(["go"]);
});

it.each<[string, string, Answer, string]>([
  ["other words pasted over", "google it", "not_running", "google it"],
  ["the same words pasted over", "go", "queued", "go"],
  ["a key that changes nothing", "", "queued", ""],
])("%s the message", async (_what, words, came, left) => {
  draftWorld();
  steered = [];
  saveDraft(keyOf("a"), { text: "go" });
  await mountInWorld(h(Page));
  await waitFor(() => document.querySelector("textarea")?.value === "go", 40);
  await enter();
  await waitFor(() => steered.length === 1, 40);
  if (words !== "") await pasteOver(box(), words);
  else {
    box().setSelectionRange(0, 0);
    await run(() => box().dispatchEvent(new Event("beforeinput", { bubbles: true })));
  }
  await run(() => answer(came));
  await later(400);
  expect(box().value).toBe(left);
  expect(loadDraft(keyOf("a")).text ?? "").toBe(left);
});

it("words composed in the message on its way stay with all of it", async () => {
  draftWorld();
  steered = [];
  saveDraft(keyOf("a"), { text: "请看日志" });
  await mountInWorld(h(Page));
  await waitFor(() => document.querySelector("textarea")?.value === "请看日志", 40);
  await enter();
  await waitFor(() => steered.length === 1, 40);
  await compose(box(), 1, ["x", "xi", "xian", "先"]);
  await compose(box(), 2, ["z", "za", "再"]);
  await run(() => answer("queued"));
  await later(400);
  expect(box().value).toBe("请先再看日志");
});

it("a message taken while a word is composed behind it leaves once the word is confirmed", async () => {
  draftWorld();
  steered = [];
  saveDraft(keyOf("a"), { text: "看日志" });
  await mountInWorld(h(Page));
  await waitFor(() => document.querySelector("textarea")?.value === "看日志", 40);
  await enter();
  await waitFor(() => steered.length === 1, 40);
  const seen: string[] = [];
  const after = async () => {
    if (seen.length === 0) await run(() => answer("queued"));
    await later(300);
    seen.push(box().value);
  };
  box().focus();
  await compose(box(), 3, ["z", "zai", "再看"], { after });
  // Anything written into the box now would break the composition off.
  expect(seen).toEqual(["看日志z", "看日志zai", "看日志再看"]);
  await later(400);
  expect(box().value).toBe("再看");
  await unmountAll();
  expect(loadDraft(keyOf("a")).text).toBe("再看");
});

it.each([
  ["composed", 1],
  ["composed", 2],
  ["composed", 3],
  ["typed", 1],
  ["typed", 2],
])(
  "words %s behind another window's message stay without it (it left at step %i)",
  async (how, at) => {
    draftWorld();
    const key = keyOf("a");
    saveDraft(key, { id: "one", text: "看潮汐表，" });
    await mountInWorld(h(Page));
    await waitFor(() => document.querySelector("textarea")?.value === "看潮汐表，", 40);
    const steps = how === "composed" ? ["z", "zai", "再看"] : ["再", "看"];
    const seen: string[] = [];
    const after = async () => {
      if (seen.length + 1 === at)
        await run(() => {
          // As the other window does it (use-session-draft.ts): its word, then the draft without it.
          const word = JSON.stringify({ key, id: "one", mark: ELSEWHERE });
          window.dispatchEvent(
            new StorageEvent("storage", { key: "penguin.sentDraft", newValue: word }),
          );
          const oldValue = localStorage.getItem(key);
          localStorage.removeItem(key);
          window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue: null }));
        });
      await later(how === "composed" ? 300 : 0);
      seen.push(box().value);
    };
    box().focus();
    if (how === "composed") {
      await compose(box(), 5, steps, { after });
      // Anything written into the box now would break the composition off.
      expect(seen).toEqual(steps.map((step) => `看潮汐表，${step}`));
    } else
      for (const letter of steps) {
        await type(box(), box().value + letter);
        await after();
      }
    await later(400);
    await run(() => box().blur());
    await later(400);
    expect(box().value).toBe("再看");
    expect(loadDraft(key).text).toBe("再看");
  },
);

it("letters like the message, typed behind it without a pause, stay when another window sent it", async () => {
  draftWorld();
  const key = keyOf("a");
  const { text } = ELSEWHERE;
  const elsewhere = (json: string | null) =>
    run(() => {
      if (json === null) localStorage.removeItem(key);
      else localStorage.setItem(key, json);
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: json }));
    });
  saveDraft(key, { id: "one", text });
  await mountInWorld(h(Page));
  await waitFor(() => document.querySelector("textarea")?.value === text, 40);
  box().focus();
  const typed = async (words: string) => {
    for (const letter of words) await type(box(), box().value + letter);
  };
  await typed("看");
  await elsewhere(JSON.stringify({ id: "one", text, sending: { isHere: true, ...ELSEWHERE } }));
  await typed("潮");
  await run(() => {
    const word = JSON.stringify({ key, id: "one", mark: ELSEWHERE });
    window.dispatchEvent(new StorageEvent("storage", { key: "penguin.sentDraft", newValue: word }));
  });
  await elsewhere(null);
  await typed("汐表，再");
  // Nothing the other window did has reached the box, nor has the box written over its draft.
  expect([box().value, loadDraft(key).text]).toEqual([`${text}看潮汐表，再`, undefined]);
  await later(400);
  expect([box().value, loadDraft(key).text]).toEqual(["看潮汐表，再", "看潮汐表，再"]);
  await later(400);
  expect([box().value, loadDraft(key).text]).toEqual(["看潮汐表，再", "看潮汐表，再"]);
});

it("words composed beside another window's message are no other draft", async () => {
  draftWorld();
  const edits: Parameters<NonNullable<Props["onTextChange"]>>[] = [];
  await mountInWorld(
    h(ChatInput, {
      variant: "subagent",
      status: "running",
      agents: [],
      skills: [],
      approvalMode: "always-ask",
      approvalModes: ["always-ask"],
      modelRef: null,
      contextNow: 0,
      onSend: async () => true,
      onStop: async () => {},
      onTextChange: (...edit: (typeof edits)[number]) => void edits.push(edit),
    } as unknown as Props),
  );
  await waitFor(() => document.querySelector("textarea") !== null, 40);
  await type(box(), "看日志");
  edits.length = 0;
  await compose(box(), 3, ["x", "xi", "先"]);
  // The draft hears of the word, and of none of its letters.
  expect(edits).toEqual([["看日志先", { from: 3, to: 3 }]]);
  expect(afterEdit({ id: "one", mark: null, out: "看日志" }, ...edits[0]!).id).toBe("one");
});

it.each(["opened again after", "opened again before", "loaded again"])(
  "a message taken back comes to its own conversation, %s",
  async (when) => {
    draftWorld();
    saveDraft(keyOf("a"), { text: "mine" });
    saveDraft(keyOf("b"), { text: "", skills: ["two"] });
    await mountInWorld(h(Page));
    await waitFor(() => document.querySelector("textarea")?.value === "mine", 40);
    await click(document.querySelector(`button[aria-label="${S.chat.recallQueued}"]`)!);
    await run(() => open("b"));
    await waitFor(() => box().value === "", 40);
    await type(box(), "written in b");
    if (when === "opened again before") {
      await run(() => open("a"));
      await waitFor(() => box().value === "mine", 40);
      await type(box(), "mine and more");
    }
    await run(() => takenBack({ text: QUEUED.text, images: [], files: [] }));
    await later(400);
    if (when === "loaded again") {
      await unmountAll();
      resetAllSessionUiSnapshots();
      await mountInWorld(h(Page));
      await waitFor(() => document.querySelector("textarea") !== null, 40);
    } else await run(() => open("a"));
    const whole = `the queued one\nmine${when === "opened again before" ? " and more" : ""}`;
    await waitFor(() => box().value === whole, 40);
    await later(400);
    await unmountAll();
    expect(loadDraft(keyOf("a"))).toMatchObject({ text: whole });
    expect(loadDraft(keyOf("a")).skills).toBeUndefined();
    expect(loadDraft(keyOf("b"))).toMatchObject({ text: "written in b", skills: ["two"] });
  },
);

it("a message taken back while a word is composed comes once that word is confirmed", async () => {
  draftWorld();
  saveDraft(keyOf("a"), { text: "看" });
  await mountInWorld(h(Page));
  await waitFor(() => document.querySelector("textarea")?.value === "看", 40);
  await click(document.querySelector(`button[aria-label="${S.chat.recallQueued}"]`)!);
  const seen: string[] = [];
  const after = async () => {
    if (seen.length === 0) await run(() => takenBack({ text: QUEUED.text, images: [], files: [] }));
    await later(300);
    seen.push(box().value);
  };
  box().focus();
  await compose(box(), 1, ["c", "chao", "潮汐"], { after });
  expect(seen).toEqual(["看c", "看chao", "看潮汐"]);
  await later(400);
  expect(box().value).toBe("the queued one\n看潮汐");
});

it("two messages taken back while away keep the clips of both", async () => {
  draftWorld();
  const clip = (bytes: string) => `data:audio/wav;base64,${bytes}`;
  const recall = `button[aria-label="${S.chat.recallQueued}"]`;
  await mountInWorld(h(Page));
  const come: Array<() => void> = [];
  for (const [text, bytes] of [
    ["the first one", "UklGRg=="],
    ["the second one", "UklGRgAA"],
  ] as const) {
    await run(() => open("a"));
    await waitFor(() => document.querySelector(recall) !== null, 40);
    await click(document.querySelector(recall)!);
    const back = takenBack;
    come.push(() => back({ text, images: [], files: [], audio: [clip(bytes)] }));
    await run(() => open("b"));
    await waitFor(() => document.querySelector(recall) === null, 40);
  }
  for (const it of come) await run(it);
  await later(50);
  expect(document.querySelectorAll("audio")).toHaveLength(0);

  await run(() => open("a"));
  await waitFor(() => box().value !== "", 40);
  expect(box().value).toBe("the second one\nthe first one");
  await waitFor(() => document.querySelectorAll("audio").length > 0, 40);
  expect([...document.querySelectorAll("audio")].map((el) => el.src)).toEqual([
    clip("UklGRgAA"),
    clip("UklGRg=="),
  ]);
});
