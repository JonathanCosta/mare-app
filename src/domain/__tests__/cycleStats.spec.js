import { describe, it, expect } from 'vitest'
import { classifyPeriod, aggregateByCycleDay, summarizeByPeriod, PERIOD_LABELS } from '../cycleStats'
import { emptyHabits } from '../habits'

// Helpers de fixtures
function day(dayNumber, logOverrides = {}, isPeriod = false) {
  return {
    dayNumber,
    is_period_day: isPeriod,
    log: { habits: emptyHabits(), mood: null, is_period_day: isPeriod, ...logOverrides },
  }
}

function withWater(value, isPeriod = false) {
  return (dayNumber, periodOverride = isPeriod) => day(dayNumber, { habits: { ...emptyHabits(), water_ml: value } }, periodOverride)
}

describe('domain/cycleStats — classificação de período', () => {
  it('dia marcado como menstruação tem prioridade', () => {
    // ciclo de 28 dias, dia 25 marcado como menstruação (não é o padrão, mas tem prioridade)
    expect(classifyPeriod(25, 28, [25])).toBe('menstruacao')
  })

  it('7 dias antes do próximo início são pré-menstruais', () => {
    // ciclo de 28: próximo início é o "dia 29", então dias 22–28 são pré
    expect(classifyPeriod(21, 28)).toBe('meio')
    expect(classifyPeriod(22, 28)).toBe('pre')
    expect(classifyPeriod(28, 28)).toBe('pre')
    expect(classifyPeriod(29, 28)).toBeNull()
  })

  it('sem período marcado, dias 1+ são meio do ciclo', () => {
    expect(classifyPeriod(1, 28)).toBe('meio')
  })

  it('diaNumber ou length inválidos → null', () => {
    expect(classifyPeriod(0, 28)).toBeNull()
    expect(classifyPeriod(3, 0)).toBeNull()
  })

  it('rótulos dos grupos existem', () => {
    expect(PERIOD_LABELS.menstruacao).toBe('Menstruação')
    expect(PERIOD_LABELS.meio).toBe('Meio do ciclo')
    expect(PERIOD_LABELS.pre).toBe('Pré-menstrual')
  })
})

describe('domain/cycleStats — agregação por dia do ciclo', () => {
  it('média histórica por dia ignora ausência (não conta como zero)', () => {
    const cycles = [
      { cycleId: 1, days: [withWater(2000)(1, true), withWater(1000)(2)] },
      { cycleId: 2, days: [withWater(2000)(1), withWater(1500)(2)] },
    ]
    const { history } = aggregateByCycleDay('water', cycles, null)
    expect(history[0].avg).toBe(2000)
    expect(history[0].n).toBe(2)
    expect(history[1].avg).toBe(1250)
    expect(history[1].n).toBe(2)
    expect(history).toHaveLength(2)
  })

  it('ciclo atual aparece como série separada, sem contaminar média', () => {
    const completed = [{ cycleId: 1, days: [withWater(2000)(1)] }]
    const current = { cycleId: 2, days: [withWater(300)(1, true), withWater(500)(2)] }
    const { history, current: currentSeries } = aggregateByCycleDay('water', completed, current)
    expect(history[0].avg).toBe(2000) // média não vê o ciclo atual
    expect(currentSeries[0]).toEqual({ day: 1, value: 300, isPeriod: true })
    expect(currentSeries[1]).toEqual({ day: 2, value: 500, isPeriod: false })
  })

  it('dias de menstruação identificáveis na frequência', () => {
    const cycles = [
      { cycleId: 1, days: [withWater(1000)(1, true)] },
      { cycleId: 2, days: [withWater(1000)(1)] },
    ]
    const { history } = aggregateByCycleDay('water', cycles, null)
    expect(history[0].periodFrequency).toBe(0.5)
  })

  it('flags: done false conta como registrado-não, ausência não conta', () => {
    const cycles = [
      { cycleId: 1, days: [
        day(1, { habits: { ...emptyHabits(), exercise: { done: true, note: '' } } }),
        day(2, { habits: { ...emptyHabits(), exercise: { done: false, note: '' } } }),
        day(3), // ausente
      ] },
    ]
    const { history } = aggregateByCycleDay('exercise', cycles, null)
    expect(history[0].avg).toBe(1)
    expect(history[1].avg).toBe(0)
    expect(history[2].avg).toBeNull()
    expect(history[2].n).toBe(0)
  })
})

