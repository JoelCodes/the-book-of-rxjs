<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from 'vue'
import * as rx from 'rxjs'
import { EditorState, Compartment } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { javascript } from '@codemirror/lang-javascript'
import { transform } from 'sucrase'
import { themeExt, watchTheme } from './editorTheme'

const props = defineProps<{ height?: string }>()

type Entry = { t: number; type: 'next' | 'error' | 'complete' | 'log'; value: string }
type RxFile = { name: string; code: string }

const files = ref<RxFile[]>([])
const active = ref(0)
const logs = ref<Entry[]>([])
const running = ref(false)
const slotEl = ref<HTMLElement | null>(null)
const hosts: (HTMLElement | null)[] = []
const views: EditorView[] = []
const themeComp = new Compartment()
let disposeTheme = () => {}

let subs: rx.Subscription[] = []
let start = 0

// Basename without extension: "./count-up.ts" and "count-up" both key to "count-up".
const key = (spec: string) => spec.split('/').pop()!.replace(/\.(ts|tsx|js|mjs)$/, '')

function parseFiles(raw: string): RxFile | null {
  const lines = raw.replace(/\n$/, '').split('\n')
  const m = lines[0]?.match(/^\s*\/\/\s*@file\s+(.+?)\s*$/)
  const name = m ? m[1] : 'main'
  const code = m ? lines.slice(1).join('\n').replace(/^\n/, '') : raw
  return { name, code }
}

function setHost(el: any, i: number) {
  hosts[i] = el as HTMLElement | null
}

function buildView(host: HTMLElement, doc: string) {
  return new EditorView({
    parent: host,
    state: EditorState.create({
      doc,
      extensions: [
        basicSetup,
        javascript({ typescript: true }),
        keymap.of([indentWithTab]),
        themeComp.of(themeExt()),
        EditorView.theme({
          '&': { fontSize: '13px' },
          '.cm-content': { fontFamily: 'var(--vp-font-family-mono)' },
          '&.cm-focused': { outline: 'none' },
        }),
      ],
    }),
  })
}

function fmt(v: unknown): string {
  if (typeof v === 'string') return JSON.stringify(v)
  try { return JSON.stringify(v) } catch { return String(v) }
}
function push(type: Entry['type'], value: string) {
  logs.value = [...logs.value, { t: Math.round(performance.now() - start), type, value }]
}
function teardown() {
  subs.forEach(s => s.unsubscribe())
  subs = []
  running.value = false
}

function run() {
  teardown()
  logs.value = []
  start = performance.now()
  running.value = true

  const subscribe = (obs: rx.Observable<unknown>, label = '') => {
    const tag = label ? label + ': ' : ''
    const sub = obs.subscribe({
      next: v => push('next', tag + fmt(v)),
      error: e => { push('error', tag + ((e as any)?.message ?? fmt(e))); running.value = subs.some(s => !s.closed) },
      complete: () => { push('complete', tag + '∎'); running.value = subs.some(s => !s.closed) },
    })
    subs.push(sub)
    return sub
  }
  const log = (...args: unknown[]) => push('log', args.map(fmt).join(' '))

  // Transpile every file (strip types, ESM -> CJS) up front.
  const sources: Record<string, string> = {}
  try {
    files.value.forEach((f, i) => {
      const code = views[i] ? views[i].state.doc.toString() : f.code
      sources[key(f.name)] = transform(code, {
        transforms: ['typescript', 'imports'],
        disableESTransforms: true,
      }).code
    })
  } catch (e: any) {
    push('error', 'TypeScript: ' + (e?.message ?? String(e)))
    running.value = false
    return
  }

  // RxJS exported as ambient names in every module (like RunRx), so examples can
  // use `Observable`, `of`, etc. without importing. This also shadows any stray
  // global of the same name (e.g. window.Observable), whose subscribe() returns
  // undefined and would silently break `const sub = subscribe(...)`.
  const names = Object.keys(rx)
  const rxValues = names.map(n => (rx as any)[n])

  // Tiny CommonJS resolver: 'rxjs' -> the library, relative specifiers -> sibling files.
  const cache: Record<string, any> = {}
  const req = (spec: string): any => {
    if (spec === 'rxjs' || spec.startsWith('rxjs/')) return rx
    const k = key(spec)
    if (k in cache) return cache[k]
    if (!(k in sources)) throw new Error(`Cannot find module '${spec}'`)
    const module = { exports: {} as any }
    cache[k] = module.exports
    // eslint-disable-next-line no-new-func
    const fn = new Function('require', 'exports', 'module', 'subscribe', 'log', ...names, sources[k])
    fn(req, module.exports, module, subscribe, log, ...rxValues)
    cache[k] = module.exports
    return module.exports
  }

  const entry = files.value.find(f => key(f.name) === 'main') ?? files.value[files.value.length - 1]
  try {
    req(entry.name)
  } catch (e: any) {
    push('error', e?.message ?? String(e))
    running.value = false
  }
  if (subs.length === 0) running.value = false
}

