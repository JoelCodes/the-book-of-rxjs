<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from 'vue'
import * as rx from 'rxjs'
import { EditorState, Compartment } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { javascript } from '@codemirror/lang-javascript'
import { html } from '@codemirror/lang-html'
import { transform } from 'sucrase'
import { themeExt, watchTheme } from './editorTheme'

const props = defineProps<{ height?: string }>()

type Tab = { lang: 'html' | 'js'; label: string; code: string }

const tabs = ref<Tab[]>([])
const active = ref(0)
const error = ref('')
const running = ref(false)
const slotEl = ref<HTMLElement | null>(null)
const frameEl = ref<HTMLIFrameElement | null>(null)
const hosts: (HTMLElement | null)[] = []
const views: EditorView[] = []
const themeComp = new Compartment()
let disposeTheme = () => {}
let frameRO: ResizeObserver | null = null

function setHost(el: any, i: number) {
  hosts[i] = el as HTMLElement | null
}

function buildView(host: HTMLElement, doc: string, lang: Tab['lang']) {
  return new EditorView({
    parent: host,
    state: EditorState.create({
      doc,
      extensions: [
        basicSetup,
        lang === 'html' ? html() : javascript({ typescript: true }),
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

function current(lang: Tab['lang']) {
  const i = tabs.value.findIndex(t => t.lang === lang)
  if (i < 0) return ''
  return views[i] ? views[i].state.doc.toString() : tabs.value[i].code
}

// Pull the page's current background/text straight from VitePress CSS vars so
// the frame body matches light/dark exactly. The frame is a separate document,
// so it can't inherit these — we read the computed values and inline them.
function frameCss() {
  const s = getComputedStyle(document.documentElement)
  const bg = s.getPropertyValue('--vp-c-bg').trim() || '#fff'
  const fg = s.getPropertyValue('--vp-c-text-1').trim() || '#000'
  return `body{font-family:system-ui,-apple-system,sans-serif;margin:.75rem;background:${bg};color:${fg}}` +
    'button,input,select{font:inherit}'
}

// Re-read the vars and update the live frame's injected style on a theme flip.
function restyleFrame() {
  const w: any = frameEl.value?.contentWindow
  const st = w?.document?.head?.querySelector('style[data-rx]')
  if (st) st.textContent = frameCss()
}

function run() {
  error.value = ''
  const userHtml = current('html')

  let js: string
  try {
    js = transform(current('js'), { transforms: ['typescript'], disableESTransforms: true }).code
  } catch (e: any) {
    error.value = 'TypeScript: ' + (e?.message ?? String(e))
    return
  }

  const frame = frameEl.value
  if (!frame) return

  // Run the user JS inside the frame's realm once its DOM is parsed. RxJS is
  // copied onto the frame window (operators become globals, like the page's
  // other runners); element ids resolve as globals the same way.
  frame.onload = () => {
    const w: any = frame.contentWindow
    if (!w) return
    const style = w.document.createElement('style')
    style.setAttribute('data-rx', '')
    style.textContent = frameCss()
    w.document.head.appendChild(style)

    // Grow the iframe to fit its content (the min-height prop is the floor).
    // Observing from the parent works because the frame is same-origin; the
    // observer re-fires as RxJS mutates the DOM. Discarded with the old realm.
    const sizeTo = () => { frame.style.height = w.document.documentElement.scrollHeight + 'px' }
    frameRO?.disconnect()
    frameRO = new w.ResizeObserver(sizeTo)
    frameRO.observe(w.document.documentElement)
    sizeTo()
    w.onerror = (m: any, s: any, l: any, c: any, e: any) => {
      error.value = (e && e.message) || String(m)
      return true
    }
    // Expose RxJS as frame globals (not function params) so a user `let count`
    // shadows the `count` operator instead of redeclaring a parameter. Per-key
    // try/catch skips read-only window props (e.g. a key named `window`).
    for (const k of Object.keys(rx)) {
      try { w[k] = (rx as any)[k] } catch { /* read-only global, skip */ }
    }
    // Built in the frame's realm so `document` and element-id globals resolve
    // to the frame; free RxJS identifiers resolve to the globals set above.
    try {
      const fn = new w.Function(js)
      fn()
    } catch (e: any) {
      error.value = e?.message ?? String(e)
    }
  }

  // Rewriting srcdoc discards the old realm — every prior subscription and timer
  // dies with it, so there is nothing to tear down by hand. No <script> tag is
  // injected (it would need escaping and trips the SFC parser); we eval instead.
  frame.srcdoc = `<!doctype html><html><head></head><body>${userHtml}</body></html>`
  running.value = true
}

onMounted(async () => {
  const blocks = slotEl.value ? Array.from(slotEl.value.querySelectorAll('code')) : []
  tabs.value = blocks
    .map((b): Tab => {
      // VitePress puts the language class on the wrapper div, not the <code>.
      const isHtml = !!b.closest('[class*="language-html"]')
      return {
        lang: isHtml ? 'html' : 'js',
        label: isHtml ? 'HTML' : 'JS',
        code: (b.textContent ?? '').replace(/\n$/, ''),
      }
    })
    .filter(t => t.code.trim().length > 0)
  await nextTick()
  tabs.value.forEach((t, i) => {
    if (hosts[i]) views[i] = buildView(hosts[i]!, t.code, t.lang)
  })
  disposeTheme = watchTheme(themeComp, () => views, restyleFrame)
})

onUnmounted(() => { disposeTheme(); frameRO?.disconnect(); views.forEach(v => v?.destroy()) })
</script>

<template>
  <div class="runrx">
    <div ref="slotEl" style="display: none"><slot /></div>
    <div class="rxf-tabs">
      <button
        v-for="(t, i) in tabs"
        :key="t.label"
        class="rxf-tab"
        :class="{ active: i === active }"
        @click="active = i"
      >{{ t.label }}</button>
    </div>
    <div class="rxf-editors">
      <div
        v-for="(t, i) in tabs"
        v-show="i === active"
        :key="t.label"
        :ref="el => setHost(el, i)"
        class="runrx-editor"
        :style="{ '--rx-min': height ?? '8rem' }"
      />
    </div>
    <div class="runrx-bar">
      <button class="runrx-run" @click="run">▶ Run</button>
      <span v-if="error" class="runrx-err">{{ error }}</span>
      <span v-else-if="running" class="runrx-live">● live</span>
    </div>
    <!-- Same-origin by design: the frame reads parent.__RX__ to get RxJS. Still
         more isolated than RunRx, which runs reader code in the main page realm. -->
    <iframe
      ref="frameEl"
      class="rxd-frame"
      :style="{ '--rx-frame': height ?? '10rem' }"
    />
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
.runrx-run {
  font-size: 13px;
  padding: 0.25rem 0.75rem;
  border-radius: 6px;
  border: 1px solid transparent;
  cursor: pointer;
  background: var(--vp-c-brand-1);
  color: #fff;
}
.runrx-live { color: var(--vp-c-green-1); font-size: 12px; margin-left: auto; }
.runrx-err { color: var(--vp-c-red-1); font-size: 12px; font-family: var(--vp-font-family-mono); margin-left: auto; }
.rxd-frame {
  width: 100%;
  min-height: var(--rx-frame, 10rem);
  border: 0;
  background: var(--vp-c-bg);
  display: block;
}
</style>
