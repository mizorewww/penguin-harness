// A lease before signing. The Agent shows the word that is bad for the tenant, with the law behind it, and puts a better one there if one says so.
import * as React from "react"
import { Citation, CitationContent, CitationDescription, CitationTitle, CitationTrigger, cn, useKitLocale, type KitLocale } from "@prismshadow/penguin-kit"

import { useBeats } from "../beats"
import { Question } from "../question"

const en = {
  clause: "Clause 5",
  text: ["All repairs are ", "paid by the ", ""],
  who: ["tenant.", "landlord."],
  read: "Reading the lease",
  ask: "Repairs are the landlord’s, change it?",
  law: "Landlord and Tenant Act 1985, s. 11",
  rule: "The landlord keeps in repair the structure and outside of the home, and the installations for water, gas, electricity, heating and hot water.",
  no: "Leave it",
  yes: "Change it",
  after: ["Changed.", "Left as it was."],
  again: "Look again",
}
const TEXT: Record<KitLocale, typeof en> = {
  en,
  zh: {
    clause: "第五条",
    text: ["房屋及家电的维修，", "由", "负责并付费。"],
    who: ["乙方", "甲方"],
    read: "读合同",
    ask: "维修本来归房东，改吗？",
    law: "民法典，第七百一十二条",
    rule: "出租人应当履行租赁物的维修义务，但是当事人另有约定的除外。",
    no: "不改",
    yes: "改",
    after: ["改好了。", "这条没有改。"],
    again: "再看看",
  },
}

/** A marker drawn over the word, from its start to its end. */
const MARK = "bg-linear-to-r from-[#ffb3d6] to-[#ffb3d6] bg-no-repeat transition-[background-size,opacity] duration-(--duration-spring-expressive-slow) ease-(--ease-spring-effects-slow) motion-reduce:transition-none"

export function Lease({ playing }: { playing: boolean }) {
  const t = TEXT[useKitLocale()]
  const [beat, finish] = useBeats(3, playing, 350)
  const [changed, setChanged] = React.useState<boolean>()
  const kept = changed === false
  const ask = (
    <span className="break-keep">
      {t.ask}
      <Citation index={1}>
        <CitationTrigger />
        <CitationContent><CitationTitle>{t.law}</CitationTitle><CitationDescription>{t.rule}</CitationDescription></CitationContent>
      </Citation>
    </span>
  )
  return (
    <div className="relative h-full overflow-hidden bg-[#ff86bf] text-[#2b0a1c]">
      <article className="absolute inset-x-(--site-page-px) top-8 bottom-56 bg-[#fffdfb] px-6 py-5 font-serif text-3xl @max-sm/page:text-2xl @4xl/page:end-auto @4xl/page:bottom-0 @4xl/page:w-5/12 @4xl/page:py-7 @6xl/page:w-1/2 @6xl/page:px-10 @4xl/page:text-4xl @6xl/page:text-6xl [@media(height<44rem)]:@6xl/page:text-5xl">
        <p className="text-lg @6xl/page:text-2xl">{t.clause}</p>
        {/* The better word is written over the bad one, and takes its place. */}
        <p className="leading-loose">
          {t.text[0]}
          <span className="whitespace-nowrap @max-sm/page:whitespace-normal">
            {t.text[1]}
            <span className="inline-grid leading-tight">
              <del className={cn(MARK, "col-start-1 row-start-1 justify-self-start", beat && !kept ? "bg-size-[100%_100%]" : "bg-size-[0%_100%]", (kept || beat < 2) && "no-underline", changed && "opacity-0")}>{t.who[0]}</del>
              <ins className={cn("col-start-1 row-start-1 origin-top-left no-underline transition-[opacity,scale,translate] duration-(--duration-spring-spatial-slow) ease-(--ease-spring-spatial-slow) motion-reduce:transition-none", !changed && "-translate-y-[0.85em] scale-70 text-[#c2185b]", (kept || beat < 2) && "opacity-0")}>{t.who[1]}</ins>
            </span>
            {t.text[2]}
          </span>
        </p>
      </article>
      <Question work={beat < 3 ? t.read : undefined} onSkip={finish} ask={ask} no={t.no} yes={t.yes} onAnswer={setChanged} answered={changed === undefined ? undefined : { text: t.after[+!changed], again: t.again, onAgain: () => setChanged(undefined) }} />
    </div>
  )
}
