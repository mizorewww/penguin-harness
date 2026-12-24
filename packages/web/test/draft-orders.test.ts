/**
 * What was sent never stands in a message box again, and nothing else is lost, in whatever order the
 * windows of a browser, a phone and the server come to it.
 *
 * Every order of the few things that happen is played, on the real modules: each window is an
 * instance of them, and what is between the windows and the server lies in queues of which any can
 * go next. A scenario is what the person does, one thing after the other. A step is one of these:
 *
 * - the person's next act: opens a window, types in it, sends, closes it;
 * - a window's timer is due (a save after its pause, a read after somebody else's change);
 * - the server carries out a window's oldest request, or the window gets the oldest answer;
 * - a window hears of the oldest write of another window, or of a change on the account.
 *
 * Two orders in which every window has done and read the same so far go on alike, and only one of
 * them is played on. So the short scenarios are played whole. Of the long ones, a number of orders
 * is drawn, the same ones in every run.
 *
 * - Given any of these scenarios, when all is quiet, then every open box and the account hold the
 *   words that were typed and not sent, each once, and nothing is left to be saved.
 * - Given messages from two devices at the same moment, then none of the words not sent is missing,
 *   seldom one of the sent ones is there again, and everything comes to rest.
 */
import { draftMark } from "@prismshadow/penguin-server/api";
import { judgeSave, type Versions } from "@prismshadow/penguin-library-workspace/draft-versions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BoxDraft as Box } from "../src/lib/account-sync/box-draft";
import type { DraftChange } from "../src/lib/account-sync/sync";

const heard = vi.hoisted(() => ({ fn: (_event: unknown): void => {} }));
vi.mock("../src/lib/amsp/user-events", () => ({
  subscribeUserEvents: (fn: (event: unknown) => void) => {
    heard.fn = fn;
    return () => {};
  },
}));
const net = vi.hoisted(() => ({ ask: (_drafts?: object): Promise<unknown> => Promise.resolve() }));
vi.mock("../src/api/endpoints", () => ({
  getPrefs: () => Promise.resolve({ prefs: {} }),
  getDrafts: () => net.ask(),
  patchDrafts: (body: object) => net.ask(JSON.parse(JSON.stringify(body)) as object),
}));
vi.mock("../src/lib/account-sync/theme-packs", () => ({ readThemePacks: () => Promise.resolve() }));

const KEY = "session:s1";
const CACHE = "penguin.chatDraft.session.ann.s1";
const IMPORTED = "penguin.draftsImported.ann";

type Draft = { text?: string; v?: Record<string, number> };
type StorageHandler = (event: Partial<StorageEvent>) => void;
interface Modules {
  sync: typeof import("../src/lib/account-sync/sync");
  cache: typeof import("../src/lib/account-sync/cache");
  BoxDraft: typeof Box;
  onStorage: StorageHandler;
  onUser: (event: unknown) => void;
}

/** One window: its modules, its box, and what is on its way to it. */
class Window {
  text = "";
  isOpen = false;
  box: Box<Draft> | null = null;
  unwatch = () => {};
  now = 1_000_000;
  drawn = 0;
  /** Stands for all that this window has done and read. */
  past = "";
  timers: Array<{ id: number; at: number; fn: () => void }> = [];
  requests: Array<{ what: string; run: () => void }> = [];
  answers: Array<{ what: string; run: () => void }> = [];
  storage: Partial<StorageEvent>[] = [];
  events: unknown[] = [];
  constructor(
    readonly name: string,
    readonly browser: string,
    readonly modules: Modules,
  ) {}
  note(what: string): void {
    this.past = draftMark(`${this.past} ${what}`);
  }
}

type Act = ["open" | "send" | "close", string] | ["type", string, string];

const NAMES: Array<[name: string, browser: string]> = [
  ["A", "laptop"],
  ["B", "laptop"],
  ["C", "laptop"],
  ["phone", "phone"],
];
const loaded = new Map<string, Modules>();

/** The window whose code runs now: the globals are its own. */
let current: Window | null = null;
let stores: Map<string, Map<string, string>>;
let windows: Window[];
/** The account's draft; undefined when it was never there. */
let account: string | null | undefined;
let ended: Versions;
let ids = 0;

/** Runs `fn` as the code of `at`, with everything that follows from it at once. */
async function inside(at: Window, fn: () => unknown): Promise<void> {
  current = at;
  void fn();
  for (let i = 0; i < 30; i += 1) await null;
  current = null;
}

const storageOf = (at: Window) => stores.get(at.browser)!;
function write(key: string, value: string | null): void {
  const [me, store] = [current!, storageOf(current!)];
  const oldValue = store.get(key) ?? null;
  if (oldValue === value) return;
  if (value === null) store.delete(key);
  else store.set(key, value);
  if (key !== CACHE) return;
  for (const other of windows)
    if (other !== me && other.isOpen && other.browser === me.browser)
      other.storage.push({ key, oldValue, newValue: value });
}

