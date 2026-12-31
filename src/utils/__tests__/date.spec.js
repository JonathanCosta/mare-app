import { describe, it, expect } from 'vitest'
import { todayStr, addDays, diffDays, isValidDate, dateRange, compareDates, parseBrDate, formatBrDate, maskBrDate } from '../date'

describe('utils/date — datas locais de calendário', () => {
  it('todayStr retorna a data local em YYYY-MM-DD', () => {
    const now = new Date()
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    expect(todayStr()).toBe(expected)
  })

  it('addDays soma dias sem deslocamento por fuso', () => {
    expect(addDays('2025-01-01', 1)).toBe('2025-01-02')
    expect(addDays('2025-01-31', 1)).toBe('2025-02-01')
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29') // bissexto
    expect(addDays('2025-12-31', 1)).toBe('2026-01-01')
  })

  it('addDays com dias negativos', () => {
    expect(addDays('2025-03-01', -1)).toBe('2025-02-28')
  })

  it('diffDays calcula dias de calendário entre datas', () => {
    expect(diffDays('2025-01-01', '2025-01-15')).toBe(14)
    expect(diffDays('2025-01-15', '2025-01-01')).toBe(-14)
    expect(diffDays('2025-01-01', '2025-01-01')).toBe(0)
  })

  it('diffDays não sofre deslocamento de 1h por fuso (brasil, UTC-3)', () => {
    // Diferença de exatamente 30 dias completos, não 29.96
    expect(diffDays('2025-01-01', '2025-01-31')).toBe(30)
  })

  it('isValidDate rejeita datas malformadas e impossíveis', () => {
    expect(isValidDate('2025-01-01')).toBe(true)
    expect(isValidDate('2025-02-30')).toBe(false)
    expect(isValidDate('2025-13-01')).toBe(false)
    expect(isValidDate('não-é-data')).toBe(false)
    expect(isValidDate('')).toBe(false)
    expect(isValidDate(null)).toBe(false)
    expect(isValidDate('2025-1-1')).toBe(false)
  })

  it('dateRange gera intervalo inclusivo', () => {
    expect(dateRange('2025-01-01', '2025-01-03')).toEqual(['2025-01-01', '2025-01-02', '2025-01-03'])
    expect(dateRange('2025-01-05', '2025-01-01')).toEqual([])
  })

  it('compareDates ordena lexicograficamente', () => {
    expect(compareDates('2025-01-01', '2025-01-02')).toBeLessThan(0)
    expect(compareDates('2025-01-02', '2025-01-02')).toBe(0)
    expect(compareDates('2025-02-01', '2025-01-02')).toBeGreaterThan(0)
  })

  describe('datas pt-BR (dd/mm/aaaa)', () => {
    it('parseBrDate converte dd/mm/aaaa para ISO', () => {
      expect(parseBrDate('01/02/2025')).toBe('2025-02-01')
      expect(parseBrDate('31/12/1999')).toBe('1999-12-31')
    })

    it('parseBrDate aceita colagem sem barras', () => {
      expect(parseBrDate('01022025')).toBe('2025-02-01')
    })

    it('parseBrDate aceita 29/02 em ano bissexto e rejeita em ano comum', () => {
      expect(parseBrDate('29/02/2024')).toBe('2024-02-29')
      expect(parseBrDate('29/02/2025')).toBeNull()
    })

    it('parseBrDate rejeita datas inválidas', () => {
      expect(parseBrDate('31/02/2025')).toBeNull()
      expect(parseBrDate('00/01/2025')).toBeNull()
      expect(parseBrDate('15/13/2025')).toBeNull()
      expect(parseBrDate('01/02/25')).toBeNull()
      expect(parseBrDate('')).toBeNull()
      expect(parseBrDate(null)).toBeNull()
    })

    it('formatBrDate formata ISO como dd/mm/aaaa', () => {
      expect(formatBrDate('2025-02-01')).toBe('01/02/2025')
      expect(formatBrDate('2024-02-29')).toBe('29/02/2024')
      expect(formatBrDate('2025-02-30')).toBeNull()
    })

    it('maskBrDate insere barras e limita a 8 dígitos', () => {
      expect(maskBrDate('01')).toBe('01')
      expect(maskBrDate('0102')).toBe('01/02')
      expect(maskBrDate('01022025')).toBe('01/02/2025')
      expect(maskBrDate('01/02/2025')).toBe('01/02/2025')
      expect(maskBrDate('010220259999')).toBe('01/02/2025')
      expect(maskBrDate('')).toBe('')
    })
  })
})
