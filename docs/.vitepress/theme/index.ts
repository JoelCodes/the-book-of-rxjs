import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import RunRx from './RunRx.vue'
import RunRxFiles from './RunRxFiles.vue'
import RunRxDom from './RunRxDom.vue'
import Marble from './Marble.vue'
import Quiz from './Quiz.vue'
import Exercise from './Exercise.vue'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('RunRx', RunRx)
    app.component('RunRxFiles', RunRxFiles)
    app.component('RunRxDom', RunRxDom)
    app.component('Marble', Marble)
    app.component('Quiz', Quiz)
    app.component('Exercise', Exercise)
  },
} satisfies Theme
