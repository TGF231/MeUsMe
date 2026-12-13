import { TAXA_WHISPER, reamostrar } from '../fala.ts'

/** Silêncio depois da fala que encerra a gravação sozinho. */
const SILENCIO_FIM_S = 2.5
/** Sem começar a falar nesse tempo, desiste. */
const ESPERA_FALA_S = 8
/** Silêncio que fica no fim do áudio enviado ao Whisper. */
const SOBRA_FIM_S = 0.4
/** Teto de uma gravação. */
const MAXIMO_S = 60
/** Volume (RMS) a partir do qual um trecho conta como fala. */
const LIMIAR_FALA = 0.015
/** Sem nenhum som chegando nesse tempo, o microfone não está entregando áudio. */
const SEM_AUDIO_S = 2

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
  // O Chromium pode criar o contexto suspenso (sem gesto recente); sem isso nenhum trecho chega e a gravação não acaba.
  await ctx.resume().catch(() => undefined)
  const fonte = ctx.createMediaStreamSource(fluxo)
  // ScriptProcessor é antigo, mas funciona no WebView2 sem arquivo de worklet à parte.
  const no = ctx.createScriptProcessor(4096, 1, 1)
  const pedacos: Float32Array[] = []
  let falou = false
  let silencio = 0
  let total = 0

  return new Promise((resolve, reject) => {
    let feito = false
    let chegou = false
    // Relógio de parede: os limites valem mesmo se o áudio parar de chegar.
    const teto = setTimeout(() => terminar(), MAXIMO_S * 1000)
    const vigia = setTimeout(() => {
      if (chegou) return
      encerrar()
      reject(new Error('sem-audio'))
    }, SEM_AUDIO_S * 1000)
    const encerrar = () => {
      feito = true
      clearTimeout(teto)
      clearTimeout(vigia)
      pararAgora = null
      no.disconnect()
      fonte.disconnect()
      fluxo.getTracks().forEach((t) => t.stop())
      void ctx.close().catch(() => undefined)
    }
    const terminar = () => {
      if (feito) return
      const taxa = ctx.sampleRate
      encerrar()
      const juntas = new Float32Array(pedacos.reduce((n, p) => n + p.length, 0))
      let pos = 0
      for (const p of pedacos) {
        juntas.set(p, pos)
        pos += p.length
      }
      // O silêncio do fim fica de fora (sobra um respiro): o Whisper inventa frases no silêncio, e o tamanho do áudio
      // passa a ser a duração da fala.
      const fim = falou ? Math.max(0, juntas.length - Math.max(0, silencio - SOBRA_FIM_S) * taxa) : juntas.length
      resolve(reamostrar(juntas.subarray(0, Math.round(fim)), taxa, TAXA_WHISPER))
    }
    pararAgora = terminar
    no.onaudioprocess = (e) => {
      if (feito) return
      chegou = true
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
