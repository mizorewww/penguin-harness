/** What is counted of the home page's apps while the site is built (vite.config.ts, scripts/lib/app-lines.mjs). */
declare module "virtual:app-lines" {
  const counted: { lines: number; kit: number }
  export default counted
}
