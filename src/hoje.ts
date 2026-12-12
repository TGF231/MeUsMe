import { calibracao } from './calculos.ts'
import { duracaoPrevista, encaixar } from './montarDia.ts'
import type { ContaFixa, Evento, Lembrete, Passo, Sessao, Transacao } from './types'
import { dataISO, diasNoMes, inicioDoDia } from './util.ts'

/**
 * O dia de hoje de relance (docs/superpowers/specs/2026-12-12-celular-hoje-design.md): compromissos, lembretes,
 * horários reservados e as tarefas sem hora encaixadas nos vãos livres, numa ordem só. O encaixe é uma proposta
 * calculada na hora: nada é marcado na agenda.
 */

export type ItemHoje =
  | { tipo: 'evento'; id: string; titulo: string; inicio: number; fim: number; diaInteiro?: boolean }
  | { tipo: 'lembrete'; id: string; titulo: string; inicio: number }
  | { tipo: 'passo'; id: string; titulo: string; inicio: number; fim: number; encaixado: boolean; revisar: boolean; urgente: boolean }

export interface Hoje {
  /** Compromisso ou tarefa em andamento. */
  agora: ItemHoje | null
  passados: ItemHoje[]
  proximos: ItemHoje[]
  diaInteiro: ItemHoje[]
  /** Tarefas pendentes que não couberam no resto do dia. */
  semHora: Passo[]
  /** Contas fixas que vencem hoje e ainda não foram pagas. */
  vencendo: ContaFixa[]
  pendentes: number
}

interface Dados {
  passos: Passo[]
  eventos: Evento[]
  lembretes: Lembrete[]
  fixas: ContaFixa[]
  transacoes: Transacao[]
  sessoes: Sessao[]
}

const H = 3_600_000
/** Quantas tarefas o app encaixa no dia: mais que isso vira lista, não plano. */
export const MAX_ENCAIXADOS = 6
/** Até quando o app encaixa tarefas: 22h. */
const FIM_DO_DIA_H = 22

/** Urgente: marcada assim, ou com prazo até hoje. */
export const ehUrgente = (p: Passo, dia: string) => Boolean(p.urgente || (p.prazo && p.prazo <= dia))

const fimDe = (i: ItemHoje) => ('fim' in i ? i.fim : i.inicio)

/** A tarefa entra no dia? Pendente, já liberada e sem horário reservado. */
const elegivel = (p: Passo, dia: string, reservados: Set<string>) => !p.feitoEm && (!p.aPartirDe || p.aPartirDe <= dia) && !reservados.has(p.id)

