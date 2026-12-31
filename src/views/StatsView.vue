<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { Bar, Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale, LinearScale, BarElement, PointElement,
  LineElement, Title, Tooltip, Legend, Filler
} from 'chart.js'
import { useDatabase } from '../composables/useDatabase'
import { useCycleLogic } from '../composables/useCycleLogic'
import { metricUnit } from '../domain/habits'
import { aggregateByCycleDay, summarizeByPeriod, PERIOD_LABELS } from '../domain/cycleStats'
import { todayStr, diffDays } from '../utils/date'

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement,
  LineElement, Title, Tooltip, Legend, Filler)

// Plugin inline: linha vertical no dia selecionado (sem nova dependência)
const selectedDayLinePlugin = {
  id: 'selectedDayLine',
  afterDatasetsDraw(chart) {
    const idx = chart.options?.plugins?.selectedDayLine?.index
    const xScale = chart.scales?.x
    const area = chart.chartArea
    if (idx == null || idx < 0 || !xScale || !area) return
    const x = xScale.getPixelForValue(idx)
    if (x < area.left - 1 || x > area.right + 1) return
    const ctx = chart.ctx
    ctx.save()
    ctx.strokeStyle = '#1E2D38'
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(x, area.top)
    ctx.lineTo(x, area.bottom)
    ctx.stroke()
    ctx.restore()
  },
}
ChartJS.register(selectedDayLinePlugin)

const { getCyclesAsc } = useDatabase()
const { getCycleDays } = useCycleLogic()

const selectedCount = ref(3)
const allCycles = ref([]) // ASC
const cycleDaysByCycle = ref({}) // cycleId -> days
const selectedMetric = ref('calories')
const loading = ref(true)

const selectedDayIndex = ref(null)
const compareCurrent = ref(true)
const showChartInfo = ref(false)
const showSummaryInfo = ref(false)

// Funções puras (expostas para testes)
function visibleTickDays(maxDay) {
  const base = [1, 7, 14, 21, 28].filter(d => d <= maxDay)
  const set = new Set(base)
  if (Number.isFinite(maxDay) && maxDay >= 1 && !set.has(maxDay)) set.add(maxDay)
  return set
}

function pickInitialDayIndex(history, current = null) {
  if (!history || !history.length) return 0
  if (current && current.length) {
    const last = current[current.length - 1]
    if (last && Number.isFinite(last.day)) {
      return Math.min(last.day - 1, history.length - 1)
    }
  }
  const first = history.findIndex(h => h.avg !== null)
  return first >= 0 ? first : 0
}

function formatMetricValue(metric, value) {
  if (metric.key === 'mood') return MOOD_LABELS[Math.round(value)] || `Humor: ${value}`
  if (!metric.numeric) return value === 1 ? 'Sim' : 'Não'
  const unit = metricUnit(metric.key)
  return `${Math.round(value * 10) / 10}${unit ? ' ' + unit : ''}`
}

function formatHistoricalValue(metric, h) {
  if (!h || h.avg === null) return 'Sem registros'
  if (metric.key === 'mood') return formatMetricValue(metric, h.avg)
  if (!metric.numeric) return `${Math.round(h.avg * 100)}% dos dias registrados`
  return formatMetricValue(metric, h.avg)
}

const MOOD_LABELS = {
  6: '😊 Feliz',
  5: '💪 Disposta',
  4: '😐 Indiferente',
  3: '😴 Cansada',
  2: '😢 Triste',
  1: '😤 Irritada',
}

const METRICS = [
  { key: 'calories', label: 'Calorias', numeric: true },
  { key: 'water', label: 'Água', numeric: true },
  { key: 'weight', label: 'Peso', numeric: true },
  { key: 'exercise', label: 'Exercício', numeric: false },
  { key: 'care', label: 'Autocuidado', numeric: false },
  { key: 'medication', label: 'Medicação', numeric: false },
  { key: 'sex', label: 'Relação sexual', numeric: false },
  { key: 'mood', label: 'Humor', numeric: true },
]

