<script setup>
import { computed, onMounted, ref } from 'vue'
import { cellKey } from '../domain/questions'
import { getOperation, isValidOperationCell } from '../domain/operations'

const props = defineProps({
  minA: { type: Number, required: true }, maxA: { type: Number, required: true },
  minB: { type: Number, required: true }, maxB: { type: Number, required: true },
  priorities: { type: Array, default: () => [] },
  activePriorityId: { type: String, default: '' },
  stats: { type: Object, default: () => ({}) },
  metric: { type: String, default: 'correct' },
  mode: { type: String, default: 'edit' },
  operation: { type: String, default: 'addition' },
})
const emit = defineEmits(['toggle', 'paint', 'select-cells'])
const rows = computed(() => Array.from({ length: Math.max(0, props.maxA - props.minA + 1) }, (_, i) => props.minA + i))
const scrollElement = ref(null)
const scrollTop = ref(0)
const viewportHeight = ref(480)
const rowHeight = computed(() => props.mode === 'stats' ? 35 : 27)
const visibleStart = computed(() => Math.max(0, Math.floor(Math.max(0, scrollTop.value - 26) / rowHeight.value) - 3))
const visibleEnd = computed(() => Math.min(rows.value.length, Math.ceil((scrollTop.value + viewportHeight.value - 26) / rowHeight.value) + 3))
const visibleRows = computed(() => rows.value.slice(visibleStart.value, visibleEnd.value))
const topSpace = computed(() => visibleStart.value * rowHeight.value)
const bottomSpace = computed(() => Math.max(0, (rows.value.length - visibleEnd.value) * rowHeight.value))
function onMatrixScroll(event) { scrollTop.value = event.currentTarget.scrollTop }
onMounted(() => { viewportHeight.value = scrollElement.value?.clientHeight || 480 })
const columns = computed(() => Array.from({ length: Math.max(0, props.maxB - props.minB + 1) }, (_, i) => props.minB + i))
const priorityColors = ['#79a987', '#9889c4', '#e39a77', '#6b9fc0', '#d47f9b', '#b5a34e']
function isValidCell(a, b) { return isValidOperationCell(props.operation, a, b) }
function operationCellLabel(a, b) {
  const verb = { addition: 'plus', subtraction: 'minus', multiplication: 'times', division: 'divided by' }[props.operation] || getOperation(props.operation).label.toLowerCase()
  return `${a} ${verb} ${b}`
}
function priorityIndices(a, b) {
  if (!isValidCell(a, b)) return []
  const key = cellKey(a, b)
  return props.priorities.map((priority, index) => priority.cells.includes(key) ? index : -1).filter((index) => index >= 0)
}
function priorityStyle(index) { return { '--priority-color': priorityColors[index % priorityColors.length] } }
function cellStyle(a, b) {
  if (props.mode === 'stats' && strength(a, b)) return { '--error-strength': strength(a, b) }
  const firstPriority = priorityIndices(a, b)[0]
  return firstPriority === undefined ? {} : priorityStyle(firstPriority)
}
const dragging = ref(false)
const painted = new Set()

function selectAll() {
  const keys = rows.value.flatMap((a) => columns.value.filter((b) => isValidCell(a, b)).map((b) => cellKey(a, b)))
  emit('select-cells', keys)
}
function selectRow(a) {
  emit('select-cells', columns.value.filter((b) => isValidCell(a, b)).map((b) => cellKey(a, b)))
}
function selectColumn(b) {
  emit('select-cells', rows.value.filter((a) => isValidCell(a, b)).map((a) => cellKey(a, b)))
}
function activate(a, b) {
  const key = cellKey(a, b)
  if (props.mode === 'stats' || !isValidCell(a, b)) return
  if (dragging.value) {
    if (!painted.has(key)) {
      painted.add(key)
      emit('paint', key)
    }
  } else emit('toggle', key)
}
function start(a, b) {
  if (props.mode === 'stats' || !isValidCell(a, b)) return
  dragging.value = true
  painted.clear()
  activate(a, b)
}
function enter(a, b) { if (dragging.value) activate(a, b) }
function finish() { dragging.value = false }
function statFor(a, b) { return props.stats[cellKey(a, b)] || { correct: 0, wrong: 0, timeTotal: 0, timeCount: 0 } }
function metricValue(a, b) {
  const stat = statFor(a, b)
  return stat.timeCount ? `${(stat.timeTotal / stat.timeCount).toFixed(2)}s` : '·'
}
function strength(a, b) {
  const { correct, wrong } = statFor(a, b)
  const total = correct + wrong
  return total ? wrong / total : 0
}
</script>

