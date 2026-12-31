/** What is counted of the home page's apps while the site is built (vite.config.ts, scripts/lib/app-lines.mjs). */
declare module "virtual:app-lines" {
  export type AppName = "alarm" | "florist" | "lease" | "returns" | "roast" | "wall"
  const counted: Record<AppName, { lines: number; kit: number; names: string[] }>
  /** The three pages the home page shows, counted as one. */
  export const calm: { lines: number; kit: number; names: string[] }
  export default counted
}
