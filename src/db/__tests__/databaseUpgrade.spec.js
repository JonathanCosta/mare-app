import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock Dexie para testar o schema e o upgrade da v3
let mockVersionStores = []
let mockOnHandler = {}
const mockAdd = vi.fn()

class MockDexie {
  constructor(name) {
    this.name = name
    this.on = (event, handler) => {
      mockOnHandler[event] = handler
    }
    this._stores = {}
    this.user_settings = { add: mockAdd }
  }

  version(v) {
    return {
      stores: (schema) => {
        const entry = { version: v, schema }
        mockVersionStores.push(entry)
        return {
          upgrade: (fn) => {
            entry.upgrade = fn
          },
        }
      },
    }
  }
}

vi.mock('dexie', () => ({
  default: MockDexie,
  Dexie: MockDexie,
}))

describe('database.js — upgrades (v3 hábitos, v4 humor 1–6)', () => {
  beforeEach(() => {
    mockVersionStores = []
    mockOnHandler = {}
    vi.clearAllMocks()
    vi.resetModules()
  })

  it('v3 executa upgrade normalizando logs legados e settings, sem perder dados', async () => {
    await import('../database')
    const v3 = mockVersionStores.find(v => v.version === 3)

    const logs = [
      {
        date: '2025-01-10',
        cycle_id: 1,
        is_period_day: true,
        mood: 4,
        notes: 'Preservar nota',
        had_sex: true,
        took_medication: false,
      },
      { date: 'data-ruim' }, // inválido — deve ser descartado sem quebrar
    ]
    const settings = { id: 'config', average_cycle_length: 30, water_goal_ml: -5 }

    const tables = {
      user_settings: {
        get: vi.fn().mockResolvedValue(settings),
        put: vi.fn().mockResolvedValue(undefined),
      },
      daily_logs: {
        toArray: vi.fn().mockResolvedValue(logs),
        clear: vi.fn().mockResolvedValue(undefined),
        bulkPut: vi.fn().mockResolvedValue(undefined),
      },
    }
    const tx = { table: (name) => tables[name] }

    await v3.upgrade(tx)

    // Settings normalizados e preservados
    expect(tables.user_settings.put).toHaveBeenCalledWith(
      expect.objectContaining({ average_cycle_length: 30, water_goal_ml: 2000, weight_goal_kg: null })
    )

    // Log legado migrado: had_sex true → habits.sex.done true;
    // took_medication false (ambíguo) → null; nota/humor/ciclo preservados
    expect(tables.daily_logs.bulkPut).toHaveBeenCalledWith([
      expect.objectContaining({
        date: '2025-01-10',
        cycle_id: 1,
        is_period_day: true,
        mood: 4,
        notes: 'Preservar nota',
        habits: expect.objectContaining({
          sex: expect.objectContaining({ done: true }),
          medication: expect.objectContaining({ done: null }),
        }),
      }),
    ])
    expect(tables.daily_logs.clear).toHaveBeenCalled()
  })

  it('v4 executa upgrade migrando o humor pelo mapeamento por significado', async () => {
    await import('../database')
    const v4 = mockVersionStores.find(v => v.version === 4)
    expect(v4).toBeTruthy()

    const logs = [
      { date: '2025-01-10', cycle_id: 1, mood: 5 }, // antigo Feliz → 6
      { date: '2025-01-11', cycle_id: 1, mood: 4 }, // antigo Disposta → 5
      { date: '2025-01-12', cycle_id: 1, mood: 3 }, // Cansada mantém 3
      { date: '2025-01-13', cycle_id: 1, mood: 2 }, // Triste mantém 2
      { date: '2025-01-14', cycle_id: 1, mood: 1 }, // Irritada mantém 1
      { date: '2025-01-15', cycle_id: 1 }, // sem humor
      { date: 'data-ruim' }, // inválido — descartado
    ]

    const tables = {
      user_settings: { get: vi.fn().mockResolvedValue(null), put: vi.fn() },
      daily_logs: {
        toArray: vi.fn().mockResolvedValue(logs),
        clear: vi.fn().mockResolvedValue(undefined),
        bulkPut: vi.fn().mockResolvedValue(undefined),
      },
    }
    await v4.upgrade({ table: (name) => tables[name] })

    const saved = tables.daily_logs.bulkPut.mock.calls[0][0]
    expect(saved.find(l => l.date === '2025-01-10').mood).toBe(6)
    expect(saved.find(l => l.date === '2025-01-11').mood).toBe(5)
    expect(saved.find(l => l.date === '2025-01-12').mood).toBe(3)
    expect(saved.find(l => l.date === '2025-01-13').mood).toBe(2)
    expect(saved.find(l => l.date === '2025-01-14').mood).toBe(1)
    expect(saved.find(l => l.date === '2025-01-15').mood).toBeNull()
    expect(saved.some(l => l.date === 'data-ruim')).toBe(false)
  })
})
