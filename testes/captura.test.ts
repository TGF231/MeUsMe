import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lerUrgencia, semFila } from '../src/motor/interpretar.ts'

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

test('"urgente" no texto marca a tarefa e sai do título', () => {
  assert.deepEqual(lerUrgencia('urgente: corrigir o deploy'), { urgente: true, texto: 'corrigir o deploy' })
  assert.deepEqual(lerUrgencia('corrigir o deploy URGENTE'), { urgente: true, texto: 'corrigir o deploy' })
  assert.deepEqual(lerUrgencia('ver a urgência do cliente'), { urgente: false, texto: 'ver a urgência do cliente' })
})
