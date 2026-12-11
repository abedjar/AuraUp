const SETTINGS_KEY = 'little-sums.settings.v1'
const RESULTS_KEY = 'little-sums.results.v1'
const KIDS_KEY = 'little-sums.kids.v1'

export const defaultSettings = () => ({
  operation: 'addition',
  minA: 1,
  maxA: 20,
  minB: 1,
  maxB: 20,
  maxMinutes: 5,
  maxQuestions: 20,
  priorities: [
    { id: 'priority-1', name: 'Priority 1', weight: 3, cells: ['7,9'] },
    { id: 'priority-2', name: 'Priority 2', weight: 2, cells: ['5,6', '5,7', '5,8', '5,9'] },
    { id: 'priority-3', name: 'Priority 3', weight: 1, cells: [] },
  ],
})

export function loadSettings() {
  try { return { ...defaultSettings(), ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') } }
  catch { return defaultSettings() }
}
export function saveSettings(settings) { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)) }
export function loadResults() {
  try { return JSON.parse(localStorage.getItem(RESULTS_KEY) || '[]') } catch { return [] }
}
export function loadKids() {
  try {
    const stored = JSON.parse(localStorage.getItem(KIDS_KEY) || 'null')
    if (Array.isArray(stored) && stored.length) return stored
  } catch { /* use the first-run migration below */ }
  return [{ id: 'kid-1', name: 'Kid 1', results: loadResults() }]
}
export function saveKids(kids) { localStorage.setItem(KIDS_KEY, JSON.stringify(kids)) }
export function saveResult(result, kidId) {
  const kids = loadKids()
  const kid = kids.find((item) => item.id === kidId) || kids[0]
  kid.results ||= []
  kid.results.unshift(result)
  kid.results = kid.results.slice(0, 100)
  saveKids(kids)
  return kid.results
}
export function clearKidResults(kidId) {
  const kids = loadKids()
  const kid = kids.find((item) => item.id === kidId)
  if (kid) kid.results = []
  saveKids(kids)
}
