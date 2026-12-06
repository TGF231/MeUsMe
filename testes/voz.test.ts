import assert from 'node:assert/strict'
import { test } from 'node:test'

type Resultados = ArrayLike<ArrayLike<{ transcript: string }>>

/** Reconhecedor de mentira: o teste diz o que ele ouve e quando termina, como o do navegador. */
class Falso {
  static ultimo: Falso
  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 1
  onresult: ((e: { results: Resultados }) => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  inicios = 0
  /** Numa sessão contínua, o navegador manda sempre a lista inteira do que ouviu desde o start. */
  private sessao: string[] = []
  constructor() {
    Falso.ultimo = this
  }
  start() {
    this.inicios++
    this.sessao = []
  }
  stop() {
    // A última frase chega depois do stop, e só então a escuta termina.
    setTimeout(() => {
      this.ouvir('e a última frase')
      this.onend?.()
    }, 10)
  }
  ouvir(frase: string) {
    this.sessao.push(frase)
    this.onresult?.({ results: this.sessao.map((f) => [{ transcript: f }]) })
  }
}

;(globalThis as unknown as { window: Record<string, unknown> }).window = { webkitSpeechRecognition: Falso }
const { transcreverAoVivo } = await import('../src/nativo/voz.ts')

test('transcrição ao vivo: recomeça depois do silêncio e espera a última frase', async () => {
  const t = transcreverAoVivo()
  assert.ok(t, 'deveria transcrever no navegador')
  const r = Falso.ultimo
  r.ouvir('primeira parte')
  // Silêncio: o navegador encerra sozinho, e a transcrição recomeça.
  r.onend?.()
  assert.equal(r.inicios, 2)
  r.ouvir('segunda parte')
  assert.equal(await t.parar(), 'primeira parte segunda parte e a última frase')
})
