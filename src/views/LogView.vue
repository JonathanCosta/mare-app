<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useDatabase } from '../composables/useDatabase'
import { emptyHabits, normalizeDailyLog } from '../domain/habits'
import { todayStr } from '../utils/date'
import HabitsSection from '../components/HabitsSection.vue'

const route = useRoute()
const { getLog, saveLog, getSettings } = useDatabase()

const monthNames = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

const today = todayStr()
const selectedDate = ref(today)

const logEntry = ref({
  date: today,
  cycle_id: null,
  is_period_day: false,
  mood: null,
  notes: '',
  habits: emptyHabits(),
})

const waterGoalMl = ref(2000)
const weightGoalKg = ref(null)

const toastVisible = ref(false)
const toastTimeout = ref(null)
const dateInputRef = ref(null)

const formattedDate = computed(() => {
  const d = new Date(selectedDate.value + 'T12:00:00')
  return `${d.getDate()} de ${monthNames[d.getMonth()]} de ${d.getFullYear()}`
})

const moodOptions = [
  { value: 6, emoji: '😊', label: 'Feliz' },
  { value: 5, emoji: '💪', label: 'Disposta' },
  { value: 4, emoji: '😐', label: 'Indiferente' },
  { value: 3, emoji: '😴', label: 'Cansada' },
  { value: 2, emoji: '😢', label: 'Triste' },
  { value: 1, emoji: '😤', label: 'Irritada' },
]

function showToast() {
  toastVisible.value = true
  if (toastTimeout.value) clearTimeout(toastTimeout.value)
  toastTimeout.value = setTimeout(() => {
    toastVisible.value = false
  }, 2000)
}

async function loadLog(date) {
  try {
    const existing = await getLog(date)
    if (existing) {
logEntry.value = normalizeDailyLog(existing)
    } else {
      logEntry.value = {
        date,
        cycle_id: null,
        is_period_day: false,
        mood: null,
        notes: '',
        habits: emptyHabits(),
      }
    }
  } catch (err) {
    console.error('[LogView] Erro ao carregar registro:', err)
  }
}

async function handleSave(entry = logEntry.value) {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
    pendingEntry = null
  }
  try {
    await saveLog(JSON.parse(JSON.stringify(entry)))
    showToast()
  } catch (err) {
    console.error('[LogView] Erro ao salvar:', err)
  }
}

// Debounce simples para evitar toast spam em interações rápidas.
// O snapshot evita salvar o dia errado se a data mudar antes do timer.
let saveTimer = null
let pendingEntry = null
function scheduleSave() {
  pendingEntry = JSON.parse(JSON.stringify(logEntry.value))
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const entry = pendingEntry
    saveTimer = null
    pendingEntry = null
    handleSave(entry)
  }, 150)
}

async function flushPendingSave() {
  if (!saveTimer || !pendingEntry) return
  const entry = pendingEntry
  clearTimeout(saveTimer)
  saveTimer = null
  pendingEntry = null
  await handleSave(entry)
}

async function togglePeriodDay() {
  logEntry.value.is_period_day = !logEntry.value.is_period_day
  await handleSave()
}

function selectMood(value) {
  logEntry.value.mood = logEntry.value.mood === value ? null : value
  scheduleSave()
}

function onHabitsChange(newHabits) {
  logEntry.value = { ...logEntry.value, habits: newHabits }
  scheduleSave()
}

async function handleNotesBlur() {
  await handleSave()
}

function openDatePicker() {
  dateInputRef.value?.showPicker()
}

function onDateChange(e) {
  const newDate = e.target.value
  if (newDate) {
    selectedDate.value = newDate
  }
}

watch(selectedDate, async (newDate) => {
  await flushPendingSave()
  loadLog(newDate)
})

onMounted(async () => {
  const dateParam = route.query.date
  if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    selectedDate.value = dateParam
  }
  try {
    const settings = await getSettings()
    if (settings) {
      waterGoalMl.value = settings.water_goal_ml || 2000
      weightGoalKg.value = settings.weight_goal_kg ?? null
    }
  } catch (err) {
    console.error('[LogView] Erro ao carregar configurações:', err)
  }
  loadLog(selectedDate.value)
})
</script>

