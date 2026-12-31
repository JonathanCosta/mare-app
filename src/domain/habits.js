import { safeDate } from '../utils/date'

/**
 * Domínio de hábitos do diário.
 * null = "não registrado" — sempre diferente de zero / não feito.
 */

export const HABIT_FLAG_KEYS = ['medication', 'sex', 'care', 'exercise']

export const HABIT_FLAG_LABELS = {
  medication: 'Medicação',
  sex: 'Relação sexual',
  care: 'Autocuidado',
  exercise: 'Exercício',
}

function finiteNonNegative(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null
  return n
}

/** Flag de hábito: { done: boolean|null, note: string }. */
export function emptyHabitFlag() {
  return { done: null, note: '' }
}

/** Habits vazio ("nada registrado hoje"). */
export function emptyHabits() {
  return {
    water_ml: null,
    meals: null, // null = não registrado; array = registrado
    weight_kg: null,
    medication: emptyHabitFlag(),
    sex: emptyHabitFlag(),
    care: emptyHabitFlag(),
    exercise: emptyHabitFlag(),
  }
}

/** Normaliza uma refeição individual ou retorna null se inválida. */
export function normalizeMeal(meal) {
  if (!meal || typeof meal !== 'object') return null
  const description = typeof meal.description === 'string' ? meal.description.trim() : ''
  const kcal = finiteNonNegative(meal.kcal)
  if (!description || kcal === null) return null
  return {
    id: typeof meal.id === 'string' && meal.id ? meal.id : `m_${Math.random().toString(36).slice(2, 10)}`,
    description,
    kcal: Math.round(kcal),
  }
}

/** Normaliza um objeto habits parcial/legado, de forma defensiva. */
export function normalizeHabits(raw) {
  const habits = emptyHabits()
  if (!raw || typeof raw !== 'object') return habits

  habits.water_ml = finiteNonNegative(raw.water_ml)

  if (Array.isArray(raw.meals)) {
    const meals = raw.meals.map(normalizeMeal).filter(Boolean)
    habits.meals = meals.length > 0 ? meals : []
  }

  // Peso: 0 é tratado como "não registrado" (peso zero não é físico)
  const weight = finiteNonNegative(raw.weight_kg)
  habits.weight_kg = weight !== null && weight > 0 ? Math.round(weight * 100) / 100 : null

  for (const key of HABIT_FLAG_KEYS) {
    const flag = raw[key]
    if (flag && typeof flag === 'object') {
      habits[key] = {
        done: typeof flag.done === 'boolean' ? flag.done : null,
        note: typeof flag.note === 'string' ? flag.note : '',
      }
    }
  }

  return habits
}

/** Valores legados had_sex / took_medication (booleano antigo). */
function legacyFlag(oldValue, normalized) {
  // true legado vira done: true; false legado é ambíguo → null
  if (oldValue === true) normalized.done = true
  return normalized
}

/**
 * Escala de humor 1–6 (v4). Mapeamento por significado a partir da escala
 * antiga 1–5: só Feliz (5→6) e Disposta (4→5) sobem; Indiferente (4) é novo
 * e nunca vem de migração. Cansada/Triste/Irritada mantêm os valores 3/2/1.
 */
export const MOOD_MIGRATION = { 5: 6, 4: 5, 3: 3, 2: 2, 1: 1 }

/** Migra um humor antigo (1–5) para a escala nova (1–6). null fora da faixa. */
export function migrateMood(oldMood) {
  if (!Number.isInteger(oldMood) || oldMood < 1 || oldMood > 5) return null
  return MOOD_MIGRATION[oldMood] ?? null
}

/**
 * Normaliza um registro de daily_logs (legado ou novo) para o contrato novo,
 * sem perda: preserva notas, humor, menstruação e ciclo.
 */
export function normalizeDailyLog(raw) {
  if (!raw || typeof raw !== 'object') return null
  const date = safeDate(raw.date)
  if (!date) return null

  const habits = normalizeHabits(raw.habits)

  // Migração de campos legados (não sobrescreve valores já normalizados)
  if (raw.had_sex === true) legacyFlag(true, habits.sex)
  if (raw.took_medication === true) legacyFlag(true, habits.medication)

  // Notas antigas por hábito, se algum backup as tiver em outra chave
  if (!habits.sex.note && typeof raw.sex_note === 'string') habits.sex.note = raw.sex_note
  if (!habits.medication.note && typeof raw.medication_note === 'string') habits.medication.note = raw.medication_note

  // Humor: escala 1–6 (6 Feliz … 1 Irritada)
  const mood = Number.isInteger(raw.mood) && raw.mood >= 1 && raw.mood <= 6 ? raw.mood : null

  return {
    date,
    cycle_id: Number.isFinite(raw.cycle_id) ? raw.cycle_id : null,
    is_period_day: !!raw.is_period_day,
    mood,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    habits,
  }
}

/** Normaliza settings, preservando o que existe e completando metas de hábitos. */
export function normalizeSettings(raw) {
  const settings = { ...(raw || {}) }
  if (typeof settings.id !== 'string' || !settings.id) settings.id = 'config'

  if (!Number.isFinite(settings.average_cycle_length)) settings.average_cycle_length = 28
  if (!Number.isFinite(settings.average_period_length)) settings.average_period_length = 5
  if (typeof settings.push_enabled !== 'boolean') settings.push_enabled = false
  if (typeof settings.cycle_alert_enabled !== 'boolean') settings.cycle_alert_enabled = false
  if (typeof settings.onboarding_complete !== 'boolean') settings.onboarding_complete = false

  const waterGoal = finiteNonNegative(settings.water_goal_ml)
  settings.water_goal_ml = waterGoal !== null && waterGoal > 0 ? Math.round(waterGoal) : 2000

  const weightGoal = finiteNonNegative(settings.weight_goal_kg)
  settings.weight_goal_kg = weightGoal !== null && weightGoal > 0 ? weightGoal : null

  return settings
}

/** Total de kcal das refeições. Retorna null se refeições não registradas. */
export function totalKcal(habits) {
  if (!habits || !Array.isArray(habits.meals)) return null
  return habits.meals.reduce((sum, m) => sum + (m.kcal || 0), 0)
}

/**
 * Valor de uma métrica para agregação. Retorna null quando ausente:
 * estatísticas nunca tratam ausência como zero.
 *
 * metric: 'calories' | 'water' | 'weight' | 'exercise' | 'care' | 'medication' | 'sex' | 'mood'
 */
export function metricValue(log, metric) {
  if (!log) return null
  if (metric === 'mood') return Number.isFinite(log.mood) ? log.mood : null
  const habits = log.habits
  if (!habits) return null
  switch (metric) {
    case 'calories':
      return totalKcal(habits)
    case 'water':
      return Number.isFinite(habits.water_ml) ? habits.water_ml : null
    case 'weight':
      return Number.isFinite(habits.weight_kg) ? habits.weight_kg : null
    case 'exercise':
    case 'care':
    case 'medication':
    case 'sex':
      return typeof habits[metric]?.done === 'boolean' ? (habits[metric].done ? 1 : 0) : null
    default:
      return null
  }
}

/** Unidade exibida da métrica. */
export function metricUnit(metric) {
  switch (metric) {
    case 'calories': return 'kcal'
    case 'water': return 'ml'
    case 'weight': return 'kg'
    case 'mood': return ''
    default: return ''
  }
}
