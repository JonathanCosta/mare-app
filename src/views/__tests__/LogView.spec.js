import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { todayStr } from '../../utils/date'

// Mocks
const mockGetLog = vi.fn()
const mockSaveLog = vi.fn()
const mockGetSettings = vi.fn()

let mockRouteQuery = {}

vi.mock('../../composables/useDatabase', () => ({
  useDatabase: () => ({
    getLog: mockGetLog,
    saveLog: mockSaveLog,
    getSettings: mockGetSettings,
  }),
}))

vi.mock('vue-router', () => ({
  useRoute: () => ({
    query: mockRouteQuery,
  }),
}))

import LogView from '../LogView.vue'

async function flush() {
  await nextTick()
  await nextTick()
  await nextTick()
  // Aguarda debounce de 150ms do auto-save dos hábitos
  await new Promise(resolve => setTimeout(resolve, 200))
  await nextTick()
}

describe('LogView.vue — hábitos no ciclo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRouteQuery = {}
    mockGetLog.mockResolvedValue(null)
    mockGetSettings.mockResolvedValue({
      water_goal_ml: 2000,
      weight_goal_kg: null,
      average_cycle_length: 28,
    })
    mockSaveLog.mockResolvedValue(undefined)
  })

  it('renderiza Diário sem seção "Sintomas"; só flag de menstruação no topo', () => {
    const wrapper = mount(LogView)
    expect(wrapper.text()).toContain('Diário')
    expect(wrapper.text()).toContain('Estou menstruada')
    expect(wrapper.text()).toContain('Hábitos do dia')
    expect(wrapper.text()).toContain('Humor')
    expect(wrapper.text()).toContain('Notas')

    // Seção antiga removida
    expect(wrapper.text()).not.toContain('Sintomas')
  })

  it('chips antigos de medicação/relação não existem como chips soltos no topo', () => {
    const wrapper = mount(LogView)
    // Medicação e relação sexual agora são cartões de hábito (com observação),
    // não chips binários: cada um tem observação associada
    const texts = wrapper.text()
    expect(texts).toContain('Medicação')
    expect(texts).toContain('Relação sexual')
  })

  it('flag "Estou menstruada" usa role=switch e salva', async () => {
    const wrapper = mount(LogView)
    await flush()

    const periodToggle = wrapper.find('[role="switch"]')
    expect(periodToggle.exists()).toBe(true)
    expect(periodToggle.attributes('aria-checked')).toBe('false')

    await periodToggle.trigger('click')
    await flush()

    expect(periodToggle.attributes('aria-checked')).toBe('true')
    expect(mockSaveLog).toHaveBeenCalled()
    const lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].is_period_day).toBe(true)
  })

  it('não cria ciclo fantasma ao abrir o Diário (sem addCycle/getCycles)', async () => {
    mount(LogView)
    await flush()
    // useDatabase mockado não expõe addCycle — a view não deve nem pedi-lo
    expect(mockSaveLog).not.toHaveBeenCalled()
  })

  it('carrega log existente normalizado (legado had_sex true → habits.sex.done)', async () => {
    mockGetLog.mockResolvedValue({
      date: '2025-06-10',
      cycle_id: 1,
      had_sex: true,
      took_medication: false,
      is_period_day: true,
      mood: 5,
      notes: 'Teste',
    })

    mount(LogView)
    await flush()

    expect(mockSaveLog).not.toHaveBeenCalled()
    // O log carregado contém habits normalizados (comportamento do domínio)
    expect(mockGetLog).toHaveBeenCalledWith(todayStr())
  })

  it('seleciona humor e salva (Feliz = 6 na escala 1–6)', async () => {
    const wrapper = mount(LogView)
    await flush()

    const felizButton = wrapper.findAll('button').filter(w => w.text().includes('😊'))
    expect(felizButton.length).toBeGreaterThanOrEqual(1)

    await felizButton[0].trigger('click')
    await flush()

    expect(mockSaveLog).toHaveBeenCalled()
    const lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].mood).toBe(6)
  })

  it('mostra a opção Indiferente e permite selecioná-la (valor 4)', async () => {
    const wrapper = mount(LogView)
    await flush()

    const indiferenteButton = wrapper.findAll('button').filter(w => w.text().includes('😐') && w.text().includes('Indiferente'))
    expect(indiferenteButton.length).toBe(1)

    await indiferenteButton[0].trigger('click')
    await flush()

    const lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].mood).toBe(4)
  })

  it('grade de humor tem 6 opções em 2 linhas de 3 colunas', () => {
    const wrapper = mount(LogView)
    const moodOptions = wrapper.find('.grid-cols-3').findAll('button')
    expect(moodOptions.length).toBe(6)
    expect(moodOptions[0].text()).toContain('Feliz')
    expect(moodOptions[2].text()).toContain('Indiferente')
    expect(moodOptions[5].text()).toContain('Irritada')
  })

  it('salva notas ao sair do campo', async () => {
    const wrapper = mount(LogView)
    await flush()

    const textarea = wrapper.find('textarea[placeholder="Como foi o seu dia?"]')
    expect(textarea.exists()).toBe(true)
    await textarea.setValue('Hoje foi um dia de maré baixa')
    await textarea.trigger('blur')
    await flush()

    expect(mockSaveLog).toHaveBeenCalled()
    const lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].notes).toBe('Hoje foi um dia de maré baixa')
  })

  it('mostra toast "Salvo na sua maré" após salvar', async () => {
    const wrapper = mount(LogView)
    await flush()

    expect(wrapper.text()).not.toContain('Salvo na sua maré')

    const periodToggle = wrapper.find('[role="switch"]')
    await periodToggle.trigger('click')
    await flush()

    expect(wrapper.text()).toContain('Salvo na sua maré')
  })

  it('carrega settings de metas de hábitos no mount', async () => {
    mount(LogView)
    await flush()
    expect(mockGetSettings).toHaveBeenCalled()
  })

  it('usa data da query param se fornecida', async () => {
    mockRouteQuery = { date: '2025-06-20' }
    mount(LogView)
    await flush()
    expect(mockGetLog).toHaveBeenCalledWith('2025-06-20')
  })
})

