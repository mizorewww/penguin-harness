// A florist's bunch: which flowers go into it, and what it costs.
import * as React from "react"
import { AnimatedNumber, ToggleGroup, ToggleGroupItem, cn, useKitLocale, type KitLocale } from "@prismshadow/penguin-kit"

import { Bouquet, Flower, type Kind, type Stem } from "../apps/florist/art"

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

/** The whole bunch, from the middle outward; the branches have places of their own. */
const FLOWERS: Kind[] = ["peony", "anemone", "ranunculus", "cornflower", "peony", "tulip", "scabiosa", "anemone", "ranunculus", "peony", "cornflower", "tulip", "scabiosa", "peony", "anemone", "ranunculus", "cornflower", "tulip", "scabiosa"]
const ALL: Stem[] = [...Array.from({ length: 6 }, (_, slot) => ({ id: 100 + slot, kind: "eucalyptus" as Kind, slot })), ...FLOWERS.map((kind, slot) => ({ id: slot, kind, slot }))]

export function Bunch({ playing }: { playing: boolean }) {
  const t = TEXT[useKitLocale()]
  const [kinds, setKinds] = React.useState(KINDS)
  const stems = React.useMemo(() => ALL.filter((s) => kinds.includes(s.kind)), [kinds])
  const take = React.useCallback((id: number) => setKinds((was) => was.filter((kind) => kind !== ALL.find((s) => s.id === id)!.kind)), [])
  const cost = stems.reduce((sum, s) => sum + PRICE[s.kind], stems.length ? WRAP : 0)
  // The page is drawn again when it comes and goes; its flowers aren't.
  const choice = React.useMemo(
    () => (
      <ToggleGroup multiple aria-label={t.flowers} value={kinds} onValueChange={(to) => setKinds(to as Kind[])} spacing={1} className="absolute start-(--site-page-px) bottom-8">
        {KINDS.map((kind) => (
          <ToggleGroupItem key={kind} value={kind} size="lg" aria-label={t.names[kind]}>
            <Flower kind={kind} className="size-5 @4xl/page:size-7" />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    ),
    [t, kinds]
  )
  return (
    // ui-allow hand-color, fixed-color: this page's own field
    <div className="relative h-full bg-[#ffcf3f] text-[#2a1d00]">
      {/* The bunch stands higher than its page, and goes back into it when the next page comes. */}
      <div className="absolute inset-0 stage:[clip-path:inset(-100svh_0_1px_0)]">
        {/* ui-allow hand-size: beside the words, whatever the width */}
        <div className={cn("absolute inset-x-0 top-32 bottom-24 stage:start-[44%] stage:-top-44 [@media(height<44rem)]:stage:-top-20 stage:-bottom-4 stage:transition-[translate] stage:duration-(--duration-spring-expressive-slow) stage:ease-(--ease-spring-expressive-slow)", !playing && "stage:translate-y-80")}>
          <Bouquet stems={stems} paper="navy" tied onTake={take} className="size-full" />
        </div>
      </div>
      <p className="relative w-fit px-(--site-page-px) pt-6 text-2xl font-medium @4xl/page:pt-10 @4xl/page:text-3xl">
        <AnimatedNumber className="block text-6xl leading-none tracking-tighter tabular-nums @4xl/page:text-8xl" value={cost} formatter={(n) => `${t.money}${Math.round(n)}`} />
        {t.who}
      </p>
      {choice}
    </div>
  )
}
