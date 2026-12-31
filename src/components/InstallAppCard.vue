<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'

const deferredPrompt = shallowRef(null)
const installed = ref(false)
const installing = ref(false)
const statusMessage = ref('')

let standaloneQuery = null

const isIOS = computed(() => {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const platform = navigator.platform || ''
  const isAppleTouchDevice =
    /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return isAppleTouchDevice
})

const hasPrompt = computed(() => Boolean(deferredPrompt.value))

function detectStandalone() {
  if (typeof window === 'undefined') return false
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  return mediaMatch || navigator.standalone === true
}

function handleBeforeInstallPrompt(event) {
  event.preventDefault()
  deferredPrompt.value = event
}

function handleAppInstalled() {
  deferredPrompt.value = null
  installed.value = true
  statusMessage.value = 'Aplicativo instalado'
}

function handleDisplayModeChange(event) {
  if (event.matches) {
    deferredPrompt.value = null
    installed.value = true
  }
}

async function installApp() {
  const promptEvent = deferredPrompt.value
  if (!promptEvent || installing.value) return

  installing.value = true
  statusMessage.value = ''

  try {
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    if (choice?.outcome === 'accepted') {
      installed.value = true
      statusMessage.value = 'Aplicativo instalado'
    } else {
      statusMessage.value =
        'Instalação cancelada. Você pode procurar “Instalar aplicativo” no menu do navegador ou, no celular, “Adicionar à tela inicial”.'
    }
  } catch (err) {
    console.error('[InstallAppCard] Erro ao solicitar instalação:', err)
    statusMessage.value =
      'Não foi possível abrir a instalação. Procure “Instalar aplicativo” no menu do navegador ou, no celular, “Adicionar à tela inicial”.'
  } finally {
    deferredPrompt.value = null
    installing.value = false
  }
}

installed.value = detectStandalone()

onMounted(() => {

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
  window.addEventListener('appinstalled', handleAppInstalled)

  if (typeof window.matchMedia === 'function') {
    standaloneQuery = window.matchMedia('(display-mode: standalone)')
    if (standaloneQuery?.addEventListener) {
      standaloneQuery.addEventListener('change', handleDisplayModeChange)
    }
  }
})

onUnmounted(() => {
  window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
  window.removeEventListener('appinstalled', handleAppInstalled)
  if (standaloneQuery?.removeEventListener) {
    standaloneQuery.removeEventListener('change', handleDisplayModeChange)
  }
  standaloneQuery = null
})
</script>

<template>
  <section class="bg-white/50 rounded-2xl p-5 shadow-sm mb-4">
    <h2 class="text-lg font-semibold text-ocean-deep mb-2">Aplicativo</h2>
    <p class="text-ocean-deep/70 text-sm mb-4">
      Instale a Maré para abrir como app e usar offline. Seus dados continuam no aparelho.
    </p>

    <!-- Estado instalado (standalone ou após instalar) -->
    <div
      v-if="installed"
      role="status"
      aria-live="polite"
      class="flex items-center gap-2 rounded-xl bg-aqua-calm/15 px-4 py-3 text-aqua-calm"
    >
      <span aria-hidden="true">✓</span>
      <span class="font-medium">Aplicativo instalado</span>
    </div>

    <!-- iOS/iPadOS: sem beforeinstallprompt -->
    <div v-else-if="isIOS" class="rounded-xl bg-sand-light p-4 text-sm text-ocean-deep/80">
      <p class="font-medium text-ocean-deep mb-2">Para instalar no iPhone ou iPad:</p>
      <ol class="list-decimal list-inside space-y-1">
        <li>Toque em <span class="font-medium">Compartilhar</span></li>
        <li>Escolha <span class="font-medium">Adicionar à Tela de Início</span></li>
        <li>Toque em <span class="font-medium">Adicionar</span></li>
      </ol>
    </div>

    <!-- Prompt nativo disponível -->
    <div v-else-if="hasPrompt">
      <button
        type="button"
        :disabled="installing"
        @click="installApp"
        class="w-full py-4 rounded-xl text-center font-medium transition-colors bg-aqua-calm text-white hover:bg-aqua-calm/90 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua-calm"
      >
        {{ installing ? 'Instalando…' : 'Instalar a Maré' }}
      </button>
    </div>

    <!-- Sem prompt disponível e não iOS -->
    <p v-else class="rounded-xl bg-sand-light p-4 text-sm text-ocean-deep/80">
      Procure <span class="font-medium">“Instalar aplicativo”</span> no menu do seu navegador ou, no celular,
      <span class="font-medium">“Adicionar à tela inicial”</span>.
    </p>

    <p
      v-if="statusMessage && !installed"
      role="status"
      aria-live="polite"
      class="text-ocean-deep/70 text-sm mt-3"
    >
      {{ statusMessage }}
    </p>
  </section>
</template>
