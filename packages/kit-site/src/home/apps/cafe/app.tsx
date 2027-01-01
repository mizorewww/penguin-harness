// A café asks which coffee sold best. The Agent has looked, shows it, and asks before it orders more.
import * as React from "react"
import { Check } from "lucide-react"
import { Bubble, BubbleContent, Card, ChartKey, Confirmation, ConfirmationAction, ConfirmationActions, ConfirmationTitle, Field, FieldLabel, Message, MessageContent, PromptInput, PromptInputBody, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools, Stat, StatDescription, StatLabel, StatUnit, StatValue, Switch, Trace, TraceIcon, TraceLine, TraceTitle, useKitLocale, type ChartConfig, type KitLocale } from "@prismshadow/penguin-kit"

import { useAsked } from "../../../site/ask-again"

const en = {
  ask: "Which coffee sold best last week?",
  steps: ["Read 1,284 orders", "Compared with the week before"],
  answer: "Cold brew. Beans last until Thursday.",
  name: "Cold brew",
  sold: ["412", "cups", "38% more than the week before"],
  days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  other: "Others",
  order: "Order 20 more bags of beans?",
  no: "Not now",
  yes: "Order",
  weekly: "Look every Monday",
  more: "And at the weekend?",
}
const TEXT: Record<KitLocale, typeof en> = {
  en,
  zh: {
    ask: "上周哪款咖啡卖得最好？",
    steps: ["看了 1,284 笔订单", "和前一周比过"],
    answer: "是冷萃，豆子只够用到周四。",
    name: "冷萃",
    sold: ["412", "杯", "比前一周多 38%"],
    days: ["一", "二", "三", "四", "五", "六", "日"],
    other: "其他",
    order: "再订 20 包豆子吗？",
    no: "先不",
    yes: "下单",
    weekly: "每周一看一次",
    more: "周末呢？",
  },
}
const cups = () => import("./cups")

/** The chart in its room, which is kept from the start: the words, their letters and the other parts come first. */
function Chart(props: { series: ChartConfig; days: string[] }) {
  const [now, setNow] = React.useState(false)
  const { value, failed, again } = useAsked(now ? cups : undefined)
  React.useEffect(() => {
    let gone = false
    // Once the page is laid out, it is known which letters it waits for.
    const frame = requestAnimationFrame(() => void document.fonts.ready.then(() => gone || setNow(true)))
    return () => {
      gone = true
      cancelAnimationFrame(frame)
    }
  }, [])
  React.useEffect(() => {
    if (!failed) return
    const back = () => void again()
    window.addEventListener("online", back)
    return () => window.removeEventListener("online", back)
  }, [failed, again])
  return <div className="relative min-h-36 flex-1">{value ? <div className="absolute inset-0"><value.Cups {...props} /></div> : null}</div>
}

/** The page's parts, one by one: the kit's own site shows them apart, and together. */
export function useCafe() {
  const t = TEXT[useKitLocale()]
  const series = { cold: { label: t.name, color: "var(--chart-1)" }, rest: { label: t.other, color: "var(--chart-2)" } }
  return {
    Message: (
      <Message align="end">
        <MessageContent><Bubble><BubbleContent>{t.ask}</BubbleContent></Bubble></MessageContent>
      </Message>
    ),
    Trace: (
      <Trace>
        {t.steps.map((step) => <TraceLine key={step}><TraceIcon><Check /></TraceIcon><TraceTitle>{step}</TraceTitle></TraceLine>)}
      </Trace>
    ),
    Bubble: <Bubble variant="muted"><BubbleContent>{t.answer}</BubbleContent></Bubble>,
    Stat: (
      <Stat>
        <StatLabel>{t.name}</StatLabel>
        <StatValue>{t.sold[0]}<StatUnit>{t.sold[1]}</StatUnit></StatValue>
        <StatDescription>{t.sold[2]}</StatDescription>
      </Stat>
    ),
    ChartContainer: (
      <div className="flex h-full flex-col gap-3">
        <Chart series={series} days={t.days} />
        <ChartKey items={Object.entries(series).map(([key, one]) => ({ key, ...one }))} />
      </div>
    ),
    Confirmation: (
      <Confirmation state="approval-requested">
        <ConfirmationTitle>{t.order}</ConfirmationTitle>
        <ConfirmationActions>
          <ConfirmationAction decision="deny">{t.no}</ConfirmationAction>
          <ConfirmationAction decision="allow">{t.yes}</ConfirmationAction>
        </ConfirmationActions>
      </Confirmation>
    ),
    Switch: (
      <Field orientation="horizontal">
        <FieldLabel>{t.weekly}</FieldLabel>
        <Switch defaultChecked aria-label={t.weekly} />
      </Field>
    ),
    PromptInput: (
      <PromptInput onSubmit={() => {}}>
        <PromptInputBody><PromptInputTextarea defaultValue={t.more} /></PromptInputBody>
        <PromptInputFooter><PromptInputTools /><PromptInputSubmit /></PromptInputFooter>
      </PromptInput>
    ),
  }
}

export function Cafe() {
  const part = useCafe()
  return (
    <Card flush>
      <div className="grid @3xl/page:grid-cols-2">
        <div className="flex flex-col gap-5 p-6">
          {part.Message}
          {part.Trace}
          {part.Bubble}
          {part.Confirmation}
          {part.PromptInput}
        </div>
        <div className="flex flex-col gap-5 border-t p-6 @3xl/page:border-s @3xl/page:border-t-0">
          {part.Stat}
          <div className="flex-1">{part.ChartContainer}</div>
          {part.Switch}
        </div>
      </div>
    </Card>
  )
}
