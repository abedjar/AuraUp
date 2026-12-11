export const OPERATIONS = [
  {
    id: 'addition', label: 'Addition', symbol: '+', matrixLabel: 'A + B',
    headline: 'Let’s add with confidence.', noun: 'sums',
    matrixHelp: 'Each square is one addition fact.', matrixHelpShort: 'Rows + columns = sum',
    validCell: () => true,
    question: (a, b) => ({ a, b, displayA: a, displayB: b, answer: a + b }),
  },
  {
    id: 'subtraction', label: 'Subtraction', symbol: '−', matrixLabel: 'A − B',
    headline: 'Let’s subtract with confidence.', noun: 'differences',
    matrixHelp: 'Each square is one subtraction fact. Negative answers are skipped.', matrixHelpShort: 'Rows − columns = difference',
    validCell: (a, b) => a >= b,
    question: (a, b) => ({ a, b, displayA: a, displayB: b, answer: a - b }),
  },
  {
    id: 'multiplication', label: 'Multiplication', symbol: '×', matrixLabel: 'A × B',
    headline: 'Let’s multiply with confidence.', noun: 'facts',
    matrixHelp: 'Each square is one multiplication fact.', matrixHelpShort: 'Rows × columns = product',
    validCell: () => true,
    question: (a, b) => ({ a, b, displayA: a, displayB: b, answer: a * b }),
  },
  {
    id: 'division', label: 'Division', symbol: '÷', matrixLabel: 'A ÷ B',
    headline: 'Let’s divide with confidence.', noun: 'facts',
    matrixHelp: 'Each square is dividend ÷ divisor. Only whole-number answers can be selected.', matrixHelpShort: 'Dividend ÷ divisor = quotient',
    validCell: (a, b) => b !== 0 && a % b === 0,
    question: (a, b) => ({ a, b, displayA: a, displayB: b, answer: a / b }),
  },
]

export function getOperation(id) {
  return OPERATIONS.find((operation) => operation.id === id) || OPERATIONS[0]
}

export function isValidOperationCell(id, a, b) {
  return getOperation(id).validCell(a, b)
}
