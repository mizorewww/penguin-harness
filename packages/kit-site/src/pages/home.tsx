import * as React from "react"
import { Link } from "react-router"
import { buttonVariants, cn } from "@prismshadow/penguin-kit"

import { Already } from "../home/already"
import { Alarm } from "../home/apps/alarm/app"
import { Bouquet } from "../home/apps/bouquet/app"
import { Climb } from "../home/apps/climb/app"
import { Lease } from "../home/apps/lease/app"
import { pageScroller } from "../site/page-scroller"
import { type Lang, usePrefs } from "../site/prefs"
import { DOWNLOAD } from "../site/repository"

/** What the sentence ends in, state by state. "|" is where a line breaks on a phone. */
const copy = {
  en: {
    say: "One sentence,",
    ends: ["one page|for an Agent.", "one alarm|explained.", "one bouquet.", "one lease|put right.", "one way up.", "and fewer tokens.", "the next page|is yours."],
    lead: "Agents build it with Penguin Kit.",
    start: "Download PenguinHarness",
    browse: "Browse components",
  },
  zh: {
    say: "说一句话，",
    ends: ["搓一个|Agent 页面。", "查清一次报警。", "配好一束花。", "改好一份合同。", "看谁爬得上去。", "token 也省了。", "下一页是你的。"],
    lead: "Agent 用 Penguin Kit 来写。",
    start: "下载 PenguinHarness",
    browse: "浏览组件",
  },
} satisfies Record<Lang, unknown>

/** Drawn again only when they come to lie on top, or go under. */
const APPS = [React.memo(Alarm), React.memo(Bouquet), React.memo(Lease), React.memo(Climb)]
const LINE = "font-heading leading-[1.1] font-semibold tracking-tighter wrap-anywhere break-keep @2xl/page:text-6xl @4xl/page:text-7xl stage-large:text-8xl stage-huge:text-9xl"
/** Its ground hides the sheet it is drawn over. */
const SHEET = "bg-background stage:sticky stage:top-(--head) stage:h-[calc(var(--stage)-var(--head))]"

const Phrases = ({ children }: { children: string }) =>
  children.split("|").map((part, i) => (
    <React.Fragment key={part}>
      {i ? " " : null}
      <span className="inline-block">{part}</span>
    </React.Fragment>
  ))

/** Which sheet lies on top: the last one that has come most of its way up the window. */
function useOnTop(track: React.RefObject<HTMLElement | null>) {
  const [now, setNow] = React.useState(0)
  React.useEffect(() => {
    const sheets = [...track.current!.querySelectorAll("[data-sheet]")]
    const inSight = new Set<number>()
    const eye = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) inSight[isIntersecting ? "add" : "delete"](sheets.indexOf(target))
        if (inSight.size) setNow(Math.max(...inSight))
      },
      { root: pageScroller(), rootMargin: "0px 0px -40% 0px" }
    )
    sheets.forEach((sheet) => eye.observe(sheet))
    return () => eye.disconnect()
  }, [track])
  return now
}

/** A sheet under another counts as in sight for the browser: whoever comes to it with Tab is brought to where it lies on top. */
function bring(event: React.FocusEvent<HTMLElement>) {
  const sheet = event.currentTarget
  if (!event.target.matches(":focus-visible") || getComputedStyle(sheet).position !== "sticky") return
  const page = pageScroller()!
  const before = sheet.previousElementSibling!
  if (before.matches("header")) return void (page.scrollTop = 0)
  page.scrollTop += before.getBoundingClientRect().top - page.getBoundingClientRect().top - parseFloat(getComputedStyle(sheet).top) + 1
}

/**
 * One sentence stands still, and what it ends in becomes the page under it. The pages are sheets that the
 * reader's own scrolling draws one over the other (`position: sticky`); a script only looks which one lies
 * on top. In a narrow or low window, and for whoever wants no motion, they are plain sections.
 *
 * `--rest` is how long a sheet stays on top. With it, Page Down comes to one state after the other: it moves
 * by seven eighths of the window, and so far are they apart.
 */
