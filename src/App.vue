<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import NumberMatrix from './components/NumberMatrix.vue'
import DualRangeSlider from './components/DualRangeSlider.vue'
import TimingProgressChart from './components/TimingProgressChart.vue'
import { defaultSettings, loadKids, loadResults, loadSettings, saveKids, saveSettings } from './domain/storage'
import { nextQuestion } from './domain/questions'
import { getOperation, isValidOperationCell, OPERATIONS } from './domain/operations'

const settings = ref(loadSettings())
const kids = ref(loadKids())
const selectedKidId = ref(kids.value[0]?.id || 'kid-1')
const results = ref([...(kids.value.find((kid) => kid.id === selectedKidId.value)?.results || loadResults())])
const query = new URLSearchParams(window.location.search)
const challengeRoute = query.get('view') === 'challenge'
const challengeKidId = query.get('kidId')
const page = ref(challengeRoute ? 'practice' : 'setup')
const activePriorityId = ref(settings.value.priorities[0]?.id || 'priority-1')
const renamingPriorityId = ref(null)
const session = ref(null)
const lastCompleted = ref(null)
const statsMetric = ref('counts')
const selectedHistoryId = ref(null)
const importInput = ref(null)
const now = ref(Date.now())
const lanOrigins = ref([])
const copiedLink = ref(false)
const operationInfo = computed(() => getOperation(settings.value.operation))
const selectedKid = computed(() => kids.value.find((kid) => kid.id === selectedKidId.value) || kids.value[0])
let ticker
let syncTimer
let poller
let serverReady = false

const activePriority = computed(() => settings.value.priorities.find((item) => item.id === activePriorityId.value) || settings.value.priorities[0])
function eligibleSelectionCount(priority) {
  return priority.cells.filter((key) => {
    const [a, b] = key.split(',').map(Number)
    return isValidOperationCell(settings.value.operation, a, b)
  }).length
}
const totalSelected = computed(() => settings.value.priorities.reduce((sum, priority) => sum + eligibleSelectionCount(priority), 0))
const remainingSeconds = computed(() => session.value ? Math.max(0, Math.ceil((session.value.endsAt - now.value) / 1000)) : 0)
const timeLabel = computed(() => `${String(Math.floor(remainingSeconds.value / 60)).padStart(2, '0')}:${String(remainingSeconds.value % 60).padStart(2, '0')}`)
const operationResults = computed(() => results.value.filter((run) => (run.operation || 'addition') === settings.value.operation && (settings.value.operation !== 'division' || run.divisionModel === 'dividend-divisor-v1')))
const selectedHistory = computed(() => operationResults.value.find((run) => run.id === selectedHistoryId.value) || null)
const statsMatrixBounds = computed(() => {
  const answers = selectedHistory.value?.answers || []
  if (!answers.length) return { minA: settings.value.minA, maxA: settings.value.maxA, minB: settings.value.minB, maxB: settings.value.maxB }
  const valuesA = answers.map((answer) => answer.a)
  const valuesB = answers.map((answer) => answer.b)
  return { minA: Math.min(...valuesA), maxA: Math.max(...valuesA), minB: Math.min(...valuesB), maxB: Math.max(...valuesB) }
})
const statsRuns = computed(() => selectedHistory.value ? [selectedHistory.value] : operationResults.value)
const stats = computed(() => {
  const map = {}
  statsRuns.value.forEach((run) => run.answers.forEach((item) => {
    const key = `${item.a},${item.b}`
    map[key] ||= { correct: 0, wrong: 0, timeTotal: 0, timeCount: 0 }
    map[key][item.correct ? 'correct' : 'wrong'] += 1
    if (Number.isFinite(item.timeSeconds)) {
      map[key].timeTotal += item.timeSeconds
      map[key].timeCount += 1
    }
  }))
  return map
})
const runCount = computed(() => operationResults.value.length)
const answerCount = computed(() => operationResults.value.reduce((n, run) => n + run.answers.length, 0))
const wrongCount = computed(() => operationResults.value.reduce((n, run) => n + run.answers.filter((answer) => !answer.correct).length, 0))
const challengeUrl = computed(() => {
  const origin = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? (lanOrigins.value[0] || window.location.origin)
    : window.location.origin
  const url = new URL('/', origin)
  url.searchParams.set('view', 'challenge')
  url.searchParams.set('kidId', selectedKidId.value)
  return url.toString()
})

