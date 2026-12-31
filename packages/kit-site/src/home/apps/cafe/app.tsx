// A café asks which coffee sold best. The Agent has looked, shows it, and asks before it orders more.
import { Check } from "lucide-react"
import { BarChart, XAxis } from "recharts"
import { Bubble, BubbleContent, Card, CardContent, ChartBar, ChartContainer, Confirmation, ConfirmationAction, ConfirmationActions, ConfirmationTitle, Field, FieldLabel, Message, MessageContent, PromptInput, PromptInputBody, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools, Stat, StatDescription, StatLabel, StatUnit, StatValue, Switch, Trace, TraceIcon, TraceLine, TraceTitle, useKitLocale, type KitLocale } from "@prismshadow/penguin-kit"

const en = {
  ask: "Which coffee sold best last week?",
  steps: ["Read 1,284 orders", "Compared with the week before"],
  answer: "Cold brew, on every day of the week. The beans last until Thursday.",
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
    answer: "冷萃，每天都是第一。豆子只够用到周四。",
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
const CUPS = [[41, 96], [44, 102], [52, 99], [55, 118], [68, 131], [84, 172], [68, 154]]

/** The page's parts, one by one: the kit's own site shows them apart, and together. */
export function useCafe() {
  const t = TEXT[useKitLocale()]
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
    Chart: (
      <ChartContainer config={{ cold: { label: t.name, color: "var(--kind-1)" }, rest: { label: t.other, color: "var(--muted)" } }} className="aspect-auto h-full min-h-40 w-full">
        <BarChart data={CUPS.map(([cold, rest], i) => ({ day: t.days[i], cold, rest }))} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
          <ChartBar dataKey="cold" stackId="cups" fill="var(--color-cold)" isAnimationActive={false} />
          <ChartBar dataKey="rest" stackId="cups" fill="var(--color-rest)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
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
    <Card className="grid gap-0 p-0 @4xl/page:grid-cols-2">
      <CardContent className="flex flex-col gap-6 p-6 @4xl/page:p-8">
        {part.Message}
        {part.Trace}
        {part.Bubble}
        {part.Confirmation}
        <div className="mt-auto">{part.PromptInput}</div>
      </CardContent>
      <CardContent className="flex flex-col gap-6 border-t p-6 @4xl/page:border-s @4xl/page:border-t-0 @4xl/page:p-8">
        {part.Stat}
        <div className="min-h-64 flex-1">{part.Chart}</div>
        {part.Switch}
      </CardContent>
    </Card>
  )
}
