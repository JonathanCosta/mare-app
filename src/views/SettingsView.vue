<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { useDatabase } from '../composables/useDatabase'
import { useBackup } from '../composables/useBackup'
import { usePushNotifications } from '../composables/usePushNotifications'
import { addDays } from '../utils/date'
import InstallAppCard from '../components/InstallAppCard.vue'

const { getSettings, updateSettings, getCycles } = useDatabase()
const { exportData, importData } = useBackup()
const {
  isSubscribed,
  isSupported,
  subscribeToPush,
  unsubscribeFromPush,
  checkSubscription,
  updatePreferences,
} = usePushNotifications()

const settings = ref({
  average_cycle_length: 28,
  average_period_length: 5,
  push_enabled: false,
  cycle_alert_enabled: false,
  water_goal_ml: 2000,
  weight_goal_kg: null,
})

const fileInput = ref(null)
const logoSrc = `${import.meta.env.BASE_URL}logo-full.png`
const importMessage = ref(null) // { type: 'success'|'error', text: string }

// Feedback "Configurações salvas." após handleUpdate (durações e metas)
const savedVisible = ref(false)
let savedTimer = null

function showSavedFeedback() {
  savedVisible.value = true
  if (savedTimer) clearTimeout(savedTimer)
  savedTimer = setTimeout(() => {
    savedVisible.value = false
    savedTimer = null
  }, 3000)
}

onUnmounted(() => {
  if (savedTimer) {
    clearTimeout(savedTimer)
    savedTimer = null
  }
})

onMounted(async () => {
  const saved = await getSettings()
  if (saved) settings.value = { ...settings.value, ...saved }
  await checkSubscription()
})

/**
 * Alterna o lembrete diário:
 * - Se ativar → subscribe no navegador + Worker
 * - Se desativar → unsubscribe
 * Em ambos os casos, salva a preferência no banco local.
 */
async function toggleDailyReminder() {
  const newValue = !settings.value.push_enabled

  if (newValue) {
    const success = await subscribeToPush()
    if (!success) return false // mantém toggle desligado se falhou
    settings.value.push_enabled = true
  } else {
    await unsubscribeFromPush()
    settings.value.push_enabled = false
  }

  // updateSettings faz merge com o que já existe — não perde outras chaves
  await updateSettings({ push_enabled: settings.value.push_enabled })
}

/**
 * Alterna o alerta de ciclo:
 * Calcula a data prevista e envia ao Worker.
 */
async function toggleCycleAlert() {
  const newValue = !settings.value.cycle_alert_enabled

  if (newValue) {
    const cycles = await getCycles()
    let alertDate = null

    if (cycles.length > 0) {
      const lastCycle = cycles[0] // mais recente (ordenado por start_date desc)
      if (lastCycle.predicted_next_start) {
        alertDate = addDays(lastCycle.predicted_next_start, -3)
      }
    }

    if (isSubscribed.value) {
      await updatePreferences({
        daily_reminder: settings.value.push_enabled,
        next_cycle_alert_date: alertDate,
      })
    } else {
      const success = await subscribeToPush()
      if (!success) return false
      if (alertDate) {
        await updatePreferences({
          daily_reminder: settings.value.push_enabled,
          next_cycle_alert_date: alertDate,
        })
      }
    }

    settings.value.cycle_alert_enabled = true
  } else {
    if (isSubscribed.value) {
      await updatePreferences({
        daily_reminder: settings.value.push_enabled,
        next_cycle_alert_date: null,
      })
    }
    settings.value.cycle_alert_enabled = false
  }

  await updateSettings({ cycle_alert_enabled: settings.value.cycle_alert_enabled })
}

function sanitizeHabitGoals() {
  const water = Number(settings.value.water_goal_ml)
  if (!Number.isFinite(water) || water <= 0) settings.value.water_goal_ml = 2000
  else settings.value.water_goal_ml = Math.round(water)

  const rawWeight = String(settings.value.weight_goal_kg ?? '').trim()
  if (rawWeight === '') {
    settings.value.weight_goal_kg = null
  } else {
    const weight = Number(rawWeight.replace(',', '.'))
    settings.value.weight_goal_kg = Number.isFinite(weight) && weight > 0 ? weight : null
  }
}

