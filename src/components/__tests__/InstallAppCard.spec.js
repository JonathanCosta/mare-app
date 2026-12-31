import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import InstallAppCard from '../InstallAppCard.vue'

function mockMatchMedia(matches) {
  const listeners = new Set()
  const query = {
    matches,
    addEventListener: vi.fn((_, cb) => listeners.add(cb)),
    removeEventListener: vi.fn((_, cb) => listeners.delete(cb)),
  }
  window.matchMedia = vi.fn(() => query)
  return query
}

function mockUserAgent(userAgent, platform = 'iPhone', maxTouchPoints = 5) {
  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: userAgent,
  })
  Object.defineProperty(navigator, 'platform', {
    configurable: true,
    value: platform,
  })
  Object.defineProperty(navigator, 'maxTouchPoints', {
    configurable: true,
    value: maxTouchPoints,
  })
}

describe('InstallAppCard.vue', () => {
  const originalUA = navigator.userAgent
  const originalPlatform = navigator.platform
  const originalTouch = navigator.maxTouchPoints

  beforeEach(() => {
    mockMatchMedia(false)
    mockUserAgent(
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
      'Linux x86_64',
      0
    )
    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      value: undefined,
    })
  })

  afterEach(() => {
    mockUserAgent(originalUA, originalPlatform, originalTouch)
    vi.restoreAllMocks()
  })

  it('mostra botão e instala usando beforeinstallprompt', async () => {
    const wrapper = mount(InstallAppCard)
    expect(wrapper.text()).not.toContain('Instalar a Maré')

    const prompt = vi.fn().mockResolvedValue(undefined)
    const event = new Event('beforeinstallprompt', { cancelable: true })
    event.prompt = prompt
    event.userChoice = Promise.resolve({ outcome: 'accepted' })
    window.dispatchEvent(event)
    await nextTick()

    expect(event.defaultPrevented).toBe(true)
    const button = wrapper.find('button')
    expect(button.exists()).toBe(true)
    expect(button.text()).toBe('Instalar a Maré')

    await button.trigger('click')
    await flushPromises()

    expect(prompt).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('Aplicativo instalado')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('modo standalone mostra estado instalado sem botão', () => {
    mockMatchMedia(true)
    const wrapper = mount(InstallAppCard)
    expect(wrapper.text()).toContain('Aplicativo instalado')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('iOS mostra instruções de Compartilhar → Adicionar à Tela de Início', () => {
    mockUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    )
    const wrapper = mount(InstallAppCard)
    const text = wrapper.text()
    expect(text).toContain('Compartilhar')
    expect(text).toContain('Adicionar à Tela de Início')
    expect(text).toContain('Adicionar')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('sem prompt disponível mostra orientação de menu e não botão morto', () => {
    const wrapper = mount(InstallAppCard)
    const text = wrapper.text()
    expect(wrapper.find('button').exists()).toBe(false)
    expect(text).toContain('Instalar aplicativo')
    expect(text).toContain('Adicionar à tela inicial')
    expect(text).toContain('Procure')
    expect(text).toContain('menu do seu navegador')
  })

  it('remove listeners ao desmontar', async () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const wrapper = mount(InstallAppCard)
    wrapper.unmount()

    expect(removeSpy).toHaveBeenCalledWith('beforeinstallprompt', expect.any(Function))
    expect(removeSpy).toHaveBeenCalledWith('appinstalled', expect.any(Function))
  })
})
