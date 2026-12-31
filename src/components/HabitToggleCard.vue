<script setup>
import { computed } from 'vue'

/**
 * Cartão de hábito com flag + observação.
 * Controle segmentado: Não registrado (null) / Não (false) / Sim (true).
 * A observação fica sempre visível para permitir nota mesmo com done === false.
 */
const props = defineProps({
  title: { type: String, required: true },
  icon: { type: String, default: '' },
  modelValue: { type: Object, required: true }, // { done: boolean|null, note: string }
})

const emit = defineEmits(['update:modelValue'])

const options = [
  { value: null, label: 'Não registrado' },
  { value: false, label: 'Não' },
  { value: true, label: 'Sim' },
]

const note = computed({
  get: () => props.modelValue?.note ?? '',
  set: (val) => emit('update:modelValue', { ...props.modelValue, note: val }),
})

function setDone(value) {
  if (props.modelValue?.done === value) return
  emit('update:modelValue', { ...props.modelValue, done: value })
}

function optionClass(value) {
  if (value === null) {
    return props.modelValue?.done === null
      ? 'bg-ocean-deep/10 text-ocean-deep/70 ring-1 ring-ocean-deep/20'
      : 'text-ocean-deep/40 hover:bg-ocean-deep/5'
  }
  const active = props.modelValue?.done === value
  return active
    ? 'bg-aqua-calm text-white shadow-sm'
    : 'text-ocean-deep/40 hover:bg-ocean-deep/5'
}

const stateLabel = computed(() => {
  if (props.modelValue?.done === true) return 'Registrado: sim'
  if (props.modelValue?.done === false) return 'Registrado: não'
  return 'Não registrado'
})
</script>

<template>
  <div class="bg-white/60 rounded-2xl p-4 shadow-sm">
    <div class="flex items-center justify-between gap-2 mb-3">
      <h3 class="text-sm font-semibold text-ocean-deep flex items-center gap-2">
        <span v-if="icon" aria-hidden="true">{{ icon }}</span>
        {{ title }}
      </h3>
      <span class="sr-only">{{ stateLabel }}</span>
    </div>

    <div class="grid grid-cols-3 gap-1 bg-sand-light rounded-xl p-1 mb-3" role="group" :aria-label="`Estado de ${title}`">
      <button
        v-for="opt in options"
        :key="String(opt.value)"
        type="button"
        :aria-pressed="modelValue?.done === opt.value"
        :class="optionClass(opt.value)"
        class="px-2 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua-calm"
        @click="setDone(opt.value)"
      >
        {{ opt.label }}
      </button>
    </div>

    <label class="block">
      <span class="sr-only">Observação sobre {{ title }}</span>
      <textarea
        v-model="note"
        rows="2"
        :placeholder="`Observação sobre ${title.toLowerCase()}…`"
        class="w-full bg-sand-light rounded-xl border border-ocean-deep/10 p-2.5 text-sm text-ocean-deep placeholder-ocean-deep/30 resize-none focus:outline-none focus:ring-2 focus:ring-aqua-calm/30 focus:bg-white transition-all duration-200"
      />
    </label>
  </div>
</template>
