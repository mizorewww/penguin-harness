// A route on a climbing wall: the slider says how tall somebody is, and they come as far as they can reach.
import * as React from "react"
import { Slider, cn, useKitLocale, type KitLocale } from "@prismshadow/penguin-kit"

import { ClimberFigure, Holds, METRE, ROUTE, type Climber, type Point } from "./art"

const en = { height: "Height", reaches: ["Can’t get to the top.", "Gets to the top."] }
const TEXT: Record<KitLocale, typeof en> = { en, zh: { height: "身高", reaches: ["爬不上去。", "爬得上去。"] } }

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches
const TOP = (ROUTE.length - 4) * 2

/** How far the route goes for somebody: an even step has the feet follow, an odd one a hand go ahead. */
function reachOf(height: number) {
  for (let k = 0; k + 4 < ROUTE.length; k++) {
    const [a, b, to] = [ROUTE[k], ROUTE[k + 1], ROUTE[k + 4]]
    const missing = Math.hypot(to.x - (a.x + b.x) / 2, to.y - (a.y + b.y) / 2) / METRE - (height * 1.27) / 100
    if (missing > 0) return { until: k * 2 + 1, missing }
  }
  return { until: TOP, missing: 0 }
}

/** Takes the climber up, one hand and then one foot, as far as they get. */
function useClimb(height: number, playing: boolean) {
  const { until, missing } = reachOf(height)
  const figure = React.useRef<Climber>(null)
  const now = React.useRef<Point[]>(null)
  const [step, setStep] = React.useState(0)
  const at = still() ? until : Math.min(step, until)
  React.useEffect(() => {
    if (!playing || at === until) return
    const timer = setTimeout(() => setStep(at + 1), 420)
    return () => clearTimeout(timer)
  }, [at, until, playing])
  React.useLayoutEffect(() => {
    const [k, ahead] = [Math.floor(at / 2), at % 2]
    // Each limb takes every other hold, so the two hands and the two feet pass each other.
    const pair = (from: number) => [ROUTE[from + (from % 2)], ROUTE[from + 1 - (from % 2)]]
    const want = [...pair(k + 2 + ahead), ...pair(k)].map((h, i) => ({ x: h.x, y: h.y + (i < 2 ? 2 : -14) }))
    // The hand that doesn't get there ends as far below the hold as is missing.
    if (missing && at === until) want[want.findIndex((w) => w.x === ROUTE[k + 4].x)].y += 26 + missing * METRE
    const from = still() ? null : now.current
    const start = performance.now()
    let frame = 0
    const draw = (time: number) => {
      const e = from ? 1 - (1 - Math.min(1, Math.max(0, time - start) / 380)) ** 3 : 1
      const [a, b, c, d] = (now.current = want.map((w, i) => ({ x: w.x + ((from?.[i].x ?? w.x) - w.x) * (1 - e), y: w.y + ((from?.[i].y ?? w.y) - w.y) * (1 - e) })))
      figure.current!.pose({ hands: [a, b], feet: [c, d] }, height)
      if (e < 1) frame = requestAnimationFrame(draw)
    }
    draw(start)
    return () => cancelAnimationFrame(frame)
  }, [at, until, missing, height])
  return { figure, missing }
}

export function Climb({ playing }: { playing: boolean }) {
  const t = TEXT[useKitLocale()]
  const [height, setHeight] = React.useState(168)
  /** What a finger found when it came down, until the page scrolls under it. */
  const found = React.useRef<number | null>(height)
  const { figure, missing } = useClimb(height, playing)
  return (
    <div className="relative h-full bg-[#cdbcff] text-[#1c0f4a]">
      {/* The route goes on over the edge of the page, and back into it when the next page comes. */}
      <div className="absolute inset-0 [clip-path:inset(-100svh_0_1px_0)]">
        <div className={cn("absolute inset-x-0 top-6 h-88 @4xl/page:start-2/3 @4xl/page:bottom-0 @4xl/page:h-auto stage:-top-44 stage:transition-[translate] stage:duration-(--duration-spring-expressive-slow) stage:ease-(--ease-spring-expressive-slow) [@media(height<44rem)]:stage:-top-24", !playing && "stage:translate-y-80")}>
          <svg viewBox="600 10 240 600" aria-hidden className="size-full overflow-visible">
            <Holds />
            <ClimberFigure ref={figure} />
          </svg>
        </div>
      </div>
      <div className="absolute inset-x-(--site-page-px) bottom-6 @4xl/page:top-6 @4xl/page:bottom-auto @4xl/page:end-auto @4xl/page:w-md">
        <p className="text-2xl font-medium @4xl/page:text-3xl">
          <span className="block text-6xl whitespace-nowrap @max-xs/page:text-5xl leading-none tracking-tighter tabular-nums @4xl/page:text-8xl">{height} cm</span>
          <span role="status">{t.reaches[+!missing]}</span>
        </p>
        {/* The page is light in the dark theme too. A finger that goes on to scroll the page hasn't meant the slider. */}
        <div className="mt-6 mb-3 [--muted:#ffffffb3]" onPointerDownCapture={() => (found.current = height)} onPointerCancel={() => (setHeight(found.current ?? height), (found.current = null))}>
          <Slider scrollsPage aria-label={t.height} min={120} max={195} value={[height]} onValueChange={(to, { reason }) => (reason === "drag" && found.current === null) || setHeight(to as number)} />
        </div>
      </div>
    </div>
  )
}
