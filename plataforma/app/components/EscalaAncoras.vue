<script setup lang="ts">
// Escala min–max com âncora por valor: ancoras[min + i]; string vazia ou
// ausente = valor sem âncora (mostra só o número). Modo foco/contínua: lista
// com âncora visível por linha. Modo compacta: escada segmentada de números
// (title = âncora); quando SÓ os extremos têm âncora (ex.: GBO 0–10), os
// rótulos dos extremos aparecem visíveis sob a escada (legível a 320 px).
// Radios nativos: teclado grátis. min/max default 1/5 — os usos antigos
// (folha de codificação C2) ficam exatamente como eram.
const props = withDefaults(defineProps<{
  rotulo: string
  ancoras: string[]
  modelValue: number
  compacta?: boolean
  nome: string
  min?: number
  max?: number
}>(), { min: 1, max: 5 })
const emit = defineEmits<{ (e: 'update:modelValue', v: number): void }>()

const span = computed(() => props.max - props.min + 1)
const valor = (i: number) => props.min + i // i 0-based
const ancora = (i: number) => props.ancoras[i] ?? ''
// padrão "âncoras só nos extremos" (meio todo vazio) — só vale com span ≥ 3
const soExtremos = computed(() => {
  if (span.value < 3 || !ancora(0) || !ancora(span.value - 1)) return false
  for (let i = 1; i < span.value - 1; i++) if (ancora(i)) return false
  return true
})
</script>

<template>
  <div class="escala" tabindex="0" :data-dim="nome">
    <h3>{{ rotulo }}</h3>
    <div v-if="!compacta" class="opts">
      <label v-for="i in span" :key="i" class="opt" :class="{ sel: modelValue === valor(i - 1) }">
        <input type="radio" :name="nome" :checked="modelValue === valor(i - 1)" @change="emit('update:modelValue', valor(i - 1))">
        <span class="num">{{ valor(i - 1) }}</span><span>{{ ancora(i - 1) }}</span>
      </label>
    </div>
    <template v-else>
      <div class="seg">
        <button
          v-for="i in span" :key="i" type="button" :class="{ sel: modelValue === valor(i - 1) }"
          :title="ancora(i - 1)" @click="emit('update:modelValue', valor(i - 1))"
        >{{ valor(i - 1) }}</button>
      </div>
      <p v-if="soExtremos" class="extremos"><span>{{ ancora(0) }}</span><span>{{ ancora(span - 1) }}</span></p>
    </template>
  </div>
</template>

<style scoped>
.escala { margin-top: 1.2rem; }
.escala:focus-visible { outline: 2px solid #7cb1ff; outline-offset: 4px; border-radius: 8px; }
h3 { font-size: .95rem; font-weight: 600; margin: 0 0 .35rem; color: #e8eaed; }
.opts { display: flex; flex-direction: column; gap: .25rem; }
.opt { display: flex; align-items: baseline; gap: .6rem; padding: .45rem .6rem; border: 1px solid transparent; border-radius: 8px; cursor: pointer; }
.opt:hover { border-color: #2a2d31; }
.opt.sel { border-color: #7ce05c; background: #16341f33; }
.opt input { position: absolute; opacity: 0; }
.opt .num { color: #9aa0a6; font-size: .85rem; min-width: 1rem; }
.opt.sel .num { color: #7ce05c; font-weight: 700; }
.seg { display: flex; gap: .4rem; }
.seg button { flex: 1; padding: .55rem 0; background: #1b1e22; color: #e8eaed; border: 1px solid #2a2d31; border-radius: 8px; font-size: 1.05rem; cursor: pointer; }
.seg button.sel { border-color: #7ce05c; background: #16341f; color: #7ce05c; font-weight: 700; }
.extremos { display: flex; justify-content: space-between; gap: .5rem; margin: .25rem 0 0; font-size: .78rem; color: #9aa0a6; }
</style>
