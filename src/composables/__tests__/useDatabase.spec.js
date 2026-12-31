import { describe, it, expect, vi, beforeEach } from 'vitest'
import { todayStr, addDays } from '../../utils/date'

// Mock Dexie
const fakeDb = {
  user_settings: {
    get: vi.fn(),
    put: vi.fn(),
    add: vi.fn(),
  },
  cycles: {
    orderBy: vi.fn(),
    add: vi.fn(),
    update: vi.fn(),
    get: vi.fn(),
  },
  daily_logs: {
    get: vi.fn(),
    put: vi.fn(),
    where: vi.fn(),
    toArray: vi.fn(),
    update: vi.fn(),
  },
}

vi.mock('../../db/database', () => ({
  db: fakeDb,
}))

function mockCyclesAsc(cycles) {
  const asc = [...cycles].sort((a, b) => a.start_date.localeCompare(b.start_date))
  fakeDb.cycles.orderBy.mockReturnValue({
    reverse: () => ({
      toArray: () => Promise.resolve([...asc].reverse()),
      first: () => Promise.resolve([...asc].reverse()[0] || null),
    }),
    toArray: () => Promise.resolve(asc),
  })
}

describe('useDatabase — Operações CRUD', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fakeDb.cycles.orderBy = vi.fn()
    fakeDb.daily_logs.toArray.mockResolvedValue([])
    fakeDb.daily_logs.update.mockResolvedValue(1)
  })

  describe('getSettings', () => {
    it('retorna settings normalizados (com metas de hábitos)', async () => {
      fakeDb.user_settings.get.mockResolvedValue({ id: 'config', average_cycle_length: 28, onboarding_complete: true })

      const { useDatabase } = await import('../useDatabase')
      const { getSettings } = useDatabase()

      const result = await getSettings()
      expect(result.onboarding_complete).toBe(true)
      expect(result.average_cycle_length).toBe(28)
      expect(result.water_goal_ml).toBe(2000)
      expect(result.weight_goal_kg).toBeNull()
    })
  })

  describe('updateSettings', () => {
    it('faz merge preservando demais settings (push, ciclo, hábitos)', async () => {
      fakeDb.user_settings.get.mockResolvedValue({
        id: 'config',
        average_cycle_length: 30,
        average_period_length: 5,
        push_enabled: true,
        cycle_alert_enabled: true,
        water_goal_ml: 2500,
        weight_goal_kg: 60,
      })

      const { useDatabase } = await import('../useDatabase')
      const { updateSettings } = useDatabase()

      await updateSettings({ push_enabled: false })

      const putCall = fakeDb.user_settings.put.mock.calls[0][0]
      expect(putCall.push_enabled).toBe(false)
      expect(putCall.average_cycle_length).toBe(30)
      expect(putCall.water_goal_ml).toBe(2500)
      expect(putCall.weight_goal_kg).toBe(60)
      expect(putCall.cycle_alert_enabled).toBe(true)
    })
  })

  describe('addCycle', () => {
    it('adiciona ciclo com predicted_next_start calculado em data local', async () => {
      fakeDb.user_settings.get.mockResolvedValue({ id: 'config', average_cycle_length: 28 })
      fakeDb.cycles.add.mockResolvedValue(1)
      mockCyclesAsc([{ id: 1, start_date: '2025-01-15' }])

      const { useDatabase } = await import('../useDatabase')
      const { addCycle } = useDatabase()

      const id = await addCycle('2025-01-15')
      expect(fakeDb.cycles.add).toHaveBeenCalledWith({
        start_date: '2025-01-15',
        predicted_next_start: '2025-02-12',
      })
      expect(id).toBe(1)
    })
  })

  describe('saveLog — associação por contenção', () => {
    function mockWhereChain(result) {
      fakeDb.daily_logs.where.mockReturnValue({
        equals: () => ({
          toArray: () => Promise.resolve(result),
        }),
      })
    }

    it('registro antigo NÃO é associado ao ciclo ativo atual (contenção)', async () => {
      mockCyclesAsc([
        { id: 1, start_date: '2025-01-01' },
        { id: 2, start_date: '2025-03-01' }, // ciclo atual
      ])
      mockWhereChain([])
      fakeDb.daily_logs.put.mockResolvedValue(undefined)

      const { useDatabase } = await import('../useDatabase')
      const { saveLog } = useDatabase()

      const saved = await saveLog({
        date: '2025-02-15', // dentro do ciclo 1
        is_period_day: false,
        mood: 3,
        notes: '',
      })

      expect(fakeDb.cycles.add).not.toHaveBeenCalled()
      expect(saved.cycle_id).toBe(1)
    })

    it('usuária nova sem ciclo: registro de hábito fica cycle_id null, sem ciclo fantasma', async () => {
      mockCyclesAsc([])
      fakeDb.daily_logs.put.mockResolvedValue(undefined)

      const { useDatabase } = await import('../useDatabase')
      const { saveLog } = useDatabase()

      const saved = await saveLog({
        date: todayStr(),
        is_period_day: false,
        habits: { water_ml: 500 },
      })

      expect(fakeDb.cycles.add).not.toHaveBeenCalled()
      expect(saved.cycle_id).toBeNull()
    })

    it('marcar menstruação em data sem ciclo cria ciclo naquela data', async () => {
      mockCyclesAsc([])
      fakeDb.user_settings.get.mockResolvedValue({ id: 'config', average_cycle_length: 28 })
      fakeDb.cycles.add.mockResolvedValue(2)
      fakeDb.daily_logs.put.mockResolvedValue(undefined)

      const { useDatabase } = await import('../useDatabase')
      const { saveLog } = useDatabase()

      const saved = await saveLog({
        date: '2025-05-01',
        is_period_day: true,
        mood: null,
        notes: '',
      })

      expect(fakeDb.cycles.add).toHaveBeenCalledWith({
        start_date: '2025-05-01',
        predicted_next_start: '2025-05-29',
      })
      expect(saved.cycle_id).toBe(2)
    })

    it('marcar menstruação numa data já contida num ciclo associa a esse ciclo (sem criar novo)', async () => {
      mockCyclesAsc([
        { id: 1, start_date: '2025-01-01' },
      ])
      fakeDb.daily_logs.put.mockResolvedValue(undefined)

      const { useDatabase } = await import('../useDatabase')
      const { saveLog } = useDatabase()

      const saved = await saveLog({
        date: '2025-01-03',
        is_period_day: true,
      })

      expect(fakeDb.cycles.add).not.toHaveBeenCalled()
      expect(saved.cycle_id).toBe(1)
    })

    it('nova menstruação no ciclo mais recente abre o próximo ciclo e reassocia registros', async () => {
      mockCyclesAsc([{ id: 1, start_date: '2025-01-01' }])
      fakeDb.user_settings.get.mockResolvedValue({ id: 'config', average_cycle_length: 28 })
      fakeDb.cycles.add.mockResolvedValue(2)
      fakeDb.daily_logs.put.mockResolvedValue(undefined)
      fakeDb.daily_logs.where.mockReturnValue({
        equals: () => ({
          toArray: () => Promise.resolve([
            { date: '2025-01-01', cycle_id: 1, is_period_day: true },
            { date: '2025-01-05', cycle_id: 1, is_period_day: true },
          ]),
        }),
      })
      fakeDb.daily_logs.toArray.mockResolvedValue([
        { date: '2025-01-29', cycle_id: 1, is_period_day: false },
      ])

      const { useDatabase } = await import('../useDatabase')
      const { saveLog } = useDatabase()
      const saved = await saveLog({ date: '2025-01-29', is_period_day: true })

      expect(fakeDb.cycles.add).toHaveBeenCalledWith({
        start_date: '2025-01-29',
        predicted_next_start: '2025-02-26',
      })
      expect(saved.cycle_id).toBe(2)
      expect(fakeDb.daily_logs.update).toHaveBeenCalledWith('2025-01-29', { cycle_id: 2 })
    })

    it('normaliza hábitos e legados ao salvar (put recebe contrato novo)', async () => {
      mockCyclesAsc([])
      fakeDb.daily_logs.put.mockResolvedValue(undefined)

      const { useDatabase } = await import('../useDatabase')
      const { saveLog } = useDatabase()

      await saveLog({
        date: '2025-01-01',
        had_sex: true,
        took_medication: true,
        is_period_day: false,
      })

      const putArg = fakeDb.daily_logs.put.mock.calls[0][0]
      expect(putArg.habits.sex.done).toBe(true)
      expect(putArg.habits.medication.done).toBe(true)
      expect(putArg).toHaveProperty('habits')
    })

    it('rejeita registro sem data', async () => {
      const { useDatabase } = await import('../useDatabase')
      const { saveLog } = useDatabase()
      await expect(saveLog({ is_period_day: false })).rejects.toThrow(/inválido/i)
    })
  })

  describe('autoCloseCycle', () => {
    it('fecha ciclo se último dia de menstruação foi há 10+ dias', async () => {
      fakeDb.cycles.get.mockResolvedValue({ id: 1, end_date: null })

      const lastPeriod = addDays(todayStr(), -15)
      fakeDb.daily_logs.where.mockReturnValue({
        equals: () => ({
          toArray: () => Promise.resolve([
            { date: lastPeriod, is_period_day: true },
          ]),
        }),
      })

      const { useDatabase } = await import('../useDatabase')
      const { autoCloseCycle } = useDatabase()

      await autoCloseCycle(1)
      expect(fakeDb.cycles.update).toHaveBeenCalledWith(1, { end_date: lastPeriod })
    })

    it('não fecha ciclo se último período foi há menos de 10 dias', async () => {
      fakeDb.cycles.get.mockResolvedValue({ id: 1, end_date: null })
      fakeDb.daily_logs.where.mockReturnValue({
        equals: () => ({
          toArray: () => Promise.resolve([
            { date: todayStr(), is_period_day: true },
          ]),
        }),
      })

      const { useDatabase } = await import('../useDatabase')
      const { autoCloseCycle } = useDatabase()

      await autoCloseCycle(1)
      expect(fakeDb.cycles.update).not.toHaveBeenCalled()
    })
  })
})
