import * as React from "react"
import { Link } from "react-router"
import { Bubble, BubbleContent, Card, CardContent, Message, MessageContent, buttonVariants, cn } from "@prismshadow/penguin-kit"
import { ArrowDown } from "lucide-react"

import { Bouquet } from "../home/apps/bouquet/app"
import { Cafe, useCafe } from "../home/apps/cafe/app"
import { type Lang, usePrefs } from "../site/prefs"
import { components } from "../site/registry"
import { DOWNLOAD } from "../site/repository"

const copy = {
  en: {
    title: ["The UI library", "for Agents."],
    lead: [`${components.length} React components,`, "included with PenguinHarness."],
    start: "Download PenguinHarness",
    browse: "Browse components",
    say: ["One sentence,", "one page."],
    ask: "Build me a page: which coffee sells best? Ask me before you order beans.",
    cafe: "The page for a café: a question, the Agent’s answer, a chart, and an order that waits for a yes",
    life: "For a florist, too.",
    bouquet: "A florist’s order: a bouquet, the flowers in it, a card and the price",
    tokens: ["Fewer tokens:", "it is already written."],
    none: ["0", "lines of CSS"],
    apps: "in 14 apps that Agents built with it.",
  },
  zh: {
    title: ["给 Agent 的", "UI 组件库。"],
    lead: [`${components.length} 个 React 组件，`, "装好 PenguinHarness 就能用。"],
    start: "下载 PenguinHarness",
    browse: "浏览组件",
    say: ["说一句话，", "Agent 拼好一页。"],
    ask: "搓一个页面：看看哪款咖啡卖得最好，订豆子之前先问我。",
    cafe: "给咖啡店的页面：一个问题、Agent 的回答、一张图表，和一张等人点头的订单",
    life: "花店也用得上。",
    bouquet: "花店的订单：一束花、用了哪些花、卡片和价格",
    tokens: ["省 token，", "省在不用写。"],
    none: ["0", "行 CSS"],
    apps: "Agent 用它做了 14 个应用。",
  },
} satisfies Record<Lang, unknown>

const TITLE = "font-heading text-4xl leading-[1.1] font-semibold tracking-tighter @max-sm/page:text-3xl @md/page:text-5xl @3xl/page:text-6xl @6xl/page:text-7xl"
const Lines = ({ children }: { children: string[] }) => children.map((line) => <span key={line} className="block break-keep">{line}</span>)
/** The blue ground of the parts and the page, with the ink for it: deep in the dark too. */
const GROUND = "bg-info dark:bg-chart-5"
const INK = "text-info-foreground dark:text-foreground"
/** A section of its own, with much room before it. */
const SECTION = "pt-32 @4xl/page:pt-48"

type Name = keyof ReturnType<typeof useCafe>
/** The page's two columns, as in the page itself, and how far each part has come from its place in it. */
const APART: { name: Name; page: string; from: string }[][] = [
  [
    { name: "Message", page: "message", from: "starting:translate-y-28" },
    { name: "Trace", page: "trace", from: "starting:translate-y-14" },
    { name: "Bubble", page: "bubble", from: "" },
    { name: "Confirmation", page: "confirmation", from: "starting:-translate-y-14" },
    { name: "PromptInput", page: "prompt-input", from: "starting:-translate-y-28" },
  ],
  [
    { name: "Stat", page: "stat", from: "starting:translate-y-20" },
    { name: "ChartContainer", page: "chart", from: "" },
    { name: "Switch", page: "switch", from: "starting:-translate-y-20" },
  ],
]
/** These have a ground of their own; the others stand on a card. */
const BARE: Name[] = ["Message", "Bubble", "Confirmation"]
const COMES = "transition-[translate] delay-300 duration-(--duration-spring-expressive-slow) ease-(--ease-spring-expressive-slow) motion-reduce:transition-none"

