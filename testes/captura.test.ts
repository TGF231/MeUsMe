import assert from 'node:assert/strict'
import { test } from 'node:test'
import { semFila } from '../src/motor/interpretar.ts'

test('decisão de criar passa como veio', () => {
  const criar = { classe: 'lembrete' as const, titulo: 'Ligar', motivo: 'lembrar', quando: 1 }
  assert.deepEqual(semFila({ criar, origem: 'regra' }, 'lembrar de ligar'), { criar, origem: 'regra' })
})

test('o que iria para a Caixa vira tarefa por palpite, guardando a sugestão', () => {
  assert.deepEqual(semFila({ caixa: true, sugestao: 'lembrete' }, '  ver isso '), {
    criar: { classe: 'passo', titulo: 'Ver isso', motivo: '' },
    origem: 'palpite',
    sugestao: 'lembrete',
  })
  assert.deepEqual(semFila({ caixa: true }, 'x'), { criar: { classe: 'passo', titulo: 'X', motivo: '' }, origem: 'palpite', sugestao: undefined })
})
