/**
 * A message box on screen and the draft cached for it, which the account or another window of this
 * browser can change while this one is typed in.
 *
 * The box remembers how its own draft read when the two were last joined (`was`). A save joins what
 * was changed in the box since to what is cached by now, so it never writes over words that this box
 * has not seen, whether it can show them yet or not: an input method composes, a message is on its
 * way out.
 *
 * WHOSE THE TEXT IS, for every message box (New chat, conversations, channels):
 *
 * 1. The box is its person's. While it holds letters that are not saved yet, nothing another window
 *    does reaches it: neither a draft from there nor the end of a message sent there. Its next save
 *    joins the two. Words from elsewhere also wait until it has been quiet (use-outside-words.ts).
 *    What its person asks for goes in at once.
 * 2. While an input method composes, box and word are the input method's. Nothing is written into
 *    the box, not even to take out a message that was accepted (`composed`, type-ahead.ts), and no
 *    letter leaves it: not to the draft, not to the account. Confirmed, the word is one edit.
 * 3. While a message is on its way it stays in the box. Accepted, exactly its words go. What was
 *    written before or behind it stays; if it was changed inside, all of it stays.
 * 4. A save from another window or device is joined line by line. A line that both changed stays in
 *    both versions.
 * 5. In doubt the words stay: some left over do no harm, some lost do.
 */
import { withoutMessage, type Place } from "@prismshadow/penguin-server/api";
import { fieldsOf, hasLeft, isSame, joinBox, restOf, textOf, type Fields } from "./join-drafts";

/** Where a box's draft is cached, as JSON text. Neither throws; a write can fail silently. */
export interface DraftSlot<T> {
  read: () => string | null;
  write: (draft: T) => void;
  /**
   * Whether this browser knows of a draft there, or of one that was. It forgets a draft that goes
   * with its conversation, and nobody took the words out of that one.
   */
  isKnown?: () => boolean;
}

/** Puts a text in the box, whose places move by `place`; false while the box can't take it. */
export type ShowText = (text: string, place: Place) => boolean;

/**
 * A window reads what another one saved a moment late; so long (ms) after, it certainly does. Nobody
 * has gone over to it and taken a letter away there by then.
 */
const LATE_MS = 500;
/** So long after a message left, its window can still write the draft without it. */
const LEAVES_MS = 2_000;
/** A window writes so often from one late reading: a message's mark, and the draft without it. */
const LATE_WRITES = 3;

/** What a box takes over from elsewhere. Its chips and options are its own: it shows no others. */
const shared = ({ id, text, tookBack, sentOn }: Fields): Fields => ({ id, text, tookBack, sentOn });

export class BoxDraft<T extends { id?: string; text?: string }> {
  /** Whether the box has yet to be given words from elsewhere. */
  isBehind = false;
  /** Whether the last save is cached: a browser can be full, or keep nothing. */
  isStored = true;
  /** The mark of a message that another window sends out of this draft; it leaves this box as well. */
  private sentThere: unknown;
  /** It has gone, as that window wrote, though this box's last save may have come over that. */
  private hasGone = false;
  /** What another window wrote last, as it was heard: what is stored can be ahead of that. */
  private lastHeard: Fields = {};
  /**
   * The texts this box saved lately, and when; the last one is `was`. They begin anew with each text
   * that another window wrote: that one knows them, and can go back to an earlier one.
   */
  private saves: { text: string; at: number; answered?: number }[];
  /** When another window wrote what is there now, if it did. */
  private heardAt = -Infinity;
  /** When a message left this box: its window can still be writing the draft without it. */
  private leftAt = -Infinity;

  constructor(
    private readonly slot: DraftSlot<T>,
    /** The draft the box opens with, as it is cached: one that is not there has no id. */
    private was: T,
  ) {
    this.saves = [{ text: textOf(was as Fields), at: Date.now() }];
  }

  /** The box's text as its last save left it: what is cached and differs came from elsewhere. */
  get saved(): string {
    return textOf(this.was as Fields);
  }

  /**
   * Another window has written `json`. Nothing is saved or shown: a box that is typed in only learns
   * which message is going, for the save that finds it gone.
   */
  hear(json: string | null | undefined): void {
    if (json !== undefined) this.heardAt = Date.now();
    const theirs = fieldsOf(JSON.parse(json ?? "null"));
    const { id, sending } = this.was as Fields;
    if (theirs.id !== undefined && theirs.id === id) this.sentThere = theirs.sending;
    else if (sending === undefined && json !== undefined && this.lastHeard.id === id)
      this.hasGone ||= hasLeft({ id, sending: this.lastHeard.sending }, theirs);
    if (json !== undefined) this.lastHeard = theirs;
  }

