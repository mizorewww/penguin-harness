import * as React from "react"

export type Point = { x: number; y: number }
/** 140 of the drawing are a metre. */
export const METRE = 140

/** A route from the mat to the top: where each hold is, how big, and of which shape. */
const SHAPES = { jug: [1.2, 0.86], round: [1, 0.94], crimp: [1.35, 0.5], pinch: [0.62, 1.3] }
export type Hold = Point & { size: number; shape: keyof typeof SHAPES }
export const ROUTE: Hold[] = [
  { x: 660, y: 578, size: 24, shape: "crimp" },
  { x: 764, y: 560, size: 30, shape: "round" },
  { x: 636, y: 484, size: 20, shape: "pinch" },
  { x: 770, y: 446, size: 27, shape: "crimp" },
  { x: 676, y: 362, size: 27, shape: "jug" },
  { x: 792, y: 318, size: 22, shape: "pinch" },
  { x: 706, y: 214, size: 30, shape: "round" },
  { x: 806, y: 150, size: 24, shape: "round" },
  { x: 724, y: 58, size: 34, shape: "jug" },
]

/** A lump with a soft outline: points round a middle, each a little nearer or farther, joined by curves. */
function lump(seed: number, rx: number, ry: number, n = 8) {
  const at = (i: number) => {
    const k = 0.82 + 0.3 * Math.abs(Math.sin(seed * 12.9898 + (i % n) * 78.233))
    const a = (i / n) * Math.PI * 2
    return [Math.cos(a) * rx * k, Math.sin(a) * ry * k]
  }
  const mid = (i: number) => [(at(i)[0] + at(i + 1)[0]) / 2, (at(i)[1] + at(i + 1)[1]) / 2]
  const f = (p: number[]) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`
  return `M${f(mid(0))}${Array.from({ length: n }, (_, i) => `Q${f(at(i + 1))} ${f(mid(i + 1))}`).join("")}Z`
}

export const Holds = React.memo(function Holds() {
  return ROUTE.map(({ x, y, size, shape }, i) => {
    const [rx, ry] = SHAPES[shape].map((k) => k * size)
    const turned = ((i * 67) % 50) - 25
    return (
      <g key={i} transform={`translate(${x} ${y}) rotate(${turned})`}>
        <path d={lump(i + 40, rx, ry)} fill="#b8420a" />
        <path d={lump(i + 40, rx, ry)} transform={`translate(0 ${-size * 0.12}) scale(0.93)`} fill="#ff6f2c" />
        <path d={lump(i + 43, rx * 0.5, ry * 0.42, 6)} transform={`translate(${-rx * 0.24} ${-ry * 0.36})`} fill="#ffac80" />
        <circle cx={rx * 0.3} cy={ry * 0.12} r={4} fill="#4a1a04" />
      </g>
    )
  })
})

type Limbs = { hands: [Point, Point]; feet: [Point, Point] }
export type Climber = { pose: (limbs: Limbs, height: number) => void }

/** Where the joint between two bones of one length goes, bent to one side. Too far, the limb is straight and stops short. */
function limb(from: Point, to: Point, bone: number, side: number) {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const far = Math.hypot(dx, dy) || 1
  const reach = Math.min(far, bone * 2)
  const end = { x: from.x + (dx / far) * reach, y: from.y + (dy / far) * reach }
  const out = Math.sqrt(Math.max(0, bone * bone - (reach / 2) ** 2)) * side
  return { joint: { x: (from.x + end.x) / 2 - (dy / far) * out, y: (from.y + end.y) / 2 + (dx / far) * out }, end }
}
const mean = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const line = (...points: Point[]) => `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}`

const [SKIN, SHIRT, LEGS] = ["#9a6340", "#0f9d88", "#4a63d8"]
/** From the back to the front: its name, its color, and how thick it is on somebody of 165 cm. */
const PARTS = [["leg0", "#3d53bd", 21], ["leg1", LEGS, 21], ["shoe0", "#e8402a", 13], ["shoe1", "#e8402a", 13], ["arm0", SKIN, 14], ["arm1", SKIN, 14], ["back", SHIRT, 44], ["hips", LEGS, 28], ["sleeve0", SHIRT, 20], ["sleeve1", SHIRT, 20]] as const

/** Somebody on the wall. Told where the hands and the feet are, the rest of the body follows. */
export function ClimberFigure({ ref }: { ref: React.Ref<Climber> }) {
  const root = React.useRef<SVGGElement>(null)
  React.useImperativeHandle(ref, () => ({
    pose({ hands, feet }, height) {
      const h = (height / 100) * METRE
      const w = h / 231
      const [up, down] = [mean(...hands), mean(...feet)]
      // The hips hang between the holds, near enough to the feet for the knees to bend.
      const hips = { x: up.x * 0.35 + down.x * 0.65, y: Math.max(down.y - h * 0.4, Math.min(down.y - h * 0.2, up.y + h * 0.52)) }
      const lean = Math.atan2(up.x - hips.x, hips.y - up.y) * 0.6
      const neck = { x: hips.x + Math.sin(lean) * h * 0.3, y: hips.y - Math.cos(lean) * h * 0.3 }
      const d: Record<string, string> = {
        back: line({ x: neck.x, y: neck.y + 12 * w }, { x: hips.x, y: hips.y - 6 * w }),
        hips: line({ x: hips.x - 5 * w, y: hips.y }, { x: hips.x + 5 * w, y: hips.y }),
      }
      for (const i of [0, 1]) {
        const side = i ? 1 : -1
        const shoulder = { x: neck.x + side * 17 * w, y: neck.y + 6 * w }
        const hip = { x: hips.x + side * 9 * w, y: hips.y }
        const arm = limb(shoulder, hands[i], h * 0.215, side * (hands[i].y < shoulder.y ? 1 : -1))
        const leg = limb(hip, feet[i], h * 0.25, -side)
        d[`sleeve${i}`] = line(shoulder, mean(shoulder, arm.joint))
        d[`arm${i}`] = line(shoulder, arm.joint, arm.end)
        d[`leg${i}`] = line(hip, leg.joint, leg.end)
        d[`shoe${i}`] = line({ x: leg.end.x - 7 * w, y: leg.end.y + 2 }, { x: leg.end.x + side * 13 * w, y: leg.end.y + 4 })
      }
      const parts = root.current!.children
      PARTS.forEach(([name, , thick], i) => {
        parts[i].setAttribute("d", d[name])
        parts[i].setAttribute("stroke-width", (thick * w).toFixed(1))
      })
      parts[PARTS.length].setAttribute("transform", `translate(${neck.x.toFixed(1)} ${(neck.y - 15 * w).toFixed(1)}) rotate(${((lean * 180) / Math.PI).toFixed(1)}) scale(${w.toFixed(3)})`)
    },
  }))
  return (
    <g ref={root} fill="none" strokeLinecap="round" strokeLinejoin="round">
      {PARTS.map(([name, color]) => <path key={name} stroke={color} />)}
      <g>
        <circle cy={-7} r={18} fill={SKIN} />
        <path d="M-22 -6C-22 -40 22 -40 22 -6C10 0 -10 0 -22 -6Z" fill="#ffbf12" />
        <path d="M-9 -29V-6M9 -29V-6" stroke="#cc8b00" strokeWidth={3} />
      </g>
    </g>
  )
}