function Apart() {
  const part = useCafe()
  const on = (name: Name) => {
    if (BARE.includes(name)) return part[name]
    if (name === "PromptInput") return <Card flush>{part[name]}</Card>
    return <Card className="flex-1 justify-center"><CardContent className={name === "ChartContainer" ? "flex-1" : undefined}>{part[name]}</CardContent></Card>
  }
  return (
    <div className="grid flex-1 grid-cols-1 gap-x-8 gap-y-4 @2xl/page:grid-cols-2">
      {APART.map((column, i) => (
        <ul key={i} className={cn("flex min-w-0 flex-col justify-between gap-4", COMES, i ? "@2xl/page:starting:-translate-x-6" : "@2xl/page:starting:translate-x-6")}>
          {column.map(({ name, page, from }) => (
            <li key={name} data-part={name} className={cn("flex flex-col gap-1.5", COMES, from, name === "ChartContainer" && "flex-1")}>
              <Link to={`/docs/components/${page}`} className={cn("w-fit font-mono text-base font-medium [font-variant-ligatures:none] underline-offset-4 outline-current hover:underline", INK)}>
                {`<${name} />`}
              </Link>
              <div inert className="flex flex-1 flex-col">{on(name)}</div>
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}

/** A page that an Agent built, to look at: a picture for a screen reader, no stop for the keyboard. */
const Shown = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div role="img" aria-label={label}>
    <div inert>{children}</div>
  </div>
)

/** What the kit is, what it looks like, what is made of it, what it saves, and where to get it. */
export function HomePage() {
  const { lang } = usePrefs()
  const t = copy[lang]
  return (
    <div className="@container/page" data-page="home">
      <section className="grid @6xl/page:min-h-[calc(100svh-var(--shell-row))] @6xl/page:grid-cols-[33rem_minmax(0,1fr)]">
        <header className="flex flex-col justify-between gap-8 px-(--site-page-px) py-8 @3xl/page:flex-row @3xl/page:items-end @6xl/page:flex-col @6xl/page:items-start @6xl/page:py-10">
          <h1 className={cn(TITLE, "text-5xl leading-[1.1] @max-sm/page:text-5xl @max-xs/page:text-3xl")}><Lines>{t.title}</Lines></h1>
          <div>
            <p className="text-xl @6xl/page:text-2xl"><Lines>{t.lead}</Lines></p>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <a href={DOWNLOAD} className={buttonVariants({ size: "lg" })}>{t.start}</a>
              <Link to="/docs/components" className={buttonVariants({ variant: "ghost", size: "lg" })}>{t.browse}</Link>
            </div>
          </div>
        </header>
        <div className={cn("flex flex-col px-(--site-page-px) py-5 [@media(height>=50rem)]:@6xl/page:py-10", GROUND)}>
          <Apart />
        </div>
      </section>

      <section className={SECTION}>
        <div className="grid items-end gap-x-12 gap-y-8 px-(--site-page-px) @5xl/page:grid-cols-[auto_minmax(0,1fr)]">
          <h2 className={TITLE}><Lines>{t.say}</Lines></h2>
          <Message align="end"><MessageContent><Bubble><BubbleContent className="text-xl">{t.ask}</BubbleContent></Bubble></MessageContent></Message>
        </div>
        <div className={cn("mt-8 px-(--site-page-px) py-10 @5xl/page:px-28", GROUND)}>
          <Shown label={t.cafe}><Cafe /></Shown>
        </div>
      </section>

      <section className={cn(SECTION, "px-(--site-page-px)")}>
        <h2 className={cn(TITLE, "mb-8")}>{t.life}</h2>
        <Shown label={t.bouquet}><Bouquet /></Shown>
      </section>

      <section className={SECTION}>
        <h2 className={cn(TITLE, "px-(--site-page-px)")}><Lines>{t.tokens}</Lines></h2>
        <div className="mt-8 flex min-h-112 flex-col justify-between gap-12 bg-kind-3/45 px-(--site-page-px) py-10">
          <p className="flex flex-wrap items-baseline gap-x-5 font-semibold tracking-tighter">
            <span className="text-9xl leading-none">{t.none[0]}</span>
            <span className="text-5xl @4xl/page:text-7xl">{t.none[1]}</span>
          </p>
          <p className="text-2xl text-balance break-keep">{t.apps}</p>
        </div>
      </section>

      <a href={DOWNLOAD} className={cn("group mt-32 flex min-h-96 flex-col justify-between gap-12 px-(--site-page-px) py-10 underline-offset-8 outline-none focus-visible:underline @4xl/page:mt-48", GROUND, INK)}>
        <span className={TITLE}>{t.start}</span>
        <ArrowDown aria-hidden className="size-20 self-end transition-[translate] duration-(--duration-spring-spatial-default) ease-(--ease-spring-spatial-default) group-hover:translate-y-2 motion-reduce:transition-none @4xl/page:size-32" />
      </a>
    </div>
  )
}
