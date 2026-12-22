/**
 * The canned suggestions of the scheduled-tasks surfaces: four everyday schedules — a daily
 * brief, a weekly review, a follow-up reminder, an update monitor — each with an icon of the app
 * icon set (`idea/<name>`), a schedule hint and a one-line description, and two phrasings of its
 * prompt: one for the conversation on screen (the dock panel sends into the current Session) and
 * one for an agent as a whole (the settings tab opens a new Session). Picking one opens the AI
 * creation dialog with that prompt filled in, and the same cards are the dialog's examples.
 */
import { useId } from "react";
import {
  AppIcon,
  DestinationCard,
  DestinationCardDescription,
  DestinationCardIcon,
  DestinationCardTitle,
  DestinationGrid,
  DestinationItem,
} from "@prismshadow/penguin-kit";
import { S } from "@prismshadow/penguin-web/internal";
import type { AiExample } from "@prismshadow/penguin-library-agent/web/ai-create";

export type ScheduleSuggestionKey = "dailyBrief" | "weeklyReview" | "followUp" | "monitor";

/** Which phrasing of the prompt a surface uses (see the module header). */
export type SuggestionMode = "session" | "agent";

export interface ScheduleSuggestion {
  key: ScheduleSuggestionKey;
  /** Its drawing in the app icon set. */
  icon: `idea/${string}`;
  name: string;
  hint: string;
  description: string;
  prompt: string;
}

/** The sunrise is the daily brief, the calendar the week, the bell a reminder, the binoculars a watch. */
const SUGGESTION_ICONS: Record<ScheduleSuggestionKey, ScheduleSuggestion["icon"]> = {
  dailyBrief: "idea/daily-brief",
  weeklyReview: "idea/weekly-review",
  followUp: "idea/follow-up",
  monitor: "idea/monitor",
};

const ORDER: readonly ScheduleSuggestionKey[] = [
  "dailyBrief",
  "weeklyReview",
  "followUp",
  "monitor",
];

/** The suggestions in display order, worded by the active dictionary (read at call time). */
export function scheduleSuggestions(mode: SuggestionMode): ScheduleSuggestion[] {
  return ORDER.map((key) => {
    const s = S.schedule.suggestions[key];
    return {
      key,
      icon: SUGGESTION_ICONS[key],
      name: s.name,
      hint: s.hint,
      description: s.description,
      prompt: mode === "session" ? s.prompt : s.agentPrompt,
    };
  });
}

/** The same rows as the AI dialog's clickable examples: the name, the schedule hint under it, the prompt it fills in. */
export function scheduleExamples(mode: SuggestionMode): AiExample[] {
  return scheduleSuggestions(mode).map((s) => ({
    key: s.key,
    label: s.name,
    description: s.hint,
    icon: <AppIcon app={s.icon} size={40} />,
    prompt: s.prompt,
  }));
}

/**
 * The suggestions as cards in the App Center's style: the name, what it does under it, the icon at
 * the bottom with its schedule beside it. A press opens the AI dialog on the card's prompt. Two
 * across, or all four where there is the room, so that no card is left alone on a row.
 */
export function ScheduleSuggestions({
  mode,
  onPick,
}: {
  mode: SuggestionMode;
  onPick: (prompt: string) => void;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="@container flex flex-col gap-2">
      <h3 id={titleId} className="text-sm font-medium text-muted-foreground">
        {S.schedule.suggestionsTitle}
      </h3>
      <DestinationGrid aria-labelledby={titleId} className="grid-cols-2 @2xl:grid-cols-4">
        {scheduleSuggestions(mode).map((s) => (
          <DestinationItem key={s.key}>
            <DestinationCard onClick={() => onPick(s.prompt)}>
              <DestinationCardTitle>{s.name}</DestinationCardTitle>
              <DestinationCardDescription>{s.description}</DestinationCardDescription>
              <DestinationCardIcon className="w-full items-end gap-2">
                <AppIcon app={s.icon} size={40} />
                <DestinationCardDescription className="mt-0 flex-1 text-end text-balance break-keep">
                  {s.hint}
                </DestinationCardDescription>
              </DestinationCardIcon>
            </DestinationCard>
          </DestinationItem>
        ))}
      </DestinationGrid>
    </section>
  );
}
