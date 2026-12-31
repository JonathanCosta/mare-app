import { describe, it, expect } from 'vitest'
import {
  emptyHabits, emptyHabitFlag, normalizeDailyLog, normalizeSettings,
  normalizeHabits, totalKcal, metricValue, normalizeMeal, migrateMood,
} from '../habits'

describe('domain/habits — normalização', () => {
  it('emptyHabits tem tudo como não registrado (null)', () => {
    const h = emptyHabits()
    expect(h.water_ml).toBeNull()
    expect(h.meals).toBeNull()
    expect(h.weight_kg).toBeNull()
    for (const key of ['medication', 'sex', 'care', 'exercise']) {
      expect(h[key]).toEqual({ done: null, note: '' })
    }
  })

  it('emptyHabitFlag distingue não registrado', () => {
    expect(emptyHabitFlag()).toEqual({ done: null, note: '' })
  })

  it('normalizeHabits rejeita números inválidos e negativos', () => {
    const h = normalizeHabits({
      water_ml: -5,
      weight_kg: Infinity,
      meals: 'não é array',
    })
    expect(h.water_ml).toBeNull()
    expect(h.weight_kg).toBeNull()
    expect(h.meals).toBeNull()
  })

  it('peso zero vira null (não é físico)', () => {
    expect(normalizeHabits({ weight_kg: 0 }).weight_kg).toBeNull()
    expect(normalizeHabits({ weight_kg: 62.5 }).weight_kg).toBe(62.5)
  })

  it('água zero é válida (registrada)', () => {
    expect(normalizeHabits({ water_ml: 0 }).water_ml).toBe(0)
  })

  it('normalizeMeal aparar descrição e arredondar kcal; rejeita vazia', () => {
    const meal = normalizeMeal({ description: '  Almoço  ', kcal: 512.4 })
    expect(meal.description).toBe('Almoço')
    expect(meal.kcal).toBe(512)
    expect(normalizeMeal({ description: '   ', kcal: 100 })).toBeNull()
    expect(normalizeMeal({ description: 'X', kcal: -1 })).toBeNull()
    expect(normalizeMeal(null)).toBeNull()
  })

  it('normalizeHabits preserva flags válidas e zera inválidas', () => {
    const h = normalizeHabits({
      medication: { done: true, note: 'Anticoncepcional' },
      sex: { done: 'sim', note: 42 },
    })
    expect(h.medication).toEqual({ done: true, note: 'Anticoncepcional' })
    expect(h.sex).toEqual({ done: null, note: '' })
  })
})

describe('domain/habits — migração legada (daily_logs antigos)', () => {
  it('had_sex true vira habits.sex.done true', () => {
    const log = normalizeDailyLog({
      date: '2025-01-10',
      had_sex: true,
      took_medication: false,
      is_period_day: false,
      mood: 3,
      notes: 'Nota antiga',
    })
    expect(log.habits.sex.done).toBe(true)
    // false legado é ambíguo → null (não registrado)
    expect(log.habits.medication.done).toBeNull()
    expect(log.notes).toBe('Nota antiga')
    expect(log.mood).toBe(3)
  })

  it('took_medication true vira habits.medication.done true', () => {
    const log = normalizeDailyLog({ date: '2025-01-10', took_medication: true })
    expect(log.habits.medication.done).toBe(true)
  })

  it('preserva cycle_id e is_period_day', () => {
    const log = normalizeDailyLog({ date: '2025-01-10', cycle_id: 7, is_period_day: true })
    expect(log.cycle_id).toBe(7)
    expect(log.is_period_day).toBe(true)
  })

  it('cycle_id inválido vira null', () => {
    expect(normalizeDailyLog({ date: '2025-01-10', cycle_id: 'x' }).cycle_id).toBeNull()
  })

  it('mood fora da faixa vira null', () => {
    expect(normalizeDailyLog({ date: '2025-01-10', mood: 9 }).mood).toBeNull()
    expect(normalizeDailyLog({ date: '2025-01-10', mood: 0 }).mood).toBeNull()
    expect(normalizeDailyLog({ date: '2025-01-10', mood: 4 }).mood).toBe(4)
    expect(normalizeDailyLog({ date: '2025-01-10', mood: 6 }).mood).toBe(6) // escala 1–6
  })

  it('migrateMood aplica o mapeamento por significado (5→6, 4→5; demais mantêm)', () => {
    expect(migrateMood(5)).toBe(6)
    expect(migrateMood(4)).toBe(5)
    expect(migrateMood(3)).toBe(3)
    expect(migrateMood(2)).toBe(2)
    expect(migrateMood(1)).toBe(1)
    expect(migrateMood(6)).toBeNull() // 6 não existia na escala antiga
    expect(migrateMood(9)).toBeNull()
    expect(migrateMood(null)).toBeNull()
    expect(migrateMood(4.5)).toBeNull()
  })

  it('retorna null sem data válida', () => {
    expect(normalizeDailyLog(null)).toBeNull()
    expect(normalizeDailyLog({ date: 'bad' })).toBeNull()
  })
})

