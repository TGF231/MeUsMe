import { TAXA_WHISPER, reamostrar } from '../fala.ts'

/** Silêncio depois da fala que encerra a gravação sozinho. */
const SILENCIO_FIM_S = 1.2
/** Sem começar a falar nesse tempo, desiste. */
const ESPERA_FALA_S = 8
/** Teto de uma gravação. */
const MAXIMO_S = 60
/** Volume (RMS) a partir do qual um trecho conta como fala. */
const LIMIAR_FALA = 0.015

let pararAgora: (() => void) | null = null

/** Encerra a gravação em andamento (segundo toque no microfone). */
export const pararGravacao = () => pararAgora?.()

/**
 * Grava pelo microfone até um silêncio depois da fala (ou `pararGravacao`) e devolve as amostras em 16 kHz mono, para
 * o Whisper do app Windows. O AudioContext é pedido já em 16 kHz; se o navegador não aceitar, reamostra no fim.
 */
export async function gravarFala(): Promise<Float32Array> {
  const fluxo = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
  let ctx: AudioContext
  try {
    ctx = new AudioContext({ sampleRate: TAXA_WHISPER })
  } catch {
    ctx = new AudioContext()
  }
  const fonte = ctx.createMediaStreamSource(fluxo)
  // ScriptProcessor é antigo, mas funciona no WebView2 sem arquivo de worklet à parte.
  const no = ctx.createScriptProcessor(4096, 1, 1)
  const pedacos: Float32Array[] = []
  let falou = false
  let silencio = 0
  let total = 0

  return new Promise((resolve) => {
    const terminar = () => {
      pararAgora = null
      no.disconnect()
      fonte.disconnect()
      fluxo.getTracks().forEach((t) => t.stop())
      const juntas = new Float32Array(pedacos.reduce((n, p) => n + p.length, 0))
      let pos = 0
      for (const p of pedacos) {
        juntas.set(p, pos)
        pos += p.length
      }
      const taxa = ctx.sampleRate
      void ctx.close()
      resolve(reamostrar(juntas, taxa, TAXA_WHISPER))
    }
    pararAgora = terminar
    no.onaudioprocess = (e) => {
      const dado = new Float32Array(e.inputBuffer.getChannelData(0))
      pedacos.push(dado)
      const dur = dado.length / ctx.sampleRate
      total += dur
      const rms = Math.sqrt(dado.reduce((s, x) => s + x * x, 0) / dado.length)
      if (rms >= LIMIAR_FALA) {
        falou = true
        silencio = 0
      } else silencio += dur
      if ((falou && silencio >= SILENCIO_FIM_S) || (!falou && total >= ESPERA_FALA_S) || total >= MAXIMO_S) terminar()
    }
    fonte.connect(no)
    no.connect(ctx.destination)
  })
}
