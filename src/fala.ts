/**
 * Partes puras do ditado com Whisper no app Windows (docs/superpowers/specs/2026-12-12-whisper-windows-design.md):
 * limpar o texto que volta, montar o WAV que vai e descartar o que não é fala (regras do MegSpeachTT).
 */

/** Taxa que o Whisper espera. */
export const TAXA_WHISPER = 16000
/** Menos fala que isso é toque sem querer. */
const FALA_MINIMA_S = 0.4
/** Pico abaixo disso é microfone mudo ou desligado. */
const PICO_MINIMO = 0.02

/** Frases que o Whisper inventa no silêncio do fim do áudio (vêm das legendas com que foi treinado). */
const INVENTADAS = /(?:^|[.!?]\s+)(?:obrigad[oa]s?(?: por assistir)?|tchau|legendas? (?:pela|por) [^.!?]*|inscreva-se[^.!?]*)[.!?]*\s*$/i

/** Tira as marcas de não-fala ([BLANK_AUDIO], (música), *risos*), as frases inventadas do fim e junta os espaços. */
export function limparTranscricao(texto: string) {
  let t = texto
    .replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // Pode vir mais de uma no fim ("Obrigado. Tchau.").
  while (INVENTADAS.test(t)) t = t.replace(INVENTADAS, '').trim()
  // O ponto final que o Whisper põe na frase não entra no título.
  return t.replace(/\.$/, '')
}

/** Amostras em ponto flutuante (−1 a 1) para WAV PCM s16 mono. */
export function wavDePcm(amostras: Float32Array, taxa: number): Uint8Array {
  const dados = amostras.length * 2
  const wav = new Uint8Array(44 + dados)
  const v = new DataView(wav.buffer)
  const texto = (pos: number, s: string) => [...s].forEach((c, i) => v.setUint8(pos + i, c.charCodeAt(0)))
  texto(0, 'RIFF')
  v.setUint32(4, 36 + dados, true)
  texto(8, 'WAVE')
  texto(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, taxa, true)
  v.setUint32(28, taxa * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  texto(36, 'data')
  v.setUint32(40, dados, true)
  amostras.forEach((a, i) => {
    const x = Math.max(-1, Math.min(1, a))
    v.setInt16(44 + i * 2, x < 0 ? x * 32768 : x * 32767, true)
  })
  return wav
}

/** Há fala para mandar: duração mínima e pico audível. */
export function temFala(amostras: Float32Array, taxa: number) {
  if (amostras.length < FALA_MINIMA_S * taxa) return false
  let pico = 0
  for (const a of amostras) pico = Math.max(pico, Math.abs(a))
  return pico >= PICO_MINIMO
}

/** Reamostragem linear (o navegador pode ignorar a taxa pedida ao AudioContext). */
export function reamostrar(amostras: Float32Array, de: number, para: number): Float32Array {
  if (de === para) return amostras
  const n = Math.round((amostras.length * para) / de)
  const saida = new Float32Array(n)
  const passo = de / para
  for (let i = 0; i < n; i++) {
    const pos = i * passo
    const j = Math.floor(pos)
    const f = pos - j
    saida[i] = (amostras[j] ?? 0) * (1 - f) + (amostras[j + 1] ?? amostras[j] ?? 0) * f
  }
  return saida
}
