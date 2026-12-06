import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nomeDaNota, alternarItem, andamentoDaNota, blocos, continuarLista, desmarcarTudo, emTopicos, modeloDeAta, tirarFeitos, filtrarNotas, formatar, itensDaNota, lerNota, ordenarNotas, restoDaNota, tituloDaNota, trechos } from '../src/notas.ts'
import type { Nota } from '../src/types.ts'

const viraNota: [string, string][] = [
  ['nota: senha do wi-fi é 1234', 'Senha do wi-fi é 1234'],
  ['Nota ligar para o contador', 'Ligar para o contador'],
  ['anotação - ideia para o site', 'Ideia para o site'],
  ['Anotacao: reunião foi adiada', 'Reunião foi adiada'],
  ['anotar que a chave está com a Ana', 'A chave está com a Ana'],
  ['anota aí: placa ABC1D23', 'Placa ABC1D23'],
  ['anote o ramal 204', 'O ramal 204'],
  ['tomar nota: medida da janela 1,20 m', 'Medida da janela 1,20 m'],
  ['nota mental, trocar o filtro', 'Trocar o filtro'],
]

for (const [texto, esperado] of viraNota) test(`vira nota: ${texto}`, () => assert.equal(lerNota(texto), esperado))

const naoVira = [
  'nota fiscal do mercado R$ 80',
  'nota 10 na prova',
  'nota de crédito do fornecedor',
  'notas de aula',
  'comprar bloco de notas',
  'anotações da reunião',
  'nota',
  'nota:',
  'pagar o boleto amanhã',
]

for (const texto of naoVira) test(`não vira nota: ${texto}`, () => assert.equal(lerNota(texto), null))

test('título é a primeira linha com texto, sem as marcas', () => {
  assert.equal(tituloDaNota('\n# Reunião de **segunda**\n- item'), 'Reunião de segunda')
  assert.equal(tituloDaNota(''), '')
  assert.equal(tituloDaNota('a'.repeat(100)).length, 80)
})

test('resto é o que vem depois do título, sem as marcas', () => {
  assert.equal(restoDaNota('# Reunião\n\n- pauta\n- prazo\ntexto'), 'pauta\nprazo\ntexto')
  assert.equal(restoDaNota('só uma linha'), '')
})

test('blocos: título, lista e parágrafo', () => {
  assert.deepEqual(blocos('# Ata\n## Decisões\n- um\n* dois\n\nlinha 1\nlinha 2\n\noutro'), [
    { tipo: 'titulo', nivel: 1, texto: 'Ata' },
    { tipo: 'titulo', nivel: 2, texto: 'Decisões' },
    { tipo: 'lista', itens: ['um', 'dois'] },
    { tipo: 'paragrafo', texto: 'linha 1\nlinha 2' },
    { tipo: 'paragrafo', texto: 'outro' },
  ])
})

test('blocos: marcação que não é Markdown fica como texto', () => {
  assert.deepEqual(blocos('<b>oi</b> #semespaço'), [{ tipo: 'paragrafo', texto: '<b>oi</b> #semespaço' }])
})

test('trechos em negrito', () => {
  assert.deepEqual(trechos('antes **forte** depois'), [
    { texto: 'antes ', forte: false },
    { texto: 'forte', forte: true },
    { texto: ' depois', forte: false },
  ])
  assert.deepEqual(trechos('sem nada'), [{ texto: 'sem nada', forte: false }])
})

test('ordem: fixadas primeiro, depois a mexida mais recente', () => {
  const n = (id: string, criadoEm: number, extra: Partial<Nota> = {}): Nota => ({ id, texto: id, origem: 'texto', criadoEm, ...extra })
  const ordem = ordenarNotas([n('velha', 1), n('nova', 5), n('editada', 2, { editadoEm: 9 }), n('fixa', 0, { fixada: true })]).map((x) => x.id)
  assert.deepEqual(ordem, ['fixa', 'editada', 'nova', 'velha'])
})

