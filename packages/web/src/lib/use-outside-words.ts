/**
 * Lets a message box take in words that another device or window wrote into its draft, while
 * someone may be typing in it (account-sync/box-draft.ts decides which words).
 *
 * A BOX SOMEBODY IS TYPING IN IS NOT CHANGED: the words wait until it has been quiet for a while, or
 * was left. So it only ever sends what its own person wrote or could read. Words of a message that
 * has gone leave it at once, or they would be sent again. The others also wait while an
 * input method composes, whose text a change would break off, and while a message leaves the box.
 * With them the box begins a new undo history.
 */
import { useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import type { ShowText } from "./account-sync/box-draft";
import { replaceText } from "./replace-text";

/** Without a key press for so long, nobody is typing any more. */
export const QUIET_MS = 10_000;

/** The draft's side: who has the words. */
export interface OutsideWords {
  /** The box on screen, which is given the words through `show`; null once it has gone. */
  attach: (show: ShowText | null) => void;
  /** The box can take words in again: it may have refused some. */
  retry: () => void;
}

/** Whether `next` is what `text` ends with, to the last space: only what stood in front of it goes. */
export const onlyTakesAway = (text: string, next: string): boolean => text.endsWith(next);

export function useOutsideWords(
  words: OutsideWords | undefined,
  field: RefObject<HTMLTextAreaElement | null>,
  {
    leaving,
    show,
    canShow = () => true,
  }: {
    /** A message is on its way out of the box. */
    leaving: boolean;
    /** Sets the box's text. */
    show: (text: string) => void;
    /** Whether the box can hold that text as it is now. */
    canShow?: (text: string) => boolean;
  },
): {
  composition: { onCompositionStart: () => void; onCompositionEnd: () => void };
} {
  const composing = useRef(false);
  /** The timer that ends when it has been quiet; null while nobody types. */
  const typing = useRef<number | null>(null);
  const latest = useRef({ leaving, show, canShow });
  latest.current = { leaving, show, canShow };

  const take = useCallback<ShowText>(
    (next, place) => {
      const el = field.current;
      if (el === null || composing.current) return false;
      if (typing.current !== null && !onlyTakesAway(el.value, next)) return false;
      if (latest.current.leaving || !latest.current.canShow(next)) return false;
      replaceText(el, next, place);
      latest.current.show(next);
      return true;
    },
    [field],
  );

  useEffect(() => {
    if (words === undefined) return undefined;
    words.attach(take);
    return () => words.attach(null);
  }, [words, take]);
  useEffect(() => {
    const el = field.current;
    if (words === undefined || el === null) return undefined;
    const quiet = () => {
      if (typing.current === null) return;
      window.clearTimeout(typing.current);
      typing.current = null;
      words.retry();
    };
    const onInput = () => {
      if (typing.current !== null) window.clearTimeout(typing.current);
      typing.current = window.setTimeout(quiet, QUIET_MS);
    };
    el.addEventListener("input", onInput);
    el.addEventListener("blur", quiet);
    return () => {
      el.removeEventListener("input", onInput);
      el.removeEventListener("blur", quiet);
      if (typing.current !== null) window.clearTimeout(typing.current);
      typing.current = null;
    };
  }, [words, field]);
  useEffect(() => {
    if (!leaving) words?.retry();
  }, [words, leaving]);

  const composition = useMemo(
    () => ({
      onCompositionStart: () => void (composing.current = true),
      onCompositionEnd: () => {
        composing.current = false;
        // After the input method's own last change of the box.
        window.setTimeout(() => {
          if (!composing.current) words?.retry();
        }, 0);
      },
    }),
    [words],
  );
  return { composition };
}
