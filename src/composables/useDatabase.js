import { db } from '../db/database'
import { normalizeDailyLog, normalizeSettings } from '../domain/habits'
import { addDays, todayStr, diffDays, compareDates } from '../utils/date'
import { findCycleForDate } from '../domain/cycles'

export function useDatabase() {
  async function getSettings() {
    const raw = await db.user_settings.get('config')
    return raw ? normalizeSettings(raw) : raw
  }

  async function updateSettings(settings) {
    const existing = (await getSettings()) || {}
    await db.user_settings.put(normalizeSettings({ id: 'config', ...existing, ...settings }))
  }

  async function getCycles() {
    return await db.cycles.orderBy('start_date').reverse().toArray()
  }

  /** Ciclos em ordem cronológica (start_date ASC). */
  async function getCyclesAsc() {
    return await db.cycles.orderBy('start_date').toArray()
  }

  async function addCycle(startDate) {
    const settings = await getSettings()
    const predictedNext = addDays(startDate, settings?.average_cycle_length || 28)

    const id = await db.cycles.add({
      start_date: startDate,
      predicted_next_start: predictedNext,
    })

    // Registros já existentes a partir deste início (ex.: hábitos lançados
    // antes de marcar a menstruação) passam a pertencer ao novo ciclo,
    // até a véspera do ciclo seguinte, se houver.
    const cyclesAsc = await getCyclesAsc()
    const nextCycle = cyclesAsc.find(c => compareDates(c.start_date, startDate) > 0)
    const logs = await db.daily_logs.toArray()
    for (const log of logs) {
      if (compareDates(log.date, startDate) >= 0 &&
        (!nextCycle || compareDates(log.date, nextCycle.start_date) < 0) &&
        log.cycle_id !== id) {
        await db.daily_logs.update(log.date, { cycle_id: id })
      }
    }
    return id
  }

  async function closeCycle(id, endDate) {
    await db.cycles.update(id, { end_date: endDate })
  }

  async function getLog(date) {
    const raw = await db.daily_logs.get(date)
    return raw ? normalizeDailyLog(raw) : null
  }

  async function findActiveCycle() {
    const cycles = await db.cycles.orderBy('start_date').reverse().toArray()
    return cycles.find(c => !c.end_date) || null
  }

  async function autoCloseCycle(cycleId) {
    const cycle = await db.cycles.get(cycleId)
    if (!cycle || cycle.end_date) return

    const logs = await db.daily_logs
      .where('cycle_id')
      .equals(cycleId)
      .toArray()

    const periodDays = logs
      .filter(l => l.is_period_day)
      .sort((a, b) => b.date.localeCompare(a.date))

    if (periodDays.length === 0) return

    const today = todayStr()
    const daysSince = diffDays(periodDays[0].date, today)

    if (daysSince !== null && daysSince >= 10) {
      await db.cycles.update(cycleId, { end_date: periodDays[0].date })
    }
  }

  /**
   * Associa o log a um ciclo por contenção de data
   * (start_date <= date < próximo start_date).
   * Retorna o cycle_id ou null — nunca cria ciclo fantasma.
   */
  async function resolveCycleId(date, isPeriodDay) {
    const cyclesAsc = await getCyclesAsc()
    const containedId = findCycleForDate(cyclesAsc, date)

    if (!isPeriodDay) return containedId
    if (!containedId) return await addCycle(date)

    const containedIndex = cyclesAsc.findIndex(c => c.id === containedId)
    const contained = cyclesAsc[containedIndex]
    const hasNextCycle = containedIndex < cyclesAsc.length - 1

    // Edição histórica dentro de um ciclo já encerrado pelo próximo início.
    if (hasNextCycle) return containedId

    // No ciclo mais recente, uma nova menstruação bem depois do início e
    // afastada do último dia menstrual registrado abre o próximo ciclo.
    // Sem isso, o ciclo atual nunca viraria, pois toda data futura está
    // formalmente contida nele enquanto não existe um próximo início.
    const daysSinceStart = diffDays(contained.start_date, date)
    if (daysSinceStart === null || daysSinceStart < 15) return containedId

    const cycleLogs = await db.daily_logs
      .where('cycle_id')
      .equals(containedId)
      .toArray()
    const previousPeriodDates = cycleLogs
      .filter(log => log.is_period_day && compareDates(log.date, date) < 0)
      .map(log => log.date)
      .sort()
    const lastPeriodDate = previousPeriodDates[previousPeriodDates.length - 1]
    if (!lastPeriodDate || diffDays(lastPeriodDate, date) >= 7) {
      return await addCycle(date)
    }
    return containedId
  }

  async function saveLog(entry) {
    const normalized = normalizeDailyLog({ ...entry })
    if (!normalized) throw new Error('Registro inválido: data ausente ou malformada')

    normalized.cycle_id = await resolveCycleId(normalized.date, normalized.is_period_day)

    await db.daily_logs.put(normalized)

    if (normalized.cycle_id) {
      await autoCloseCycle(normalized.cycle_id)
    }
    return normalized
  }

  async function getLogsByCycle(cycleId) {
    const logs = await db.daily_logs
      .where('cycle_id')
      .equals(cycleId)
      .sortBy('date')
    return logs.map(normalizeDailyLog).filter(Boolean)
  }

  return {
    getSettings,
    updateSettings,
    getCycles,
    getCyclesAsc,
    addCycle,
    closeCycle,
    findActiveCycle,
    autoCloseCycle,
    getLog,
    saveLog,
    getLogsByCycle,
    resolveCycleId,
  }
}
