import * as React from "react"
import { Link, useLocation } from "react-router"
import { buttonVariants, cn } from "@prismshadow/penguin-kit"
import { ArrowDown } from "lucide-react"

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
/** How far Page Down goes: all but 40px of the page's box on a Mac, seven eighths of it elsewhere. */
const PAGE = /Mac/.test(navigator.platform) ? "[--page:calc(var(--stage)-40px)]" : "[--page:calc(var(--stage)*0.875)]"
/** Its ground hides the sheet it is drawn over. */
const SHEET = "bg-background stage:sticky stage:top-(--head) stage:h-[calc(var(--stage)-var(--head))]"

const Phrases = ({ children }: { children: string }) =>
  children.split("|").map((part, i) => (
    <React.Fragment key={part}>
      {i ? " " : null}
      <span className="inline-block">{part}</span>
    </React.Fragment>
  ))

/** How far down the reader is, and where each sheet starts in the layout that this is true of. */
type Place = { at: number; starts: number[]; end: number }
/** Where each visit was left, by its entry in the browser's history. */
const visits = new Map<string, Place>()

/**
 * Which sheet lies on top, by how far down the page is: a sheet counts once three quarters of its way are behind it.
 * A window that changes its size, or its layout, keeps the reader at the same place of the same sheet. The second
 * value brings a sheet to the top for whoever comes to it with Tab: under another one, the browser counts it as in sight.
 */
function useStage(track: React.RefObject<HTMLElement | null>) {
  const [now, setNow] = React.useState(0)
  const { key } = useLocation()
  const stage = React.useRef({ sheets: [] as Element[], starts: [] as number[], way: 0 })
  const tabbed = React.useRef(false)

  // In step with the page's change, so that nothing is measured of a page that is gone.
  React.useLayoutEffect(() => {
    const page = pageScroller()!
    // Back from a page with a wide side bar, the first layout still has its room: the place that the site
    // gives back is of the layout it was left in, and goes with it from there.
    let place = visits.get(key)
    let size = ""
    const sizeNow = () => `${page.clientWidth} ${page.clientHeight}`
    const look = ({ at, starts }: Place) => {
      const lead = Math.min(stage.current.way * 0.25, starts[1] * 0.8)
      setNow(starts.findLastIndex((start) => start - lead <= at))
    }
    const measure = () => {
      const was = place
      const sheets = [...track.current!.querySelectorAll<HTMLElement>("[data-sheet]")]
      const sticks = getComputedStyle(sheets[0]).position === "sticky"
      const head = sticks ? parseFloat(getComputedStyle(sheets[1]).top) : 0
      // By the heights of what stands before each: a sheet that sticks doesn't tell where it comes from, and in
      // the frame of a new layout the browser still gives some of the others their old place.
      const tall = (el: Element | null) => el?.getBoundingClientRect().height ?? 0
      const starts = [0, tall(sheets[0]) + (sticks ? 0 : tall(sheets[0].previousElementSibling))]
      for (const sheet of sheets.slice(1, -1)) starts.push(starts.at(-1)! + (sticks ? tall(sheet) + tall(sheet.nextElementSibling) : tall(sheet.parentElement)))
      const end = page.scrollHeight - page.clientHeight
      let to = page.scrollTop
      if (was) {
        const i = was.starts.findLastIndex((start) => start <= was.at + 1)
        const part = (was.at - was.starts[i]) / ((was.starts[i + 1] ?? was.end) - was.starts[i] || 1)
        to = was.at >= was.end - 1 ? end : starts[i] + part * ((starts[i + 1] ?? end) - starts[i])
        if (Math.abs(to - page.scrollTop) > 1) page.scrollTop = to
      }
      stage.current = { sheets, starts, way: page.clientHeight - head }
      place = { at: Math.abs(to - page.scrollTop) > 1 ? page.scrollTop : to, starts, end }
      size = sizeNow()
      look(place)
    }
    // Smaller or larger, the box moves by itself: that isn't where the reader went.
    const scrolled = () => {
      if (!place || size !== sizeNow() || Math.abs(page.scrollTop - place.at) < 1) return
      place.at = page.scrollTop
      look(place)
    }
    const grown = new ResizeObserver(measure)
    grown.observe(page)
    grown.observe(track.current!)
    page.addEventListener("scroll", scrolled, { passive: true })
    const note = (event: Event) => (tabbed.current = event instanceof KeyboardEvent && event.key === "Tab")
    for (const type of ["keydown", "pointerdown"]) addEventListener(type, note, true)
    return () => {
      if (place) visits.set(key, place)
      grown.disconnect()
      page.removeEventListener("scroll", scrolled)
      for (const type of ["keydown", "pointerdown"]) removeEventListener(type, note, true)
    }
  }, [track, key])

  const bring = React.useCallback((event: React.FocusEvent) => {
    const { sheets, starts, way } = stage.current
    if (!tabbed.current || getComputedStyle(event.currentTarget).position !== "sticky") return
    const i = sheets.indexOf(event.currentTarget)
    const page = pageScroller()!
    if (page.scrollTop < starts[i] || page.scrollTop > (starts[i + 1] ?? Infinity) - way) page.scrollTop = i && starts[i] + 1
  }, [])
  return [now, bring] as const
}

