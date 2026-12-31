/**
 * Utilitários de data local de calendário (YYYY-MM-DD).
 * Todas as operações trabalham com strings de calendário e não
 * dependem de fuso horário: evita o deslocamento de dia que
 * `new Date().toISOString().split('T')[0]` causa à noite no Brasil.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Converte 'YYYY-MM-DD' em partes numéricas. Retorna null se inválido. */
function parseParts(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) return null
  const [y, m, d] = dateStr.split('-').map(Number)
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  // Validação de calendário real (ex.: rejeita 2025-02-30)
  const probe = new Date(Date.UTC(y, m - 1, d))
  if (probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null
  return { y, m, d }
}

/** Data de hoje no fuso local, em 'YYYY-MM-DD'. */
export function todayStr() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Valida e retorna a própria string se for uma data de calendário válida. */
export function isValidDate(dateStr) {
  return parseParts(dateStr) !== null
}

/** Normaliza/valida: retorna a string ou null. */
export function safeDate(dateStr) {
  return parseParts(dateStr) ? dateStr : null
}

/**
 * Máscara de digitação para dd/mm/aaaa: mantém apenas dígitos (até 8) e
 * insere as barras nas posições certas. Aceita entrada colada com ou sem
 * barras. Retorna string sempre no formato parcial/total dd/mm/aaaa.
 */
export function maskBrDate(input) {
  const digits = String(input ?? '').replace(/\D/g, '').slice(0, 8)
  const parts = [
    digits.slice(0, 2),
    digits.length > 2 ? digits.slice(2, 4) : '',
    digits.length > 4 ? digits.slice(4, 8) : '',
  ].filter(Boolean)
  return parts.join('/')
}

/** Converte 'dd/mm/aaaa' (com ou sem barras) em 'YYYY-MM-DD'. null se inválido. */
export function parseBrDate(str) {
  if (typeof str !== 'string') return null
  const digits = str.replace(/\D/g, '')
  if (digits.length !== 8) return null
  const d = digits.slice(0, 2)
  const m = digits.slice(2, 4)
  const y = digits.slice(4, 8)
  const iso = `${y}-${m}-${d}`
  return isValidDate(iso) ? iso : null
}

/** Formata 'YYYY-MM-DD' como dd/mm/aaaa. null se inválido. */
export function formatBrDate(dateStr) {
  const parts = parseParts(dateStr)
  if (!parts) return null
  const dd = String(parts.d).padStart(2, '0')
  const mm = String(parts.m).padStart(2, '0')
  return `${dd}/${mm}/${parts.y}`
}

/**
 * Soma `days` dias de calendário a 'YYYY-MM-DD' sem deslocamento por fuso.
 */
export function addDays(dateStr, days) {
  const parts = parseParts(dateStr)
  if (!parts) return null
  const { y, m, d } = parts
  const base = new Date(Date.UTC(y, m - 1, d))
  base.setUTCDate(base.getUTCDate() + days)
  const yy = base.getUTCFullYear()
  const mm = String(base.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(base.getUTCDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

/**
 * Número de dias de calendário entre duas datas (b - a), sem fuso.
 */
export function diffDays(a, b) {
  const pa = parseParts(a)
  const pb = parseParts(b)
  if (!pa || !pb) return null
  const ta = Date.UTC(pa.y, pa.m - 1, pa.d)
  const tb = Date.UTC(pb.y, pb.m - 1, pb.d)
  return Math.round((tb - ta) / (1000 * 60 * 60 * 24))
}

/**
 * Comparação lexicográfica de 'YYYY-MM-DD' (funciona por causa do formato).
 * Retorna <0, 0 ou >0.
 */
export function compareDates(a, b) {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** Cria uma lista de datas de start até end (inclusive), em ordem crescente. */
export function dateRange(start, end) {
  const out = []
  let cur = start
  while (cur !== null && end !== null && compareDates(cur, end) <= 0) {
    out.push(cur)
    cur = addDays(cur, 1)
  }
  return out
}
