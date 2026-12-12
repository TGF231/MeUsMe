import assert from 'node:assert/strict'
import { test } from 'node:test'
import { montarHoje, montarSemana } from '../src/hoje.ts'
import type { ContaFixa, Evento, Lembrete, Passo, Transacao } from '../src/types.ts'
import { dataISO } from '../src/util.ts'

const H = 3_600_000
const M = 60_000
// Um dia qualquer às 0h no fuso local, para as horas abaixo serem horas do relógio.
const DIA = new Date(2026, 10, 2).getTime()
const as = (h: number, m = 0) => DIA + h * H + m * M
const ev = (id: string, ini: number, fim: number, extra: Partial<Evento> = {}): Evento => ({ id, titulo: id, inicio: ini, fim, origem: 'local', ...extra })
const passo = (id: string, ordem: number, extra: Partial<Passo> = {}): Passo => ({ id, projetoId: null, texto: id, energia: 1, ordem, criadoEm: DIA, ...extra })
const lembrete = (id: string, quando: number, extra: Partial<Lembrete> = {}): Lembrete => ({ id, texto: id, quando, repetir: 'nunca', ...extra })
const fixa = (id: string, dia: number): ContaFixa => ({ id, nome: id, valor: 18000, dia, tipo: 'gasto', categoriaId: null, contaId: 'c' })
const vazio = { passos: [] as Passo[], eventos: [] as Evento[], lembretes: [] as Lembrete[], fixas: [] as ContaFixa[], transacoes: [] as Transacao[], sessoes: [] }

test('dia vazio: nada a mostrar e nenhuma pendência', () => {
  const h = montarHoje(vazio, as(9))
  assert.equal(h.agora, null)
  assert.deepEqual([h.passados, h.proximos, h.diaInteiro, h.semHora, h.vencendo], [[], [], [], [], []])
  assert.equal(h.pendentes, 0)
})

test('compromisso em andamento vira o agora; o que terminou vai para passados', () => {
  const h = montarHoje({ ...vazio, eventos: [ev('cedo', as(9), as(10)), ev('reuniao', as(14), as(15))] }, as(14, 30))
  assert.equal(h.agora?.id, 'reuniao')
  assert.deepEqual(h.passados.map((i) => i.id), ['cedo'])
  assert.equal(h.proximos.length, 0)
})

test('tarefa sem hora é encaixada depois do compromisso, com folga', () => {
  const h = montarHoje({ ...vazio, eventos: [ev('almoco', as(12), as(13))], passos: [passo('pr', 0)] }, as(11, 50))
  const item = h.proximos.find((i) => i.id === 'pr')
  assert.ok(item && item.tipo === 'passo')
  assert.equal(item.inicio, as(13, 10))
  assert.equal(item.encaixado, true)
  assert.deepEqual(h.proximos.map((i) => i.id), ['almoco', 'pr'])
})

test('horário reservado para um passo aparece como o passo, sem marca de encaixe', () => {
  const h = montarHoje({ ...vazio, eventos: [ev('r', as(16), as(17), { passoId: 'pr' })], passos: [passo('pr', 0, { texto: 'Revisar PR' })] }, as(10))
  assert.deepEqual(
    h.proximos.map((i) => [i.tipo, i.titulo, i.tipo === 'passo' && i.encaixado]),
    [['passo', 'Revisar PR', false]],
  )
})

test('lembrete concluído ou de outro dia não aparece', () => {
  const lembretes = [lembrete('ligar', as(16)), lembrete('feito', as(17), { concluido: true }), lembrete('amanha', as(40))]
  const h = montarHoje({ ...vazio, lembretes }, as(9))
  assert.deepEqual(h.proximos.map((i) => i.id), ['ligar'])
})

test('conta fixa que vence hoje e não foi paga aparece; paga, não', () => {
  const fixas = [fixa('luz', 2), fixa('agua', 2), fixa('net', 10)]
  const transacoes = [{ id: 't', contaId: 'c', valor: -100, descricao: 'agua', data: dataISO(DIA), categoriaId: null, fixaId: 'agua' } as Transacao]
  const h = montarHoje({ ...vazio, fixas, transacoes }, as(9))
  assert.deepEqual(h.vencendo.map((f) => f.id), ['luz'])
  assert.equal(h.pendentes, 1)
})