/** The account as the server keeps it (library/workspace/src/user-drafts.ts, the repo in library/auth). */
function answer(body: Record<"drafts" | "known" | "ended", Record<string, unknown>> | undefined) {
  const held = (json: string | null | undefined) => (json == null ? null : JSON.parse(json));
  if (body === undefined)
    return {
      drafts: account == null ? {} : { [KEY]: held(account) },
      emptied: account === null ? [KEY] : [],
      ended: { [KEY]: ended },
    };
  const value = body.drafts[KEY];
  const [next, known] = [value === null ? null : JSON.stringify(value), body.known[KEY]];
  const stored = account ?? null;
  const knows = () =>
    account === undefined || (known as string[]).includes(draftMark(stored)) || stored === next;
  const save = { value, ended: body.ended[KEY] as Versions, knows };
  const judged = judgeSave(save, held(stored), ended);
  ended = judged.ended;
  account = judged.isTaken ? next : stored;
  if (!judged.isTaken) return { held: { [KEY]: held(stored) }, ended: { [KEY]: ended } };
  if (stored !== next)
    for (const other of windows)
      if (other.isOpen)
        other.events.push({ type: "drafts_changed", drafts: { [KEY]: draftMark(next) } });
  return { held: {} };
}

async function act(what: Act): Promise<void> {
  const at = windows.find(({ name }) => name === what[1])!;
  const { sync, cache, BoxDraft } = at.modules;
  const save = (gone: DraftChange["gone"] = false, before?: string | null) =>
    void at.box?.save({ text: at.text }, (text) => ((at.text = text), true), gone, before);
  if (what[0] === "open") {
    at.isOpen = true;
    await inside(at, async () => {
      await sync.startAccountSync("ann");
      if (!at.isOpen) return;
      const read = () => cache.syncedStorage.getItem(CACHE);
      const stored = read();
      const seen = (cache.emptiedOf(stored) === false ? JSON.parse(stored ?? "{}") : {}) as Draft;
      at.text = seen.text ?? "";
      const store = ({ text, ...more }: Draft) =>
        text
          ? cache.syncedStorage.setItem(CACHE, JSON.stringify({ text, ...more }))
          : cache.syncedStorage.removeItem(CACHE);
      at.box = new BoxDraft<Draft>({ read, write: store }, seen);
      at.unwatch = sync.watchDraft(CACHE, ({ gone, before, from }) =>
        save(gone, from === "account" ? before : undefined),
      );
    });
  } else if (what[0] === "close") {
    at.unwatch();
    // Its last save arrives, and nobody is there for the answer.
    await inside(at, () => (at.modules.sync.flushAccountSync(), sync.stopAccountSync()));
    Object.assign(at, {
      isOpen: false,
      box: null,
      timers: [],
      answers: [],
      storage: [],
      events: [],
    });
  } else {
    at.text = what[0] === "send" ? "" : `${at.text} ${what[2]}`.trim();
    await inside(at, () => save());
  }
}

type Step = [name: string, run: () => Promise<void>];

/** What can happen next. */
function steps(acts: Act[]): Step[] {
  const all: Step[] = [];
  const [next] = acts;
  const actor = next && windows.find(({ name }) => name === next[1])!;
  // One types in a window that is there.
  if (next !== undefined && (next[0] === "open" || actor!.box !== null))
    all.push([next.join(" "), () => (actor!.note(next.join()), acts.shift(), act(next))]);
  for (const at of windows) {
    const { onStorage, onUser } = at.modules;
    const take = <T>(
      name: string,
      from: T[],
      what: (item: T) => string,
      run: (item: T) => unknown,
    ) => {
      if (from.length === 0) return;
      all.push([
        `${name} ${at.name}`,
        () => {
          const item = from.shift()!;
          at.note(name + what(item));
          return inside(at, () => run(item));
        },
      ]);
    };
    if (at.requests.length > 0) {
      const { run } = at.requests[0]!;
      all.push([`server ${at.name}`, async () => (at.requests.shift(), run())]);
    }
    take(
      "answer",
      at.answers,
      ({ what }) => what,
      ({ run }) => run(),
    );
    take("hears", at.storage, (event) => JSON.stringify(event), onStorage);
    take("told", at.events, (event) => JSON.stringify(event), onUser);
    at.timers.sort((a, b) => a.at - b.at || a.id - b.id);
    take(
      "timer",
      at.timers,
      () => "",
      ({ at: due, fn }) => ((at.now = Math.max(at.now, due)), fn()),
    );
  }
  return all;
}

