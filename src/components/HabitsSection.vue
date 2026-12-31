<script setup>
import { computed, ref, watch } from 'vue'
import { totalKcal } from '../domain/habits'
import HabitToggleCard from './HabitToggleCard.vue'

/**
 * Seção "Hábitos do dia" do Diário.
 * Recebe habits normalizado + meta de água; emite 'update:habits'
 * com um novo objeto imutável — quem salva é a view (LogView).
 */
const props = defineProps({
  habits: { type: Object, required: true }, // formato emptyHabits()
  waterGoalMl: { type: Number, default: 2000 },
  weightGoalKg: { type: Number, default: null },
})

const emit = defineEmits(['update:habits'])

const flagCards = [
  { key: 'medication', title: 'Medicação', icon: '💊' },
  { key: 'sex', title: 'Relação sexual', icon: '💕' },
  { key: 'care', title: 'Autocuidado', icon: '🌿' },
  { key: 'exercise', title: 'Exercício', icon: '🏃‍♀️' },
]

function update(patch) {
  emit('update:habits', { ...props.habits, ...patch })
}

// --- Água ---
function addWater(delta) {
  const current = Number.isFinite(props.habits.water_ml) ? props.habits.water_ml : 0
  update({ water_ml: Math.max(0, current + delta) })
}

const waterPct = computed(() => {
  const water = Number.isFinite(props.habits.water_ml) ? props.habits.water_ml : 0
  const goal = props.waterGoalMl > 0 ? props.waterGoalMl : 2000
  return Math.min(100, Math.round((water / goal) * 100))
})

// --- Refeições ---
const mealDescription = ref('')
const mealKcal = ref('')

const mealKcalInvalid = computed(() => {
  if (mealKcal.value === '') return false
  const n = Number(mealKcal.value)
  return !Number.isFinite(n) || n < 0
})

function addMeal() {
  const description = mealDescription.value.trim()
  const kcal = Math.round(Number(mealKcal.value))
  if (!description || !Number.isFinite(kcal) || kcal < 0) return
  const meals = Array.isArray(props.habits.meals) ? [...props.habits.meals] : []
  meals.push({ id: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, description, kcal })
  update({ meals })
  mealDescription.value = ''
  mealKcal.value = ''
}

function removeMeal(id) {
  const meals = (props.habits.meals || []).filter(m => m.id !== id)
  // Semântica: se remover a última, refeição volta a "não registrado" (null)
  update({ meals: meals.length > 0 ? meals : null })
}

const mealsTotal = computed(() => {
  const t = totalKcal(props.habits)
  return t === null ? null : t
})

// --- Peso ---
const weightInput = ref('')

watch(() => props.habits, (h) => {
  const w = h?.weight_kg
  weightInput.value = Number.isFinite(w) ? String(w) : ''
}, { immediate: true })

function commitWeight() {
  const raw = String(weightInput.value ?? '').trim()
  if (raw === '') {
    update({ weight_kg: null })
    return
  }
  const n = Number(raw.replace(',', '.'))
  if (!Number.isFinite(n) || n <= 0) {
    update({ weight_kg: null })
    weightInput.value = ''
    return
  }
  update({ weight_kg: Math.round(n * 100) / 100 })
}

function clearWeight() {
  weightInput.value = ''
  update({ weight_kg: null })
}
</script>

