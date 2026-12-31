import * as React from "react"

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** How far a page has got by itself: one beat after the other while it is watched, all of them at once for whoever wants no motion, or calls the second value. */
export function useBeats(last: number, playing: boolean, ms: number) {
  const [beat, setBeat] = React.useState(() => (still() ? last : 0))
  React.useEffect(() => {
    if (!playing || beat >= last) return
    const timer = setTimeout(() => setBeat(still() ? last : beat + 1), ms)
    return () => clearTimeout(timer)
  }, [playing, beat, last, ms])
  return [beat, React.useCallback(() => setBeat(last), [last])] as const
}