describe('domain/cycleStats — resumo por período', () => {
  function cycleFixture(id, length, daysSpec) {
    const periodDays = daysSpec.filter(d => d.isPeriod).map(d => d.dayNumber)
    return {
      startDate: '2025-01-01',
      nextStart: `2025-01-${String(1 + length).padStart(2, '0')}`,
      days: daysSpec.map(d => ({
        dayNumber: d.dayNumber,
        is_period_day: !!d.isPeriod,
        log: d.log,
      })),
      _periodDays: periodDays,
    }
  }

  it('média numérica por grupo, com n', () => {
    // ciclo de 28: dias 22–28 pré, resto meio (sem marcação de menstruação)
    const cycle = cycleFixture(1, 28, [
      { dayNumber: 1, isPeriod: true, log: { habits: { ...emptyHabits(), water_ml: 3000 }, mood: null, is_period_day: true } },
      { dayNumber: 10, isPeriod: false, log: { habits: { ...emptyHabits(), water_ml: 1000 }, mood: null, is_period_day: false } },
      { dayNumber: 23, isPeriod: false, log: { habits: { ...emptyHabits(), water_ml: 2000 }, mood: null, is_period_day: false } },
    ])
    const summary = summarizeByPeriod('water', { numeric: true }, [cycle])
    expect(summary.menstruacao).toEqual({ avg: 3000, pct: null, n: 1 })
    expect(summary.meio).toEqual({ avg: 1000, pct: null, n: 1 })
    expect(summary.pre).toEqual({ avg: 2000, pct: null, n: 1 })
  })

  it('grupo sem registros mostra n=0 e não zero', () => {
    const cycle = cycleFixture(1, 28, [
      { dayNumber: 1, isPeriod: true, log: { habits: { ...emptyHabits(), water_ml: 1000 }, mood: null, is_period_day: true } },
    ])
    const summary = summarizeByPeriod('water', { numeric: true }, [cycle])
    expect(summary.meio).toEqual({ avg: null, pct: null, n: 0 })
    expect(summary.pre).toEqual({ avg: null, pct: null, n: 0 })
  })

  it('flags: percentual de dias sim entre dias registrados', () => {
    const cycle = cycleFixture(1, 28, [
      { dayNumber: 1, isPeriod: true, log: { habits: { ...emptyHabits(), exercise: { done: true, note: '' } }, mood: null, is_period_day: true } },
      { dayNumber: 2, isPeriod: true, log: { habits: { ...emptyHabits(), exercise: { done: false, note: '' } }, mood: null, is_period_day: true } },
      { dayNumber: 3, isPeriod: true, log: { habits: emptyHabits(), mood: null, is_period_day: true } }, // sem registro de exercício
    ])
    const summary = summarizeByPeriod('exercise', { numeric: false }, [cycle])
    expect(summary.menstruacao.pct).toBe(50)
    expect(summary.menstruacao.n).toBe(2) // o dia sem registro não entra
  })

  it('ciclo sem próximo início conhecido é ignorado na classificação', () => {
    const cycle = {
      startDate: '2025-01-01',
      nextStart: null,
      days: [{ dayNumber: 5, is_period_day: false, log: { habits: { ...emptyHabits(), water_ml: 100 }, mood: null, is_period_day: false } }],
    }
    const summary = summarizeByPeriod('water', { numeric: true }, [cycle])
    expect(summary.menstruacao.n).toBe(0)
    expect(summary.meio.n).toBe(0)
    expect(summary.pre.n).toBe(0)
  })
})