test('itens da lista viram passos, sem as marcas', () => {
  assert.deepEqual(itensDaNota('# Ata\nDecidido:\n- enviar **proposta**\n- revisar contrato\n\ntexto\n* ligar para Ana'), ['enviar proposta', 'revisar contrato', 'ligar para Ana'])
  assert.deepEqual(itensDaNota('sem lista'), [])
})

test('filtro: sem acento, todas as palavras, também pelo projeto', () => {
  const notas = [{ texto: 'Reunião com o cliente' }, { texto: 'Senha do wi-fi', p: 'Escritório' }, { texto: 'Ideia' }]
  const projeto = (n: { p?: string }) => n.p
  assert.deepEqual(filtrarNotas(notas, 'REUNIAO cliente').map((n) => n.texto), ['Reunião com o cliente'])
  assert.deepEqual(filtrarNotas(notas, 'escritorio', projeto).map((n) => n.texto), ['Senha do wi-fi'])
  assert.equal(filtrarNotas(notas, '   ').length, 3)
})

test('item de marcar: bloco próprio, com a linha de cada um', () => {
  assert.deepEqual(blocos('Mercado\n- [ ] pão\n- [x] leite\n- café'), [
    { tipo: 'paragrafo', texto: 'Mercado' },
    { tipo: 'marcar', itens: [{ texto: 'pão', feito: false, linha: 1 }, { texto: 'leite', feito: true, linha: 2 }] },
    { tipo: 'lista', itens: ['café'] },
  ])
})

test('item de marcar: alterna só a linha pedida', () => {
  const t = 'Mercado\n- [ ] pão\n- [x] leite'
  assert.equal(alternarItem(t, 1), 'Mercado\n- [x] pão\n- [x] leite')
  assert.equal(alternarItem(t, 2), 'Mercado\n- [ ] pão\n- [ ] leite')
  assert.equal(alternarItem(t, 0), t)
})

test('item de marcar: o cartão mostra o estado, e só o que falta vira passo', () => {
  assert.equal(restoDaNota('Mercado\n- [ ] pão\n- [x] leite'), '☐ pão\n☑ leite')
  // Com caixinhas, a lista comum não vira passo.
  assert.deepEqual(itensDaNota('- [ ] pão\n- [x] leite\n- café'), ['pão'])
})

test('formatar: lista e marcar na linha do cursor, e tira se já tem', () => {
  assert.deepEqual(formatar('a\nbcd\ne', 3, 3, 'lista'), { texto: 'a\n- bcd\ne', inicio: 7, fim: 7 })
  assert.deepEqual(formatar('a\n- bcd\ne', 4, 4, 'lista'), { texto: 'a\nbcd\ne', inicio: 5, fim: 5 })
  // Trocar de formato substitui a marca, em vez de empilhar.
  assert.equal(formatar('- bcd', 2, 2, 'marcar').texto, '- [ ] bcd')
  assert.equal(formatar('- [ ] bcd', 2, 2, 'titulo').texto, '# bcd')
})

test('formatar: várias linhas selecionadas, sem mexer nas vazias', () => {
  const r = formatar('um\n\ndois', 0, 7, 'marcar')
  assert.equal(r.texto, '- [ ] um\n\n- [ ] dois')
  assert.deepEqual([r.inicio, r.fim], [0, r.texto.length])
})

test('formatar: negrito em volta do trecho, ou cursor entre as marcas', () => {
  assert.deepEqual(formatar('um dois', 3, 7, 'negrito'), { texto: 'um **dois**', inicio: 5, fim: 9 })
  assert.deepEqual(formatar('um ', 3, 3, 'negrito'), { texto: 'um ****', inicio: 5, fim: 5 })
})

test('andamento da lista de marcar', () => {
  assert.deepEqual(andamentoDaNota('Mercado\n- [ ] pão\n- [x] leite\n- [X] café'), { feitos: 2, total: 3 })
  assert.equal(andamentoDaNota('sem lista\n- comum'), null)
})

