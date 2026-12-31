// The checkout fails at night. The Agent has looked for the cause, and asks before it touches the live site.
import * as React from "react"
import { AnimatedNumber, cn, useKitLocale, type KitLocale } from "@prismshadow/penguin-kit"

import { useBeats } from "../beats"
import { Question } from "../question"

const en = {
  fails: ["of checkouts fail", "Back to normal"],
  steps: ["Reading the logs", "Checking the deploys", "Comparing the code"],
  ask: "Roll back to v481?",
  why: "v482 can’t read the prices in older carts.",
  no: "Not now",
  yes: "Roll back",
  after: ["Checkouts work again.", "v482 is still live."],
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
    after: ["结账恢复了。", "线上还是 v482。"],
    again: ["从头来", "还是回滚"],
  },
}

/** The share of failed checkouts over the night, in a box of 100 by 100: quiet, then the deploy. */
const NIGHT = Array.from({ length: 175 }, (_, i) => i / 2).map((x) => `${x},${(90 - 72 * Math.max(0, 1 - Math.exp((34 - x) / 3)) + Math.sin(x * 0.9) * (x > 34 ? 1.4 : 0.3)).toFixed(1)}`).join(" ")

export function Alarm({ playing }: { playing: boolean }) {
  const t = TEXT[useKitLocale()]
  const [beat, finish] = useBeats(t.steps.length, playing, 400)
  const [back, setBack] = React.useState<boolean>()
  return (
    <div className={cn("relative h-full overflow-hidden transition-colors duration-(--duration-spring-effects-slow)", back ? "bg-[#3ecf8e] text-[#00281a]" : "bg-[#ff5436] text-[#260400]")}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="absolute inset-x-0 top-40 h-48 w-full @max-xs/page:h-40 @4xl/page:top-0 @4xl/page:h-full">
        <polyline points={NIGHT} vectorEffect="non-scaling-stroke" />
        <path d={`M${NIGHT.split(" ").at(-1)}C90 19 89 90 93 90H101`} vectorEffect="non-scaling-stroke" className={cn("transition-opacity duration-(--duration-spring-effects-slow)", !back && "opacity-0")} />
      </svg>
      <p className="relative px-(--site-page-px) pt-6 text-2xl font-medium @4xl/page:text-3xl">
        <AnimatedNumber className="block text-9xl @max-xs/page:text-7xl leading-none tracking-tighter tabular-nums" value={back ? 0.3 : 39} formatter={(n) => `${n < 2 ? n.toFixed(1) : Math.round(n)}%`} />
        {t.fails[+!!back]}
      </p>
      <Question work={t.steps[beat]} onSkip={finish} ask={t.ask} why={t.why} no={t.no} yes={t.yes} onAnswer={setBack} answered={back === undefined ? undefined : { text: t.after[+!back], again: t.again[+!back], onAgain: () => setBack(back ? undefined : true) }} />
    </div>
  )
}