  /** The mark can be missing in what is stored: this box's last save may not have known of it. */
  private note({ id, sending }: Fields): void {
    if (sending !== undefined && id === this.was.id) this.sentThere = sending;
  }

  /**
   * The save of this box that `theirs` was written from, when nothing else was written there: a
   * window can have read an older one than `was`. What was saved here since is not taken away there.
   */
  private knownThere(was: Fields, theirs: Fields): string | undefined {
    const message = hasLeft(was, theirs) ? textOf(was.sending) : "";
    // Without a message, a draft with nothing in it was emptied there.
    const isSending =
      message !== "" || theirs.sending !== undefined || this.heardAt - this.leftAt < LEAVES_MS;
    const isEmptied = textOf(theirs) === "" && !isSending;
    if (this.heardAt === -Infinity || isEmptied) return undefined;
    const known = this.saves.findLast(({ text, answered = 0 }, i) => {
      const next = this.saves[i + 1];
      // Two windows that each hold on to their own would write against each other.
      if (next !== undefined && answered >= LATE_WRITES) return false;
      if (next !== undefined && next.at < this.heardAt - LATE_MS) return false;
      const left = withoutMessage(text, message).text;
      return left === textOf(theirs) && (message === "" || left !== text);
    });
    if (known !== undefined && known !== this.saves.at(-1))
      known.answered = (known.answered ?? 0) + 1;
    return known?.text;
  }

  /**
   * Caches `mine`, the box's draft as it is now, together with what was written elsewhere, and
   * gives the box those words. Returns the draft the page holds then: its own words under the name
   * they are cached by, while the box can't show the others.
   */
  save(mine: T, show: ShowText): T {
    const found = this.slot.read();
    const stored = fieldsOf(JSON.parse(found ?? "null"));
    this.note(stored);
    // With no draft there, this box's options are nobody else's to have changed. Its message has left.
    const { sending = this.sentThere } = this.was as Fields;
    const last = found === null ? shared(this.was as Fields) : (this.was as Fields);
    const isOver = this.hasGone && stored.id === last.id;
    const theirs = isOver ? restOf({ ...last, sending }, stored) : stored;
    const known = this.knownThere({ ...last, sending }, theirs);
    const was: Fields = { ...last, sending, ...(known === undefined ? {} : { text: known }) };
    // Its mark is not this box's to take away.
    const own = { ...(mine as Fields) };
    if ((this.was as Fields).sending === undefined) own.sending ??= sending;
    // It never got into the cache, or went with its conversation: nobody took its words away there.
    const isMissing = found === null && !(this.isStored && (this.slot.isKnown?.() ?? true));
    const { draft, place } = joinBox(isMissing ? {} : was, theirs, own);
    if (!isSame(draft, stored)) this.slot.write(draft as T);
    const written = fieldsOf(JSON.parse(this.slot.read() ?? "null"));
    this.isStored = textOf(written) === textOf(draft);
    if (!this.isStored) return mine;
    this.isBehind = textOf(draft) !== textOf(mine) && !show(textOf(draft), place);
    // The box goes on from its own words until it has got the others.
    // A box that still shows its message keeps the name that one went by.
    const { id = mine.id } = hasLeft(was, theirs) ? mine : draft;
    this.was = { ...mine, ...(this.isBehind ? { id } : shared(draft)) } as T;
    if (this.was.id !== was.id) [this.sentThere, this.hasGone] = [undefined, false];
    this.note(written);
    const [text, at] = [this.saved, Date.now()];
    // The message is in none of the drafts that another window reads from now on.
    if (hasLeft(was, theirs) && !this.isBehind) {
      this.leftAt = at;
      for (const one of this.saves) one.text = withoutMessage(one.text, textOf(sending)).text;
    }
    // Words that this box has yet to be given are nothing that its own text began from.
    const isNews = known === undefined && !this.isBehind && textOf(theirs) !== textOf(last);
    if (isNews) this.saves = [{ text: textOf(theirs), at }];
    if (this.saves.at(-1)!.text !== text) this.saves.push({ text, at });
    while (this.saves.length > 1 && this.saves[1]!.at < at - LATE_MS) this.saves.shift();
    this.heardAt = -Infinity;
    return this.was;
  }
}
