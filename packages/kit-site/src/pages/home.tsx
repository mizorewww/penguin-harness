import * as React from "react"
import { Link } from "react-router"
import { Bubble, BubbleContent, Card, CardContent, buttonVariants, cn } from "@prismshadow/penguin-kit"
import { ArrowDown } from "lucide-react"
import counted from "virtual:app-lines"

import { Bouquet } from "../home/apps/bouquet/app"
import { Cafe, useCafe } from "../home/apps/cafe/app"
import { type Lang, usePrefs } from "../site/prefs"
import { components } from "../site/registry"
import { DOWNLOAD } from "../site/repository"

const copy = {
  en: {
    title: ["The UI library", "for Agents."],
    lead: `${components.length} React components. Every page is made of them.`,
    start: "Download PenguinHarness",
    browse: "Browse components",
    apart: "A page, taken apart",
    say: ["Say one sentence,", "the Agent puts it together."],
    ask: "Build me a page: which coffee sold best? Ask me before you order.",
    cafe: "A page for a café: a question, the Agent’s answer, a chart and an approval",
    life: "For a florist, too.",
    bouquet: "A florist’s order: a bouquet, its flowers, a card and a price",
    tokens: ["Fewer tokens:", "it is written already."],
    ready: "lines from the library",
    wrote: "lines by the Agent",
  },
  zh: {
    title: ["给 Agent 的", "UI 组件库。"],
    lead: `${components.length} 个 React 组件，拼出每一页。`,
    start: "下载 PenguinHarness",
    browse: "浏览组件",
    apart: "一个页面，拆开来看",
    say: ["说一句话，", "Agent 就拼好一页。"],
    ask: "搓一个页面：看看哪款咖啡卖得最好，订货之前先问我。",
    cafe: "给咖啡店的页面：一个问题、Agent 的回答、一张图表和一次确认",
    life: "花店也用得上。",
    bouquet: "花店的订单：一束花、用了哪些花、卡片和价格",
    tokens: ["省 token，", "省在不用写。"],
    ready: "行，组件库里现成的",
    wrote: "行，Agent 写的",
  },
} satisfies Record<Lang, unknown>

const TITLE = "font-heading text-4xl leading-[1.1] font-semibold tracking-tighter @md/page:text-5xl @3xl/page:text-6xl @6xl/page:text-7xl"
const Lines = ({ children }: { children: string[] }) => children.map((line) => <span key={line} className="block break-keep">{line}</span>)

type Name = keyof ReturnType<typeof useCafe>
/** The page's two columns, as in the page itself, and how far each part has come from its place in it. */
const APART: { name: Name; page: string; from: string }[][] = [
  [
    { name: "Message", page: "message", from: "starting:translate-y-32" },
    { name: "Trace", page: "trace", from: "starting:translate-y-12" },
    { name: "Confirmation", page: "confirmation", from: "starting:-translate-y-8" },
    { name: "PromptInput", page: "prompt-input", from: "starting:-translate-y-28" },
  ],
  [
    { name: "Stat", page: "stat", from: "starting:translate-y-28" },
    { name: "Chart", page: "chart", from: "starting:translate-y-4" },
    { name: "Switch", page: "switch", from: "starting:-translate-y-28" },
  ],
]
/** These two have a shape of their own. */
const BARE: Name[] = ["Message", "Confirmation"]
/** The parts as they are, seen from a little nearer. */
const NEAR = "@4xl/page:[zoom:1.3]"