test('compromisso de dia inteiro fica à parte', () => {
  const h = montarHoje({ ...vazio, eventos: [ev('feriado', DIA, DIA + 24 * H, { diaInteiro: true })] }, as(9))
  assert.deepEqual(h.diaInteiro.map((i) => i.id), ['feriado'])
  assert.equal(h.proximos.length, 0)
})

test('no máximo seis tarefas encaixadas; o resto fica sem hora', () => {
  const passos = Array.from({ length: 8 }, (_, i) => passo(`p${i}`, i))
  const h = montarHoje({ ...vazio, passos }, as(8))
  assert.equal(h.proximos.length, 6)
  assert.deepEqual(h.semHora.map((p) => p.id), ['p6', 'p7'])
})

test('o que não cabe até a noite fica sem hora', () => {
  const h = montarHoje({ ...vazio, passos: [passo('tarde', 0)] }, as(21, 55))
  assert.equal(h.proximos.length, 0)
  assert.deepEqual(h.semHora.map((p) => p.id), ['tarde'])
})

test('prazo de hoje vem antes da ordem; feito, futuro e de outro dia ficam de fora', () => {
  const passos = [
    passo('a', 0),
    passo('urgente', 5, { prazo: dataISO(DIA) }),
    passo('feito', 1, { feitoEm: as(8) }),
    passo('depois', 2, { aPartirDe: dataISO(DIA + 48 * H) }),
  ]
  const h = montarHoje({ ...vazio, passos }, as(9))
  assert.deepEqual(h.proximos.map((i) => i.id), ['urgente', 'a'])
})

test('tarefa com marca de revisar leva a marca para a linha', () => {
  const h = montarHoje({ ...vazio, passos: [passo('p', 0, { revisar: {} })] }, as(9))
  const item = h.proximos[0]
  assert.ok(item.tipo === 'passo' && item.revisar)
})

test('semana: sete dias a partir de amanhã, com compromissos, lembretes e prazos', () => {
  const amanha = dataISO(DIA + 24 * H)
  const s = montarSemana(
    {
      eventos: [ev('hoje', as(15), as(16)), ev('dentista', as(48 + 10), as(48 + 11))],
      lembretes: [lembrete('pagar', as(24 + 9))],
      passos: [passo('entrega', 0, { prazo: amanha }), passo('feita', 1, { prazo: amanha, feitoEm: as(8) })],
    },
    as(9),
  )
  assert.equal(s.length, 7)
  assert.equal(s[0].dia, amanha)
  assert.deepEqual(s[0].itens.map((i) => [i.tipo, i.titulo, i.hora]), [['lembrete', 'pagar', as(24 + 9)], ['prazo', 'entrega', null]])
  assert.deepEqual(s[1].itens.map((i) => i.titulo), ['dentista'])
  assert.ok(s.every((d) => !d.itens.some((i) => i.titulo === 'hoje')))
})

test('lembrete não concluído continua pendente: o de ontem e o de mais cedo hoje aparecem antes dos próximos', () => {
  const lembretes = [lembrete('ontem', as(-15)), lembrete('cedo', as(8)), lembrete('tarde', as(16))]
  const h = montarHoje({ ...vazio, lembretes }, as(9))
  assert.deepEqual(h.proximos.map((i) => i.id), ['ontem', 'cedo', 'tarde'])
  assert.equal(h.passados.length, 0)
  assert.equal(h.pendentes, 3)
})

test('tarefa urgente vai para a frente do encaixe e leva a marca; prazo vencido também conta como urgente', () => {
  const passos = [passo('a', 0), passo('agora', 9, { urgente: true }), passo('vencida', 5, { prazo: dataISO(DIA - 24 * H) })]
  const h = montarHoje({ ...vazio, passos }, as(9))
  assert.deepEqual(h.proximos.map((i) => i.id), ['agora', 'vencida', 'a'])
  assert.deepEqual(h.proximos.map((i) => i.tipo === 'passo' && i.urgente), [true, true, false])
})

test('tarefa com horário reservado e deixada para amanhã sai de hoje', () => {
  const amanha = dataISO(DIA + 24 * H)
  const h = montarHoje({ ...vazio, eventos: [ev('r', as(16), as(17), { passoId: 'pr' })], passos: [passo('pr', 0, { aPartirDe: amanha })] }, as(10))
  assert.equal(h.proximos.length, 0)
  assert.equal(h.pendentes, 0)
})