onMounted(async () => {
  const blocks = slotEl.value ? Array.from(slotEl.value.querySelectorAll('code')) : []
  files.value = blocks
    .map(b => parseFiles(b.textContent ?? ''))
    .filter((f): f is RxFile => !!f && f.code.trim().length > 0)
  // default active tab to main if present
  const mainIdx = files.value.findIndex(f => key(f.name) === 'main')
  if (mainIdx >= 0) active.value = mainIdx
  await nextTick()
  files.value.forEach((f, i) => {
    if (hosts[i]) views[i] = buildView(hosts[i]!, f.code)
  })
  disposeTheme = watchTheme(themeComp, () => views)
})

onUnmounted(() => { disposeTheme(); teardown(); views.forEach(v => v?.destroy()) })
</script>

<template>
  <div class="runrx">
    <div ref="slotEl" style="display: none"><slot /></div>
    <div class="rxf-tabs">
      <button
        v-for="(f, i) in files"
        :key="f.name"
        class="rxf-tab"
        :class="{ active: i === active }"
        @click="active = i"
      >{{ f.name }}</button>
    </div>
    <div class="rxf-editors">
      <div
        v-for="(f, i) in files"
        v-show="i === active"
        :key="f.name"
        :ref="el => setHost(el, i)"
        class="runrx-editor"
        :style="{ '--rx-min': height ?? '8rem' }"
      />
    </div>
    <div class="runrx-bar">
      <button class="runrx-run" @click="run">▶ Run</button>
      <button class="runrx-clear" @click="teardown(); logs = []">Clear</button>
      <span v-if="running" class="runrx-live">● live</span>
    </div>
    <div class="runrx-out">
      <div v-if="logs.length === 0" class="runrx-empty">Output appears here.</div>
      <div v-for="(e, i) in logs" :key="i" :class="['runrx-line', 'runrx-' + e.type]">
        <span class="runrx-t">{{ e.t }}ms</span>
        <span class="runrx-type">{{ e.type }}</span>
        <span class="runrx-val">{{ e.value }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.runrx {
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
  margin: 1rem 0;
}
.rxf-tabs {
  display: flex;
  gap: 0;
  background: var(--vp-c-bg-alt);
  border-bottom: 1px solid var(--vp-c-divider);
  overflow-x: auto;
}
.rxf-tab {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  padding: 0.4rem 0.9rem;
  border: 0;
  border-right: 1px solid var(--vp-c-divider);
  background: transparent;
  color: var(--vp-c-text-2);
  cursor: pointer;
  white-space: nowrap;
}
.rxf-tab.active {
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-weight: 600;
}
.runrx-editor :deep(.cm-editor) { min-height: var(--rx-min, 8rem); }
.runrx-editor :deep(.cm-scroller) { overflow: auto; }
.runrx-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border-top: 1px solid var(--vp-c-divider);
  border-bottom: 1px solid var(--vp-c-divider);
}
.runrx-run, .runrx-clear {
  font-size: 13px;
  padding: 0.25rem 0.75rem;
  border-radius: 6px;
  border: 1px solid var(--vp-c-divider);
  cursor: pointer;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
}
.runrx-run { background: var(--vp-c-brand-1); color: #fff; border-color: transparent; }
.runrx-live { color: var(--vp-c-green-1); font-size: 12px; margin-left: auto; }
.runrx-out {
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  padding: 0.5rem 0.75rem;
  max-height: 16rem;
  overflow: auto;
}
.runrx-empty { color: var(--vp-c-text-3); }
.runrx-line { display: flex; gap: 0.75rem; padding: 1px 0; }
.runrx-t { color: var(--vp-c-text-3); min-width: 3.5rem; text-align: right; }
.runrx-type { min-width: 4.5rem; }
.runrx-next .runrx-type { color: var(--vp-c-brand-1); }
.runrx-complete .runrx-type { color: var(--vp-c-green-1); }
.runrx-error .runrx-type { color: var(--vp-c-red-1); }
.runrx-log .runrx-type { color: var(--vp-c-text-3); }
.runrx-val { white-space: pre-wrap; word-break: break-word; }
</style>
