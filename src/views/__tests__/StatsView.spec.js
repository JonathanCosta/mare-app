import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

const mockGetCyclesAsc = vi.fn()
const mockGetCycleDays = vi.fn()

vi.mock('../../composables/useDatabase', () => ({
  useDatabase: () => ({
    getCyclesAsc: mockGetCyclesAsc,
  }),
}))

vi.mock('../../composables/useCycleLogic', () => ({
  useCycleLogic: () => ({
    getCycleDays: mockGetCycleDays,
  }),
}))

vi.mock('../../utils/date', async (importOriginal) => ({
  ...(await importOriginal()),
  todayStr: () => '2025-02-05', // dia 8 do ciclo iniciado em 2025-01-29
}))

vi.mock('vue-chartjs', () => ({
  Bar: { name: 'Bar', props: ['data', 'options'], template: '<div class="mock-bar" />' },
  Line: { name: 'Line', props: ['data', 'options'], template: '<div class="mock-line" />' },
}))

import StatsView from '../StatsView.vue'

async function flush() {
  await nextTick()
  await nextTick()
}

function dayEntry(dayNumber, isPeriod, kcal) {
  return {
    dayNumber,
    is_period_day: isPeriod,
    log: { habits: { meals: [{ description: 'Refeição', kcal }] } },
  }
}

async function mountView() {
  const wrapper = mount(StatsView)
  await flush()
  await vi.waitFor(() => expect(wrapper.findComponent({ name: 'Line' }).exists()).toBe(true))
  await flush()
  return wrapper
}

describe('StatsView.vue — contagem de dias registrados', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCyclesAsc.mockResolvedValue([
      { id: 1, start_date: '2025-01-01' },
      { id: 2, start_date: '2025-01-29' },
    ])
    mockGetCycleDays.mockResolvedValue([])
  })

  it('mostra singular no painel e no resumo quando há 1 dia registrado', async () => {
    mockGetCycleDays.mockImplementation(async (id) => {
      if (id !== 1) return []
      return [dayEntry(1, true, 500)]
    })

    const wrapper = await mountView()

    expect(wrapper.text()).toContain('1 dia registrado')
    expect(wrapper.text()).not.toContain('n =')

    const options = wrapper.findComponent({ name: 'Line' }).props('options')
    expect(options.plugins.tooltip.enabled).toBe(false)

    // Explicações ficam atrás do botão de informação
    expect(wrapper.text()).not.toContain('A contagem mostra quantos dias com registro da métrica entraram no cálculo.')
    await wrapper.find('button[aria-label="Informações do resumo"]').trigger('click')
    await flush()
    expect(wrapper.text()).toContain('A contagem mostra quantos dias com registro da métrica entraram no cálculo. Dias sem registro não contam como zero.')
    expect(wrapper.find('button[aria-label="Informações do resumo"]').attributes('aria-expanded')).toBe('true')
  })

  it('usa plural no painel quando há mais de 1 dia registrado', async () => {
    mockGetCycleDays.mockImplementation(async (id) => {
      if (id !== 1) return []
      return [dayEntry(1, true, 500), dayEntry(2, true, 600)]
    })

    const wrapper = await mountView()

    expect(wrapper.text()).toContain('2 dias registrados')
    expect(wrapper.text()).not.toContain('n =')
  })
})

