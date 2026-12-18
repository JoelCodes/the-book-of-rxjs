<script setup lang="ts">
import { computed } from 'vue'

// Static marble diagram from a marble string, e.g. "--a--b--c|".
//  letters/digits/symbols = an emitted value (looked up in `values`)
//  -  = one frame of time passing
//  |  = complete
//  #  = error
//  () = synchronous group, rendered on the same frame
//
// Higher-order ("Observable of Observables") diagrams: map an outer value char
// to its own inner diagram string via `inners`. Each inner stream is drawn in a
// lane beneath the outer axis, time-aligned to the frame where it was emitted.
const props = defineProps<{
  diagram: string
  values?: Record<string, string>
  inners?: Record<string, string>
  label?: string
}>()

const FRAME = 28
const R = 11
const MAIN_H = 44
const LANE = 44

type Kind = 'value' | 'complete' | 'error'
type Mark = { x: number; cy: number; kind: Kind; char: string; text?: string }

// Parse one marble string into marks whose x assumes the stream starts at
// frame 0. endX is where the axis would end (one frame past the last).
function parseDiagram(diagram: string) {
  const marks: Omit<Mark, 'cy'>[] = []
  let frame = 0
  let inGroup = false
  for (const ch of diagram) {
    if (ch === ' ') continue
    if (ch === '-') { frame++; continue }
    if (ch === '(') { inGroup = true; continue }
    if (ch === ')') { inGroup = false; frame++; continue }
    const x = frame * FRAME + FRAME
    if (ch === '|') marks.push({ x, kind: 'complete', char: ch })
    else if (ch === '#') marks.push({ x, kind: 'error', char: ch })
    else marks.push({ x, kind: 'value', char: ch, text: props.values?.[ch] ?? ch })
    if (!inGroup) frame++
  }
  return { marks, endX: frame * FRAME + FRAME }
}

const parsed = computed(() => {
  const main = parseDiagram(props.diagram)
  const inners = props.inners ?? {}

  const axes: { x1: number; x2: number; y: number }[] = []
  const links: { x: number; y1: number; y2: number }[] = []
  const marks: Mark[] = main.marks.map(m => ({ ...m, cy: 22 }))

  // One lane per outer emission that names an inner diagram, in emission order.
  let lane = 0
  for (const m of main.marks) {
    if (m.kind !== 'value' || !inners[m.char]) continue
    const inner = parseDiagram(inners[m.char])
    const offset = m.x - FRAME // shift inner frame 0 under the outer marble
    const axisY = MAIN_H + lane * LANE + LANE / 2
    axes.push({ x1: m.x, x2: m.x + (inner.endX - FRAME), y: axisY })
    links.push({ x: m.x, y1: 33, y2: axisY })
    for (const k of inner.marks) marks.push({ ...k, x: k.x + offset, cy: axisY })
    lane++
  }

  const height = MAIN_H + lane * LANE
  const ends = [main.endX, ...axes.map(a => a.x2)]
  const width = Math.max(Math.max(...ends) + FRAME, 120)
  return { marks, axes, links, width, height }
})
</script>

<template>
  <figure class="marble">
    <figcaption v-if="label">{{ label }}</figcaption>
    <svg :width="parsed.width" :height="parsed.height" :viewBox="`0 0 ${parsed.width} ${parsed.height}`">
      <!-- main axis + arrowhead -->
      <line x1="4" y1="22" :x2="parsed.width - 4" y2="22" class="m-axis" />
      <polygon :points="`${parsed.width - 10},16 ${parsed.width - 2},22 ${parsed.width - 10},28`" class="m-axis-head" />
      <!-- inner-stream lanes -->
      <line v-for="(a, i) in parsed.axes" :key="'a' + i" :x1="a.x1" :y1="a.y" :x2="a.x2" :y2="a.y" class="m-axis" />
      <line v-for="(l, i) in parsed.links" :key="'l' + i" :x1="l.x" :y1="l.y1" :x2="l.x" :y2="l.y2" class="m-link" />
      <!-- marks (outer + inner, placed by cy) -->
      <template v-for="(m, i) in parsed.marks" :key="i">
        <g v-if="m.kind === 'value'">
          <circle :cx="m.x" :cy="m.cy" :r="R" class="m-value" />
          <text :x="m.x" :y="m.cy + 4" class="m-text">{{ m.text }}</text>
        </g>
        <line v-else-if="m.kind === 'complete'" :x1="m.x" :y1="m.cy - 14" :x2="m.x" :y2="m.cy + 14" class="m-complete" />
        <g v-else>
          <line :x1="m.x - 8" :y1="m.cy - 8" :x2="m.x + 8" :y2="m.cy + 8" class="m-error" />
          <line :x1="m.x + 8" :y1="m.cy - 8" :x2="m.x - 8" :y2="m.cy + 8" class="m-error" />
        </g>
      </template>
    </svg>
  </figure>
</template>

<style scoped>
.marble { margin: 1rem 0; overflow-x: auto; }
.marble figcaption { font-size: 13px; color: var(--vp-c-text-2); margin-bottom: 4px; }
.m-axis { stroke: var(--vp-c-text-3); stroke-width: 1.5; }
.m-axis-head { fill: var(--vp-c-text-3); }
.m-link { stroke: var(--vp-c-text-3); stroke-width: 1.5; stroke-dasharray: 3 3; }
.m-value { fill: var(--vp-c-brand-soft); stroke: var(--vp-c-brand-1); stroke-width: 1.5; }
.m-text { text-anchor: middle; font-size: 12px; font-weight: 600; fill: var(--vp-c-text-1); font-family: var(--vp-font-family-mono); }
.m-complete { stroke: var(--vp-c-text-1); stroke-width: 2.5; }
.m-error { stroke: var(--vp-c-red-1); stroke-width: 2.5; }
</style>
