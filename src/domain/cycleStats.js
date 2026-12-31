import { diffDays, addDays, compareDates } from '../utils/date'
import { metricValue } from './habits'

/**
 * Estatísticas de hábitos no ciclo.
 * Agregação ignora logs sem cycle_id, fora do intervalo do ciclo
 * ou com métrica null (ausência ≠ zero).
 */

export const PERIOD_GROUPS = ['menstruacao', 'meio', 'pre']

export const PERIOD_LABELS = {
  menstruacao: 'Menstruação',
  meio: 'Meio do ciclo',
  pre: 'Pré-menstrual',
}

/**
 * Classifica um dia do ciclo (dayNumber 1-based) em um grupo de período.
 * Só faz sentido quando o próximo início é conhecido (nextStart informado).
 * periodDayNumbers: dias marcados como menstruação (têm prioridade).
 */
export function classifyPeriod(dayNumber, cycleLength, periodDayNumbers = []) {
  if (!Number.isFinite(dayNumber) || dayNumber < 1 || dayNumber > cycleLength || !Number.isFinite(cycleLength) || cycleLength < 1) return null
  if (periodDayNumbers.includes(dayNumber)) return 'menstruacao'
  const nextStartDay = cycleLength + 1 // dia do próximo início
  if (dayNumber >= nextStartDay - 7 && dayNumber < nextStartDay) return 'pre'
  return 'meio'
}

/**
 * Mapa dayNumber -> log, a partir dos logs de um ciclo.
 * Ignora logs sem métrica — mas mantém o log para n.
 */
function buildDayMap(logs) {
  const map = new Map()
  for (const log of logs) {
    if (!log || typeof log.date !== 'string') continue
    const dayNumber = log.dayNumber
    if (!Number.isFinite(dayNumber) || dayNumber < 1) continue
    map.set(dayNumber, log)
  }
  return map
}

/**
 * Agregação por dia do ciclo (Dia 1, Dia 2, ...):
 * - média histórica (apenas ciclos completos informados);
 * - série separada do ciclo atual, sem contaminar médias.
 *
 * metric: chave de métrica de habits.js
 * completedCycles: [{ cycleId, days: [{ dayNumber, is_period_day, log }] }]
 * currentCycle: mesma forma, opcional.
 */
export function aggregateByCycleDay(metric, completedCycles = [], currentCycle = null) {
  const maxDay = Math.max(
    1,
    ...completedCycles.flatMap(c => c.days.map(d => d.dayNumber)),
    ...(currentCycle ? currentCycle.days.map(d => d.dayNumber) : [0])
  )

  const history = []
  for (let day = 1; day <= maxDay; day++) {
    const values = []
    let periodCount = 0
    let periodKnown = 0
    for (const cycle of completedCycles) {
      const dayEntry = cycle.days.find(d => d.dayNumber === day)
      if (!dayEntry || !dayEntry.log) continue
      periodKnown++
      if (dayEntry.is_period_day || dayEntry.log.is_period_day) periodCount++
      const value = metricValue(dayEntry.log, metric)
      if (value !== null) values.push(value)
    }
    history.push({
      day,
      avg: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
      n: values.length,
      periodFrequency: periodKnown ? periodCount / periodKnown : null,
    })
  }

  let current = null
  if (currentCycle) {
    current = currentCycle.days.map(d => ({
      day: d.dayNumber,
      value: d.log ? metricValue(d.log, metric) : null,
      isPeriod: !!(d.is_period_day || (d.log && d.log.is_period_day)),
    }))
  }

  return { history, current }
}

/**
 * Resumo por período: { menstruacao, meio, pre } com média, n e (para flags)
 * percentual de dias "sim" entre dias registrados.
 *
 * numeric: true → média; numeric: false → percentual de done === true.
 */
export function summarizeByPeriod(metric, { numeric }, cyclesDays = []) {
  const buckets = { menstruacao: [], meio: [], pre: [] }

  for (const cycle of cyclesDays) {
    if (!cycle || !cycle.nextStart) continue // classificação exige próximo início conhecido
    const length = diffDays(cycle.startDate, cycle.nextStart)
    if (!length || length < 1) continue
    const periodDays = cycle.days.filter(d => d.is_period_day || d.log?.is_period_day).map(d => d.dayNumber)

    for (const dayEntry of cycle.days) {
      if (!dayEntry.log) continue
      const group = classifyPeriod(dayEntry.dayNumber, length, periodDays)
      if (!group) continue
      const value = metricValue(dayEntry.log, metric)
      if (value === null) continue
      buckets[group].push(value)
    }
  }

  const summary = {}
  for (const group of Object.keys(buckets)) {
    const values = buckets[group]
    if (values.length === 0) {
      summary[group] = { avg: null, pct: null, n: 0 }
      continue
    }
    if (numeric) {
      summary[group] = { avg: values.reduce((a, b) => a + b, 0) / values.length, pct: null, n: values.length }
    } else {
      const yes = values.filter(v => v === 1).length
      summary[group] = { avg: null, pct: (yes / values.length) * 100, n: values.length }
    }
  }
  return summary
}
