import { getOperation, isValidOperationCell } from './operations'

export const cellKey = (a, b) => `${a},${b}`

export function weightedPool(priorities, operation = 'addition') {
  return priorities.flatMap((priority) => {
    const cells = (priority.cells || []).filter((key) => {
      const [a, b] = key.split(',').map(Number)
      return isValidOperationCell(operation, a, b)
    })
    const weight = Math.max(0, Number(priority.weight) || 0)
    return Array.from({ length: weight }, () => cells).flat()
  })
}

export function nextQuestion(settings) {
  const operation = settings.operation || 'addition'
  const pool = weightedPool(settings.priorities, operation)
  if (!pool.length) return null
  const [a, b] = pool[Math.floor(Math.random() * pool.length)].split(',').map(Number)
  return { ...getOperation(operation).question(a, b), a, b, operation, symbol: getOperation(operation).symbol }
}

export function normalizeCell(a, b) {
  return cellKey(a, b)
}