const today = todayStr()

// Ciclo completo: tem próximo início conhecido (duração = intervalo entre inícios)
const completedCycles = computed(() => {
  const out = []
  for (let i = 0; i < allCycles.value.length; i++) {
    const next = allCycles.value[i + 1]
    if (next && diffDays(allCycles.value[i].start_date, next.start_date) > 0) {
      out.push({ cycle: allCycles.value[i], next })
    }
  }
  // mais recentes primeiro
  return out.reverse().slice(0, selectedCount.value)
})

// Ciclo atual: o que contém hoje (pode estar incompleto)
const currentCycleEntry = computed(() => {
  for (let i = allCycles.value.length - 1; i >= 0; i--) {
    if (allCycles.value[i].start_date <= today) {
      // Garante que nenhum ciclo mais novo começa antes de hoje
      const isLast = i === allCycles.value.length - 1
      if (isLast || allCycles.value[i + 1].start_date > today) return allCycles.value[i]
    }
  }
  return null
})

const hasData = computed(() => completedCycles.value.length > 0)

const barChartData = computed(() => {
  if (!hasData.value) return null
  const entries = [...completedCycles.value].reverse() // cronológico
  return {
    labels: entries.map((_, i) => `Ciclo ${i + 1}`),
    datasets: [{
      label: 'Duração (dias)',
      data: entries.map(e => diffDays(e.cycle.start_date, e.next.start_date)),
      backgroundColor: '#7FA9A4',
      borderRadius: 6,
    }],
  }
})

const barChartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    title: {
      display: true,
      text: 'Duração dos ciclos (início → início do próximo)',
      color: '#1E2D38',
      font: { size: 16, weight: 'semibold' },
    },
  },
  scales: {
    y: { beginAtZero: true, ticks: { stepSize: 1, color: '#1E2D38' }, grid: { color: 'rgba(30, 45, 56, 0.08)' } },
    x: { ticks: { color: '#1E2D38' }, grid: { display: false } },
  },
}

const currentMetric = computed(() => METRICS.find(m => m.key === selectedMetric.value))

// Dados dos ciclos para agregação
function toAggregateCycles(entries) {
  return entries.map(({ cycle, next }) => ({
    cycleId: cycle.id,
    startDate: cycle.start_date,
    nextStart: next ? next.start_date : null,
    days: cycleDaysByCycle.value[cycle.id] || [],
  }))
}

const aggregation = computed(() => {
  const completed = toAggregateCycles(completedCycles.value)
  const currentEntry = currentCycleEntry.value
  const currentAgg = currentEntry
    ? {
        cycleId: currentEntry.id,
        startDate: currentEntry.start_date,
        nextStart: null,
        days: cycleDaysByCycle.value[currentEntry.id] || [],
      }
    : null
  return { completed, currentAgg }
})

const periodSummary = computed(() => {
  const metric = currentMetric.value
  return summarizeByPeriod(metric.key, { numeric: metric.numeric }, aggregation.value.completed)
})

const aggregatedHabit = computed(() => aggregateByCycleDay(
  currentMetric.value.key,
  aggregation.value.completed,
  aggregation.value.currentAgg,
))

const hasHabitData = computed(() => {
  const { history, current } = aggregatedHabit.value
  return !(history.every(h => h.avg === null) && (!current || current.every(c => c.value === null)))
})

const hasCurrentSeries = computed(() => {
  const c = aggregatedHabit.value.current
  return !!c && c.some(x => x.value !== null)
})

const showCurrent = computed(() => compareCurrent.value && hasCurrentSeries.value)

