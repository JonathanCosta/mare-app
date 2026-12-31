import { describe, it, expect, vi, beforeEach } from 'vitest'
import { isValidDate } from '../../utils/date'

const h = vi.hoisted(() => ({ tables: null, transaction: null }))

vi.mock('../../db/database', () => ({
  db: {
    transaction: (...args) => h.transaction(...args),
    get user_settings() { return h.tables?.user_settings },
    get cycles() { return h.tables?.cycles },
    get daily_logs() { return h.tables?.daily_logs },
  },
}))

describe('useBackup — validação v1/v2/v3 sem tocar no banco', () => {
  let validatePayload
  let importData
  let mockTables

  beforeEach(async () => {
    vi.clearAllMocks()
    mockTables = {
      user_settings: { clear: vi.fn().mockResolvedValue(undefined), bulkAdd: vi.fn().mockResolvedValue(undefined) },
      cycles: { clear: vi.fn().mockResolvedValue(undefined), bulkAdd: vi.fn().mockResolvedValue(undefined) },
      daily_logs: { clear: vi.fn().mockResolvedValue(undefined), bulkPut: vi.fn().mockResolvedValue(undefined) },
    }
    h.tables = mockTables
    h.transaction = vi.fn(async (...args) => args[args.length - 1]())
    const { useBackup } = await import('../useBackup')
    ;({ validatePayload, importData } = useBackup())
  })

  const basePayload = (overrides = {}) => ({
    version: 2,
    data: {
      user_settings: [{ id: 'config', average_cycle_length: 28 }],
      cycles: [{ id: 1, start_date: '2025-01-01', end_date: '2025-01-05' }],
      daily_logs: [{ date: '2025-01-01', is_period_day: true, mood: 4 }],
    },
    ...overrides,
  })

  it('aceita backup v1, v2 e v3', () => {
    const v1 = basePayload({ version: 1, data: { ...basePayload().data, daily_logs: [{ date: '2025-01-01', had_sex: true }] } })
    expect(() => validatePayload(v1)).not.toThrow()
    expect(() => validatePayload(basePayload())).not.toThrow()
    expect(() => validatePayload(basePayload({ version: 3 }))).not.toThrow()
  })

  it('rejeita versão desconhecida', () => {
    expect(() => validatePayload(basePayload({ version: 4 }))).toThrow(/Versão/)
    expect(() => validatePayload({})).toThrow(/Versão|Estrutura/)
    expect(() => validatePayload(null)).toThrow()
  })

  it('rejeita sem as 3 tabelas em array', () => {
    const bad = basePayload()
    bad.data.cycles = 'oops'
    expect(() => validatePayload(bad)).toThrow(/3 tabelas/)
  })

  it('rejeita ciclo com start_date inválida', () => {
    const bad = basePayload()
    bad.data.cycles[0].start_date = 'not-a-date'
    expect(() => validatePayload(bad)).toThrow(/ciclo/)
  })

  it('rejeita log com data inválida', () => {
    const bad = basePayload()
    bad.data.daily_logs[0].date = '2025-02-30'
    expect(() => validatePayload(bad)).toThrow(/data/)
  })

  it('v1/v2 rejeita humor fora da faixa 1–5; v3 rejeita fora de 1–6', () => {
    const v2 = basePayload()
    v2.data.daily_logs[0].mood = 6
    expect(() => validatePayload(v2)).toThrow(/humor/i)

    const v3 = basePayload({ version: 3 })
    v3.data.daily_logs[0].mood = 7
    expect(() => validatePayload(v3)).toThrow(/humor/i)
    expect(() => validatePayload(basePayload({ version: 3 }))).not.toThrow()
  })

  it('import v3 valida humor 6 e importa sem migrar', async () => {
    const payload = basePayload({ version: 3 })
    payload.data.daily_logs[0].mood = 6
    await importData(new Blob([JSON.stringify(payload)]))
    expect(mockTables.daily_logs.bulkPut).toHaveBeenCalled()
    expect(mockTables.daily_logs.bulkPut.mock.calls[0][0][0].mood).toBe(6)
  })

  it('import v2 migra humor antigo pelo mapeamento por significado (5→6, 4→5)', async () => {
    const payload = basePayload({
      version: 2,
      data: {
        ...basePayload().data,
        daily_logs: [
          { date: '2025-01-01', is_period_day: true, mood: 5 },
          { date: '2025-01-02', is_period_day: false, mood: 4 },
          { date: '2025-01-03', is_period_day: false, mood: 3 },
          { date: '2025-01-04', is_period_day: false },
        ],
      },
    })
    await importData(new Blob([JSON.stringify(payload)]))
    const saved = mockTables.daily_logs.bulkPut.mock.calls[0][0]
    expect(saved.find(l => l.date === '2025-01-01').mood).toBe(6) // antigo Feliz
    expect(saved.find(l => l.date === '2025-01-02').mood).toBe(5) // antigo Disposta
    expect(saved.find(l => l.date === '2025-01-03').mood).toBe(3) // Cansada mantém
    expect(saved.find(l => l.date === '2025-01-04').mood).toBeNull()
  })

  it('rejeita habits corrompidos (não objeto)', () => {
    const bad = basePayload()
    bad.data.daily_logs[0].habits = 'sim'
    expect(() => validatePayload(bad)).toThrow(/hábitos/i)
  })

  it('is_valid_date ainda é consistente com o domínio', () => {
    expect(isValidDate('2025-01-01')).toBe(true)
  })
})
