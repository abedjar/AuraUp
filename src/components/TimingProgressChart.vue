<script setup>
import { computed } from 'vue'

const props = defineProps({ sessions: { type: Array, default: () => [] } })
const width = 760
const height = 300
const margins = { top: 20, right: 24, bottom: 48, left: 58 }
const plotWidth = width - margins.left - margins.right
const plotHeight = height - margins.top - margins.bottom
const series = computed(() => props.sessions.slice().reverse().map((session, index) => {
  const times = (session.answers || []).map((answer) => answer.timeSeconds).filter(Number.isFinite)
  return {
    number: index + 1,
    date: session.date,
    min: times.length ? Math.min(...times) : null,
    max: times.length ? Math.max(...times) : null,
    avg: times.length ? times.reduce((sum, time) => sum + time, 0) / times.length : null,
  }
}))
const hasData = computed(() => series.value.some((item) => item.avg !== null))
const yMax = computed(() => {
  const maximum = Math.max(0, ...series.value.map((item) => item.max || 0))
  return Math.max(1, Math.ceil(maximum * 1.15 * 2) / 2)
})
const yTicks = computed(() => Array.from({ length: 5 }, (_, index) => yMax.value * index / 4))
const x = (index) => margins.left + (series.value.length <= 1 ? plotWidth / 2 : index / (series.value.length - 1) * plotWidth)
const y = (value) => margins.top + plotHeight - (value / yMax.value) * plotHeight
function pathFor(key) {
  return series.value.map((item, index) => item[key] === null ? null : `${x(index)},${y(item[key])}`).filter(Boolean).reduce((path, point) => `${path}${path ? ' ' : 'M '}${point}`, '')
}
const xLabels = computed(() => {
  const count = series.value.length
  if (!count) return []
  const step = Math.max(1, Math.ceil(count / 8))
  const indices = new Set(Array.from({ length: count }, (_, index) => index).filter((index) => index % step === 0))
  indices.add(count - 1)
  return [...indices].map((index) => ({ number: index + 1, x: x(index) }))
})
const lines = [
  { key: 'max', label: 'Max time', color: '#df8d74' },
  { key: 'avg', label: 'Average time', color: '#7f8ec2' },
  { key: 'min', label: 'Min time', color: '#68a27b' },
]
</script>

<template>
  <div v-if="hasData" class="timing-chart-wrap">
    <div class="chart-legend"><span v-for="line in lines" :key="line.key"><i :style="{ background: line.color }"></i>{{ line.label }}</span><small>seconds</small></div>
    <div class="timing-chart-scroll">
      <svg class="timing-chart" :viewBox="`0 0 ${width} ${height}`" role="img" aria-label="Question solving time by practice session">
        <title>Maximum, minimum, and average solve time by session</title>
        <g v-for="tick in yTicks" :key="tick">
          <line :x1="margins.left" :x2="width - margins.right" :y1="y(tick)" :y2="y(tick)" class="chart-grid-line" />
          <text :x="margins.left - 10" :y="y(tick) + 3" class="chart-axis-label" text-anchor="end">{{ tick.toFixed(1) }}s</text>
        </g>
        <line :x1="margins.left" :x2="width - margins.right" :y1="height - margins.bottom" :y2="height - margins.bottom" class="chart-axis-line" />
        <g v-for="line in lines" :key="line.key">
          <path :d="pathFor(line.key)" fill="none" :stroke="line.color" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
          <circle v-for="item in series.filter((entry) => entry[line.key] !== null)" :key="`${line.key}-${item.number}`" :cx="x(item.number - 1)" :cy="y(item[line.key])" r="3.5" :fill="line.color">
            <title>Session {{ item.number }} · {{ line.label }} {{ item[line.key].toFixed(2) }} seconds</title>
          </circle>
        </g>
        <g v-for="label in xLabels" :key="label.number">
          <text :x="label.x" :y="height - margins.bottom + 19" class="chart-axis-label" text-anchor="middle">{{ label.number }}</text>
        </g>
        <text :x="width / 2" :y="height - 7" class="chart-axis-title" text-anchor="middle">Practice # (oldest to newest)</text>
      </svg>
    </div>
  </div>
  <div v-else class="chart-empty">Timed sessions will appear here as she practices.</div>
</template>
