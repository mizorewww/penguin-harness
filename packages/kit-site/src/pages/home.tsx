import * as React from "react"
import { Link } from "react-router"
import { buttonVariants, cn } from "@prismshadow/penguin-kit"

import { Alarm } from "../home/calm/alarm"
import { Already } from "../home/calm/already"
import { Bunch } from "../home/calm/bunch"
import { Lease } from "../home/calm/lease"
import { pageScroller } from "../site/page-scroller"
import { type Lang, usePrefs } from "../site/prefs"
import { DOWNLOAD } from "../site/repository"

const copy = {
  en: {
    say: "One sentence,",
    get: ["one page for an Agent.", "“Why do checkouts fail?”", "“What is bad in my lease?”", "“Flowers for Lena.”", "fewer tokens.", "the next page is yours."],
    lead: "Agents build it with Penguin Kit.",
    start: "Download PenguinHarness",
    browse: "Browse components",
  },
  zh: {
    say: "说一句话，",
    get: ["搓一个 Agent 页面。", "线上报警了，回滚先问我。", "合同哪条对我不利？", "给花店配一束花。", "省 token。", "下一页是你的。"],
    lead: "Agent 用 Penguin Kit 来写。",
    start: "下载 PenguinHarness",
    browse: "浏览组件",
  },
} satisfies Record<Lang, unknown>

/** Only the page that comes to lie on top, and the one that goes under, are drawn again. */
const PAGES = [
  { Page: React.memo(Alarm), plays: true },
  { Page: React.memo(Lease), plays: true },
  { Page: React.memo(Bunch), plays: true },
  { Page: React.memo(Already), plays: false },
]
const LINE = "font-heading leading-[1.15] font-semibold tracking-tighter wrap-break-word break-keep @2xl/page:text-5xl @6xl/page:text-7xl [@media(height<44rem)]:stage:text-5xl"
/** What the reader says is in quotes in English; the mark hangs in the margin. */
const hang = (line: string) => (line.startsWith("“") ? "-ms-[0.42em]" : "")

/** Breaks after a comma or before "Agent", never inside a word. */
const Line = React.memo(({ children }: { children: string }) => children.split(/(?<=，)|(?<=一个 )/).map((part) => (<React.Fragment key={part}>{part}<wbr /></React.Fragment>)))

/**
 * One sentence stands still, and what it ends in becomes the page under it. The pages are sheets that the
 * reader's own scrolling draws one over the other (`position: sticky`); a script only looks which one lies
 * on top. In a narrow or low window, and for whoever wants no motion, they are plain sections.
 */
export function HomePage() {
  const { lang } = usePrefs()
  const t = copy[lang]
  const track = React.useRef<HTMLDivElement>(null)
  const [now, setNow] = React.useState(0)
  React.useEffect(() => {
    const sheets = [...track.current!.querySelectorAll("[data-sheet]")]
    const inSight = new Set<number>()
    const eye = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) inSight[isIntersecting ? "add" : "delete"](sheets.indexOf(target))
        if (inSight.size) setNow(Math.max(...inSight))
      },
      { root: pageScroller(), rootMargin: "0px 0px -42% 0px" }
    )
    sheets.forEach((sheet) => eye.observe(sheet))
    return () => eye.disconnect()
  }, [])

  // A sheet under another counts as in sight for the browser: whoever comes to it with Tab is brought to where it lies on top.
  const bring = React.useCallback((event: React.FocusEvent<HTMLElement>) => {
    const sheet = event.currentTarget
    if (!event.target.matches(":focus-visible") || getComputedStyle(sheet).position !== "sticky") return
    const page = pageScroller()!
    const before = sheet.previousElementSibling!
    if (before.matches("header")) return void (page.scrollTop = 0)
    const start = before.getBoundingClientRect().top - page.getBoundingClientRect().top
    page.scrollTop += start - parseFloat(getComputedStyle(sheet).top)
  }, [])

  const buttons = React.useMemo(() => (
    <div className="flex flex-wrap items-center gap-2">
      <a href={DOWNLOAD} className={buttonVariants({ size: "lg" })}>{t.start}</a>
      <Link to="/docs/components" className={buttonVariants({ variant: "ghost", size: "lg" })}>{t.browse}</Link>
    </div>
  ), [t])
  return (
    <div className="@container/page" data-page="home">
      <div ref={track} className="relative stage:-mb-20 [--head:18rem] [--stage:calc(100svh-var(--shell-row))] [@media(height<44rem)]:[--head:11rem]">
        <header className="px-(--site-page-px) pt-16 stage:sticky stage:top-0 stage:h-(--head) [@media(height<44rem)]:stage:pt-7">
          <h1 className={cn("text-5xl @max-xs/page:text-4xl", LINE)}>
            <span className={cn("block transition-colors duration-(--duration-spring-effects-slow)", now > 0 && "stage:text-muted-foreground")}>{t.say}</span>
            <span className="grid">
              {t.get.map((line, i) => (
                <span key={line} aria-hidden={i > 0} data-line className={cn("col-start-1 row-start-1 transition-[opacity,translate] motion-reduce:transition-none stage:whitespace-nowrap", i === now ? "duration-(--duration-spring-effects-slow) ease-(--ease-spring-effects-slow)" : "duration-(--duration-spring-effects-through) ease-(--ease-spring-effects-through)", i && "hidden stage:block", hang(line), i < now ? "stage:-translate-y-[0.35em] stage:opacity-0" : i > now ? "stage:translate-y-[0.35em] stage:opacity-0" : "")}>
                  <Line>{line}</Line>
                </span>
              ))}
            </span>
          </h1>
        </header>
        <div data-sheet onFocus={bring} className="px-(--site-page-px) pt-6 pb-16 stage:sticky stage:top-(--head) stage:h-[calc(var(--stage)*0.42)] stage:pt-0 stage:pb-0">
          <p className="mb-6 text-xl @6xl/page:text-2xl">{t.lead}</p>
          {buttons}
        </div>
        {PAGES.map(({ Page, plays }, i) => (
          <section key={i} className="pt-24 stage:contents">
            <h2 className={cn("text-4xl", LINE, "px-(--site-page-px) pb-8 stage:sr-only")}>
              <span className={hang(t.get[i + 1])}><Line>{t.get[i + 1]}</Line></span>
            </h2>
            <div data-sheet onFocus={bring} className="h-136 stage:sticky stage:top-(--head) stage:h-[calc(var(--stage)-var(--head))]">
              <Page playing={plays && now === i + 1} />
            </div>
            {/* How long it stays on top. Not a margin, for which the sheet would make room at the end of the page. */}
            {/* ui-allow hand-size: a share of the window */}
            <div className="hidden h-[36svh] stage:block" />
          </section>
        ))}
        <section className="pt-24 stage:contents">
          <h2 className={cn("text-4xl", LINE, "px-(--site-page-px) pb-8 stage:sr-only")}>{t.get[5]}</h2>
          <div data-sheet onFocus={bring} className="bg-background px-(--site-page-px) pb-16 stage:pt-6 stage:sticky stage:top-(--head) stage:h-[calc(var(--stage)-var(--head))]">
            {buttons}
          </div>
        </section>
      </div>
    </div>
  )
}
