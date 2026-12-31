import { diffDays, addDays, compareDates, isValidDate, todayStr } from '../utils/date'

/**
 * Fronteira de ciclo:
 * - end_date significa FIM DA MENSTRUAÇÃO, nunca fim do ciclo.
 * - Duração de ciclo completo = início do próximo − início deste.
 * - Um log pertence ao ciclo cujo start_date <= date < próximo start_date.
 */

/**
 * Duração do ciclo em dias, pelo intervalo entre inícios.
 * Retorna null se não houver próximo início conhecido.
 */
export function cycleDuration(cycle, nextCycle) {
  if (!cycle || !nextCycle || !isValidDate(cycle.start_date) || !isValidDate(nextCycle.start_date)) return null
  return diffDays(cycle.start_date, nextCycle.start_date)
}

/**
 * Associa uma data ao ciclo por contenção: start_date <= date < próximo start_date.
 * cycles: array ordenado por start_date ASC. Retorna o id ou null.
 */
export function findCycleForDate(cycles, date) {
  if (!isValidDate(date) || !Array.isArray(cycles)) return null
  for (let i = 0; i < cycles.length; i++) {
    const c = cycles[i]
    if (!isValidDate(c.start_date)) continue
    const nextStart = cycles[i + 1]?.start_date
    if (compareDates(date, c.start_date) < 0) break
    const contained = compareDates(date, c.start_date) >= 0 && (!isValidDate(nextStart) || compareDates(date, nextStart) < 0)
    if (contained) return c.id
  }
  return null
}

/**
 * Média dos intervalos entre inícios mais recentes (até 3), em dias.
 * cycles ordenado por start_date ASC. Fallback em fallbackLength.
 */
export function averageInterval(cyclesAsc, fallbackLength = 28) {
  const valid = (cyclesAsc || []).filter(c => isValidDate(c.start_date))
  const intervals = []
  for (let i = 1; i < valid.length; i++) {
    const d = diffDays(valid[i - 1].start_date, valid[i].start_date)
    if (d !== null && d > 0 && d <= 90) intervals.push(d)
  }
  const recent = intervals.slice(-3)
  if (recent.length === 0) return Number.isFinite(fallbackLength) && fallbackLength > 0 ? fallbackLength : 28
  return Math.round(recent.reduce((a, b) => a + b, 0) / recent.length)
}

/**
 * Previsão do próximo início: último início conhecido + média de intervalos
 * (até 3 intervalos entre inícios, fallback para average_cycle_length).
 * Retorna 'YYYY-MM-DD' ou null.
 */
export function predictNextStart(cyclesAsc, fallbackLength = 28) {
  const valid = (cyclesAsc || []).filter(c => isValidDate(c.start_date))
  if (valid.length === 0) return null
  const last = valid[valid.length - 1]
  const avg = averageInterval(valid, fallbackLength)
  return addDays(last.start_date, avg)
}

/**
 * Último dia pertencente a um ciclo para exibição/estatísticas:
 * - ciclo antigo: véspera do próximo início;
 * - ciclo atual: hoje.
 * Retorna a data limite ou null.
 */
export function cycleEndBoundary(cycle, nextCycle, today = todayStr()) {
  const nextStart = nextCycle && isValidDate(nextCycle.start_date) ? nextCycle.start_date : null
  if (nextStart) {
    const lastDay = addDays(nextStart, -1)
    // Nunca extrapola além de hoje (registro não pode vir do futuro)
    return compareDates(lastDay, today) < 0 ? lastDay : today
  }
  return isValidDate(today) ? today : null
}
