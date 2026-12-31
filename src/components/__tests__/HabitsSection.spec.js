import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import HabitsSection from '../HabitsSection.vue'
import { emptyHabits } from '../../domain/habits'

function mountSection(habits = emptyHabits(), props = {}) {
  return mount(HabitsSection, {
    props: { habits, waterGoalMl: 2000, ...props },
  })
}

describe('HabitsSection.vue', () => {
  it('renderiza cartões de hábitos com labels em português (sem "Care")', () => {
    const wrapper = mountSection()
    const text = wrapper.text()
    expect(text).toContain('Água')
    expect(text).toContain('Alimentação')
    expect(text).toContain('Peso')
    expect(text).toContain('Medicação')
    expect(text).toContain('Relação sexual')
    expect(text).toContain('Autocuidado')
    expect(text).toContain('Exercício')
    expect(text).not.toContain('Care')
  })

  it('mostra meta de água das settings', () => {
    const wrapper = mountSection(emptyHabits(), { waterGoalMl: 2500 })
    expect(wrapper.text()).toContain('2500 ml')
  })

  it('primeiro +300 registra 300 a partir de 0; não ultrapassa limite visual, mas valor cresce', async () => {
    const wrapper = mountSection()
    const plus = wrapper.findAll('button').filter(b => b.text() === '+300')
    await plus[0].trigger('click')

    const emitted = wrapper.emitted('update:habits')
    expect(emitted.length).toBe(1)
    expect(emitted[0][0].water_ml).toBe(300)
  })

  it('− nunca abaixo de 0 (null parte de 0 e vira 0)', async () => {
    const wrapper = mountSection()
    const minus = wrapper.findAll('button').filter(b => b.text() === '−100')
    await minus[0].trigger('click')
    expect(wrapper.emitted('update:habits')[0][0].water_ml).toBe(0)
  })

  it('adicionar refeição: null → array; remover última: array → null', async () => {
    const wrapper = mountSection()

    await wrapper.find('input[placeholder="O que você comeu?"]').setValue('Jantar')
    await wrapper.find('input[placeholder="kcal"]').setValue('600')
    await wrapper.find('form').trigger('submit')

    const firstEmit = wrapper.emitted('update:habits')[0][0]
    expect(Array.isArray(firstEmit.meals)).toBe(true)
    expect(firstEmit.meals[0]).toMatchObject({ description: 'Jantar', kcal: 600 })
    await wrapper.setProps({ habits: firstEmit })

    // Remover a única refeição
    await wrapper.find('button[aria-label="Remover Jantar"]').trigger('click')
    const secondEmit = wrapper.emitted('update:habits')[1][0]
    expect(secondEmit.meals).toBeNull()
  })

  it('total de kcal é null quando não registrado (não mostra 0)', () => {
    const wrapper = mountSection()
    expect(wrapper.text()).toContain('Sem registro')
  })

  it('controle segmentado da flag: Não / Sim / Não registrado', async () => {
    const wrapper = mountSection()

    const careCard = wrapper.findAll('div').find(d =>
      d.classes().includes('bg-white/60') && d.text().includes('Autocuidado'))
    expect(careCard).toBeDefined()

    const simBtn = careCard.findAll('button').find(b => b.text() === 'Sim')
    const naoBtn = careCard.findAll('button').find(b => b.text() === 'Não')
    const noneBtn = careCard.findAll('button').find(b => b.text() === 'Não registrado')

    expect(simBtn.attributes('aria-pressed')).toBe('false')

    await simBtn.trigger('click')
    let emit = wrapper.emitted('update:habits')[0][0]
    expect(emit.care.done).toBe(true)
    await wrapper.setProps({ habits: emit })

    await naoBtn.trigger('click')
    emit = wrapper.emitted('update:habits')[1][0]
    expect(emit.care.done).toBe(false)
    await wrapper.setProps({ habits: emit })

    await noneBtn.trigger('click')
    emit = wrapper.emitted('update:habits')[2][0]
    expect(emit.care.done).toBeNull()
  })

  it('observação da flag é textarea sempre visível', () => {
    const wrapper = mountSection()
    const textareas = wrapper.findAll('textarea')
    expect(textareas.length).toBe(4) // uma por hábito com flag
  })

  it('peso: valor inválido (0) vira null ao registrar', async () => {
    const wrapper = mountSection()
    const weightInput = wrapper.find('input[placeholder="kg"]')
    await weightInput.setValue('0')
    await wrapper.findAll('form')[1].trigger('submit')

    const emits = wrapper.emitted('update:habits')
    expect(emits[emits.length - 1][0].weight_kg).toBeNull()
  })

  it('peso com decimal válido é emitido', async () => {
    const wrapper = mountSection()
    const weightInput = wrapper.find('input[placeholder="kg"]')
    await weightInput.setValue('61,8')
    await wrapper.findAll('form')[1].trigger('submit')

    const emits = wrapper.emitted('update:habits')
    expect(emits[emits.length - 1][0].weight_kg).toBe(61.8)
  })

  it('progresso de água: barra com role progressbar', () => {
    const wrapper = mountSection({ ...emptyHabits(), water_ml: 1000 })
    const bar = wrapper.find('[role="progressbar"]')
    expect(bar.exists()).toBe(true)
    expect(bar.attributes('aria-valuenow')).toBe('50')
  })
})