const habitChartData = computed(() => {
  if (!hasHabitData.value) return null
  const { history, current } = aggregatedHabit.value

  const datasets = [{
    label: 'Média histórica',
    data: history.map(h => h.avg),
    borderColor: '#7FA9A4',
    backgroundColor: 'rgba(127, 169, 164, 0.2)',
    borderWidth: 2,
    tension: 0.3,
    pointRadius: (ctx) => {
      const h = history[ctx.dataIndex]
      if (ctx.dataIndex === selectedDayIndex.value) return 5
      return h?.periodFrequency != null && h.periodFrequency >= 0.5 ? 4 : 0
    },
    pointHoverRadius: 6,
    pointBackgroundColor: (ctx) => {
      const h = history[ctx.dataIndex]
      return h?.periodFrequency != null && h.periodFrequency >= 0.5 ? '#E08585' : '#7FA9A4'
    },
    pointBorderColor: (ctx) => (ctx.dataIndex === selectedDayIndex.value ? '#1E2D38' : 'transparent'),
    pointBorderWidth: 2,
    fill: true,
  }]

  if (showCurrent.value && current && current.some(c => c.value !== null)) {
    const currentByDay = new Map(current.map(c => [c.day, c]))
    datasets.push({
      label: 'Ciclo atual',
      data: history.map(h => currentByDay.get(h.day)?.value ?? null),
      borderColor: '#1E2D38',
      backgroundColor: 'rgba(30, 45, 56, 0.08)',
      borderWidth: 2,
      borderDash: [6, 4],
      tension: 0.3,
      pointRadius: (ctx) => {
        const c = currentByDay.get(ctx.dataIndex + 1)
        return c?.isPeriod || ctx.dataIndex === selectedDayIndex.value ? 4 : 0
      },
      pointHoverRadius: 6,
      pointBackgroundColor: (ctx) => (currentByDay.get(ctx.dataIndex + 1)?.isPeriod ? '#E08585' : '#1E2D38'),
      fill: false,
    })
  }

  return { labels: history.map(h => `Dia ${h.day}`), datasets }
})

const lineChartData = computed(() => habitChartData.value)

/**
 * Faixa do eixo Y. Humor e flags têm faixas fixas; métricas numéricas
 * (calorias/água/peso) ganham 15% de folga (grace) para um único ponto
 * não virar zoom exagerado nem achatar o peso contra o zero.
 */
function yAxisRange(metric) {
  if (metric.key === 'mood') return { min: 0.5, max: 6.5 }
  if (!metric.numeric) return { min: 0, max: 1 }
  return { grace: '15%' }
}

function buildHabitChartOptions(metric) {
  const yRange = yAxisRange(metric)
  return {
    responsive: true,
    maintainAspectRatio: false,
    events: ['click', 'mousemove', 'touchstart'],
    interaction: { mode: 'index', intersect: false, axis: 'x' },
    onClick(evt, _elements, chart) {
      if (!chart || typeof chart.getElementsAtEventForMode !== 'function') return
      const els = chart.getElementsAtEventForMode(evt, 'index', { intersect: false }, true)
      if (els.length) selectedDayIndex.value = els[0].index
    },
    onHover(evt, _elements, chart) {
      if (!chart || typeof chart.getElementsAtEventForMode !== 'function') return
      const els = chart.getElementsAtEventForMode(evt, 'index', { intersect: false }, true)
      if (els.length && els[0].index !== selectedDayIndex.value) {
        selectedDayIndex.value = els[0].index
      }
    },
    plugins: {
      legend: { display: false },
      title: { display: false },
      tooltip: { enabled: false },
      selectedDayLine: { index: selectedDayIndex.value },
    },
    scales: {
      y: {
        ...yRange,
        ticks: {
          color: '#1E2D38',
          maxTicksLimit: 5,
          callback: (value) => metric.numeric ? value : `${Math.round(value * 100)}%`,
        },
        grid: { color: 'rgba(30, 45, 56, 0.08)' },
      },
      x: {
        ticks: {
          color: '#1E2D38',
          maxRotation: 0,
          autoSkip: false,
          callback: (_value, index) => {
            const maxDay = habitChartData.value?.labels?.length || 0
            return visibleTickDays(maxDay).has(index + 1) ? `Dia ${index + 1}` : ''
          },
        },
        grid: { display: false },
      },
    },
  }
}

