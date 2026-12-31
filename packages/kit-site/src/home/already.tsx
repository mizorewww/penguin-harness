import * as React from "react"
import { Button, CodeBlock, CodeBlockActions, CodeBlockContent, CodeBlockHeader, CodeBlockLines, CodeBlockTitle, Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, Tabs, TabsContent, TabsList, TabsTrigger, useHighlightedCode } from "@prismshadow/penguin-kit"
import counted from "virtual:app-lines"

import { useAsked } from "../site/ask-again"
import { NotHere } from "../site/not-here"
import { type Lang, usePrefs } from "../site/prefs"
import { agentCode } from "./agent-code"

/** All that is counted, by the app that shows it. The files of one are loaded when somebody asks for them. */
const files = import.meta.glob<{ default: string }>("./apps/**/*.{ts,tsx}", { query: "?raw" })
const APPS = { alarm: ["alarm/app.tsx", "question.tsx", "beats.ts"], bouquet: ["bouquet/app.tsx", "bouquet/art.tsx"], lease: ["lease/app.tsx"], climb: ["climb/app.tsx", "climb/art.tsx"] }
const NAMES = Object.keys(APPS) as (keyof typeof APPS)[]

const copy = {
  en: { ready: "lines were ready", wrote: "lines by the Agent", code: "See the code", lines: (n: number) => `${n} lines`, apps: { alarm: "Alarm", bouquet: "Bouquet", lease: "Lease", climb: "Climb" } },
  zh: { ready: "行是现成的", wrote: "行 Agent 写的", code: "看代码", lines: (n: number) => `${n} 行`, apps: { alarm: "报警", bouquet: "花", lease: "合同", climb: "攀岩" } },
} satisfies Record<Lang, unknown>

const { lines, kit } = counted
/** Each side of the corner, so that its area is the Agent's share of all the lines. */
const SIDE = `${Math.sqrt(lines / (lines + kit)) * 100}%`

/** What the four pages took: the whole field is what they are made of, the corner is what had to be written. */
export const Already = React.memo(function Already() {
  const { lang } = usePrefs()
  const t = copy[lang]
  const opener = React.useRef<HTMLButtonElement>(null)
  return (
    <div className="relative h-full overflow-hidden">
      <div className="absolute inset-0 bg-kind-3/45" />
      <p className="relative px-(--site-page-px) pt-6 text-2xl font-medium @4xl/page:text-3xl">
        <span className="mb-2 block text-7xl leading-none tracking-tighter @max-xs/page:text-5xl @4xl/page:text-9xl">{kit.toLocaleString("en")}</span>
        {t.ready}
      </p>
      <div aria-hidden data-corner className="absolute start-0 bottom-0 bg-kind-2" style={{ width: SIDE, height: SIDE }} />
      <p className="absolute start-(--written) end-(--site-page-px) bottom-6 text-2xl font-medium @4xl/page:start-(--site-page-px) @4xl/page:bottom-4" style={{ "--written": `calc(${SIDE} + 1rem)` } as React.CSSProperties}>
        <span className="block text-5xl leading-none tracking-tighter @max-xs/page:text-4xl @6xl/page:text-7xl">{lines.toLocaleString("en")}</span>
        {t.wrote}
      </p>
      <Sheet>
        <SheetTrigger ref={opener} render={<Button variant="secondary" className="absolute start-(--site-page-px) top-36 @4xl/page:start-auto @4xl/page:end-(--site-page-px) @4xl/page:top-auto @4xl/page:bottom-6" />}>{t.code}</SheetTrigger>
        <SheetContent finalFocus={opener} className="w-full sm:max-w-3xl">
          <Tabs defaultValue={NAMES[0]} className="min-h-0 flex-1">
            <SheetHeader>
              <SheetTitle>{t.code}</SheetTitle>
              <TabsList>
                {NAMES.map((app) => (
                  <TabsTrigger key={app} value={app}>{t.apps[app]}</TabsTrigger>
                ))}
              </TabsList>
            </SheetHeader>
            {NAMES.map((app) => (
              <TabsContent key={app} value={app} className="min-h-0 space-y-4 overflow-auto px-4 pb-4">
                <Files names={APPS[app]} lines={t.lines} />
              </TabsContent>
            ))}
          </Tabs>
        </SheetContent>
      </Sheet>
    </div>
  )
})

/** One file under the other. The next is asked for once this one is here, so that a line that drops is told of once. */
function Files({ names: [name, ...rest], lines }: { names: string[]; lines: (n: number) => string }) {
  const { value, failed, again } = useAsked(files[`./apps/${name}`])
  if (value === undefined) return <NotHere part="code" failed={failed} again={again} className="h-64 rounded-lg" />
  return (
    <>
      <File name={name} text={agentCode(value.default)} lines={lines} />
      {rest.length ? <Files names={rest} lines={lines} /> : null}
    </>
  )
}

function File({ name, text, lines }: { name: string; text: string; lines: (n: number) => string }) {
  const code = useHighlightedCode(text, "tsx")
  return (
    <CodeBlock>
      <CodeBlockHeader>
        <CodeBlockTitle>{name}</CodeBlockTitle>
        <CodeBlockActions className="text-muted-foreground">{lines(text.split("\n").length)}</CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent>
        <CodeBlockLines lines={code} />
      </CodeBlockContent>
    </CodeBlock>
  )
}
