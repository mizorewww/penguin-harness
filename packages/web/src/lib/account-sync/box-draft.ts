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
 * 1. The box is its person's. Nothing is written into it while they type (use-outside-words.ts).
 *    What they ask for goes in at once; what comes by itself waits.
 * 2. While an input method composes, box and word are the input method's. Nothing is written into
 *    the box, not even to take out a message that was accepted (`composed`, type-ahead.ts), and no
 *    letter leaves it: not to the draft, not to the account. Confirmed, the word is one edit.
 * 3. While a message is on its way it stays in the box. Accepted, exactly its words go. What was
 *    written before or behind it stays; if it was changed inside, all of it stays.
 * 4. A save from another window or device is joined line by line. A line that both changed stays in
 *    both versions.
 * 5. In doubt the words stay: some left over do no harm, some lost do.
 */
import type { Place } from "@prismshadow/penguin-server/api";
import { fieldsOf, hasLeft, isSame, joinBox, textOf, type Fields } from "./join-drafts";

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

/** What a box takes over from elsewhere. Its chips and options are its own: it shows no others. */
const shared = ({ id, text, tookBack, sentOn }: Fields): Fields => ({ id, text, tookBack, sentOn });

export class BoxDraft<T extends { id?: string; text?: string }> {
  /** Whether the box has yet to be given words from elsewhere. */
  isBehind = false;
  /** Whether the last save is cached: a browser can be full, or keep nothing. */
  isStored = true;

  constructor(
    private readonly slot: DraftSlot<T>,
    /** The draft the box opens with, as it is cached: one that is not there has no id. */
    private was: T,
  ) {}

  /** The box's text as its last save left it: what is cached and differs came from elsewhere. */
  get saved(): string {
    return textOf(this.was as Fields);
  }

  /**
   * Caches `mine`, the box's draft as it is now, together with what was written elsewhere, and
   * gives the box those words. Returns the draft the page holds then: its own words under the name
   * they are cached by, while the box can't show the others.
   */
  save(mine: T, show: ShowText): T {
    const found = this.slot.read();
    const theirs = fieldsOf(JSON.parse(found ?? "null"));
    // With no draft there, this box's options are nobody else's to have changed. Its message has left.
    const { sending } = this.was as Fields;
    const was = found === null ? { ...shared(this.was as Fields), sending } : (this.was as Fields);
    // It never got into the cache, or went with its conversation: nobody took its words away there.
    const isMissing = found === null && !(this.isStored && (this.slot.isKnown?.() ?? true));
    const { draft, place } = joinBox(isMissing ? {} : was, theirs, mine as Fields);
    if (!isSame(draft, theirs)) this.slot.write(draft as T);
    const written = fieldsOf(JSON.parse(this.slot.read() ?? "null"));
    this.isStored = textOf(written) === textOf(draft);
    if (!this.isStored) return mine;
    this.isBehind = textOf(draft) !== textOf(mine) && !show(textOf(draft), place);
    // The box goes on from its own words until it has got the others.
    // A box that still shows its message keeps the name that one went by.
    const { id = mine.id } = hasLeft(was, theirs) ? mine : draft;
    this.was = { ...mine, ...(this.isBehind ? { id } : shared(draft)) } as T;
    return this.was;
  }
}