async function syncSharedState() {
  try {
    await fetch('/api/state', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: settings.value, kids: kids.value }),
    })
  } catch { /* local storage remains the fallback when the app is not served by the shared dev server */ }
}
function scheduleSave() {
  saveSettings(settings.value)
  saveKids(kids.value)
  if (!serverReady) return
  clearTimeout(syncTimer)
  syncTimer = setTimeout(syncSharedState, 180)
}
async function refreshSharedState(initial = false) {
  try {
    const response = await fetch('/api/state')
    if (!response.ok) return
    const payload = await response.json()
    lanOrigins.value = payload.lanOrigins || []
    if (payload.state) {
      settings.value = { ...defaultSettings(), ...payload.state.settings }
      kids.value = payload.state.kids?.length ? payload.state.kids : kids.value
      if (!kids.value.some((kid) => kid.id === selectedKidId.value)) selectedKidId.value = kids.value[0].id
      if (challengeKidId && kids.value.some((kid) => kid.id === challengeKidId)) selectedKidId.value = challengeKidId
      const remoteKid = kids.value.find((kid) => kid.id === selectedKidId.value)
      results.value = [...(remoteKid?.results || [])]
      saveSettings(settings.value)
      saveKids(kids.value)
    } else if (initial) {
      await syncSharedState()
    }
    serverReady = true
  } catch {
    if (initial) serverReady = false
  }
}

watch(settings, scheduleSave, { deep: true })
watch(() => settings.value.operation, () => { selectedHistoryId.value = null })
watch(kids, scheduleSave, { deep: true })
onMounted(async () => {
  await refreshSharedState(true)
  if (challengeRoute) beginSession()
  poller = setInterval(async () => {
    if (!serverReady) return
    try {
      const response = await fetch('/api/state')
      const payload = await response.json()
      const remoteKids = payload.state?.kids || []
      kids.value = kids.value.map((kid) => {
        const remote = remoteKids.find((entry) => entry.id === kid.id)
        return remote ? { ...kid, results: remote.results || [] } : kid
      }).filter((kid) => remoteKids.some((remote) => remote.id === kid.id))
      if (!kids.value.some((kid) => kid.id === selectedKidId.value)) selectedKidId.value = kids.value[0]?.id || ''
      results.value = [...(kids.value.find((kid) => kid.id === selectedKidId.value)?.results || [])]
    } catch { /* keep the most recent local results */ }
  }, 5000)
})

