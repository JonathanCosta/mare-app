import { db } from '../db/database'
import { normalizeDailyLog, normalizeSettings, migrateMood } from '../domain/habits'
import { isValidDate, todayStr } from '../utils/date'

export function useBackup() {
  /**
   * Exporta todos os dados do banco para um arquivo JSON (versão 3,
   * registros normalizados — humor na escala 1–6). Dispara o download via Blob.
   */
  async function exportData() {
    const user_settings = await db.user_settings.toArray()
    const cycles = await db.cycles.toArray()
    const daily_logs = (await db.daily_logs.toArray())
      .map(normalizeDailyLog)
      .filter(Boolean)

    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      data: {
        user_settings: user_settings.map(normalizeSettings),
        cycles,
        daily_logs,
      },
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    })

    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `mare-backup-${todayStr()}.json`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }

  /** Valida um ciclo do backup. */
  function validateCycle(cycle) {
    return (
      cycle &&
      typeof cycle === 'object' &&
      typeof cycle.id === 'number' &&
      isValidDate(cycle.start_date) &&
      (cycle.end_date === null || cycle.end_date === undefined || isValidDate(cycle.end_date))
    )
  }

  /** Valida estrutura/tipos/faixas de um backup antes de tocar no banco. */
  function validatePayload(payload) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Estrutura de backup inválida. Verifique o arquivo.')
    }
    if (payload.version !== 1 && payload.version !== 2 && payload.version !== 3) {
      throw new Error('Versão de backup não suportada. Aceito apenas versão 1, 2 ou 3.')
    }
    const data = payload.data
    if (!data || typeof data !== 'object' ||
      !Array.isArray(data.user_settings) ||
      !Array.isArray(data.cycles) ||
      !Array.isArray(data.daily_logs)) {
      throw new Error('Dados corrompidos. O backup deve conter as 3 tabelas.')
    }

    const settingIds = new Set()
    for (const settings of data.user_settings) {
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
        throw new Error('Backup inválido: configurações corrompidas.')
      }
      const id = settings.id ?? 'config'
      if (typeof id !== 'string' || settingIds.has(id)) {
        throw new Error('Backup inválido: configurações duplicadas.')
      }
      settingIds.add(id)
      for (const key of ['average_cycle_length', 'average_period_length', 'water_goal_ml', 'weight_goal_kg']) {
        const value = settings[key]
        if (value !== null && value !== undefined && (!Number.isFinite(value) || value < 0)) {
          throw new Error('Backup inválido: configuração numérica fora da faixa.')
        }
      }
    }

    const cycleIds = new Set()
    const cycleStarts = new Set()
    for (const cycle of data.cycles) {
      if (!validateCycle(cycle) ||
        cycleIds.has(cycle.id) ||
        cycleStarts.has(cycle.start_date) ||
        (cycle.predicted_next_start !== null && cycle.predicted_next_start !== undefined && !isValidDate(cycle.predicted_next_start))) {
        throw new Error('Backup inválido: ciclo com dados corrompidos.')
      }
      cycleIds.add(cycle.id)
      cycleStarts.add(cycle.start_date)
    }

    const logDates = new Set()
    for (const log of data.daily_logs) {
      if (!log || typeof log !== 'object' || !isValidDate(log.date) || logDates.has(log.date)) {
        throw new Error('Backup inválido: registro com data inválida ou duplicada.')
      }
      logDates.add(log.date)
      if (log.cycle_id !== null && log.cycle_id !== undefined && !Number.isFinite(log.cycle_id)) {
        throw new Error('Backup inválido: registro com ciclo corrompido.')
      }
      if (log.notes !== null && log.notes !== undefined && typeof log.notes !== 'string') {
        throw new Error('Backup inválido: notas corrompidas.')
      }
      if (log.mood !== null && log.mood !== undefined &&
        (!Number.isInteger(log.mood) || log.mood < 1 ||
          log.mood > (payload.version >= 3 ? 6 : 5))) {
        throw new Error(
          payload.version >= 3
            ? 'Backup inválido: humor fora da faixa 1–6.'
            : 'Backup inválido: humor fora da faixa 1–5.'
        )
      }
      if (log.habits !== undefined && log.habits !== null) {
        const habits = log.habits
        if (typeof habits !== 'object' || Array.isArray(habits)) {
          throw new Error('Backup inválido: hábitos corrompidos.')
        }
        for (const key of ['water_ml', 'weight_kg']) {
          const value = habits[key]
          if (value !== null && value !== undefined && (!Number.isFinite(value) || value < 0)) {
            throw new Error('Backup inválido: hábito numérico fora da faixa.')
          }
        }
        if (habits.meals !== null && habits.meals !== undefined) {
          if (!Array.isArray(habits.meals) || habits.meals.some(meal =>
            !meal || typeof meal !== 'object' ||
            typeof meal.description !== 'string' || !meal.description.trim() ||
            !Number.isFinite(meal.kcal) || meal.kcal < 0)) {
            throw new Error('Backup inválido: refeições corrompidas.')
          }
        }
        for (const key of ['medication', 'sex', 'care', 'exercise']) {
          const flag = habits[key]
          if (flag !== null && flag !== undefined &&
            (typeof flag !== 'object' || Array.isArray(flag) ||
             (flag.done !== null && flag.done !== undefined && typeof flag.done !== 'boolean') ||
             (flag.note !== null && flag.note !== undefined && typeof flag.note !== 'string'))) {
            throw new Error('Backup inválido: hábito com flag corrompida.')
          }
        }
      }
    }

    return { data, version: payload.version }
  }

  /**
   * Importa backup v1, v2 ou v3. Valida tudo antes de apagar qualquer coisa;
   * em v1/v2 migra o humor antigo (1–5) para a escala 1–6 pelo mapeamento por
   * significado (5→6, 4→5; demais mantêm); normaliza registros legados;
   * só então substitui em transação.
   * O caller deve pedir confirmação à usuária antes de chamar.
   */
  async function importData(file) {
    const text = await file.text()
    let payload
    try {
      payload = JSON.parse(text)
    } catch {
      throw new Error('Arquivo inválido. Não foi possível fazer o parse do JSON.')
    }

    const { data, version } = validatePayload(payload)

    const settings = data.user_settings
      .filter(s => s && typeof s === 'object')
      .map(normalizeSettings)

    const cycles = data.cycles.map(c => ({
      id: c.id,
      start_date: c.start_date,
      end_date: c.end_date ?? null,
      predicted_next_start: c.predicted_next_start ?? null,
    }))

    const logs = data.daily_logs
      .map((log) => {
        if (!log || typeof log !== 'object' || version >= 3) return log
        const migrated = migrateMood(log.mood)
        return migrated !== null ? { ...log, mood: migrated } : log
      })
      .map(normalizeDailyLog)
      .filter(Boolean)

    await db.transaction('rw', db.user_settings, db.cycles, db.daily_logs, async () => {
      await db.user_settings.clear()
      await db.cycles.clear()
      await db.daily_logs.clear()

      if (settings.length > 0) await db.user_settings.bulkAdd(settings)
      if (cycles.length > 0) await db.cycles.bulkAdd(cycles)
      if (logs.length > 0) await db.daily_logs.bulkPut(logs)
    })
  }

  return {
    exportData,
    importData,
    validatePayload,
  }
}