async function handleUpdate() {
  sanitizeHabitGoals()
  await updateSettings({
    average_cycle_length: settings.value.average_cycle_length,
    average_period_length: settings.value.average_period_length,
    water_goal_ml: settings.value.water_goal_ml,
    weight_goal_kg: settings.value.weight_goal_kg,
  })
  showSavedFeedback()
}

const handleExport = () => exportData()

const handleImport = (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  const confirmed = window.confirm(
    'Importar substitui TODOS os seus dados atuais (ciclos, diário e configurações). Deseja continuar?'
  )
  if (!confirmed) return

  importData(file)
    .then(() => {
      importMessage.value = { type: 'success', text: 'Backup importado com sucesso.' }
      return getSettings().then((saved) => {
        if (saved) settings.value = { ...settings.value, ...saved }
      })
    })
    .catch((err) => {
      console.error('[Settings] Erro ao importar backup:', err)
      importMessage.value = {
        type: 'error',
        text: err && err.message ? err.message : 'Falha ao importar o backup.',
      }
    })
}

function triggerFileInput() {
  fileInput.value?.click()
}
</script>

<template>
  <main class="p-4 pb-24 min-h-screen bg-sand-light">
    <h1 class="text-xl font-bold text-ocean-deep mb-6">Configurações</h1>

    <p
      v-if="savedVisible"
      class="text-aqua-calm text-sm mb-4"
      role="status"
      aria-live="polite"
    >
      Configurações salvas.
    </p>

    <!-- Seção: Aplicativo -->
    <InstallAppCard />

    <!-- Seção: Ciclo -->
    <section class="bg-white/50 rounded-2xl p-5 shadow-sm mb-4">
      <h2 class="text-lg font-semibold text-ocean-deep mb-4">Ciclo</h2>

      <label class="block mb-4">
        <span class="text-ocean-deep/70 text-sm mb-1 block">Duração média do ciclo (dias)</span>
        <input
          type="number"
          v-model.number="settings.average_cycle_length"
          min="21"
          max="45"
          @change="handleUpdate"
          class="w-full p-4 rounded-xl bg-white border border-ocean-deep/10 text-lg text-ocean-deep focus:outline-none focus:ring-2 focus:ring-aqua-calm/40 transition-shadow"
          placeholder="28"
        />
      </label>

      <label class="block">
        <span class="text-ocean-deep/70 text-sm mb-1 block">Duração da menstruação (dias)</span>
        <input
          type="number"
          v-model.number="settings.average_period_length"
          min="2"
          max="10"
          @change="handleUpdate"
          class="w-full p-4 rounded-xl bg-white border border-ocean-deep/10 text-lg text-ocean-deep focus:outline-none focus:ring-2 focus:ring-aqua-calm/40 transition-shadow"
          placeholder="5"
        />
      </label>
    </section>

    <!-- Seção: Hábitos -->
    <section class="bg-white/50 rounded-2xl p-5 shadow-sm mb-4">
      <h2 class="text-lg font-semibold text-ocean-deep mb-4">Hábitos</h2>

      <label class="block mb-4">
        <span class="text-ocean-deep/70 text-sm mb-1 block">Meta de água por dia (ml)</span>
        <input
          type="number"
          v-model.number="settings.water_goal_ml"
          min="500"
          step="100"
          @change="handleUpdate"
          class="w-full p-4 rounded-xl bg-white border border-ocean-deep/10 text-lg text-ocean-deep focus:outline-none focus:ring-2 focus:ring-aqua-calm/40 transition-shadow"
          placeholder="2000"
        />
      </label>

      <label class="block">
        <span class="text-ocean-deep/70 text-sm mb-1 block">Meta de peso (kg, opcional)</span>
        <input
          type="number"
          v-model="settings.weight_goal_kg"
          min="0"
          step="0.1"
          @change="handleUpdate"
          class="w-full p-4 rounded-xl bg-white border border-ocean-deep/10 text-lg text-ocean-deep focus:outline-none focus:ring-2 focus:ring-aqua-calm/40 transition-shadow"
          placeholder="Ex.: 60 — pode ficar vazio"
        />
      </label>
    </section>

    <!-- Seção: Notificações -->
    <section class="bg-white/50 rounded-2xl p-5 shadow-sm mb-4">
      <h2 class="text-lg font-semibold text-ocean-deep mb-4">Notificações</h2>

      <div class="flex items-center justify-between py-3">
        <span class="text-ocean-deep">Lembrete diário</span>
        <button
          @click="toggleDailyReminder()"
          :class="settings.push_enabled ? 'bg-aqua-calm' : 'bg-ocean-deep/20'"
          class="relative w-12 h-7 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-aqua-calm/40"
          :disabled="!isSupported"
          :aria-pressed="settings.push_enabled"
        >
          <span
            :class="settings.push_enabled ? 'translate-x-6' : 'translate-x-1'"
            class="absolute top-1 left-0 w-5 h-5 bg-white rounded-full shadow-sm transition-transform duration-200"
          />
        </button>
      </div>
      <p v-if="!isSupported" class="text-ocean-deep/40 text-xs mt-1">
        Push notifications não suportadas neste navegador
      </p>

      <div class="flex items-center justify-between py-3">
        <span class="text-ocean-deep">Alerta de ciclo</span>
        <button
          @click="toggleCycleAlert()"
          :class="settings.cycle_alert_enabled ? 'bg-aqua-calm' : 'bg-ocean-deep/20'"
          class="relative w-12 h-7 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-aqua-calm/40"
          :disabled="!isSupported"
          :aria-pressed="settings.cycle_alert_enabled"
        >
          <span
            :class="settings.cycle_alert_enabled ? 'translate-x-6' : 'translate-x-1'"
            class="absolute top-1 left-0 w-5 h-5 bg-white rounded-full shadow-sm transition-transform duration-200"
          />
        </button>
      </div>
    </section>

    <!-- Seção: Dados -->
    <section class="bg-white/50 rounded-2xl p-5 shadow-sm mb-4">
      <h2 class="text-lg font-semibold text-ocean-deep mb-4">Dados</h2>

      <p class="text-ocean-deep/70 text-sm mb-4">
        O backup é um arquivo JSON com seus dados e <span class="font-medium">não é criptografado</span>. Guarde-o em um lugar seguro.
      </p>

      <button
        @click="handleExport"
        class="w-full py-4 rounded-xl text-center font-medium transition-colors bg-aqua-calm text-white hover:bg-aqua-calm/90 mb-3"
      >
        Exportar Dados
      </button>

      <input
        ref="fileInput"
        type="file"
        accept=".json"
        class="hidden"
        @change="handleImport"
      />

      <button
        @click="triggerFileInput"
        class="w-full py-4 rounded-xl text-center font-medium transition-colors bg-ocean-deep text-white hover:bg-ocean-deep/90"
      >
        Importar Dados
      </button>

      <p
        v-if="importMessage"
        :class="importMessage.type === 'success' ? 'text-aqua-calm' : 'text-coral-flow'"
        class="text-sm mt-3"
        role="status"
        aria-live="polite"
      >
        {{ importMessage.text }}
      </p>
    </section>

    <!-- Seção: Sobre -->
    <section class="bg-white/50 rounded-2xl p-5 shadow-sm mb-4 text-center">
      <h2 class="text-lg font-semibold text-ocean-deep mb-4">Sobre</h2>

      <img
        :src="logoSrc"
        alt="Maré"
        class="mx-auto mb-4 h-16 w-auto"
      />

      <p class="text-ocean-deep font-medium">Maré — A vida em ciclos v0.1.0</p>
      <p class="text-ocean-deep/70 text-sm mt-1">Ciclo menstrual e hábitos em um só lugar.</p>
      <p class="text-ocean-deep/70 text-sm mt-1">Seus registros ficam no aparelho.</p>

      <p class="text-ocean-deep/70 text-sm mt-4">
        <a
          href="https://github.com/JonathanCosta"
          target="_blank"
          rel="noopener noreferrer"
          class="text-aqua-calm hover:underline"
        >
          @JonathanCosta
        </a>
      </p>
    </section>
  </main>
</template>