export function HomePage() {
  const { lang } = usePrefs()
  const t = copy[lang]
  const track = React.useRef<HTMLDivElement>(null)
  const now = useOnTop(track)
  const buttons = React.useMemo(
    () => (
      <div className="flex flex-wrap items-center gap-2">
        <a href={DOWNLOAD} className={buttonVariants({ size: "lg" })}>
          {t.start}
        </a>
        <Link to="/docs/components" className={buttonVariants({ variant: "ghost", size: "lg" })}>
          {t.browse}
        </Link>
      </div>
    ),
    [t]
  )
  const heading = (i: number) => (
    <h2 className={cn("text-4xl @max-xs/page:text-2xl", LINE, "px-(--site-page-px) pt-24 pb-8 stage:sr-only")}>
      <Phrases>{t.ends[i]}</Phrases>
    </h2>
  )
  return (
    <div className="@container/page" data-page="home">
      <div
        ref={track}
        className="relative stage:-mb-20 [--head:--spacing(56)] stage-large:[--head:--spacing(68)] stage-huge:[--head:--spacing(86)] [@media(height<44rem)]:[--head:--spacing(48)] [--stage:calc(100svh-var(--shell-row))] [--first:max(--spacing(32),calc(var(--stage)-var(--head)-var(--spacing)*48))] [--rest:max(--spacing(16),calc(var(--head)-var(--stage)*0.13))]"
      >
        <header className="px-(--site-page-px) pt-16 stage:sticky stage:top-0 stage:h-(--head) stage:pt-8 [@media(height<44rem)]:stage:pt-5">
          <h1 className={cn("text-5xl @max-xs/page:text-3xl", LINE)}>
            <span className={cn("block transition-colors duration-(--duration-spring-effects-slow)", now > 0 && "stage:text-muted-foreground")}>{t.say}</span>
            <span className="grid">
              {t.ends.map((line, i) => (
                <span
                  key={line}
                  aria-hidden={i > 0}
                  data-line
                  className={cn(
                    "col-start-1 row-start-1 transition-[opacity,translate] motion-reduce:transition-none stage:whitespace-nowrap",
                    i > 0 && "hidden stage:block",
                    // What goes is gone before what comes can be read.
                    i === now ? "duration-(--duration-spring-effects-slow) ease-(--ease-spring-effects-slow)" : "duration-(--duration-spring-effects-through) ease-(--ease-spring-effects-through) stage:opacity-0",
                    i < now && "stage:-translate-y-[0.35em]",
                    i > now && "stage:translate-y-[0.35em]"
                  )}
                >
                  <Phrases>{line}</Phrases>
                </span>
              ))}
            </span>
          </h1>
        </header>
        <div data-sheet onFocus={bring} className="px-(--site-page-px) pt-6 stage:sticky stage:top-(--head) stage:h-(--first)">
          <p className="mb-6 text-xl @6xl/page:text-2xl">{t.lead}</p>
          {buttons}
        </div>
        {APPS.map((App, i) => (
          <section key={i} className="stage:contents">
            {heading(i + 1)}
            <div data-sheet onFocus={bring} className={cn("h-136", SHEET)}>
              <App playing={now === i + 1} />
            </div>
            {/* The first screen's sheet is low, so that the next page shows its number: the way this leaves over is added here. */}
            <div className={cn("hidden stage:block", i ? "h-(--rest)" : "h-[calc(var(--stage)*0.88+var(--rest)/2-var(--first))]")} />
          </section>
        ))}
        <section className="stage:contents">
          {heading(5)}
          <div data-sheet onFocus={bring} className={cn("h-136", SHEET)}>
            <Already />
          </div>
          <div className="hidden h-(--rest) stage:block" />
        </section>
        <section className="stage:contents">
          {heading(6)}
          <div data-sheet onFocus={bring} className={cn("px-(--site-page-px) pb-16 stage:pt-6", SHEET)}>
            {buttons}
          </div>
        </section>
      </div>
    </div>
  )
}
