// A lease before signing. The Agent shows the clause that is bad for the tenant, with the law behind it, and puts better words there if one says so.
import * as React from "react"
import { Button, Card, CardContent, Citation, CitationContent, CitationDescription, CitationTitle, CitationTrigger, Confirmation, ConfirmationAction, ConfirmationActions, ConfirmationTitle, Trace, TraceLine, TraceTitle, cn, useKitLocale, type KitLocale } from "@prismshadow/penguin-kit"

import { useBeats } from "./beats"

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

// ui-allow hand-color, fixed-color: a marker over ink on paper
const MARK = "bg-transparent bg-linear-to-r from-[#ffb3d6] to-[#ffb3d6] box-decoration-clone bg-no-repeat transition-[background-size,opacity] duration-(--duration-spring-expressive-slow) ease-(--ease-spring-effects-slow) motion-reduce:transition-none"

export function Lease({ playing }: { playing: boolean }) {
  const t = TEXT[useKitLocale()]
  const [beat, finish] = useBeats(3, playing, 350)
  const [changed, setChanged] = React.useState<boolean>()
  return (
    // ui-allow hand-color, fixed-color: this page's own field
    <div className="relative h-full overflow-hidden bg-[#ff86bf] text-[#2b0a1c]">
      {/* ui-allow hand-color, fixed-color, hand-size: the lease is paper, and more than half as wide as the page */}
      <article className="absolute inset-x-(--site-page-px) top-8 bottom-56 bg-[#fffdfb] px-6 py-5 font-serif text-3xl @4xl/page:end-auto @4xl/page:top-12 @4xl/page:bottom-0 @4xl/page:w-[56%] @4xl/page:px-12 @4xl/page:py-10 @4xl/page:text-4xl @6xl/page:text-6xl">
        <p className="text-lg @6xl/page:text-2xl">{t.clause}</p>
        {/* The better word is written over the bad one, and takes its place. */}
        <p className="leading-loose">
          {t.text[0]}
          <span className="whitespace-nowrap">
          {t.text[1]}
          <span className="inline-grid leading-tight">
            <del className={cn(MARK, "col-start-1 row-start-1 justify-self-start", beat && changed !== false ? "bg-size-[100%_100%]" : "bg-size-[0%_100%]", changed === false || beat < 2 ? "no-underline" : "", changed && "opacity-0")}>{t.who[0]}</del>
            {/* ui-allow hand-color, fixed-color: the correction, in the ink of the page until it is taken */}
            <ins className={cn("col-start-1 row-start-1 origin-top-left no-underline transition-[opacity,scale,translate] duration-(--duration-spring-spatial-slow) ease-(--ease-spring-spatial-slow) motion-reduce:transition-none", changed ? "" : "-translate-y-[0.85em] scale-70 text-[#c2185b]", (beat < 2 || changed === false) && "opacity-0")}>{t.who[1]}</ins>
          </span>
          {t.text[2]}
          </span>
        </p>
      </article>
      {/* The question is there from the start, for the keyboard and a screen reader; it is seen once the work is done. */}
      <div onFocus={finish} className="absolute inset-x-(--site-page-px) bottom-8 grid grid-cols-1 items-end *:col-start-1 *:row-start-1 @4xl/page:start-auto @4xl/page:w-lg">
        {beat < 3 ? (
          <Card>
            <CardContent>
              <Trace><TraceLine status="running"><TraceTitle>{t.read}</TraceTitle></TraceLine></Trace>
            </CardContent>
          </Card>
        ) : null}
        {changed === undefined ? (
          <Confirmation state="approval-requested" className={cn("transition-opacity duration-(--duration-spring-effects-default)", beat < 3 && "pointer-events-none opacity-0")}>
            <ConfirmationTitle className="text-3xl">
              <span className="break-keep">
                {t.ask}
                <Citation index={1}>
                  <CitationTrigger />
                  <CitationContent><CitationTitle>{t.law}</CitationTitle><CitationDescription>{t.rule}</CitationDescription></CitationContent>
                </Citation>
              </span>
            </ConfirmationTitle>
            <ConfirmationActions>
              <ConfirmationAction size="lg" decision="deny" onClick={() => setChanged(false)}>{t.no}</ConfirmationAction>
              <ConfirmationAction size="lg" decision="allow" onClick={() => setChanged(true)}>{t.yes}</ConfirmationAction>
            </ConfirmationActions>
          </Confirmation>
        ) : (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4">
              <p role="status" className="text-lg font-medium">{t.after[+!changed]}</p>
              <Button size="lg" variant="outline" onClick={() => setChanged(undefined)}>{t.again}</Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
