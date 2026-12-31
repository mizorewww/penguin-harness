export interface Counted {
  lines: number
  kit: number
}
export function count(texts: string[]): Counted
export function countApps(): Counted
