import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dividirEmItens, dividirFala, MAX_ITENS } from '../src/dividir.ts'

test('uma captura por linha, sem marcadores de lista e sem linhas vazias', () => {
  assert.deepEqual(dividirEmItens('- comprar pão\n* ligar pro João\r\n\n1. pagar a luz\n2) revisar contrato\n[ ] marcar dentista\n• -35 almoço'), [
    'comprar pão',
    'ligar pro João',
    'pagar a luz',
    'revisar contrato',
    'marcar dentista',
    '-35 almoço',
  ])
})

test('um parágrafo só vira uma captura por frase, sem quebrar valores e horas', () => {
  assert.deepEqual(dividirEmItens('Ligar pro contador amanhã. Pagar R$ 35,50 do almoço! Reunião às 14.30 com a Ana? ok'), [
    'Ligar pro contador amanhã.',
    'Pagar R$ 35,50 do almoço!',
    'Reunião às 14.30 com a Ana? ok',
  ])
})

test('uma frase só continua um item; colagem enorme para em MAX_ITENS', () => {
  assert.deepEqual(dividirEmItens('  comprar pão  '), ['comprar pão'])
  assert.equal(dividirEmItens(Array.from({ length: 80 }, (_, i) => `item ${i}`).join('\n')).length, MAX_ITENS)
})

test('fala longa sem pontuação vira um item por assunto, cortando nos conectores', () => {
  assert.deepEqual(dividirFala('comprar pão depois ligar para o João e também pagar a luz até sexta'), [
    'comprar pão',
    'ligar para o João',
    'pagar a luz até sexta',
  ])
  assert.deepEqual(dividirFala('mandar o relatório, além disso marcar dentista outra coisa lembrar de regar as plantas'), [
    'mandar o relatório',
    'marcar dentista',
    'lembrar de regar as plantas',
  ])
})

test('fala com frases pontuadas usa as frases; sem conector fica inteira', () => {
  assert.deepEqual(dividirFala('Comprar pão. Ligar para o João.'), ['Comprar pão', 'Ligar para o João'])
  assert.deepEqual(dividirFala('ligar para a mãe amanhã de manhã'), ['ligar para a mãe amanhã de manhã'])
})

test('fala curta: só as frases separam; conector não corta ("depois do almoço" é parte da tarefa)', () => {
  // Como o Whisper escreve: frases com ponto, às vezes uma vírgula solta antes do ponto.
  assert.deepEqual(dividirFala('Comprar pão. Tenho uma tarefa para , . A outra é para amanhã, às 9', false), [
    'Comprar pão',
    'Tenho uma tarefa para',
    'A outra é para amanhã, às 9',
  ])
  assert.deepEqual(dividirFala('ligar para o João depois do almoço', false), ['ligar para o João depois do almoço'])
})

test('fala: abreviação não corta a frase e palavra solta volta para a anterior', () => {
  assert.deepEqual(dividirFala('Consulta com Dr. Silva às 15h', false), ['Consulta com Dr. Silva às 15h'])
  assert.deepEqual(dividirFala('Pagar a luz. Urgente.', false), ['Pagar a luz Urgente'])
})

test('fala: só "urgente/hoje/amanhã" soltos se juntam; itens de uma palavra continuam separados', () => {
  assert.deepEqual(dividirFala('Leite. Pão. Ovos.', false), ['Leite', 'Pão', 'Ovos'])
  assert.deepEqual(dividirFala('Urgente. Pagar a luz.', false), ['Urgente Pagar a luz'])
  assert.deepEqual(dividirFala('consulta com dr. Silva às 15h', false), ['consulta com dr. Silva às 15h'])
})