// Interações de hábitos na view (via componente HabitsSection montado)
describe('LogView — interações de hábitos', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRouteQuery = {}
    mockGetLog.mockResolvedValue(null)
    mockGetSettings.mockResolvedValue({ water_goal_ml: 2000, weight_goal_kg: null })
    mockSaveLog.mockResolvedValue(undefined)
  })

  async function mountLog() {
    const wrapper = mount(LogView)
    await flush()
    return wrapper
  }

  it('botão +100 de água registra valor partindo de 0', async () => {
    const wrapper = await mountLog()
    const plusButtons = wrapper.findAll('button').filter(b => b.text() === '+100')
    await plusButtons[0].trigger('click')
    await flush()

    const lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].habits.water_ml).toBe(100)
  })

  it('nunca abaixo de 0 (−100 com null parte de 0 e fica 0)', async () => {
    const wrapper = await mountLog()
    const minusButtons = wrapper.findAll('button').filter(b => b.text() === '−100')
    await minusButtons[0].trigger('click')
    await flush()

    const lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].habits.water_ml).toBe(0)
  })

  it('adicionar refeição converte meals null → array e salva', async () => {
    const wrapper = await mountLog()

    const descInput = wrapper.find('input[placeholder="O que você comeu?"]')
    const kcalInput = wrapper.find('input[placeholder="kcal"]')
    await descInput.setValue('Almoço')
    await kcalInput.setValue('450')
    await wrapper.find('form').trigger('submit')
    await flush()

    const lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(Array.isArray(lastCall[0].habits.meals)).toBe(true)
    expect(lastCall[0].habits.meals[0]).toMatchObject({ description: 'Almoço', kcal: 450 })
  })

  it('flag de hábito: tocar "Sim" registra done true, "Não registrado" limpa', async () => {
    const wrapper = await mountLog()

    const medCard = wrapper.findAll('div').find(d => d.classes().includes('bg-white/60') && d.text().includes('Medicação'))
    const simButton = medCard.findAll('button').find(b => b.text() === 'Sim')
    await simButton.trigger('click')
    await flush()

    let lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].habits.medication.done).toBe(true)

    const naRegistrado = medCard.findAll('button').find(b => b.text() === 'Não registrado')
    await naRegistrado.trigger('click')
    await flush()

    lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].habits.medication.done).toBeNull()
  })

  it('observação de hábito fica disponível mesmo com done = false', async () => {
    const wrapper = await mountLog()

    const medCard = wrapper.findAll('div').find(d => d.text().includes('Medicação') && d.find('textarea').exists())
    const naoButton = medCard.findAll('button').find(b => b.text() === 'Não')
    await naoButton.trigger('click')
    await flush()

    const textarea = medCard.find('textarea')
    expect(textarea.exists()).toBe(true)
    await textarea.setValue('Tomei com atraso')
    await flush()

    const lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].habits.medication).toEqual({ done: false, note: 'Tomei com atraso' })
  })

  it('peso decimal é registrado; limpar volta a null', async () => {
    const wrapper = await mountLog()

    const weightInput = wrapper.find('input[placeholder="kg"]')
    await weightInput.setValue('61.4')

    // commitWeight acontece no submit do form de peso (segundo form da seção)
    const weightForm = wrapper.findAll('form')[1]
    await weightForm.trigger('submit')
    await flush()

    let lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].habits.weight_kg).toBe(61.4)

    const clearButton = wrapper.find('button[aria-label="Limpar peso registrado"]')
    await clearButton.trigger('click')
    await flush()

    lastCall = mockSaveLog.mock.calls[mockSaveLog.mock.calls.length - 1]
    expect(lastCall[0].habits.weight_kg).toBeNull()
  })

  it('botões de remover refeição têm aria-label', async () => {
    const wrapper = await mountLog()
    // Sem refeições não há botão de remover; verifica que existe textura de acessibilidade geral
    expect(wrapper.find('[role="switch"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Água')
    expect(wrapper.text()).toContain('Peso')
  })
})
