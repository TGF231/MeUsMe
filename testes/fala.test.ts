import assert from 'node:assert/strict'
import { test } from 'node:test'
import { limparTranscricao, reamostrar, temFala, wavDePcm } from '../src/fala.ts'

test('limpa as marcas de não-fala do Whisper e junta os espaços', () => {
  assert.equal(limparTranscricao(' [BLANK_AUDIO] comprar  pão (música) amanhã *risos* '), 'comprar pão amanhã')
  assert.equal(limparTranscricao('[BLANK_AUDIO]'), '')
  // O ponto final que o Whisper põe numa frase só não vira parte do título.
  assert.equal(limparTranscricao('Comprar pão.'), 'Comprar pão')
  assert.equal(limparTranscricao('Comprar pão. Ligar para o João.'), 'Comprar pão. Ligar para o João')
})

test('WAV 16 kHz mono s16: cabeçalho RIFF e amostras limitadas a ±1', () => {
  const wav = wavDePcm(new Float32Array([0, 1, -1, 2]), 16000)
  const v = new DataView(wav.buffer)
  assert.equal(wav.length, 44 + 4 * 2)
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF')
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE')
  assert.equal(v.getUint16(22, true), 1)
  assert.equal(v.getUint32(24, true), 16000)
  assert.equal(v.getUint16(34, true), 16)
  assert.equal(v.getUint32(40, true), 8)
  assert.deepEqual([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true), v.getInt16(50, true)], [0, 32767, -32768, 32767])
})

test('descarta menos de 0,4 s e microfone mudo; aceita fala audível', () => {
  const tom = (s: number, amp: number) => Float32Array.from({ length: s * 16000 }, (_, i) => amp * Math.sin(i / 5))
  assert.equal(temFala(tom(0.3, 0.5), 16000), false)
  assert.equal(temFala(tom(1, 0.001), 16000), false)
  assert.equal(temFala(tom(1, 0.5), 16000), true)
})

test('reamostra para 16 kHz pela razão das taxas', () => {
  assert.equal(reamostrar(new Float32Array(48000), 48000, 16000).length, 16000)
  const mesma = new Float32Array([1, 2])
  assert.equal(reamostrar(mesma, 16000, 16000), mesma)
})

test('limparTranscricao tira o "Obrigado." que o Whisper inventa no fim', () => {
  assert.equal(limparTranscricao('Comprar pão. Obrigado.'), 'Comprar pão')
  assert.equal(limparTranscricao('Comprar pão. Obrigado por assistir!'), 'Comprar pão')
})

test('limparTranscricao só tira a frase inventada solta, e todas do fim', () => {
  assert.equal(limparTranscricao('Mandar mensagem para a Ana dizendo obrigado'), 'Mandar mensagem para a Ana dizendo obrigado')
  assert.equal(limparTranscricao('Comprar pão. Obrigado. Tchau.'), 'Comprar pão')
})