export function montarHoje(d: Dados, agora: number, ate = inicioDoDia(agora) + FIM_DO_DIA_H * H): Hoje {
  const comeco = inicioDoDia(agora)
  const fim = comeco + 24 * H
  const dia = dataISO(agora)
  const passosPorId = new Map(d.passos.map((p) => [p.id, p]))

  const doDia = d.eventos.filter((e) => e.fim > comeco && e.inicio < fim)
  const diaInteiro: ItemHoje[] = doDia.filter((e) => e.diaInteiro).map((e) => ({ tipo: 'evento', id: e.id, titulo: e.titulo, inicio: e.inicio, fim: e.fim, diaInteiro: true }))
  const marcados: ItemHoje[] = doDia
    .filter((e) => !e.diaInteiro)
    .map((e): ItemHoje | null => {
      if (!e.passoId) return { tipo: 'evento', id: e.id, titulo: e.titulo, inicio: e.inicio, fim: e.fim }
      const p = passosPorId.get(e.passoId)
      // Reserva de um passo já feito (ou apagado, ou deixado para outro dia) não pede mais nada hoje.
      if (!p || p.feitoEm || (p.aPartirDe && p.aPartirDe > dia)) return null
      return { tipo: 'passo', id: p.id, titulo: p.texto, inicio: e.inicio, fim: e.fim, encaixado: false, revisar: Boolean(p.revisar), urgente: ehUrgente(p, dia) }
    })
    .filter((i): i is ItemHoje => i !== null)

  const lembretes: ItemHoje[] = d.lembretes
    // Lembrete só sai quando é concluído: o de ontem (ou de mais cedo) que ficou para trás continua pendente.
    .filter((l) => !l.concluido && l.quando < fim)
    .map((l) => ({ tipo: 'lembrete', id: l.id, titulo: l.texto, inicio: l.quando }))

  // Tarefas sem horário: prazo de hoje ou vencido primeiro, depois a ordem de cada uma.
  const reservados = new Set(d.eventos.filter((e) => e.passoId && e.fim > agora).map((e) => e.passoId!))
  const candidatas = d.passos
    .filter((p) => elegivel(p, dia, reservados))
    .sort((a, b) => Number(ehUrgente(b, dia)) - Number(ehUrgente(a, dia)) || Number(!!b.urgente) - Number(!!a.urgente) || a.ordem - b.ordem)
  const fator = Math.min(2, Math.max(0.5, calibracao(d.passos, d.sessoes)?.fator ?? 1))
  const tentadas = candidatas.slice(0, MAX_ENCAIXADOS)
  const { blocos, semEspaco } = encaixar(
    tentadas.map((p) => ({ id: p.id, minutos: duracaoPrevista(p, fator) })),
    d.eventos,
    Math.max(agora, comeco),
    ate,
  )
  const encaixados: ItemHoje[] = blocos.map((b) => {
    const p = passosPorId.get(b.id)!
    return { tipo: 'passo', id: p.id, titulo: p.texto, inicio: b.inicio, fim: b.fim, encaixado: true, revisar: Boolean(p.revisar), urgente: ehUrgente(p, dia) }
  })
  const semHora = [...semEspaco.map((id) => passosPorId.get(id)!), ...candidatas.slice(MAX_ENCAIXADOS)]

  const todos = [...marcados, ...lembretes, ...encaixados].sort((a, b) => a.inicio - b.inicio)
  // Em andamento é só o que foi marcado: uma tarefa encaixada para agora é sugestão, e fica na lista.
  const emAndamento = todos.find((i) => i.tipo !== 'lembrete' && !(i.tipo === 'passo' && i.encaixado) && i.inicio <= agora && fimDe(i) > agora) ?? null
  const passados = todos.filter((i) => i !== emAndamento && i.tipo !== 'lembrete' && fimDe(i) <= agora)
  const proximos = todos.filter((i) => i !== emAndamento && !passados.includes(i))

  const mes = dia.slice(0, 7)
  const hojeNoMes = Number(dia.slice(8, 10))
  const vencendo = d.fixas.filter(
    (f) => f.tipo === 'gasto' && Math.min(f.dia, diasNoMes(mes)) === hojeNoMes && !d.transacoes.some((t) => t.fixaId === f.id && t.data.startsWith(mes)),
  )

  return {
    agora: emAndamento,
    passados,
    proximos,
    diaInteiro,
    semHora,
    vencendo,
    pendentes: proximos.length + (emAndamento ? 1 : 0) + semHora.length + vencendo.length,
  }
}

export interface DiaSemana {
  dia: string
  itens: { hora: number | null; titulo: string; tipo: 'evento' | 'lembrete' | 'prazo' }[]
}

/** Os próximos `dias` dias a partir de amanhã: compromissos, lembretes e prazos, por dia; sem hora por último. */
export function montarSemana(d: { passos: Passo[]; eventos: Evento[]; lembretes: Lembrete[] }, agora: number, dias = 7): DiaSemana[] {
  const amanha = inicioDoDia(agora) + 24 * H
  return Array.from({ length: dias }, (_, n) => {
    // Meio-dia evita erro de um dia nas trocas de horário de verão.
    const dia = dataISO(amanha + n * 24 * H + 12 * H)
    const itens: DiaSemana['itens'] = [
      ...d.eventos.filter((e) => dataISO(e.inicio) === dia).map((e) => ({ hora: e.diaInteiro ? null : e.inicio, titulo: e.titulo, tipo: 'evento' as const })),
      ...d.lembretes.filter((l) => !l.concluido && dataISO(l.quando) === dia).map((l) => ({ hora: l.quando, titulo: l.texto, tipo: 'lembrete' as const })),
      ...d.passos.filter((p) => !p.feitoEm && p.prazo === dia).map((p) => ({ hora: null, titulo: p.texto, tipo: 'prazo' as const })),
    ]
    itens.sort((a, b) => (a.hora ?? Infinity) - (b.hora ?? Infinity))
    return { dia, itens }
  })
}