/**
 * One sentence stands still, and what it ends in becomes the page under it. The pages are sheets that the
 * reader's own scrolling draws one over the other (`position: sticky`); a script only looks which one lies
 * on top. In a narrow or low window, and for whoever wants no motion, they are plain sections.
 *
 * The states are one Page Down apart (`--page`). `--rest` is what that leaves for a sheet to stay on top, and a
 * press lands in the middle of it.
 */
export function HomePage() {
  const { lang } = usePrefs()
  const t = copy[lang]
  const track = React.useRef<HTMLDivElement>(null)
  const [now, bring] = useStage(track)
  const heading = (i: number) => (
    <h2 className={cn("text-4xl @max-xs/page:text-2xl", LINE, "px-(--site-page-px) pt-24 pb-8 stage:sr-only")}>
      <Phrases>{t.ends[i]}</Phrases>
    </h2>
  )
  return (
    <div className="@container/page" data-page="home">
      <div
        ref={track}
        className={cn("relative stage:-mb-20 [--head:--spacing(56)] stage-large:[--head:--spacing(68)] stage-huge:[--head:--spacing(86)] [@media(height<44rem)]:[--head:--spacing(48)] [--stage:calc(100svh-var(--shell-row))] [--first:clamp(--spacing(32),calc(var(--stage)-var(--head)-var(--spacing)*48),--spacing(62))] [--rest:max(--spacing(16),calc(var(--page)-var(--stage)+var(--head)))]", PAGE)}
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
          <div className="flex flex-wrap items-center gap-2">
            <a href={DOWNLOAD} className={buttonVariants({ size: "lg" })}>
              {t.start}
            </a>
            <Link to="/docs/components" className={buttonVariants({ variant: "ghost", size: "lg" })}>
              {t.browse}
            </Link>
          </div>
        </div>
        {APPS.map((App, i) => (
          <section key={i} className="stage:contents">
            {heading(i + 1)}
            <div data-sheet onFocus={bring} className={cn("h-136", SHEET)}>
              <App playing={now === i + 1} />
            </div>
            {/* The first screen's sheet is low, so that the next page shows its number: the way this leaves over is added here. */}
            <div className={cn("hidden stage:block", i ? "h-(--rest)" : "h-[calc(var(--page)+var(--rest)/2-var(--first))]")} />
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
          {/* The corner that the Agent wrote is the whole field now, and all of it is the button. The footer has the strip under it. */}
          <div data-sheet onFocus={bring} className={cn("relative h-96", SHEET)}>
            <div className="absolute inset-0 bg-kind-2 stage:bottom-20">
              <a href={DOWNLOAD} className="group absolute inset-0 flex flex-col justify-between px-(--site-page-px) py-6 outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-inset">
                <span className="font-heading text-4xl font-semibold tracking-tighter wrap-anywhere @max-xs/page:text-2xl @2xl/page:text-6xl @6xl/page:text-8xl">{t.start}</span>
                <ArrowDown aria-hidden className="size-20 self-end transition-[translate] duration-(--duration-spring-spatial-default) ease-(--ease-spring-spatial-default) group-hover:translate-y-2 motion-reduce:transition-none @6xl/page:size-32" />
              </a>
              <Link to="/docs/components" className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "absolute start-(--site-page-px) bottom-6")}>
                {t.browse}
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
