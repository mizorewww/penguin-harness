// A florist's bouquet: which flowers go into it, and what it costs.
import * as React from "react"
import { AnimatedNumber, Toggle, cn, useKitLocale, type KitLocale } from "@prismshadow/penguin-kit"

import { Bouquet as Drawing, Flower, type Kind, type Stem } from "./art"

const PRICE: Record<Kind, number> = { peony: 22, ranunculus: 12, tulip: 9, anemone: 14, cornflower: 5, scabiosa: 8, eucalyptus: 6 }
const KINDS = Object.keys(PRICE) as Kind[]
const WRAP = 18

const en = {
  who: "For Lena’s birthday",
  money: "$",
  flowers: "Flowers",
  names: { peony: "Peony", ranunculus: "Ranunculus", tulip: "Tulip", anemone: "Anemone", cornflower: "Cornflower", scabiosa: "Scabious", eucalyptus: "Eucalyptus" } as Record<Kind, string>,
}
const TEXT: Record<KitLocale, typeof en> = {
  en,
  zh: {
    who: "小满的生日花",
    money: "¥",
    flowers: "花",
    names: { peony: "芍药", ranunculus: "花毛茛", tulip: "郁金香", anemone: "银莲花", cornflower: "矢车菊", scabiosa: "蓝盆花", eucalyptus: "尤加利" },
  },
}

/** The whole bouquet, from the middle outward; the branches have places of their own. */
const FLOWERS: Kind[] = ["peony", "anemone", "ranunculus", "cornflower", "peony", "tulip", "scabiosa", "anemone", "ranunculus", "peony", "cornflower", "tulip", "scabiosa", "peony", "anemone", "ranunculus", "cornflower", "tulip", "scabiosa"]
const ALL: Stem[] = [...Array.from({ length: 6 }, (_, slot) => ({ id: 100 + slot, kind: "eucalyptus" as Kind, slot })), ...FLOWERS.map((kind, slot) => ({ id: slot, kind, slot }))]

export function Bouquet({ playing }: { playing: boolean }) {
  const t = TEXT[useKitLocale()]
  const [kinds, setKinds] = React.useState(KINDS)
  const stems = React.useMemo(() => ALL.filter((s) => kinds.includes(s.kind)), [kinds])
  const take = React.useCallback((kind: Kind) => setKinds((was) => was.filter((k) => k !== kind)), [])
  const cost = stems.reduce((sum, s) => sum + PRICE[s.kind], stems.length ? WRAP : 0)
  // The page is drawn again when it comes and goes; its flowers aren't.
  const choice = React.useMemo(
    () => (
      // The page is light in the dark theme too.
      <div role="group" aria-label={t.flowers} className="absolute start-(--site-page-px) bottom-6 grid w-1/2 max-w-xl grid-cols-7 gap-1 @max-xs/page:grid-cols-4 [--accent:#ffffff99] @max-4xl/page:end-(--site-page-px) @max-4xl/page:w-auto">
        {KINDS.map((kind) => (
          <Toggle key={kind} align="start" size="lg" aria-label={t.names[kind]} pressed={kinds.includes(kind)} onPressedChange={(on) => setKinds((was) => KINDS.filter((k) => (k === kind ? on : was.includes(k))))}>
            <Flower kind={kind} className={cn("h-auto w-full", !kinds.includes(kind) && "opacity-40 grayscale")} />
          </Toggle>
        ))}
      </div>
    ),
    [t, kinds]
  )
  return (
    <div className="relative h-full overflow-x-clip bg-[#ffcf3f] text-[#2a1d00]">
      {/* It stands higher than its page, and goes back into it when the next page comes. */}
      <div className="absolute inset-0 [clip-path:inset(-100svh_0_1px_0)]">
        <div className={cn("absolute inset-x-0 top-32 bottom-24 @4xl/page:start-7/12 @4xl/page:top-6 @4xl/page:-bottom-4 stage:-top-44 stage:transition-[translate] stage:duration-(--duration-spring-expressive-slow) stage:ease-(--ease-spring-expressive-slow) [@media(height<44rem)]:stage:-top-24", !playing && "stage:translate-y-80")}>
          <Drawing stems={stems} onTake={take} className="size-full" />
        </div>
      </div>
      <p className="relative w-fit px-(--site-page-px) pt-6 text-2xl font-medium @4xl/page:text-3xl">
        <AnimatedNumber className="block text-6xl leading-none tracking-tighter tabular-nums @4xl/page:text-8xl" value={cost} formatter={(n) => `${t.money}${Math.round(n)}`} />
        {t.who}
      </p>
      {choice}
    </div>
  )
}
