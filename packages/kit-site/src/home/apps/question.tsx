// What the Agent is at, then its question, then what came of the answer: one card, in the corner of the page it asks about.
import * as React from "react"
import { flushSync } from "react-dom"
import { Button, Card, CardContent, Confirmation, ConfirmationAction, ConfirmationActions, ConfirmationDescription, ConfirmationTitle, Trace, TraceLine, TraceTitle, cn } from "@prismshadow/penguin-kit"

/** They lie in one place, and take turns. */
const PLACE = "col-start-1 row-start-1"

export function Question({ work, onSkip, ask, why, no, yes, onAnswer, answered }: {
  /** The step it is at; none once it asks. */
  work?: string
  /** Somebody came to the question before the work was over. */
  onSkip: () => void
  ask: string
  why?: string
  no: string
  yes: string
  onAnswer: (yes: boolean) => void
  answered?: { text: string; again: string; onAgain: () => void }
}) {
  const place = React.useRef<HTMLDivElement>(null)
  // The button that was pressed goes: whoever is on the keyboard goes on at the next one.
  const then = (act: () => void) => () => {
    const keys = document.activeElement?.matches(":focus-visible")
    flushSync(act)
    if (keys) place.current!.querySelector<HTMLElement>("[data-next]")!.focus({ preventScroll: true })
  }
  return (
    <div ref={place} onFocus={work ? onSkip : undefined} className="absolute inset-x-(--site-page-px) bottom-6 grid grid-cols-1 items-end @4xl/page:start-auto @4xl/page:w-md @6xl/page:w-lg">
      {work ? (
        <Card className={PLACE}>
          <CardContent>
            <Trace>
              <TraceLine status="running"><TraceTitle>{work}</TraceTitle></TraceLine>
            </Trace>
          </CardContent>
        </Card>
      ) : null}
      {answered ? (
        <Card className={PLACE}>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <p role="status" className="text-lg font-medium">{answered.text}</p>
            <Button data-next size="lg" variant="outline" onClick={then(answered.onAgain)}>{answered.again}</Button>
          </CardContent>
        </Card>
      ) : (
        // It is there from the start, for the keyboard and a screen reader; it is seen once the work is done.
        <Confirmation state="approval-requested" className={cn(PLACE, "transition-opacity duration-(--duration-spring-effects-default)", work && "pointer-events-none opacity-0")}>
          <ConfirmationTitle className="text-3xl break-keep">{ask}</ConfirmationTitle>
          {why ? <ConfirmationDescription className="text-lg">{why}</ConfirmationDescription> : null}
          <ConfirmationActions>
            <ConfirmationAction data-next size="lg" decision="deny" onClick={then(() => onAnswer(false))}>{no}</ConfirmationAction>
            <ConfirmationAction size="lg" decision="allow" onClick={then(() => onAnswer(true))}>{yes}</ConfirmationAction>
          </ConfirmationActions>
        </Confirmation>
      )}
    </div>
  )
}
