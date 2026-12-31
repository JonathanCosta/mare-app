import { describe, it, expect, vi, beforeEach } from 'vitest'
import { todayStr, addDays } from '../../utils/date'

// Mock do Dexie
const mockDb = {
  cycles: {
    orderBy: vi.fn(),
    get: vi.fn(),
  },
  user_settings: {
    get: vi.fn(),
  },
  daily_logs: {
    where: vi.fn(),
  },
}

vi.mock('../../db/database', () => ({
  db: mockDb,
}))

describe('useCycleLogic — previsão por intervalos entre inícios', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  function mockCycles(cycles) {
    mockDb.cycles.orderBy.mockReturnValue({
      reverse: () => ({
        toArray: () => Promise.resolve(cycles),
        first: () => Promise.resolve(cycles[0] || null),
      }),
      toArray: () => Promise.resolve([...cycles].sort((a, b) => a.start_date.localeCompare(b.start_date))),
    })
  }

  it('predictNextCycle usa média dos intervalos ENTRE INÍCIOS (não end_date)', async () => {
    mockCycles([
      { id: 3, start_date: '2025-03-01', end_date: '2025-03-28' },
      { id: 2, start_date: '2025-02-01', end_date: '2025-02-05' },
      { id: 1, start_date: '2025-01-01', end_date: '2025-01-05' },
    ])
    mockDb.user_settings.get.mockResolvedValue({ average_cycle_length: 28 })

    const { useCycleLogic } = await import('../useCycleLogic')
    const { predictNextCycle } = useCycleLogic()

    // Intervalos entre inícios: 31 e 28 → média 30 (aprox) → 2025-03-01 + 30
    const result = await predictNextCycle()
    expect(result).toBe('2025-03-31')
  })

  it('predictNextCycle usa fallback com 1 ciclo', async () => {
    mockCycles([{ id: 1, start_date: '2025-01-01', end_date: '2025-01-05' }])
    mockDb.user_settings.get.mockResolvedValue({ average_cycle_length: 30 })

    const { useCycleLogic } = await import('../useCycleLogic')
    const { predictNextCycle } = useCycleLogic()

    expect(await predictNextCycle()).toBe('2025-01-31')
  })

  it('predictNextCycle retorna null sem ciclos', async () => {
    mockCycles([])
    const { useCycleLogic } = await import('../useCycleLogic')
    const { predictNextCycle } = useCycleLogic()
    expect(await predictNextCycle()).toBeNull()
  })

  it('getCurrentCycleInfo retorna ciclo que contém hoje (por contenção)', async () => {
    const today = todayStr()
    mockCycles([
      { id: 1, start_date: addDays(today, -45), end_date: 'x' },
      { id: 2, start_date: addDays(today, -14), end_date: null, predicted_next_start: addDays(today, 14) },
    ])
    mockDb.user_settings.get.mockResolvedValue({ average_period_length: 5 })

    const { useCycleLogic } = await import('../useCycleLogic')
    const { getCurrentCycleInfo } = useCycleLogic()

    const result = await getCurrentCycleInfo()
    expect(result.cycleId).toBe(2)
    expect(result.dayOfCycle).toBe(15)
    expect(result.daysUntilNext).toBe(14)
  })

  it('getCurrentCycleInfo retorna null se hoje não pertence a nenhum ciclo', async () => {
    const future = addDays(todayStr(), 30)
    mockCycles([{ id: 1, start_date: future }])

    const { useCycleLogic } = await import('../useCycleLogic')
    const { getCurrentCycleInfo } = useCycleLogic()
    expect(await getCurrentCycleInfo()).toBeNull()
  })

  it('getCycleDays para ciclo ANTIGO limita na véspera do próximo início', async () => {
    mockCycles([
      { id: 1, start_date: '2025-01-01' },
      { id: 2, start_date: '2025-01-29' },
    ])
    mockDb.daily_logs.where.mockReturnValue({
      equals: () => ({
        toArray: () => Promise.resolve([
          { date: '2025-01-01', mood: 5, is_period_day: true, cycle_id: 1 },
        ]),
      }),
    })

    const { useCycleLogic } = await import('../useCycleLogic')
    const { getCycleDays } = useCycleLogic()
    const days = await getCycleDays(1)

    // 28 dias (até 2025-01-28), NÃO até hoje
    expect(days.length).toBe(28)
    expect(days[days.length - 1].date).toBe('2025-01-28')
    expect(days[0]).toMatchObject({ date: '2025-01-01', dayNumber: 1, is_period_day: true, mood: 5 })
  })

  it('getCycleDays para ciclo atual vai até hoje e inclui hábitos', async () => {
    const today = todayStr()
    mockCycles([{ id: 1, start_date: addDays(today, -2) }])
    mockDb.daily_logs.where.mockReturnValue({
      equals: () => ({
        toArray: () => Promise.resolve([
          { date: addDays(today, -1), mood: 3, is_period_day: false, cycle_id: 1, habits: { water_ml: 500 } },
        ]),
      }),
    })

    const { useCycleLogic } = await import('../useCycleLogic')
    const { getCycleDays } = useCycleLogic()
    const days = await getCycleDays(1)

    expect(days.length).toBe(3)
    expect(days[days.length - 1].date).toBe(today)
    expect(days[1].habits).toMatchObject({ water_ml: 500 })
  })

  it('getCycleDays normaliza registros legados (had_sex → habits.sex.done)', async () => {
    mockCycles([
      { id: 1, start_date: '2025-01-01' },
      { id: 2, start_date: '2025-01-05' },
    ])
    mockDb.daily_logs.where.mockReturnValue({
      equals: () => ({
        toArray: () => Promise.resolve([
          { date: '2025-01-02', had_sex: true, is_period_day: false, cycle_id: 1 },
        ]),
      }),
    })

    const { useCycleLogic } = await import('../useCycleLogic')
    const { getCycleDays } = useCycleLogic()
    const days = await getCycleDays(1)
    const day2 = days.find(d => d.date === '2025-01-02')
    expect(day2.habits.sex.done).toBe(true)
  })

  it('getCycleDays retorna [] para ciclo inexistente', async () => {
    mockCycles([{ id: 1, start_date: '2025-01-01' }])
    const { useCycleLogic } = await import('../useCycleLogic')
    const { getCycleDays } = useCycleLogic()
    expect(await getCycleDays(999)).toEqual([])
  })

  it('getUpcomingPrediction retorna predicted_next_start do último ciclo', async () => {
    mockCycles([{ id: 1, start_date: '2025-01-01', predicted_next_start: '2025-01-29' }])
    const { useCycleLogic } = await import('../useCycleLogic')
    const { getUpcomingPrediction } = useCycleLogic()
    expect(await getUpcomingPrediction()).toBe('2025-01-29')
  })
})
