/**
 * When the composer may take the keyboard as it comes on screen (composer-focus-rule.ts).
 *
 * It arrives after a navigation the user made — a send from the home composer, a sidebar row —
 * so it takes the keyboard from the page or from the control that was clicked. It must never
 * take it from someone who is using it elsewhere, nor open a phone's on-screen keyboard.
 */
import { describe, expect, it } from "vitest";
import {
  composerMayTakeFocus,
  focusHolder,
  type FocusMoment,
} from "@prismshadow/penguin-library-session/web/chat/composer-focus-rule";

/** A desktop browser, nothing open, this page in front, nothing focused. */
const ARRIVAL: FocusMoment = {
  coarsePointer: false,
  layerOpen: false,
  paneFocused: true,
  holder: "nobody",
};

describe("a Session's composer coming on screen", () => {
  it("takes the keyboard when nothing holds it, as after a send from the home composer", () => {
    expect(composerMayTakeFocus(ARRIVAL)).toBe(true);
  });

  it("takes it from the sidebar row that opened the Session", () => {
    expect(composerMayTakeFocus({ ...ARRIVAL, holder: "control" })).toBe(true);
  });

  it("leaves it with a field, frame or menu the user is typing in", () => {
    expect(composerMayTakeFocus({ ...ARRIVAL, holder: "typing" })).toBe(false);
  });

  it("leaves it alone while a dialog or menu is open", () => {
    expect(composerMayTakeFocus({ ...ARRIVAL, layerOpen: true })).toBe(false);
  });

  it("leaves it alone in a pane beside the one in front", () => {
    expect(composerMayTakeFocus({ ...ARRIVAL, paneFocused: false })).toBe(false);
  });

  it("does not open a phone's on-screen keyboard: on a touch-first device the user taps", () => {
    expect(composerMayTakeFocus({ ...ARRIVAL, coarsePointer: true })).toBe(false);
  });
});

describe("who holds the keyboard", () => {
  const body = {} as Element;
  const doc = { body, documentElement: {} } as Document;
  /** A field inside a page slot that carries `marks`. */
  const field = (...marks: string[]) =>
    ({
      isConnected: true,
      tagName: "TEXTAREA",
      getClientRects: () => [{}],
      closest: (selector: string) =>
        selector.split(",").some((part) => marks.includes(part.trim())) ? {} : null,
    }) as unknown as Element;

  it("is a field on screen, and nobody when the field left with its page", () => {
    expect(focusHolder(field(), doc)).toBe("typing");
    expect(focusHolder(field("[inert]"), doc)).toBe("nobody");
    expect(focusHolder(field("[data-page-away]"), doc)).toBe("nobody");
  });
});
