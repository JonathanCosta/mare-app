import { db } from '../db/database'
import { normalizeDailyLog } from '../domain/habits'
import { averageInterval, predictNextStart, cycleDuration, cycleEndBoundary } from '../domain/cycles'
import { diffDays, todayStr, compareDates, dateRange } from '../utils/date'

export function useCycleLogic() {
  /**
   * Previsão do próximo ciclo: média dos intervalos entre inícios mais
   * recentes (até 3 intervalos), com fallback para average_cycle_length.
   * end_date (fim da menstruação) nunca é usado como duração do ciclo.
   */
  async function predictNextCycle() {
    const cyclesAsc = await db.cycles.orderBy('start_date').toArray()
    const settings = await db.user_settings.get('config')
    const predicted = predictNextStart(cyclesAsc, settings?.average_cycle_length || 28)
    return predicted
  }

  /**
   * Informações do ciclo atual (o que contém hoje).
   * Retorna null se nenhum ciclo contém hoje.
   */
  async function getCurrentCycleInfo() {
    const cyclesAsc = await db.cycles.orderBy('start_date').toArray()
    const today = todayStr()

    let cycle = null
    let nextCycle = null
    for (let i = 0; i < cyclesAsc.length; i++) {
      if (compareDates(cyclesAsc[i].start_date, today) <= 0) {
        cycle = cyclesAsc[i]
        nextCycle = cyclesAsc[i + 1] || null
      } else {
        break
      }
    }
    if (!cycle) return null

    const dayOfCycle = diffDays(cycle.start_date, today) + 1

    const settings = await db.user_settings.get('config')
    const periodLength = settings?.average_period_length || 5

    let status = 'unknown'
    if (dayOfCycle <= periodLength) {
      status = 'menstruating'
    } else {
      status = 'mid'
    }

    let daysUntilNext = null
    if (nextCycle) {
      daysUntilNext = diffDays(today, nextCycle.start_date)
    } else if (cycle.predicted_next_start) {
      daysUntilNext = diffDays(today, cycle.predicted_next_start)
    }

    return {
      cycleId: cycle.id,
      dayOfCycle,
      daysUntilNext,
      status,
    }
  }

  /**
   * Dias de um ciclo: do start até a véspera do próximo início
   * (ou até hoje, no ciclo atual). Inclui hábitos normalizados.
   * Ciclos antigos não geram dias até hoje.
   */
  async function getCycleDays(cycleId) {
    const cyclesAsc = await db.cycles.orderBy('start_date').toArray()
    const index = cyclesAsc.findIndex(c => c.id === cycleId)
    if (index === -1) return []

    const cycle = cyclesAsc[index]
    const nextCycle = cyclesAsc[index + 1] || null

    const today = todayStr()
    const end = cycleEndBoundary(cycle, nextCycle, today)
    if (!end || compareDates(end, cycle.start_date) < 0) return []

    const logs = await db.daily_logs
      .where('cycle_id')
      .equals(cycleId)
      .toArray()
    // Mapa com normalização defensiva (registros antigos não migrados)
    const normalizedMap = new Map()
    for (const raw of logs) {
      const n = normalizeDailyLog(raw)
      if (n) normalizedMap.set(n.date, n)
    }
    const days = []
    for (const date of dateRange(cycle.start_date, end)) {
      const log = normalizedMap.get(date) || null
      days.push({
        date,
        dayNumber: diffDays(cycle.start_date, date) + 1,
        log,
        mood: log ? log.mood : null,
        is_period_day: log ? !!log.is_period_day : false,
        habits: log ? log.habits : null,
      })
    }

    return days
  }

  /** Duração corrigida de cada ciclo (intervalo entre inícios), para gráfico. */
  function cycleDurations(cyclesAsc) {
    return cyclesAsc.map((cycle, i) => ({
      cycle,
      duration: cycleDuration(cycle, cyclesAsc[i + 1] || null),
    })).filter(d => d.duration !== null)
  }

  /**
   * Retorna a predicted_next_start do último ciclo.
   */
  async function getUpcomingPrediction() {
    const lastCycle = await db.cycles.orderBy('start_date').reverse().first()
    if (!lastCycle) return null
    return lastCycle.predicted_next_start || null
  }

  return {
    predictNextCycle,
    getCurrentCycleInfo,
    getCycleDays,
    getUpcomingPrediction,
    cycleDurations,
  }
}
