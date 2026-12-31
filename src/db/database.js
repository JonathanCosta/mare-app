import Dexie from 'dexie'
import { normalizeDailyLog, normalizeSettings, migrateMood } from '../domain/habits'

const db = new Dexie('CycleAppDB')

db.version(1).stores({
  user_settings: 'id',
  cycles: '++id, start_date, end_date',
  daily_logs: 'date, cycle_id, mood',
})

db.version(2).stores({
  user_settings: 'id',
  cycles: '++id, start_date, end_date',
  daily_logs: 'date, cycle_id, mood, is_period_day',
})

// v3: hábitos no ciclo. Mesmos stores; o upgrade normaliza os registros
// antigos (had_sex / took_medication) para habits, sem perda de dados.
db.version(3).stores({
  user_settings: 'id',
  cycles: '++id, start_date, end_date',
  daily_logs: 'date, cycle_id, mood, is_period_day',
}).upgrade(async (tx) => {
  const settings = await tx.table('user_settings').get('config')
  if (settings) {
    await tx.table('user_settings').put(normalizeSettings(settings))
  }

  const logs = await tx.table('daily_logs').toArray()
  const normalized = logs
    .map(normalizeDailyLog)
    .filter(Boolean)
  if (normalized.length > 0) {
    await tx.table('daily_logs').clear()
    await tx.table('daily_logs').bulkPut(normalized)
  }
})

// v4: escala de humor 1–6 (nova opção "Indiferente"). Mesmos stores; o
// upgrade aplica o mapeamento por significado (5→6, 4→5; demais mantêm) e
// normaliza o resto como a v3 faz.
db.version(4).stores({
  user_settings: 'id',
  cycles: '++id, start_date, end_date',
  daily_logs: 'date, cycle_id, mood, is_period_day',
}).upgrade(async (tx) => {
  const settings = await tx.table('user_settings').get('config')
  if (settings) {
    await tx.table('user_settings').put(normalizeSettings(settings))
  }

  const logs = await tx.table('daily_logs').toArray()
  const normalized = logs
    .map((log) => {
      if (!log || typeof log !== 'object') return log
      const migrated = migrateMood(log.mood)
      return migrated !== null ? { ...log, mood: migrated } : log
    })
    .map(normalizeDailyLog)
    .filter(Boolean)
  if (normalized.length > 0) {
    await tx.table('daily_logs').clear()
    await tx.table('daily_logs').bulkPut(normalized)
  }
})

db.on('populate', () => {
  db.user_settings.add({
    id: 'config',
    average_cycle_length: 28,
    average_period_length: 5,
    push_enabled: false,
    onboarding_complete: false,
    water_goal_ml: 2000,
    weight_goal_kg: null,
  })
})

export { db }