<template>
  <div ref="scrollElement" class="matrix-scroll" @scroll="onMatrixScroll" @pointerup="finish" @pointerleave="finish">
    <div class="number-matrix" :style="{ '--cols': columns.length }">
      <button v-if="mode === 'edit'" type="button" class="matrix-corner matrix-axis-button" aria-label="Select all available cells" title="Select all available cells" @click="selectAll">{{ getOperation(operation).matrixLabel }}</button>
      <div v-else class="matrix-corner">{{ getOperation(operation).matrixLabel }}</div>
      <template v-for="b in columns" :key="`head-${b}`">
        <button v-if="mode === 'edit'" type="button" class="matrix-head matrix-axis-button" :aria-label="`Select entire column ${b}`" @click="selectColumn(b)">{{ b }}</button>
        <div v-else class="matrix-head">{{ b }}</div>
      </template>
      <div v-if="topSpace" class="matrix-spacer" :style="{ height: `${topSpace}px` }"></div>
      <template v-for="a in visibleRows" :key="`row-${a}`">
        <button v-if="mode === 'edit'" type="button" class="matrix-side matrix-axis-button" :aria-label="`Select entire row ${a}`" @click="selectRow(a)">{{ a }}</button>
        <div v-else class="matrix-side">{{ a }}</div>
        <button
          v-for="b in columns" :key="`${a}-${b}`" type="button"
          class="matrix-cell"
          :class="{
            'has-priority': mode === 'edit' && priorityIndices(a,b).length > 0,
            'not-applicable': mode === 'edit' && !isValidCell(a,b),
            'is-stats': mode === 'stats',
            'has-results': mode === 'stats' && (statFor(a,b).correct + statFor(a,b).wrong > 0),
            'more-correct': mode === 'stats' && statFor(a,b).correct > statFor(a,b).wrong,
            'more-wrong': mode === 'stats' && statFor(a,b).correct <= statFor(a,b).wrong && (statFor(a,b).correct + statFor(a,b).wrong > 0),
          }"
          :style="cellStyle(a,b)"
          :disabled="mode === 'edit' && !isValidCell(a,b)"
          :aria-label="mode === 'stats' ? `${operationCellLabel(a,b)}: ${statFor(a,b).correct} correct, ${statFor(a,b).wrong} wrong` : `${operationCellLabel(a,b)}`"
          @pointerdown.prevent="start(a,b)"
          @pointerenter="enter(a,b)"
        >
          <template v-if="mode === 'stats'">
            <span v-if="metric === 'counts' && statFor(a,b).correct + statFor(a,b).wrong > 0" class="stat-pair"><small class="stat-good">{{ statFor(a,b).correct }}</small><b>/</b><small class="stat-bad">{{ statFor(a,b).wrong }}</small></span>
            <span v-else-if="metric === 'time' && metricValue(a,b) !== '·'" class="stat-numbers">{{ metricValue(a,b) }}</span>
            <span v-else class="empty-mark">·</span>
          </template>
          <span v-else class="priority-marks"><i v-for="index in priorityIndices(a,b)" :key="index" :class="{ active: priorities[index]?.id === activePriorityId }" :style="priorityStyle(index)"></i></span>
        </button>
      </template>
      <div v-if="bottomSpace" class="matrix-spacer" :style="{ height: `${bottomSpace}px` }"></div>
    </div>
  </div>
</template>