test('tirar os feitos deixa o resto como estava', () => {
  assert.equal(tirarFeitos('Mercado\n- [ ] pão\n- [x] leite\n- café\n- [X] ovos'), 'Mercado\n- [ ] pão\n- café')
})

test('formatar: linha vazia ganha a marca, com o cursor depois dela', () => {
  assert.deepEqual(formatar('Mercado\n', 8, 8, 'marcar'), { texto: 'Mercado\n- [ ] ', inicio: 14, fim: 14 })
  assert.deepEqual(formatar('', 0, 0, 'titulo'), { texto: '# ', inicio: 2, fim: 2 })
})

test('formatar: seleção que começa no meio de uma linha pega a linha inteira', () => {
  assert.equal(formatar('um dois\ntrês', 3, 10, 'lista').texto, '- um dois\n- três')
})

test('Enter continua a lista e a caixinha (desmarcada), e encerra no item vazio', () => {
  assert.deepEqual(continuarLista('- pão', 5), { texto: '- pão\n- ', cursor: 8 })
  assert.deepEqual(continuarLista('- [x] pão', 9), { texto: '- [x] pão\n- [ ] ', cursor: 16 })
  assert.deepEqual(continuarLista('- pão\n- ', 8), { texto: '- pão\n', cursor: 6 })
  assert.equal(continuarLista('texto comum', 5), null)
})

test('título sem a marca da caixinha; caixinha vazia não aparece', () => {
  assert.equal(tituloDaNota('- [ ] pão\n- [x] leite'), 'pão')
  assert.deepEqual(blocos('- [ ] pão\n- [ ]'), [{ tipo: 'marcar', itens: [{ texto: 'pão', feito: false, linha: 0 }] }])
  assert.equal(restoDaNota('Mercado\n- [ ]'), '')
})

test('usar de novo: todas as caixinhas desmarcadas, o resto igual', () => {
  assert.equal(desmarcarTudo('Mala\n- [x] escova\n- [X] carregador\n- [ ] meias\n- lista comum [x]'), 'Mala\n- [ ] escova\n- [ ] carregador\n- [ ] meias\n- lista comum [x]')
})

test('em tópicos: primeira frase é título, as outras viram itens; o que tem marca fica', () => {
  assert.equal(
    emTopicos('Reunião com o fornecedor. O preço subiu para R$ 1.200,00 este mês. Pedir nova proposta!\n- já marcado'),
    '# Reunião com o fornecedor\n- O preço subiu para R$ 1.200,00 este mês\n- Pedir nova proposta!\n- já marcado',
  )
  assert.equal(emTopicos('# Já tem título\nprimeiro ponto. Segundo ponto'), '# Já tem título\n- primeiro ponto\n- Segundo ponto')
})

test('modelo de ata: encaminhamentos viram caixinhas, e só eles viram passos', () => {
  const ata = modeloDeAta('2026-11-13')
  assert.ok(ata.startsWith('# Reunião de 13/11/2026'))
  const preenchida = ata.replace('## Decisões\n- ', '## Decisões\n- publicar sexta').replace('- [ ] ', '- [ ] revisar contrato\n- [ ] ligar para Ana')
  assert.deepEqual(itensDaNota(preenchida), ['revisar contrato', 'ligar para Ana'])
})

test('em tópicos: abreviação não corta a frase', () => {
  assert.equal(emTopicos('Visita. Falar com o Sr. João e a Dra. Ana na Av. Paulista. Levar o contrato'), '# Visita\n- Falar com o Sr. João e a Dra. Ana na Av. Paulista\n- Levar o contrato')
})

test('em tópicos: ponto seguido de minúscula não é fim de frase', () => {
  assert.equal(emTopicos('Lista. comprar pão. Ligar'), '# Lista. comprar pão\n- Ligar')
})

test('nome da nota de voz sem texto leva o dia', () => {
  assert.equal(nomeDaNota({ texto: '', criadoEm: new Date(2026, 10, 13, 10).getTime() }), 'Nota de voz de 13/11')
  assert.equal(nomeDaNota({ texto: '# Mercado', criadoEm: 0 }), 'Mercado')
})
