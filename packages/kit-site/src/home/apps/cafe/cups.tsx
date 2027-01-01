// The cups of a week, a bar for each day. A file of its own: the chart library is large, and comes after the words.
import { BarChart, XAxis } from "recharts"
import { ChartBar, ChartContainer, type ChartConfig } from "@prismshadow/penguin-kit"

const CUPS = [[41, 96], [44, 102], [52, 99], [55, 118], [68, 131], [84, 172], [68, 154]]

export function Cups({ series, days }: { series: ChartConfig; days: string[] }) {
  return (
    <ChartContainer config={series} className="aspect-auto size-full transition-opacity duration-(--duration-spring-effects-slow) ease-(--ease-spring-effects-slow) motion-reduce:transition-none starting:opacity-0">
      <BarChart data={CUPS.map(([cold, rest], i) => ({ day: days[i], cold, rest }))} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
        <ChartBar dataKey="cold" stackId="cups" maxBarSize={28} fill="var(--color-cold)" isAnimationActive={false} />
        <ChartBar dataKey="rest" stackId="cups" maxBarSize={28} fill="var(--color-rest)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  )
}