describe('domain/habits — normalizeSettings', () => {
  it('preserva settings existentes e completa metas', () => {
    const s = normalizeSettings({
      id: 'config',
      average_cycle_length: 30,
      average_period_length: 4,
      push_enabled: true,
      onboarding_complete: true,
    })
    expect(s.average_cycle_length).toBe(30)
    expect(s.push_enabled).toBe(true)
    expect(s.water_goal_ml).toBe(2000)
    expect(s.weight_goal_kg).toBeNull()
  })

  it('aceita metas explícitas e rejeita inválidas', () => {
    expect(normalizeSettings({ water_goal_ml: 2500 }).water_goal_ml).toBe(2500)
    expect(normalizeSettings({ water_goal_ml: -1 }).water_goal_ml).toBe(2000)
    expect(normalizeSettings({ weight_goal_kg: 60 }).weight_goal_kg).toBe(60)
    expect(normalizeSettings({ weight_goal_kg: 0 }).weight_goal_kg).toBeNull()
  })
})

describe('domain/habits — métricas', () => {
  it('totalKcal: null quando refeições não registradas; soma quando registradas', () => {
    expect(totalKcal({ meals: null })).toBeNull()
    expect(totalKcal({ meals: [{ kcal: 100 }, { kcal: 250 }] })).toBe(350)
    expect(totalKcal({ meals: [] })).toBe(0) // registrado, sem refeições ≠ ausência
  })

  it('metricValue: ausência é null, nunca zero', () => {
    const log = { habits: emptyHabits(), mood: null }
    expect(metricValue(log, 'calories')).toBeNull()
    expect(metricValue(log, 'water')).toBeNull()
    expect(metricValue(log, 'weight')).toBeNull()
    expect(metricValue(log, 'exercise')).toBeNull()
    expect(metricValue(log, 'mood')).toBeNull()
  })

  it('metricValue: valores registrados', () => {
    const log = {
      mood: 4,
      habits: {
        water_ml: 1500,
        meals: [{ kcal: 300 }],
        weight_kg: 61,
        exercise: { done: true, note: '' },
        care: { done: false, note: '' },
      },
    }
    expect(metricValue(log, 'water')).toBe(1500)
    expect(metricValue(log, 'calories')).toBe(300)
    expect(metricValue(log, 'weight')).toBe(61)
    expect(metricValue(log, 'exercise')).toBe(1)
    expect(metricValue(log, 'care')).toBe(0) // registrado como não ≠ ausência
    expect(metricValue(log, 'mood')).toBe(4)
  })

  it('água zero registrada conta como 0, não null', () => {
    expect(metricValue({ habits: { water_ml: 0 } }, 'water')).toBe(0)
  })
})