const lineChartOptions = computed(() => buildHabitChartOptions(currentMetric.value))

// Painel do dia selecionado
const selectedDayData = computed(() => {
  const { history, current } = aggregatedHabit.value
  const idx = selectedDayIndex.value
  if (!history.length || idx == null || idx >= history.length) return null
  const h = history[idx]
  const cur = showCurrent.value && current ? (current.find(c => c.day === h.day) || null) : null
  const metric = currentMetric.value
  return {
    day: h.day,
    n: h.n,
    historicalLabel: formatHistoricalValue(metric, h),
    currentLabel: cur && cur.value !== null ? formatMetricValue(metric, cur.value) : 'sem registro',
    periodHistorical: h.periodFrequency != null && h.periodFrequency >= 0.5,
    periodCurrent: !!(cur && cur.isPeriod),
  }
})

function clampSelectedDay() {
  const { history, current } = aggregatedHabit.value
  if (!history.length) {
    selectedDayIndex.value = null
    return
  }
  if (selectedDayIndex.value == null || selectedDayIndex.value >= history.length) {
    selectedDayIndex.value = pickInitialDayIndex(history, current)
  }
}

async function loadAll() {
  loading.value = true
  try {
    allCycles.value = await getCyclesAsc()
    const ids = allCycles.value.map(c => c.id)
    const results = await Promise.all(ids.map(id => getCycleDays(id)))
    const map = {}
    ids.forEach((id, i) => { map[id] = results[i] })
    cycleDaysByCycle.value = map
    clampSelectedDay()
  } finally {
    loading.value = false
  }
}

function selectCount(count) {
  selectedCount.value = count
}

watch(selectedCount, clampSelectedDay)
watch(selectedMetric, clampSelectedDay)
watch(compareCurrent, clampSelectedDay)

defineExpose({ visibleTickDays, pickInitialDayIndex, formatHistoricalValue, formatMetricValue, yAxisRange })


function groupLabel(group) {
  return PERIOD_LABELS[group]
}

function daysRegisteredLabel(count) {
  return `${count} ${count === 1 ? 'dia registrado' : 'dias registrados'}`
}

function formatGroupValue(group) {
  const metric = currentMetric.value
  const s = periodSummary.value[group]
  if (!s || s.n === 0) return 'Sem registros'
  if (metric.numeric) {
    const unit = metricUnit(metric.key)
    return `Média: ${Math.round(s.avg * 10) / 10}${unit ? ' ' + unit : ''}`
  }
  return `Sim em ${Math.round(s.pct)}% dos dias registrados`
}

onMounted(loadAll)
</script>

