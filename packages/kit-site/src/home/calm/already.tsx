import * as React from "react"
import { Button, Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, Tabs, TabsContent, TabsList, TabsTrigger } from "@prismshadow/penguin-kit"
import { calm } from "virtual:app-lines"

import { type Lang, usePrefs } from "../../site/prefs"
import { Code } from "../made-of"

const copy = {
  en: { ready: "lines were ready", wrote: "lines by the Agent", code: "See the code", pages: { alarm: "Alarm", lease: "Lease", bunch: "Bouquet" } },
  zh: { ready: "行是现成的", wrote: "行 Agent 写的", code: "看代码", pages: { alarm: "报警", lease: "合同", bunch: "花" } },
} satisfies Record<Lang, unknown>

const count = (n: number) => n.toLocaleString("en")
/** Each side of the small field; so its area is the Agent's share of all the lines. */
const SIDE = `${Math.sqrt(calm.lines / (calm.lines + calm.kit)) * 100}%`

/** What the three pages took: the whole field is what they are made of, the corner is what had to be written. */
export function Already() {
  const { lang } = usePrefs()
  const t = copy[lang]
  return (
    // ui-allow hand-color, fixed-color: this field and the Agent's corner of it
    <div className="relative h-full overflow-hidden bg-[#7fd6cc] text-[#00302b]">
      <p className="px-(--site-page-px) pt-6 text-2xl font-medium @4xl/page:pt-10 @4xl/page:text-3xl">
        {/* ui-allow hand-size, px-text: the one number of the page */}
        <span className="block pb-2 text-7xl leading-none tracking-tighter @4xl/page:text-9xl @6xl/page:text-[12rem]">{count(calm.kit)}</span>
        {t.ready}
      </p>
      {/* ui-allow hand-color, fixed-color: the Agent's corner */}
      <div aria-hidden className="absolute start-0 bottom-0 bg-[#ff5436]" style={{ width: SIDE, height: SIDE }} />
      <p className="absolute start-(--written) bottom-8 text-lg font-medium @4xl/page:start-(--site-page-px) @4xl/page:bottom-4 @6xl/page:text-xl" style={{ "--written": `calc(${SIDE} + 1rem)` } as React.CSSProperties}>
        <span className="block text-5xl leading-none tracking-tighter [@media(height>=44rem)]:@6xl/page:text-7xl">{count(calm.lines)}</span>
        {t.wrote}
      </p>
      <div className="absolute end-(--site-page-px) bottom-8">
        <Sheet>
          <SheetTrigger render={<Button variant="outline" />}>{t.code}</SheetTrigger>
          <SheetContent className="w-full sm:max-w-3xl">
            <Tabs defaultValue="alarm" className="min-h-0 flex-1">
              <SheetHeader>
                <SheetTitle>{t.code}</SheetTitle>
                <TabsList>{(["alarm", "lease", "bunch"] as const).map((page) => <TabsTrigger key={page} value={page}>{t.pages[page]}</TabsTrigger>)}</TabsList>
              </SheetHeader>
              {["alarm", "lease", "bunch"].map((page) => (
                <TabsContent key={page} value={page} className="min-h-0 overflow-auto px-4 pb-4"><Code file={`./calm/${page}.tsx`} /></TabsContent>
              ))}
            </Tabs>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  )
}