/** The same for two orders exactly when nothing that comes can tell them apart. */
const standing = (acts: Act[]): string =>
  JSON.stringify([
    acts.length,
    [...stores.values()].map((store) => [...store]),
    [account ?? null, account === undefined, ended],
    windows.map(({ past, storage, events, requests, answers }) => [
      past,
      storage,
      events,
      [requests, answers].map((all) => all.map(({ what }) => what)),
    ]),
  ]);

interface Played {
  said: string[];
  boxes: Record<string, string>;
  left: string;
}

/**
 * Plays `acts`, going on at each point as `choose` says of so many ways; null when it wants none
 * of them.
 */
async function play(
  acts: Act[],
  choose: (count: number, standing: () => string) => number | null,
): Promise<Played | null> {
  stores = new Map(["laptop", "phone"].map((name) => [name, new Map([[IMPORTED, "1"]])]));
  [account, ended] = [undefined, {}];
  windows = NAMES.map(([name, browser]) => new Window(name, browser, loaded.get(name)!));
  const [left, said] = [[...acts], [] as string[]];
  let isLeft = false;
  for (let all = steps(left); all.length > 0; all = steps(left)) {
    if (said.length > 400) throw new Error(`never quiet: ${said.join(" | ")}`);
    const pick = choose(all.length, () => standing(left));
    isLeft = pick === null;
    if (pick === null) break;
    said.push(all[pick]![0]);
    await all[pick]![1]();
  }
  const boxes = Object.fromEntries(
    windows.filter(({ isOpen }) => isOpen).map(({ name, text }) => [name, text]),
  );
  for (const at of windows) {
    at.unwatch();
    await inside(at, () => at.modules.sync.stopAccountSync());
  }
  const text = (JSON.parse(account ?? "null") as Draft | null)?.text ?? "";
  return isLeft ? null : { said, boxes, left: text };
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).toSorted().join(" ");

/** `isCrowded`: words sent at the same moment elsewhere may stand there again, the same in every box. */
const faultOf = (
  { said, boxes, left }: Played,
  shouldBe: string,
  isCrowded = false,
): string | null => {
  const isRight = [...Object.values(boxes), left].every((text) =>
    isCrowded
      ? words(text) === words(left) && words(text).split(" ").includes(shouldBe)
      : words(text) === shouldBe,
  );
  // A saved draft stands in the cache as the account has it.
  const unsaved = [...stores.values()].some((store) => store.get(CACHE)?.includes('"unsaved"'));
  if (isRight && !unsaved) return null;
  return `${JSON.stringify(boxes)} account "${left}"${unsaved ? ", unsaved" : ""}: ${said.join(" | ")}`;
};

/** Every order there is. */
async function everyOrder(acts: Act[], shouldBe: string) {
  const [faults, seen] = [[] as string[], new Set<string>()];
  /** Ways that wait to be played, each by the choices that lead there. */
  const open: number[][] = [[]];
  for (let path = open.pop(); path !== undefined; path = open.pop()) {
    const [way, start] = [[...path], path.length];
    let at = 0;
    const played = await play(acts, (count, standingNow) => {
      at += 1;
      if (at <= start) return way[at - 1]!;
      const now = standingNow();
      if (seen.has(now)) return null;
      seen.add(now);
      for (let other = 1; other < count; other += 1) open.push([...way, other]);
      way.push(0);
      return 0;
    });
    const fault = played && faultOf(played, shouldBe);
    if (fault) faults.push(fault);
  }
  return { faults, states: seen.size };
}

/** Orders by chance, the same in every run. */
async function someOrders(acts: Act[], shouldBe: string, many: number, isCrowded = false) {
  const faults: string[] = [];
  for (let seed = 1; seed <= many; seed += 1) {
    let a = seed * 7_919;
    const next = () => (a = (a * 48_271) % 2_147_483_647) / 2_147_483_647;
    const played = (await play(acts, (count) => Math.floor(next() * count)))!;
    const fault = faultOf(played, shouldBe, isCrowded);
    if (fault) faults.push(fault);
  }
  return faults;
}

const shortest = (faults: string[]) => faults.toSorted((a, b) => a.length - b.length)[0] ?? "";