function Apart() {
  const part = useCafe()
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-7 @4xl/page:grid-cols-2">
      {APART.map((column, i) => (
        <ul key={i} className={cn("flex min-w-0 flex-col gap-7 transition-[translate] delay-500 duration-(--duration-spring-expressive-slow) ease-(--ease-spring-expressive-slow) motion-reduce:transition-none", i ? "@4xl/page:starting:-translate-x-6" : "@4xl/page:starting:translate-x-6")}>
          {column.map(({ name, page, from }) => (
            <li key={name} className={cn("flex flex-col gap-2 transition-[translate] delay-500 duration-(--duration-spring-expressive-slow) ease-(--ease-spring-expressive-slow) motion-reduce:transition-none", from, name === "Chart" && "flex-1")}>
              <Link to={`/docs/components/${page}`} className="w-fit font-mono text-lg font-medium text-white [font-variant-ligatures:none] underline-offset-4 hover:underline">
                {`<${name} />`}
              </Link>
              <div inert className={cn("flex flex-1 flex-col", NEAR)}>
                {BARE.includes(name) ? part[name] : <Card className={cn("flex-1", name === "PromptInput" && "p-0")}><CardContent className={cn("flex flex-1 flex-col justify-center", name === "PromptInput" && "p-0")}>{part[name]}</CardContent></Card>}
              </div>
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}

/** What the kit is, what it looks like, what is made of it, what it saves, and where to get it. */
export function HomePage() {
  const { lang } = usePrefs()
  const t = copy[lang]
  const { lines, kit } = counted
  const side = `${Math.sqrt(lines / (lines + kit)) * 100}%`
  return (
    <div className="@container/page" data-page="home">
      <section className="grid @6xl/page:min-h-[calc(100svh-var(--shell-row))] @6xl/page:grid-cols-[29rem_minmax(0,1fr)]">
        <header className="flex flex-col items-start px-(--site-page-px) pt-12 pb-12 @6xl/page:pt-16">
          <h1 className={cn(TITLE, "text-5xl leading-[1.1]")}><Lines>{t.title}</Lines></h1>
          <p className="mt-6 text-xl text-pretty @3xl/page:text-2xl">{t.lead}</p>
          <div className="mt-10 flex flex-wrap items-center gap-2">
            <a href={DOWNLOAD} className={buttonVariants({ size: "lg" })}>{t.start}</a>
            <Link to="/docs/components" className={buttonVariants({ variant: "ghost", size: "lg" })}>{t.browse}</Link>
          </div>
        </header>
        <div role="group" aria-label={t.apart} className="flex flex-col justify-center bg-kind-1 px-(--site-page-px) py-10">
          <Apart />
        </div>
      </section>

      <section className="pt-32 @4xl/page:pt-48">
        <div className="px-(--site-page-px)">
          <h2 className={TITLE}><Lines>{t.say}</Lines></h2>
          <Bubble className="mt-10"><BubbleContent className="text-2xl">{t.ask}</BubbleContent></Bubble>
        </div>
        <div className="mt-12 bg-kind-1 px-(--site-page-px) py-10 @4xl/page:px-28 @4xl/page:py-20">
          <div inert role="img" aria-label={t.cafe} className={NEAR}><Cafe /></div>
        </div>
      </section>

      <section className="px-(--site-page-px) pt-32 @4xl/page:pt-48">
        <h2 className={TITLE}>{t.life}</h2>
        <div inert role="img" aria-label={t.bouquet} className={cn("mt-10", NEAR)}><Bouquet /></div>
      </section>

      <section className="pt-32 @4xl/page:pt-48">
        <h2 className={cn(TITLE, "px-(--site-page-px)")}><Lines>{t.tokens}</Lines></h2>
        <div className="relative mt-12 h-136 overflow-hidden bg-kind-3/45">
          <p className="px-(--site-page-px) pt-8 text-2xl font-medium @4xl/page:text-3xl">
            <span className="mb-2 block text-7xl leading-none tracking-tighter @4xl/page:text-9xl">{kit.toLocaleString("en")}</span>
            {t.ready}
          </p>
          <div aria-hidden className="absolute start-0 bottom-0 bg-kind-2" style={{ width: side, height: side }} />
          <p className="absolute start-(--written) bottom-6 text-2xl font-medium" style={{ "--written": `calc(${side} + 1.5rem)` } as React.CSSProperties}>
            <span className="block text-5xl leading-none tracking-tighter @4xl/page:text-7xl">{lines.toLocaleString("en")}</span>
            {t.wrote}
          </p>
        </div>
      </section>

      <a href={DOWNLOAD} className="group mt-32 flex min-h-96 flex-col justify-between bg-kind-1 px-(--site-page-px) py-10 text-white outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-inset @4xl/page:mt-48">
        <span className={cn(TITLE, "@6xl/page:text-8xl")}>{t.start}</span>
        <ArrowDown aria-hidden className="size-20 self-end transition-[translate] duration-(--duration-spring-spatial-default) ease-(--ease-spring-spatial-default) group-hover:translate-y-2 motion-reduce:transition-none @4xl/page:size-32" />
      </a>
    </div>
  )
}
