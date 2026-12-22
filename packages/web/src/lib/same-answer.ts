/**
 * An answer read again, as the one already held when it says the same: a page that comes back on
 * screen asks its questions again, and what is drawn from an unchanged answer is not drawn twice.
 */
export function sameAnswer<T>(held: T, next: T): T {
  return JSON.stringify(held) === JSON.stringify(next) ? held : next;
}