beforeEach(async () => {
  const handlers: StorageHandler[] = [];
  vi.stubGlobal("window", {
    addEventListener: (type: string, fn: StorageHandler) => {
      if (type === "storage") handlers.push(fn);
    },
  });
  const read = <T>(value: T): T => (current!.note(String(value)), value);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => read(storageOf(current!).get(key) ?? null),
    setItem: write,
    removeItem: (key: string) => write(key, null),
    key: (at: number) => read([...storageOf(current!).keys()][at] ?? null),
    get length() {
      return read(storageOf(current!).size);
    },
  });
  vi.spyOn(Date, "now").mockImplementation(() => current?.now ?? 0);
  // Names without chance: a window that does the same again names its writers the same.
  vi.spyOn(crypto, "getRandomValues").mockImplementation((bytes) => {
    const drawn = current
      ? NAMES.findIndex(([name]) => name === current!.name) * 1000 + ++current.drawn
      : 0;
    for (const at of (bytes as Uint8Array).keys()) (bytes as Uint8Array)[at] = drawn >> (8 * at);
    return bytes;
  });
  const timeout = setTimeout;
  vi.stubGlobal("setTimeout", (fn: () => void, ms = 0) => {
    const at = current;
    if (at === null) return timeout(fn, ms);
    ids += 1;
    // How long a window waits for the account before it opens without it: not played here.
    if (ms !== at.modules.sync.SYNC_WAIT_MS) at.timers.push({ id: ids, at: at.now + ms, fn });
    return ids;
  });
  vi.stubGlobal("clearTimeout", (id: unknown) => {
    const at = current;
    const found = at?.timers.findIndex((timer) => timer.id === id) ?? -1;
    if (found >= 0) at!.timers.splice(found, 1);
  });
  net.ask = (body) => {
    const at = current!;
    return new Promise((resolve) => {
      const run = () => {
        const res = answer(body as Parameters<typeof answer>[0]);
        if (at.isOpen) at.answers.push({ what: JSON.stringify(res), run: () => resolve(res) });
      };
      at.requests.push({ what: JSON.stringify(body) ?? "", run });
    });
  };
  if (loaded.size > 0) return;
  for (const [name] of NAMES) {
    vi.resetModules();
    const sync = await import("../src/lib/account-sync/sync");
    const cache = await import("../src/lib/account-sync/cache");
    const { BoxDraft } = await import("../src/lib/account-sync/box-draft");
    loaded.set(name, { sync, cache, BoxDraft, onStorage: handlers.at(-1)!, onUser: heard.fn });
  }
});
afterEach(() => vi.restoreAllMocks());

const open = (name: string): Act => ["open", name];
const type = (name: string, word: string): Act => ["type", name, word];
const send = (name: string): Act => ["send", name];
const close = (name: string): Act => ["close", name];
/** A window with a word in its box. */
const begun = [open("A"), type("A", "alpha")];

const secondWindow: [string, Act[], string] = [
  "a second window opened after typing",
  [...begun, open("B"), send("A")],
  "",
];

describe("a sent message stays sent, and what is typed stays", () => {
  it.each<[string, Act[], string]>([
    ["one window, typed on", [...begun, send("A"), type("A", "beta")], "beta"],
    ["one window, closed and opened again", [...begun, close("A"), open("B")], "alpha"],
    // A quarter of an hour and more: ORDERS=1 plays it whole, and it is among the drawn ones below.
    ...(process.env.ORDERS ? [secondWindow] : []),
  ])(
    "in every order: %s",
    { timeout: process.env.ORDERS ? 7_200_000 : 120_000 },
    async (name, acts, shouldBe) => {
      const { faults, states } = await everyOrder(acts, shouldBe);
      console.log(`${name}: ${faults.length} faults, ${states} states`);
      expect(shortest(faults)).toBe("");
    },
  );

  it.each<[string, Act[], string]>([
    secondWindow,
    ["a second window, and typed on", [...begun, open("B"), send("A"), type("A", "beta")], "beta"],
    [
      "a third window opened after typing on",
      [...begun, open("B"), send("A"), type("A", "beta"), open("C")],
      "beta",
    ],
    ["sent, closed and opened again", [...begun, open("B"), send("A"), close("A"), open("C")], ""],
    ["a phone that was open", [open("phone"), ...begun, send("A"), type("A", "beta")], "beta"],
    ["typed on two devices", [open("phone"), ...begun, type("phone", "beta")], "alpha beta"],
  ])("in many orders: %s", { timeout: 120_000 }, async (_name, acts, shouldBe) => {
    expect(shortest(await someOrders(acts, shouldBe, 1_000))).toBe("");
  });

  // Two devices that send the same draft within the second don't know of each other: rather a word
  // again than one too few. All the same the windows come to rest, with one text.
  it(
    "in many orders of many messages from two devices: loses none",
    { timeout: 120_000 },
    async () => {
      const acts = [
        ...[open("phone"), ...begun, open("B"), send("A"), type("phone", "beta"), send("phone")],
        ...[type("B", "gamma"), type("A", "delta"), send("A"), send("B"), type("phone", "epsilon")],
        ...[send("phone"), type("B", "zeta")],
      ];
      expect(shortest(await someOrders(acts, "zeta", 500, true))).toBe("");
      expect((await someOrders(acts, "zeta", 500)).length).toBeLessThan(20);
    },
  );
});
