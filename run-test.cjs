import { describe, it, expect } from 'vitest'
import daily from './daily-metrics-publication-cadence.test.cjs'

// Just check that the YAML step has the correct condition
describe('daily metrics snapshot', () => {
  it('step has correct if condition', () => {
    const hasCondition = /if: github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'/.test(daily)
    expect(hasCondition).toBe(true)
  })
  it('step has UTC window check', () => {
    const hasWindow = /18\|19\|20\|21\|22\|23/.test(daily)
    expect(hasWindow).toBe(true)
  })
})