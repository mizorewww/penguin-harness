import * as React from "react"
import {
  AppIcon,
  DestinationCard,
  DestinationCardDescription,
  DestinationCardIcon,
  DestinationCardTitle,
  DestinationGrid,
  DestinationItem,
} from "@prismshadow/penguin-kit"

const ideas = [
  { app: "idea/daily-brief", title: "Daily brief", about: "Yesterday’s changes and today’s open items" },
  { app: "idea/weekly-review", title: "Weekly review", about: "What the week finished and what is left" },
  { app: "idea/monitor", title: "Update monitor", about: "A note when a page or a release changes" },
]

export function DestinationGridIdeas() {
  const [picked, setPicked] = React.useState(ideas[0]!.app)
  return (
    <DestinationGrid aria-label="Ideas" className="w-full max-w-2xl sm:grid-cols-3">
      {ideas.map((idea) => (
        <DestinationItem key={idea.app}>
          <DestinationCard aria-pressed={picked === idea.app} onClick={() => setPicked(idea.app)}>
            <DestinationCardTitle>{idea.title}</DestinationCardTitle>
            <DestinationCardDescription>{idea.about}</DestinationCardDescription>
            <DestinationCardIcon>
              <AppIcon app={idea.app} size={40} />
            </DestinationCardIcon>
          </DestinationCard>
        </DestinationItem>
      ))}
    </DestinationGrid>
  )
}
