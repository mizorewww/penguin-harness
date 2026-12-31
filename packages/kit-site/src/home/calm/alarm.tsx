// The checkout fails at night. The Agent has looked for the cause, and asks before it touches the live site.
import * as React from "react"
import { AnimatedNumber, Button, Card, CardContent, Confirmation, ConfirmationAction, ConfirmationActions, ConfirmationDescription, ConfirmationTitle, Trace, TraceLine, TraceTitle, cn, useKitLocale, type KitLocale } from "@prismshadow/penguin-kit"

import { useBeats } from "./beats"

const en = {
  fails: ["of checkouts fail", "Back to normal"],
  steps: ["Reading the logs", "Checking the deploys", "Comparing the code"],
  ask: "Roll back to v481?",
  why: "v482 can’t read the prices in older carts.",
  no: "Not now",
  yes: "Roll back",
  after: ["Checkouts work again.", "Nothing changed. v482 is still live."],
  again: ["Start over", "Roll back after all"],
}
const TEXT: Record<KitLocale, typeof en> = {
  en,
  zh: {
    fails: ["的结账失败", "恢复正常"],
    steps: ["查日志", "看发布", "比代码"],
    ask: "回滚到 v481 吗？",
    why: "v482 读不懂旧购物车里的价格。",
    no: "先不动",
    yes: "回滚",
    after: ["结账恢复了。", "没有动，线上还是 v482。"],
    again: ["从头来", "还是回滚"],
  },
}

/** The share of failed checkouts over the night, in a box of 100 by 100: quiet, then the deploy. */
const NIGHT = Array.from({ length: 175 }, (_, i) => i / 2).map((x) => `${x},${(90 - 72 * Math.max(0, 1 - Math.exp((48 - x) / 4)) + Math.sin(x * 0.9) * (x > 48 ? 1.4 : 0.3)).toFixed(1)}`).join(" ")

export function Alarm({ playing }: { playing: boolean }) {
  const t = TEXT[useKitLocale()]
  const [beat, finish] = useBeats(t.steps.length, playing, 400)
  const [back, setBack] = React.useState<boolean>()
  return (
    // ui-allow hand-color, fixed-color: this page's own field, red while it burns
    <div className={cn("relative h-full overflow-hidden transition-colors duration-(--duration-spring-effects-slow)", back ? "bg-[#3ecf8e] text-[#00281a]" : "bg-[#ff5436] text-[#260400]")}>
      {/* ui-allow hand-svg: the night as a line, as wide as the page */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="absolute inset-x-0 top-40 h-56 w-full @4xl/page:top-0 @4xl/page:h-full">
        <polyline points={NIGHT} vectorEffect="non-scaling-stroke" />
        <path d={`M${NIGHT.split(" ").at(-1)}C90 19 89 90 93 90H101`} vectorEffect="non-scaling-stroke" className={cn("transition-opacity duration-(--duration-spring-effects-slow)", !back && "opacity-0")} />
      </svg>
      <p className="relative px-(--site-page-px) pt-6 text-2xl font-medium @4xl/page:text-3xl">
        {/* ui-allow hand-size, px-text: the one number of the page, to be read from across the room */}
        <AnimatedNumber className="block text-9xl leading-none tracking-tighter tabular-nums @6xl/page:text-[12rem]" value={back ? 0.3 : 39} formatter={(n) => `${n < 2 ? n.toFixed(1) : Math.round(n)}%`} />
        {t.fails[+!!back]}
      </p>
      {/* The question is there from the start, for the keyboard and a screen reader; it is seen once the work is done. */}
      <div onFocus={finish} className="absolute inset-x-(--site-page-px) bottom-8 grid grid-cols-1 items-end *:col-start-1 *:row-start-1 @4xl/page:start-auto @4xl/page:w-lg">
        {beat < t.steps.length ? (
          <Card>
            <CardContent>
              <Trace><TraceLine status="running"><TraceTitle>{t.steps[beat]}</TraceTitle></TraceLine></Trace>
            </CardContent>
          </Card>
        ) : null}
        {back === undefined ? (
          <Confirmation state="approval-requested" className={cn("transition-opacity duration-(--duration-spring-effects-default)", beat < t.steps.length && "pointer-events-none opacity-0")}>
            <ConfirmationTitle className="text-3xl">{t.ask}</ConfirmationTitle>
            <ConfirmationDescription className="text-lg">{t.why}</ConfirmationDescription>
            <ConfirmationActions>
              <ConfirmationAction size="lg" decision="deny" onClick={() => setBack(false)}>{t.no}</ConfirmationAction>
              <ConfirmationAction size="lg" decision="allow" onClick={() => setBack(true)}>{t.yes}</ConfirmationAction>
            </ConfirmationActions>
          </Confirmation>
        ) : (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4">
              <p role="status" className="text-lg font-medium">{t.after[+!back]}</p>
              <Button size="lg" variant="outline" onClick={() => setBack(back ? undefined : true)}>{t.again[+!back]}</Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
