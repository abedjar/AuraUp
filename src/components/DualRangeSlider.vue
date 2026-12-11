<script setup>
import { computed } from 'vue'

const props = defineProps({
  label: { type: String, required: true },
  min: { type: Number, required: true },
  max: { type: Number, required: true },
  ceiling: { type: Number, default: 1000 },
})
const emit = defineEmits(['update:min', 'update:max'])
const sliderMax = 1000
function valueToPosition(value) {
  return Math.round(Math.log(Math.max(1, value)) / Math.log(props.ceiling) * sliderMax)
}
function positionToValue(position) {
  return Math.max(1, Math.min(props.ceiling, Math.round(Math.exp(position / sliderMax * Math.log(props.ceiling)))) )
}
const minPosition = computed(() => valueToPosition(props.min))
const maxPosition = computed(() => valueToPosition(props.max))
const trackStyle = computed(() => ({ '--range-from': `${minPosition.value / sliderMax * 100}%`, '--range-to': `${maxPosition.value / sliderMax * 100}%` }))
function changeMin(event) {
  const value = positionToValue(Number(event.target.value))
  if (value <= props.max) emit('update:min', value)
}
function changeMax(event) {
  const value = positionToValue(Number(event.target.value))
  if (value >= props.min) emit('update:max', value)
}
</script>

<template>
  <label class="dual-range-field">
    <span class="dual-range-heading"><b>{{ label }}</b><span><strong>{{ min }}</strong><i>to</i><strong>{{ max }}</strong></span></span>
    <span class="dual-range-control" :style="trackStyle">
      <span class="dual-range-track"></span>
      <input type="range" min="0" :max="sliderMax" :value="minPosition" :aria-label="`${label} minimum`" @input="changeMin">
      <input type="range" min="0" :max="sliderMax" :value="maxPosition" :min="minPosition" :aria-label="`${label} maximum`" @input="changeMax">
    </span>
    <span class="range-scale"><span>1</span><span>1,000</span></span>
  </label>
</template>