<template>
  <main class="min-h-screen bg-sand-light p-4 pb-24">
    <h1 class="text-xl font-bold text-ocean-deep mb-6">Estatísticas</h1>

    <!-- Filtro de período (só com ciclos completos no histórico) -->
    <div v-if="hasData" class="flex gap-2 mb-6">
      <button
        @click="selectCount(3)"
        :class="selectedCount === 3
          ? 'bg-aqua-calm text-white shadow-sm'
          : 'bg-white/50 text-ocean-deep/60 hover:bg-white'"
        class="px-4 py-2 rounded-full text-sm font-medium transition-all duration-200"
      >
        Últimos 3 ciclos completos
      </button>
      <button
        @click="selectCount(6)"
        :class="selectedCount === 6
          ? 'bg-aqua-calm text-white shadow-sm'
          : 'bg-white/50 text-ocean-deep/60 hover:bg-white'"
        class="px-4 py-2 rounded-full text-sm font-medium transition-all duration-200"
      >
        Últimos 6 ciclos completos
      </button>
    </div>
    <p v-else-if="!loading && currentCycleEntry" class="text-ocean-deep/50 text-sm mb-6">
      A comparação com ciclos anteriores aparece aqui quando o próximo ciclo começar. Por enquanto, seu ciclo atual continua no gráfico abaixo.
    </p>

    <!-- Estado vazio -->
    <div
      v-if="!loading && !hasData && !currentCycleEntry"
      class="flex flex-col items-center justify-center py-16 text-center"
    >
      <div class="w-16 h-16 rounded-full bg-coral-mist flex items-center justify-center mb-4">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#E08585" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="w-8 h-8">
          <path d="M21 12a9 9 0 1 1-9-9" />
          <path d="M21 3v6h-6" />
          <path d="M21 3l-7 7" />
        </svg>
      </div>
      <p class="text-ocean-deep/50 text-base font-medium max-w-xs">
        Registre alguns ciclos para ver suas estatísticas. A comparação por período do ciclo aparece quando o próximo ciclo começar.
      </p>
    </div>

    <!-- Gráficos -->
    <div v-if="hasData || currentCycleEntry" class="space-y-6">
      <!-- Duração corrigida (Bar) -->
      <div v-if="hasData" class="bg-white/50 rounded-2xl p-4 shadow-sm">
        <Bar
          v-if="barChartData"
          :data="barChartData"
          :options="barChartOptions"
          class="max-h-64"
        />
      </div>

      <!-- Hábitos no ciclo -->
      <section class="bg-white/50 rounded-2xl p-4 shadow-sm">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-sm font-medium text-ocean-deep/50 uppercase tracking-wider">Hábitos no ciclo</h2>
          <button
            type="button"
            @click="showChartInfo = !showChartInfo"
            :aria-expanded="showChartInfo ? 'true' : 'false'"
            aria-label="Informações do gráfico"
            class="w-7 h-7 rounded-full border border-ocean-deep/20 text-ocean-deep/60 text-xs font-semibold flex items-center justify-center hover:bg-white"
          >i</button>
        </div>

        <div v-if="showChartInfo" class="mb-3 space-y-1">
          <p class="text-xs text-ocean-deep/60">
            Pontos em coral indicam dias com menstruação frequente no histórico (frequência de 50% ou mais). A linha cheia é a média histórica e a tracejada é o ciclo atual. Toque no gráfico para ver um dia no painel abaixo.
          </p>
          <p class="text-xs text-ocean-deep/60">
            As médias usam apenas dias registrados — dias sem registro não contam como zero.
          </p>
          <p v-if="!hasData" class="text-xs text-ocean-deep/60">
            A comparação por período aparece quando o próximo ciclo começar; por enquanto, o gráfico mostra o ciclo atual.
          </p>
        </div>

        <div class="flex gap-2 flex-wrap mb-4" role="group" aria-label="Selecionar métrica">
          <button
            v-for="metric in METRICS"
            :key="metric.key"
            @click="selectedMetric = metric.key"
            :class="selectedMetric === metric.key
              ? 'bg-aqua-calm text-white shadow-sm'
              : 'bg-white/70 text-ocean-deep/60 hover:bg-white'"
            class="px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200"
          >
            {{ metric.label }}
          </button>
        </div>

        <!-- Chips de série + interruptor -->
        <div class="flex items-center gap-3 flex-wrap mb-2">
          <span class="flex items-center gap-1.5 text-xs text-ocean-deep/70">
            <span class="w-2.5 h-2.5 rounded-full bg-aqua-calm inline-block" aria-hidden="true"></span>
            Média histórica
          </span>
          <span v-if="showCurrent" class="flex items-center gap-1.5 text-xs text-ocean-deep/70">
            <span class="w-2.5 h-2.5 rounded-full bg-ocean-deep inline-block" aria-hidden="true"></span>
            Ciclo atual
          </span>
          <label v-if="hasCurrentSeries" class="flex items-center gap-2 text-xs font-medium text-ocean-deep ml-auto">
            <input
              v-model="compareCurrent"
              type="checkbox"
              role="switch"
              data-test="compare-current"
              aria-label="Comparar com ciclo atual"
              class="accent-aqua-calm w-4 h-4"
            />
            Comparar com ciclo atual
          </label>
        </div>

        <!-- Gráfico compacto (altura explícita) -->
        <div v-if="lineChartData" class="relative" style="height: 220px" data-test="habit-chart-container">
          <Line
            :data="lineChartData"
            :options="lineChartOptions"
            class="h-full"
          />
        </div>
        <p v-else class="text-ocean-deep/40 text-sm py-6 text-center">
          Sem registros de {{ currentMetric.label }} neste período. Registre no Diário ou escolha outra métrica.
        </p>

        <!-- Painel do dia selecionado -->
        <div
          v-if="lineChartData && selectedDayData"
          class="mt-3 bg-sand-light rounded-xl px-4 py-3"
          data-test="day-panel"
        >
          <div class="flex items-center justify-between gap-2">
            <p class="text-sm font-semibold text-ocean-deep">Dia {{ selectedDayData.day }}</p>
            <div class="flex gap-1.5">
              <span
                v-if="selectedDayData.periodHistorical"
                class="text-[10px] font-medium text-coral-flow bg-coral-mist rounded-full px-2 py-0.5"
              >Menstruação (histórico)</span>
              <span
                v-if="selectedDayData.periodCurrent"
                class="text-[10px] font-medium text-coral-flow bg-coral-mist rounded-full px-2 py-0.5"
              >Menstruação (ciclo atual)</span>
            </div>
          </div>
          <p class="text-xs text-ocean-deep/70 mt-1">Média histórica: {{ selectedDayData.historicalLabel }}</p>
          <p class="text-xs text-ocean-deep/50">{{ daysRegisteredLabel(selectedDayData.n) }}</p>
          <p v-if="showCurrent" class="text-xs text-ocean-deep/70 mt-1">Ciclo atual: {{ selectedDayData.currentLabel }}</p>
        </div>
      </section>

      <!-- Resumo por período -->
      <section v-if="hasData" class="bg-white/50 rounded-2xl p-4 shadow-sm">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-sm font-medium text-ocean-deep/50 uppercase tracking-wider">Resumo por período</h2>
          <button
            type="button"
            @click="showSummaryInfo = !showSummaryInfo"
            :aria-expanded="showSummaryInfo ? 'true' : 'false'"
            aria-label="Informações do resumo"
            class="w-7 h-7 rounded-full border border-ocean-deep/20 text-ocean-deep/60 text-xs font-semibold flex items-center justify-center hover:bg-white"
          >i</button>
        </div>
        <div class="space-y-3">
          <div
            v-for="group in ['menstruacao', 'meio', 'pre']"
            :key="group"
            class="bg-sand-light rounded-xl px-4 py-3 flex items-center justify-between"
          >
            <div>
              <p class="text-sm font-medium text-ocean-deep">{{ groupLabel(group) }}</p>
              <p class="text-xs text-ocean-deep/50">{{ formatGroupValue(group) }}</p>
            </div>
            <span class="text-xs text-ocean-deep/40">
              {{ periodSummary[group].n > 0 ? daysRegisteredLabel(periodSummary[group].n) : '' }}
            </span>
          </div>
        </div>
        <div v-if="showSummaryInfo">
          <p class="text-xs text-ocean-deep/40 mt-3">
            A contagem mostra quantos dias com registro da métrica entraram no cálculo. Dias sem registro não contam como zero.
          </p>
          <p class="text-xs text-ocean-deep/40 mt-1">
            Os grupos consideram apenas ciclos com próximo início conhecido e não identificam fase fértil ou ovulação.
          </p>
        </div>
      </section>

    </div>
  </main>
</template>