<template>
  <section class="mb-6" aria-labelledby="habits-heading">
    <h2 id="habits-heading" class="text-sm font-medium text-ocean-deep/50 uppercase tracking-wider mb-3">
      Hábitos do dia
    </h2>

    <div class="space-y-3">
      <!-- Água -->
      <div class="bg-white/60 rounded-2xl p-4 shadow-sm">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-sm font-semibold text-ocean-deep flex items-center gap-2">
            <span aria-hidden="true">💧</span> Água
          </h3>
          <p class="text-xs text-ocean-deep/50" aria-live="polite">
            {{ habits.water_ml ?? 0 }} / {{ waterGoalMl }} ml
          </p>
        </div>

        <div
          class="h-2.5 rounded-full bg-sand-light overflow-hidden mb-3"
          role="progressbar"
          :aria-valuenow="waterPct"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="`Progresso de água: ${habits.water_ml ?? 0} de ${waterGoalMl} ml`"
        >
          <div
            class="h-full bg-aqua-calm rounded-full transition-all duration-300"
            :style="{ width: `${waterPct}%` }"
          />
        </div>

        <div class="flex gap-2 flex-wrap">
          <button
            v-for="delta in [-100, -300, -500, 100, 300, 500]"
            :key="delta"
            type="button"
            class="px-3 py-2 rounded-xl text-sm font-medium transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua-calm"
            :class="delta > 0 ? 'bg-aqua-calm text-white hover:bg-aqua-calm/90' : 'bg-ocean-deep/10 text-ocean-deep/60 hover:bg-ocean-deep/20'"
            @click="addWater(delta)"
          >
            {{ delta > 0 ? '+' : '−' }}{{ Math.abs(delta) }}
          </button>
        </div>
        <p class="text-xs text-ocean-deep/40 mt-2">
          {{ habits.water_ml === null ? 'Toque em + para registrar sua água' : 'Registrado' }}
        </p>
      </div>

      <!-- Refeições -->
      <div class="bg-white/60 rounded-2xl p-4 shadow-sm">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-sm font-semibold text-ocean-deep flex items-center gap-2">
            <span aria-hidden="true">🍽️</span> Alimentação
          </h3>
          <p class="text-xs text-ocean-deep/50">
            {{ mealsTotal === null ? 'Sem registro' : `${mealsTotal} kcal` }}
          </p>
        </div>

        <ul v-if="habits.meals && habits.meals.length" class="space-y-2 mb-3">
          <li
            v-for="meal in habits.meals"
            :key="meal.id"
            class="flex items-center justify-between bg-sand-light rounded-xl px-3 py-2"
          >
            <span class="text-sm text-ocean-deep flex-1 min-w-0 truncate">
              {{ meal.description }}
              <span class="text-ocean-deep/50">· {{ meal.kcal }} kcal</span>
            </span>
            <button
              type="button"
              class="ml-2 text-coral-flow hover:text-coral-flow/70 text-sm px-2 py-1 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua-calm"
              :aria-label="`Remover ${meal.description}`"
              @click="removeMeal(meal.id)"
            >
              ✕
            </button>
          </li>
        </ul>
        <p v-else class="text-xs text-ocean-deep/40 mb-3">
          Nenhuma refeição registrada
        </p>

        <form class="flex gap-2" @submit.prevent="addMeal">
          <label class="flex-1 min-w-0">
            <span class="sr-only">Descrição da refeição</span>
            <input
              v-model="mealDescription"
              type="text"
              placeholder="O que você comeu?"
              class="w-full bg-sand-light rounded-xl border border-ocean-deep/10 px-3 py-2 text-sm text-ocean-deep placeholder-ocean-deep/30 focus:outline-none focus:ring-2 focus:ring-aqua-calm/30"
            />
          </label>
          <label class="w-24">
            <span class="sr-only">Calorias da refeição (kcal)</span>
            <input
              v-model="mealKcal"
              type="number"
              min="0"
              step="1"
              placeholder="kcal"
              :aria-invalid="mealKcalInvalid || undefined"
              class="w-full bg-sand-light rounded-xl border border-ocean-deep/10 px-3 py-2 text-sm text-ocean-deep placeholder-ocean-deep/30 focus:outline-none focus:ring-2 focus:ring-aqua-calm/30"
            />
          </label>
          <button
            type="submit"
            :disabled="!mealDescription.trim() || mealKcal === '' || mealKcalInvalid"
            class="px-4 py-2 rounded-xl text-sm font-medium bg-aqua-calm text-white hover:bg-aqua-calm/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua-calm"
          >
            +
          </button>
        </form>
      </div>

      <!-- Peso -->
      <div class="bg-white/60 rounded-2xl p-4 shadow-sm">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-sm font-semibold text-ocean-deep flex items-center gap-2">
            <span aria-hidden="true">⚖️</span> Peso
          </h3>
          <p v-if="weightGoalKg" class="text-xs text-ocean-deep/50">Meta: {{ weightGoalKg }} kg</p>
        </div>
        <form class="flex gap-2 items-center" @submit.prevent="commitWeight">
          <label class="flex-1">
            <span class="sr-only">Peso em quilogramas</span>
            <input
              v-model="weightInput"
              type="text"
              inputmode="decimal"
              min="0"
              step="0.1"
              placeholder="kg"
              class="w-full bg-sand-light rounded-xl border border-ocean-deep/10 px-3 py-2 text-sm text-ocean-deep placeholder-ocean-deep/30 focus:outline-none focus:ring-2 focus:ring-aqua-calm/30"
            />
          </label>
          <button
            type="submit"
            class="px-4 py-2 rounded-xl text-sm font-medium bg-aqua-calm text-white hover:bg-aqua-calm/90 transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua-calm"
          >
            Registrar
          </button>
          <button
            type="button"
            class="px-3 py-2 rounded-xl text-sm font-medium bg-ocean-deep/10 text-ocean-deep/60 hover:bg-ocean-deep/20 transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua-calm"
            aria-label="Limpar peso registrado"
            @click="clearWeight"
          >
            Limpar
          </button>
        </form>
      </div>

      <!-- Flags + observação -->
      <HabitToggleCard
        v-for="card in flagCards"
        :key="card.key"
        :title="card.title"
        :icon="card.icon"
        :model-value="habits[card.key] ?? { done: null, note: '' }"
        @update:model-value="update({ [card.key]: $event })"
      />
    </div>
  </section>
</template>
