import { describe, it, expect } from 'vitest'
import { cycleDuration, findCycleForDate, averageInterval, predictNextStart, cycleEndBoundary } from '../cycles'

describe('domain/cycles — duração por intervalos entre inícios', () => {
  it('end_date (fim da menstruação) NÃO é usado como duração do ciclo', () => {
    const cycle = { id: 1, start_date: '2025-01-01', end_date: '2025-01-05' }
    const next = { id: 2, start_date: '2025-01-29' }
    // Duração real: 28 dias, não 4
    expect(cycleDuration(cycle, next)).toBe(28)
  })

  it('retorna null sem próximo início conhecido', () => {
    expect(cycleDuration({ id: 1, start_date: '2025-01-01' }, null)).toBeNull()
  })
})

describe('domain/cycles — associação por contenção de data', () => {
  const cyclesAsc = [
    { id: 1, start_date: '2025-01-01' },
    { id: 2, start_date: '2025-01-29' },
    { id: 3, start_date: '2025-02-26' },
  ]

  it('data dentro de um ciclo antigo associa ao ciclo antigo, não ao ativo', () => {
    expect(findCycleForDate(cyclesAsc, '2025-01-15')).toBe(1)
    expect(findCycleForDate(cyclesAsc, '2025-01-01')).toBe(1)
    expect(findCycleForDate(cyclesAsc, '2025-01-28')).toBe(1)
    expect(findCycleForDate(cyclesAsc, '2025-01-29')).toBe(2)
    expect(findCycleForDate(cyclesAsc, '2025-02-25')).toBe(2)
    expect(findCycleForDate(cyclesAsc, '2025-02-26')).toBe(3)
  })

  it('data antes de todos os ciclos não associa (não cria fantasma)', () => {
    expect(findCycleForDate(cyclesAsc, '2024-12-31')).toBeNull()
  })

  it('data depois do último início associa ao ciclo atual (sem próximo conhecido)', () => {
    expect(findCycleForDate(cyclesAsc, '2025-06-01')).toBe(3)
  })

  it('data inválida não associa', () => {
    expect(findCycleForDate(cyclesAsc, 'xx')).toBeNull()
  })
})

describe('domain/cycles — previsão por intervalos entre inícios', () => {
  it('média dos últimos 3 intervalos entre inícios', () => {
    const cyclesAsc = [
      { id: 1, start_date: '2025-01-01' },
      { id: 2, start_date: '2025-01-28' }, // 27
      { id: 3, start_date: '2025-02-25' }, // 28
      { id: 4, start_date: '2025-03-25' }, // 28
    ]
    expect(averageInterval(cyclesAsc, 28)).toBe(28)
    expect(predictNextStart(cyclesAsc, 28)).toBe('2025-04-22')
  })

  it('intervalo absurdo (>90 dias) é ignorado', () => {
    const cyclesAsc = [
      { id: 1, start_date: '2025-01-01' },
      { id: 2, start_date: '2025-05-01' }, // 120 — ignorado
      { id: 3, start_date: '2025-05-30' }, // 29
    ]
    expect(averageInterval(cyclesAsc, 28)).toBe(29)
  })

  it('fallback para average_cycle_length com 1 ciclo', () => {
    const cyclesAsc = [{ id: 1, start_date: '2025-01-01' }]
    expect(predictNextStart(cyclesAsc, 30)).toBe('2025-01-31')
  })

  it('retorna null sem ciclos', () => {
    expect(predictNextStart([], 28)).toBeNull()
  })
})

describe('domain/cycles — limite de dias do ciclo', () => {
  it('ciclo antigo termina na véspera do próximo início', () => {
    const cycle = { id: 1, start_date: '2025-01-01' }
    const next = { id: 2, start_date: '2025-01-29' }
    expect(cycleEndBoundary(cycle, next, '2025-06-01')).toBe('2025-01-28')
  })

  it('ciclo atual vai até hoje', () => {
    const cycle = { id: 1, start_date: '2025-01-01' }
    expect(cycleEndBoundary(cycle, null, '2025-01-10')).toBe('2025-01-10')
  })

  it('próximo início no futuro limita a hoje', () => {
    const cycle = { id: 1, start_date: '2025-01-01' }
    const next = { id: 2, start_date: '2025-01-29' }
    expect(cycleEndBoundary(cycle, next, '2025-01-10')).toBe('2025-01-10')
  })
})
