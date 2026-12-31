<script setup>
import { ref, computed } from 'vue'
import { useDatabase } from '../composables/useDatabase'
import { todayStr, addDays, parseBrDate, maskBrDate } from '../utils/date'

const props = defineProps({
  show: Boolean,
})

const emit = defineEmits(['close', 'complete'])

const { updateSettings, addCycle, saveLog } = useDatabase()

const today = todayStr()

const form = ref({
  average_cycle_length: 28,
  average_period_length: 5,
  start_date: '',
  end_date: '',
})

// Campos exibem dd/mm/aaaa; o formulário guarda ISO (YYYY-MM-DD)
const startInput = ref('')
const endInput = ref('')

const saving = ref(false)

const isoStart = computed(() => parseBrDate(startInput.value))
const isoEnd = computed(() => parseBrDate(endInput.value))

const startError = computed(() => {
  if (!startInput.value) return ''
  if (!isoStart.value) return startInput.value.replace(/\D/g, '').length < 8 ? 'Use o formato dd/mm/aaaa' : 'Data inválida'
  if (isoStart.value > today) return 'A data não pode ser no futuro'
  return ''
})

const endError = computed(() => {
  if (!endInput.value) return ''
  if (!isoEnd.value) return endInput.value.replace(/\D/g, '').length < 8 ? 'Use o formato dd/mm/aaaa' : 'Data inválida'
  if (isoEnd.value > today) return 'A data não pode ser no futuro'
  if (isoStart.value && isoEnd.value < isoStart.value) return 'A data de fim deve ser igual ou posterior ao início'
  return ''
})

const canSave = computed(() => {
  return (
    form.value.average_cycle_length >= 21 &&
    form.value.average_cycle_length <= 45 &&
    form.value.average_period_length >= 2 &&
    form.value.average_period_length <= 10 &&
    isoStart.value !== null &&
    isoEnd.value !== null &&
    isoStart.value <= today &&
    isoEnd.value <= today &&
    isoEnd.value >= isoStart.value
  )
})

function maskStart(e) {
  startInput.value = maskBrDate(e.target.value)
  e.target.value = startInput.value
}

function maskEnd(e) {
  endInput.value = maskBrDate(e.target.value)
  e.target.value = endInput.value
}

async function handleSave() {
  if (!canSave.value) return
  saving.value = true
  try {
    form.value.start_date = isoStart.value
    form.value.end_date = isoEnd.value

    await updateSettings({
      average_cycle_length: form.value.average_cycle_length,
      average_period_length: form.value.average_period_length,
      push_enabled: false,
      onboarding_complete: true,
    })

    const cycleId = await addCycle(form.value.start_date)

    for (let date = form.value.start_date; date <= form.value.end_date; date = addDays(date, 1)) {
      await saveLog({
        date,
        cycle_id: cycleId,
        is_period_day: true,
        mood: null,
        notes: '',
      })
    }

    emit('complete')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="show" class="fixed inset-0 z-50 bg-black/20 flex items-end justify-center" @click.self="null">
        <div class="bg-sand-light rounded-t-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
          <div class="flex justify-center pt-3 pb-1">
            <div class="w-10 h-1 bg-ocean-deep/20 rounded-full" />
          </div>
          <div class="px-6 pb-8">
            <div class="text-center mb-6">
              <img src="/logo-icon-64.png" alt="" class="mx-auto w-16 h-16" />
              <h2 class="text-xl font-bold text-ocean-deep">Bem-vinda à Maré</h2>
              <p class="text-ocean-deep/60 text-sm mt-1">
                Vamos configurar seu ciclo para começar.
              </p>
            </div>

            <div class="space-y-4">
              <div>
                <label class="block text-sm font-medium text-ocean-deep/70 mb-1">Duração média do ciclo (dias)</label>
                <input
                  v-model.number="form.average_cycle_length"
                  type="number"
                  min="21"
                  max="45"
                  class="w-full p-4 rounded-xl bg-white border border-ocean-deep/10 text-lg text-ocean-deep focus:outline-none focus:ring-2 focus:ring-aqua-calm/30"
                />
                <p class="text-xs text-ocean-deep/40 mt-1">Geralmente entre 21 e 45 dias</p>
              </div>

              <div>
                <label class="block text-sm font-medium text-ocean-deep/70 mb-1">Duração da menstruação (dias)</label>
                <input
                  v-model.number="form.average_period_length"
                  type="number"
                  min="2"
                  max="10"
                  class="w-full p-4 rounded-xl bg-white border border-ocean-deep/10 text-lg text-ocean-deep focus:outline-none focus:ring-2 focus:ring-aqua-calm/30"
                />
                <p class="text-xs text-ocean-deep/40 mt-1">Geralmente entre 2 e 10 dias</p>
              </div>

              <div>
                <label class="block text-sm font-medium text-ocean-deep/70 mb-1">Início da última menstruação</label>
                <input
                  :value="startInput"
                  @input="maskStart"
                  type="text"
                  inputmode="numeric"
                  placeholder="dd/mm/aaaa"
                  autocomplete="off"
                  class="w-full p-4 rounded-xl bg-white border border-ocean-deep/10 text-lg text-ocean-deep focus:outline-none focus:ring-2 focus:ring-aqua-calm/30"
                />
                <p v-if="startError" class="text-xs text-coral-flow mt-1" role="alert">{{ startError }}</p>
              </div>

              <div>
                <label class="block text-sm font-medium text-ocean-deep/70 mb-1">Fim da última menstruação</label>
                <input
                  :value="endInput"
                  @input="maskEnd"
                  type="text"
                  inputmode="numeric"
                  placeholder="dd/mm/aaaa"
                  autocomplete="off"
                  class="w-full p-4 rounded-xl bg-white border border-ocean-deep/10 text-lg text-ocean-deep focus:outline-none focus:ring-2 focus:ring-aqua-calm/30"
                />
                <p v-if="endError" class="text-xs text-coral-flow mt-1" role="alert">{{ endError }}</p>
              </div>
            </div>

            <button
              @click="handleSave"
              :disabled="!canSave || saving"
              class="w-full mt-6 py-4 rounded-2xl font-medium text-white transition-all duration-200"
              :class="canSave && !saving ? 'bg-aqua-calm hover:bg-aqua-calm/90 shadow-sm' : 'bg-ocean-deep/20 cursor-not-allowed'"
            >
              {{ saving ? 'Salvando...' : 'Começar' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active {
  transition: opacity 0.3s ease;
}
.fade-enter-from, .fade-leave-to {
  opacity: 0;
}
</style>
