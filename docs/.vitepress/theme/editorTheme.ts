import type { Compartment } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { oneDark } from '@codemirror/theme-one-dark'

// VitePress toggles a `.dark` class on <html>; the runnable editors track it.
export const isDark = () =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark')

// Dark pages use One Dark; light pages fall back to CodeMirror's default light
// highlighting (supplied by basicSetup), so the editor matches the page.
export const themeExt = (dark = isDark()) => (dark ? oneDark : [])

// Reconfigure each view's theme compartment whenever the page theme flips, and
// run an optional side effect (used to restyle the live iframe). Returns a
// disposer; a no-op during SSR.
export function watchTheme(
  comp: Compartment,
  views: () => EditorView[],
  onChange?: (dark: boolean) => void,
) {
  if (typeof document === 'undefined') return () => {}
  const apply = () => {
    const dark = isDark()
    const ext = themeExt(dark)
    views().forEach(v => v.dispatch({ effects: comp.reconfigure(ext) }))
    onChange?.(dark)
  }
  const obs = new MutationObserver(apply)
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => obs.disconnect()
}