function formatSessionDate(value) { return new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) }
function updateRange(field, value) { settings.value[field] = Math.max(1, Math.min(1000, Number(value) || 1)) }
function toggleCell(key) {
  if (!activePriority.value) return
  const set = new Set(activePriority.value.cells)
  set.has(key) ? set.delete(key) : set.add(key)
  activePriority.value.cells = [...set]
}
function selectCells(keys) {
  if (!activePriority.value || !keys.length) return
  const selected = new Set(activePriority.value.cells)
  const allSelected = keys.every((key) => selected.has(key))
  keys.forEach((key) => allSelected ? selected.delete(key) : selected.add(key))
  activePriority.value.cells = [...selected]
}
function startPriorityRename(priority) {
  activePriorityId.value = priority.id
  renamingPriorityId.value = priority.id
  nextTick(() => {
    const input = document.getElementById(`priority-name-${priority.id}`)
    input?.focus()
    input?.select()
  })
}
function finishPriorityRename() { renamingPriorityId.value = null }
function addPriority() {
  const id = `priority-${Date.now()}`
  settings.value.priorities.push({ id, name: `Priority ${settings.value.priorities.length + 1}`, weight: 1, cells: [] })
  activePriorityId.value = id
}
function removePriority(id) {
  if (settings.value.priorities.length === 1) return
  settings.value.priorities = settings.value.priorities.filter((priority) => priority.id !== id)
  activePriorityId.value = settings.value.priorities[0].id
}
function clearCurrent() { if (activePriority.value) activePriority.value.cells = [] }
function changeKid() { results.value = [...(selectedKid.value?.results || [])]; selectedHistoryId.value = null }
function closeChallenge() { window.close() }
function addKid() {
  const name = window.prompt('What is your child’s name?')?.trim()
  if (!name) return
  const kid = { id: crypto.randomUUID?.() || `kid-${Date.now()}`, name, results: [] }
  kids.value.push(kid)
  selectedKidId.value = kid.id
  results.value = []
}
function removeKid() {
  if (kids.value.length <= 1 || !selectedKid.value) return
  if (!window.confirm(`Remove ${selectedKid.value.name} and their progress?`)) return
  kids.value = kids.value.filter((kid) => kid.id !== selectedKidId.value)
  selectedKidId.value = kids.value[0].id
  results.value = [...(kids.value[0].results || [])]
}
function beginSession() {
  const question = nextQuestion(settings.value)
  if (!question) return
  session.value = { operation: settings.value.operation, kidId: selectedKidId.value, startedAt: Date.now(), questionStartedAt: Date.now(), questionTimeSeconds: null, endsAt: Date.now() + settings.value.maxMinutes * 60_000, question, answers: [], revealed: false, correct: 0 }
  page.value = 'practice'
  clearInterval(ticker)
  ticker = setInterval(() => {
    now.value = Date.now()
    if (remainingSeconds.value <= 0 || session.value?.answers.length >= settings.value.maxQuestions) finishSession()
  }, 250)
}
async function openChallenge() {
  const tab = window.open('about:blank', '_blank')
  await syncSharedState()
  if (tab) tab.location.href = challengeUrl.value
}
async function copyChallengeLink() {
  await syncSharedState()
  try {
    await navigator.clipboard.writeText(challengeUrl.value)
    copiedLink.value = true
    setTimeout(() => { copiedLink.value = false }, 1800)
  } catch { window.prompt('Copy this iPad link:', challengeUrl.value) }
}
function revealAnswer() {
  if (!session.value || session.value.revealed) return
  session.value.questionTimeSeconds = (Date.now() - session.value.questionStartedAt) / 1000
  session.value.revealed = true
}
async function grade(correct) {
  if (!session.value || !session.value.revealed) return
  session.value.answers.push({ a: session.value.question.a, b: session.value.question.b, correct, timeSeconds: session.value.questionTimeSeconds })
  if (correct) session.value.correct += 1
  if (session.value.answers.length >= settings.value.maxQuestions) finishSession()
  else {
    session.value.question = nextQuestion(settings.value)
    session.value.questionStartedAt = Date.now()
    session.value.questionTimeSeconds = null
    session.value.revealed = false
  }
}
async function finishSession() {
  if (!session.value) return
  clearInterval(ticker)
  const completed = session.value
  lastCompleted.value = completed
  if (completed.answers.length) {
    const result = {
      id: `${completed.startedAt}`,
      date: new Date(completed.startedAt).toISOString(),
      operation: completed.operation,
      ...(completed.operation === 'division' ? { divisionModel: 'dividend-divisor-v1' } : {}),
      durationSeconds: Math.round((Date.now() - completed.startedAt) / 1000),
      answers: completed.answers,
      correct: completed.correct,
      total: completed.answers.length,
    }
    const kid = kids.value.find((entry) => entry.id === completed.kidId)
    if (kid) {
      kid.results ||= []
      kid.results.unshift(result)
      kid.results = kid.results.slice(0, 100)
      saveKids(kids.value)
      if (completed.kidId === selectedKidId.value) results.value = [...kid.results]
    }
    try { await fetch('/api/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kidId: completed.kidId, result }) }) } catch { /* saved locally above */ }
  }
  session.value = null
  if (challengeRoute) {
    page.value = 'complete'
  } else page.value = 'setup'
}
async function exportData() {
  let backupState = { settings: settings.value, kids: kids.value }
  try {
    const response = await fetch('/api/state')
    const payload = await response.json()
    if (payload.state) backupState = payload.state
  } catch { /* export the current browser copy */ }
  const backup = { format: 'little-sums-backup', version: 1, exportedAt: new Date().toISOString(), selectedKidId: selectedKidId.value, ...backupState }
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `little-sums-backup-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}
function pickImportFile() { importInput.value?.click() }
async function importData(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    const backup = JSON.parse(await file.text())
    if (backup.format !== 'little-sums-backup' || backup.version !== 1 || !backup.settings || !Array.isArray(backup.kids) || !backup.kids.length) {
      throw new Error('This file is not a valid Little Sums backup.')
    }
    if (!window.confirm('Import this backup and replace the current settings, children, and progress?')) return
    settings.value = { ...defaultSettings(), ...backup.settings }
    kids.value = backup.kids.map((kid, index) => ({
      id: String(kid.id || `kid-${Date.now()}-${index}`),
      name: String(kid.name || `Kid ${index + 1}`),
      results: Array.isArray(kid.results) ? kid.results.slice(0, 100) : [],
    }))
    selectedKidId.value = kids.value.some((kid) => kid.id === backup.selectedKidId) ? backup.selectedKidId : kids.value[0].id
    results.value = [...(kids.value.find((kid) => kid.id === selectedKidId.value)?.results || [])]
    selectedHistoryId.value = null
    saveSettings(settings.value)
    saveKids(kids.value)
    clearTimeout(syncTimer)
    try {
      const response = await fetch('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: settings.value, kids: kids.value }) })
      if (response.ok) serverReady = true
    } catch { /* browser copy has already been restored */ }
  } catch (error) {
    window.alert(error.message || 'Could not read that backup file.')
  }
}
async function deleteRecord(run) {
  if (!window.confirm(`Delete the practice record from ${formatSessionDate(run.date)}?`)) return
  const kid = kids.value.find((entry) => entry.id === selectedKidId.value)
  if (kid) {
    kid.results = (kid.results || []).filter((item) => String(item.id) !== String(run.id))
    saveKids(kids.value)
  }
  results.value = results.value.filter((item) => String(item.id) !== String(run.id))
  if (String(selectedHistoryId.value) === String(run.id)) selectedHistoryId.value = null
  try {
    await fetch('/api/results', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kidId: selectedKidId.value, recordId: run.id }) })
  } catch { /* local progress has already been updated */ }
}
async function resetStats() {
  results.value = []
  const kid = kids.value.find((entry) => entry.id === selectedKidId.value)
  if (kid) kid.results = []
  saveKids(kids.value)
  try { await fetch('/api/results', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kidId: selectedKidId.value }) }) } catch { /* local progress has already been cleared */ }
}
onBeforeUnmount(() => { clearInterval(ticker); clearInterval(poller); clearTimeout(syncTimer) })
</script>

<template>
  <main class="app-shell">
    <header class="topbar">
      <a class="brand" href="#" @click.prevent="!challengeRoute && (page = 'setup')">
        <span class="brand-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M4.5 17.5 9.2 12.8l3.2 3.2 7.1-8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.8 8h4.7v4.7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="brand-word">Aura<span>Up</span></span>
      </a>
      <nav v-if="!challengeRoute && page !== 'practice'" class="main-nav" aria-label="Main navigation">
        <button :class="{ active: page === 'setup' }" @click="page = 'setup'">Setup</button>
        <button :class="{ active: page === 'stats' }" @click="page = 'stats'">Progress</button>
      </nav>
      <div v-if="!challengeRoute" class="kid-switcher">
        <span class="kid-label">Practicing</span>
        <select v-model="selectedKidId" aria-label="Select child" @change="changeKid"><option v-for="kid in kids" :key="kid.id" :value="kid.id">{{ kid.name }}</option></select>
        <button type="button" aria-label="Add child" title="Add child" @click="addKid">＋</button>
        <button type="button" aria-label="Remove selected child" title="Remove selected child" :disabled="kids.length < 2" @click="removeKid">−</button>
      </div>
      <button v-if="challengeRoute" class="exit-session" :aria-label="page === 'practice' ? 'End challenge' : 'Close challenge'" @click="page === 'practice' ? finishSession() : closeChallenge()">×</button>
    </header>
    <nav v-if="!challengeRoute && page !== 'practice'" class="operation-nav" aria-label="Choose practice type">
      <span class="operation-nav-label">PRACTICE TYPE</span>
      <button v-for="operation in OPERATIONS" :key="operation.id" :class="{ active: settings.operation === operation.id }" @click="settings.operation = operation.id"><span>{{ operation.symbol }}</span>{{ operation.label }}</button>
    </nav>

    <section v-if="page === 'setup'" class="page-content setup-page">
      <div class="page-heading">
        <div><p class="eyebrow">QUICK MENTAL {{ operationInfo.label.toUpperCase() }}</p><h1>{{ operationInfo.headline }}</h1><p class="subheading">Choose the {{ operationInfo.noun }} to practice. You can adjust this any time.</p></div>
        <div class="lesson-banner"><div class="lesson-badge"><span>✳</span> {{ selectedKid?.name }}’s challenge</div></div>
      </div>
      <div class="setup-grid">
        <div class="panel range-panel">
          <div class="panel-title-row"><div><p class="eyebrow">01 / NUMBER RANGE</p><h2>Build your practice board</h2></div><span class="mini-tag">{{ totalSelected }} selected</span></div>
          <p class="panel-copy">{{ operationInfo.matrixHelp }} Click squares or drag to paint a group. Click a row or column number to select the whole line.</p>
          <div class="range-sliders">
            <DualRangeSlider label="First number" :min="settings.minA" :max="settings.maxA" @update:min="updateRange('minA', $event)" @update:max="updateRange('maxA', $event)" />
            <DualRangeSlider label="Second number" :min="settings.minB" :max="settings.maxB" @update:min="updateRange('minB', $event)" @update:max="updateRange('maxB', $event)" />
          </div>
          <div class="priority-toolbar">
            <div class="priority-card-list">
              <div v-for="(priority, index) in settings.priorities" :key="priority.id" class="priority-card" :class="{ chosen: priority.id === activePriorityId }" role="button" tabindex="0" :aria-pressed="priority.id === activePriorityId" @click="activePriorityId = priority.id" @keydown.enter="activePriorityId = priority.id">
                <div class="priority-card-heading">
                  <i class="priority-dot" :style="{ '--priority-color': ['#79a987', '#9889c4', '#e39a77', '#6b9fc0', '#d47f9b', '#b5a34e'][index % 6] }"></i>
                  <button v-if="renamingPriorityId !== priority.id" class="priority-card-name" @click.stop="activePriorityId = priority.id" @dblclick.stop.prevent="startPriorityRename(priority)">{{ priority.name }}</button>
                  <input v-else :id="`priority-name-${priority.id}`" v-model="priority.name" class="priority-card-name-input" maxlength="24" aria-label="Edit priority name" @click.stop @keydown.enter.prevent="finishPriorityRename" @keydown.esc="finishPriorityRename" @blur="finishPriorityRename">
                  <button class="priority-card-remove" :disabled="settings.priorities.length === 1" :aria-label="`Remove ${priority.name}`" :title="`Remove ${priority.name}`" @click.stop="removePriority(priority.id)">×</button>
                </div>
                <label class="priority-card-frequency" @click.stop>
                  <span>1</span><input v-model.number="priority.weight" type="range" min="1" max="5" step="1" :aria-label="`${priority.name} frequency from 1 to 5`"><span>5</span>
                </label>
              </div>
              <button class="add-priority" aria-label="Add priority" title="Add priority" @click="addPriority">＋</button>
            </div>
            <button class="text-button" @click="clearCurrent">Clear selection</button>
          </div>
          <NumberMatrix :min-a="settings.minA" :max-a="settings.maxA" :min-b="settings.minB" :max-b="settings.maxB" :priorities="settings.priorities" :active-priority-id="activePriorityId" :operation="settings.operation" @toggle="toggleCell" @paint="toggleCell" @select-cells="selectCells" />
          <div class="matrix-legend"><span v-for="(priority, index) in settings.priorities" :key="priority.id"><i class="legend-selected" :style="{ background: ['#79a987', '#9889c4', '#e39a77', '#6b9fc0', '#d47f9b', '#b5a34e'][index % 6] }"></i>{{ priority.name }} · {{ eligibleSelectionCount(priority) }}</span><span>{{ operationInfo.matrixHelpShort }}</span></div>
        </div>
        <aside class="side-column">
          <section class="panel session-panel"><p class="eyebrow">02 / SESSION</p><h2>Set a gentle limit</h2><p class="panel-copy">A small goal makes it easy to get started.</p>
            <label class="setting-row"><span><b>Time limit</b><small>End the round after</small></span><span class="input-suffix"><input v-model.number="settings.maxMinutes" type="number" min="1" max="60"><em>min</em></span></label>
            <label class="setting-row"><span><b>Question limit</b><small>Stop after this many</small></span><span class="input-suffix"><input v-model.number="settings.maxQuestions" type="number" min="1" max="1000"><em>questions</em></span></label>
            <div class="session-note"><span>✦</span><p>More weight means those sums appear more often during a round.</p></div>
            <button class="start-button challenge-launch" :disabled="!totalSelected" @click="openChallenge"><span>Start the challenge</span><i>⚡</i></button>
            <button class="copy-link-button" @click="copyChallengeLink">{{ copiedLink ? 'iPad link copied ✓' : 'Copy iPad challenge link' }}</button>
            <p v-if="!totalSelected" class="validation-note">Select at least one eligible square to begin.</p>
          </section>
          <section class="tip-card"><span class="tip-sparkle">✳</span><div><b>Little steps add up.</b><p>Short, regular practice builds confidence over time.</p></div></section>
        </aside>
      </div>
      <footer class="page-footer">Made for curious minds <span>♥</span></footer>
    </section>

    <section v-else-if="page === 'practice' && session" class="practice-page">
      <div class="practice-meta"><div><span class="live-dot"></span> YOUR PRACTICE</div><div class="timer-pill" :class="{ urgent: remainingSeconds < 30 }"><span>◷</span> {{ timeLabel }}</div></div>
      <div class="practice-progress"><span :style="{ width: `${Math.min(100, (session.answers.length / settings.maxQuestions) * 100)}%` }"></span></div>
      <div class="question-area">
        <div class="question-card">
          <span class="question-label">WHAT IS…</span>
          <div class="equation"><span>{{ session.question.displayA }}</span><i>{{ session.question.symbol }}</i><span>{{ session.question.displayB }}</span><b>=</b><span v-if="session.revealed" class="answer-number">{{ session.question.answer }}</span><span v-else class="answer-blank">?</span></div>
          <p class="encouragement">{{ session.revealed ? 'How did that one feel?' : 'Take a breath and think it through.' }}</p>
          <div v-if="!session.revealed" class="answer-actions"><button class="show-answer-button" @click="revealAnswer">Show answer <span>↗</span></button></div>
          <div v-else class="grade-actions"><button class="grade-button correct-button" @click="grade(true)"><span>✓</span> I got it</button><button class="grade-button retry-button" @click="grade(false)"><span>↻</span> Not yet</button></div>
        </div>
        <div class="practice-counts"><span><i class="count-correct">✓</i> {{ session.correct }} correct</span><span class="count-divider"></span><span>{{ session.answers.length }} / {{ settings.maxQuestions }} answered</span></div>
      </div>
      <div class="practice-footer"><span>One question at a time.</span><button @click="finishSession">Finish early <span>×</span></button></div>
    </section>

    <section v-else-if="page === 'complete'" class="practice-page completion-page"><div class="completion-card"><span class="completion-burst">✦</span><p class="eyebrow">CHALLENGE COMPLETE</p><h1>Look at you go!</h1><p>{{ lastCompleted?.correct || 0 }} correct out of {{ lastCompleted?.answers.length || 0 }} questions. Every try makes you stronger.</p><button class="start-button challenge-launch" @click="beginSession"><span>Go again</span><i>↻</i></button></div></section>

    <section v-else-if="page === 'stats'" class="page-content stats-page">
      <div class="page-heading"><div><p class="eyebrow">YOUR LEARNING JOURNEY</p><h1>Progress, one fact at a time.</h1><p class="subheading">See what feels easy and where a little more practice could help.</p></div><div class="stats-actions"><button class="backup-button" @click="exportData">Export all data</button><button class="backup-button" @click="pickImportFile">Import data</button><input ref="importInput" class="visually-hidden" type="file" accept="application/json,.json" @change="importData"><button v-if="operationResults.length" class="reset-button" @click="resetStats">Reset all progress</button></div></div>
      <div class="stats-overview"><article class="stat-card"><span class="stat-icon lilac">✳</span><div><small>PRACTICE ROUNDS</small><strong>{{ runCount }}</strong></div></article><article class="stat-card"><span class="stat-icon mint">✓</span><div><small>FACTS ANSWERED</small><strong>{{ answerCount }}</strong></div></article><article class="stat-card"><span class="stat-icon peach">↗</span><div><small>NEED ANOTHER LOOK</small><strong>{{ wrongCount }}</strong></div></article></div>
      <div class="panel stats-panel"><div class="panel-title-row"><div><p class="eyebrow">ANSWER HISTORY</p><h2>How each fact is going</h2></div><div class="metric-switch" role="group" aria-label="Answer history metric"><button v-for="metric in [{id:'counts',label:'Correct / Incorrect'},{id:'time',label:'Avg time'}]" :key="metric.id" :class="{ chosen: statsMetric === metric.id }" @click="statsMetric = metric.id">{{ metric.label }}</button></div></div><p class="panel-copy">Showing {{ settings.operation }} results. <template v-if="statsMetric === 'time'">Times are measured from question appearance until the answer is revealed.</template><template v-else>Cells show correct / incorrect totals. Green means correct is higher; red means incorrect is higher or tied.</template></p><NumberMatrix :min-a="statsMatrixBounds.minA" :max-a="statsMatrixBounds.maxA" :min-b="statsMatrixBounds.minB" :max-b="statsMatrixBounds.maxB" :stats="stats" :metric="statsMetric" :operation="settings.operation" mode="stats"/><p v-if="!operationResults.length" class="empty-stats">No {{ settings.operation }} results yet. Start a round to see her progress here.</p></div>
      <div class="history-heading"><div><p class="eyebrow">RECENT SESSIONS</p><h2>Practice history <span v-if="selectedHistory">· matrix filtered</span></h2></div><button v-if="selectedHistory" class="text-button" @click="selectedHistoryId = null">Show all sessions</button></div>
      <div v-if="operationResults.length" class="history-list"><article v-for="run in operationResults.slice(0, 8)" :key="run.id" class="history-row" :class="{ selected: selectedHistoryId === run.id }" role="button" tabindex="0" :aria-pressed="selectedHistoryId === run.id" @click="selectedHistoryId = run.id" @keydown.enter="selectedHistoryId = run.id" @keydown.space.prevent="selectedHistoryId = run.id"><span class="history-date">{{ formatSessionDate(run.date) }}</span><span class="history-result"><b>{{ run.correct }} / {{ run.total }}</b><small>correct</small></span><span class="history-duration">{{ Math.floor(run.durationSeconds / 60) }}m {{ run.durationSeconds % 60 }}s</span><span class="history-score">{{ run.total ? Math.round(run.correct / run.total * 100) : 0 }}%</span><button class="delete-record-button" :aria-label="`Delete practice record from ${formatSessionDate(run.date)}`" title="Delete this record" @click.stop="deleteRecord(run)">×</button></article></div>
      <div v-else class="history-empty">No {{ settings.operation }} practice results yet.</div>
      <section class="panel chart-panel"><div class="panel-title-row"><div><p class="eyebrow">TIMING TREND</p><h2>Answer speed over time</h2></div><span class="chart-kicker">{{ selectedKid?.name }} · {{ operationInfo.label }}</span></div><p class="panel-copy">Each point summarizes the fastest, slowest, and average question time in one practice session.</p><TimingProgressChart :sessions="operationResults" /></section>
      
    </section>
  </main>
</template>