<template>
  <main class="min-h-screen bg-sand-light p-4 pb-24">
    <!-- Header com seletor de data -->
    <header class="flex items-center justify-between mb-6">
      <div>
        <h1 class="text-xl font-bold text-ocean-deep">Diário</h1>
        <p class="text-ocean-deep/60 text-sm mt-1">{{ formattedDate }}</p>
      </div>
      <div class="relative">
        <input
          ref="dateInputRef"
          type="date"
          :value="selectedDate"
          :max="today"
          class="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          @change="onDateChange"
        />
        <button
          @click="openDatePicker"
          class="flex items-center gap-2 px-4 py-2 bg-white/70 rounded-2xl text-ocean-deep/70 text-sm font-medium shadow-sm hover:bg-white transition-colors duration-200"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
          Alterar data
        </button>
      </div>
    </header>

    <!-- Flag de menstruação no topo -->
    <section class="mb-6">
      <button
        type="button"
        role="switch"
        :aria-checked="logEntry.is_period_day"
        class="w-full flex items-center justify-between px-5 py-4 rounded-2xl transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua-calm"
        :class="logEntry.is_period_day
          ? 'bg-coral-flow text-white shadow-sm'
          : 'bg-white/60 text-ocean-deep shadow-sm'"
        @click="togglePeriodDay"
      >
        <span class="text-sm font-medium">Estou menstruada</span>
        <span
          class="relative inline-flex w-10 h-6 rounded-full transition-colors duration-200 items-center px-1"
          :class="logEntry.is_period_day ? 'bg-white/30' : 'bg-ocean-deep/10'"
          aria-hidden="true"
        >
          <span
            class="w-4 h-4 bg-white rounded-full shadow-sm transition-transform duration-200"
            :class="logEntry.is_period_day ? 'translate-x-4' : 'translate-x-0'"
          />
        </span>
      </button>
    </section>

    <!-- Grade de Humor -->
    <section class="mb-6">
      <h2 class="text-sm font-medium text-ocean-deep/50 uppercase tracking-wider mb-3">Humor</h2>
      <div class="grid grid-cols-3 gap-2">
        <button
          v-for="mood in moodOptions"
          :key="mood.value"
          type="button"
          :aria-pressed="logEntry.mood === mood.value"
          @click="selectMood(mood.value)"
          :class="logEntry.mood === mood.value
            ? 'bg-aqua-calm/20 ring-2 ring-aqua-calm'
            : 'bg-white/50 hover:bg-white hover:shadow-sm'"
          class="flex flex-col items-center gap-1 py-3 rounded-2xl transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua-calm"
        >
          <span class="text-2xl">{{ mood.emoji }}</span>
          <span class="text-xs text-ocean-deep/60 font-medium">{{ mood.label }}</span>
        </button>
      </div>
    </section>

    <!-- Hábitos do dia -->
    <HabitsSection
      :habits="logEntry.habits"
      :water-goal-ml="waterGoalMl"
      :weight-goal-kg="weightGoalKg"
      @update:habits="onHabitsChange"
    />

    <!-- Campo de notas -->
    <section class="mb-6">
      <h2 class="text-sm font-medium text-ocean-deep/50 uppercase tracking-wider mb-3">Notas</h2>
      <label>
        <span class="sr-only">Notas do dia</span>
        <textarea
          v-model="logEntry.notes"
          @blur="handleNotesBlur"
          placeholder="Como foi o seu dia?"
          class="w-full h-32 bg-white/50 rounded-2xl border border-ocean-deep/10 p-4 text-ocean-deep placeholder-ocean-deep/40 resize-none focus:outline-none focus:ring-2 focus:ring-aqua-calm/30 focus:bg-white transition-all duration-200"
        />
      </label>
    </section>

    <!-- Toast "Salvo na sua maré" -->
    <Transition name="toast">
      <div
        v-if="toastVisible"
        class="fixed bottom-28 left-1/2 -translate-x-1/2 z-50 pointer-events-none bg-ocean-deep text-white px-5 py-3 rounded-xl shadow-lg text-sm font-medium"
        role="status"
        aria-live="polite"
      >
        Salvo na sua maré
      </div>
    </Transition>
  </main>
</template>

<style scoped>
.toast-enter-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}
.toast-leave-active {
  transition: opacity 0.5s ease, transform 0.5s ease;
}
.toast-enter-from {
  opacity: 0;
  transform: translate(-50%, 10px);
}
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 10px);
}
</style>