describe('StatsView.vue — redesenho mobile do gráfico Hábitos no ciclo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCyclesAsc.mockResolvedValue([
      { id: 1, start_date: '2025-01-01' },
      { id: 2, start_date: '2025-01-29' }, // ciclo atual (hoje = 2025-02-05, dia 8)
    ])
  })

  it('inicializa o painel no dia atual do ciclo', async () => {
    mockGetCycleDays.mockImplementation(async (id) => {
      if (id === 1) return [dayEntry(1, true, 500)]
      return [dayEntry(1, true, 600), dayEntry(8, false, 700)]
    })

    const wrapper = await mountView()
    const panel = wrapper.find('[data-test="day-panel"]')

    expect(panel.text()).toContain('Dia 8')
    expect(panel.text()).toContain('Ciclo atual: 700 kcal')
    expect(panel.text()).toContain('Média histórica: Sem registros')

    const { data } = wrapper.findComponent({ name: 'Line' }).props()
    expect(data.datasets).toHaveLength(2)
  })

  it('troca de seleção via onClick com modo index e intersect false', async () => {
    mockGetCycleDays.mockImplementation(async (id) => {
      if (id === 1) return [dayEntry(1, true, 500)]
      return [dayEntry(8, false, 700)]
    })

    const wrapper = await mountView()
    const options = wrapper.findComponent({ name: 'Line' }).props('options')
    expect(options.interaction).toEqual({ mode: 'index', intersect: false, axis: 'x' })

    const fakeChart = {
      getElementsAtEventForMode: () => [{ index: 0 }],
    }
    options.onClick({}, [], fakeChart)
    await flush()

    const panel = wrapper.find('[data-test="day-panel"]')
    expect(panel.text()).toContain('Dia 1')
    expect(panel.text()).toContain('Média histórica: 500 kcal')
    expect(panel.text()).toContain('1 dia registrado')
    expect(panel.text()).toContain('Menstruação (histórico)')
  })

  it('interruptor desligado remove o ciclo atual do gráfico e do painel', async () => {
    mockGetCycleDays.mockImplementation(async (id) => {
      if (id === 1) return [dayEntry(1, true, 500)]
      return [dayEntry(1, true, 600), dayEntry(8, false, 700)]
    })

    const wrapper = await mountView()
    const line = wrapper.findComponent({ name: 'Line' })
    expect(line.props('data').datasets).toHaveLength(2)

    const toggle = wrapper.find('input[data-test="compare-current"]')
    expect(toggle.exists()).toBe(true)
    await toggle.setValue(false)
    await flush()

    expect(wrapper.findComponent({ name: 'Line' }).props('data').datasets).toHaveLength(1)
    expect(wrapper.text()).not.toContain('Ciclo atual:')
    expect(wrapper.text()).not.toContain('Ciclo atual')

    await wrapper.find('input[data-test="compare-current"]').setValue(true)
    await flush()
    expect(wrapper.findComponent({ name: 'Line' }).props('data').datasets).toHaveLength(2)
  })

  it('não mostra interruptor nem chip do ciclo atual sem registros atuais', async () => {
    mockGetCycleDays.mockImplementation(async (id) => (id === 1 ? [dayEntry(1, true, 500)] : []))

    const wrapper = await mountView()

    expect(wrapper.find('input[data-test="compare-current"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Ciclo atual')
    expect(wrapper.find('[data-test="day-panel"]').text()).toContain('Média histórica: 500 kcal')
  })

  it('botão de informação revela as explicações do gráfico', async () => {
    mockGetCycleDays.mockImplementation(async (id) => (id === 1 ? [dayEntry(1, true, 500)] : []))
    const wrapper = await mountView()

    const button = wrapper.find('button[aria-label="Informações do gráfico"]')
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(wrapper.text()).not.toContain('As médias usam apenas dias registrados')

    await button.trigger('click')
    await flush()

    expect(button.attributes('aria-expanded')).toBe('true')
    expect(wrapper.text()).toContain('As médias usam apenas dias registrados')
  })

  it('painel do dia e contagem de dias registrados permanecem sempre visíveis', async () => {
    mockGetCycleDays.mockImplementation(async (id) => {
      if (id === 1) return [dayEntry(1, true, 500)]
      return []
    })

    const wrapper = await mountView()
    expect(wrapper.find('[data-test="day-panel"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('1 dia registrado')

    await wrapper.find('button[aria-label="Informações do gráfico"]').trigger('click')
    await flush()
    expect(wrapper.find('[data-test="day-panel"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('1 dia registrado')
  })

  it('eixo X mostra ticks apenas nos dias 1, 7, 14, 21, 28 e último dia', async () => {
    mockGetCycleDays.mockImplementation(async (id) => {
      if (id !== 1) return []
      return Array.from({ length: 30 }, (_, i) => dayEntry(i + 1, i < 4, 500 + i))
    })

    const wrapper = await mountView()
    const options = wrapper.findComponent({ name: 'Line' }).props('options')
    const callback = options.scales.x.ticks.callback

    expect(options.scales.x.ticks.maxRotation).toBe(0)
    expect(options.scales.x.ticks.autoSkip).toBe(false)
    expect(callback('Dia 1', 0)).toBe('Dia 1')
    expect(callback('Dia 2', 1)).toBe('')
    expect(callback('Dia 7', 6)).toBe('Dia 7')
    expect(callback('Dia 22', 21)).toBe('')
    expect(callback('Dia 28', 27)).toBe('Dia 28')
    expect(callback('Dia 30', 29)).toBe('Dia 30')
    expect(options.scales.y.ticks.maxTicksLimit).toBe(5)

    // Função pura exposta
    expect([...wrapper.vm.visibleTickDays(30)].sort((a, b) => a - b)).toEqual([1, 7, 14, 21, 28, 30])
    expect([...wrapper.vm.visibleTickDays(14)].sort((a, b) => a - b)).toEqual([1, 7, 14])
  })
})

describe('StatsView.vue — ajustes da validação (estado vazio, zoom, humor)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCyclesAsc.mockResolvedValue([
      { id: 1, start_date: '2025-01-01' },
      { id: 2, start_date: '2025-01-29' },
    ])
    mockGetCycleDays.mockResolvedValue([])
  })

  it('eixo Y do humor usa faixa fixa 0.5–6.5 (escala 1–6)', async () => {
    mockGetCycleDays.mockImplementation(async (id) => (id === 1 ? [dayEntry(1, true, 500)] : []))
    const wrapper = await mountView()

    // Simula a métrica de humor: a faixa é calculada pela função exposta
    expect(wrapper.vm.yAxisRange({ key: 'mood', numeric: true }, null)).toEqual({ min: 0.5, max: 6.5 })
    expect(wrapper.vm.yAxisRange({ key: 'exercise', numeric: false }, null)).toEqual({ min: 0, max: 1 })
  })

  it('eixo Y numérico ganha folga de 15% (sem zoom exagerado num ponto só)', async () => {
    mockGetCycleDays.mockImplementation(async (id) => (id === 1 ? [dayEntry(1, true, 500)] : []))
    const wrapper = await mountView()

    expect(wrapper.vm.yAxisRange({ key: 'calories', numeric: true })).toEqual({ grace: '15%' })
    expect(wrapper.vm.yAxisRange({ key: 'weight', numeric: true })).toEqual({ grace: '15%' })
  })

  it('mensagem de métrica sem registros nomeia a métrica', async () => {
    // Nenhum registro em nenhum ciclo
    mockGetCycleDays.mockResolvedValue([])
    const wrapper = mount(StatsView)
    await flush()
    await flush()

    expect(wrapper.text()).toContain('Sem registros de Calorias neste período')
    expect(wrapper.text()).toContain('Registre no Diário ou escolha outra métrica.')
  })

  it('sem ciclos completos: esconde botões de filtro e mostra nota do próximo ciclo', async () => {
    // Apenas o ciclo atual — nenhum ciclo completo
    mockGetCyclesAsc.mockResolvedValue([{ id: 2, start_date: '2025-01-29' }])
    mockGetCycleDays.mockImplementation(async (id) => (id === 2 ? [dayEntry(1, true, 500)] : []))

    const wrapper = await mountView()
    await flush()

    expect(wrapper.text()).not.toContain('Últimos 3 ciclos completos')
    expect(wrapper.text()).not.toContain('Últimos 6 ciclos completos')
    expect(wrapper.text()).toContain('A comparação com ciclos anteriores aparece aqui quando o próximo ciclo começar')
    // Gráfico do ciclo atual continua
    expect(wrapper.findComponent({ name: 'Line' }).exists()).toBe(true)
  })

  it('com ciclos completos: botões de filtro continuam visíveis', async () => {
    mockGetCycleDays.mockImplementation(async (id) => (id === 1 ? [dayEntry(1, true, 500)] : []))
    const wrapper = await mountView()

    expect(wrapper.text()).toContain('Últimos 3 ciclos completos')
    expect(wrapper.text()).toContain('Últimos 6 ciclos completos')
  })
})
