import type { Transacao } from './types'

/**
 * Quanto está guardado em cada cofrinho, caixinha ou porquinho, pelo que as notificações registraram (testes em
 * testes/cofrinhos.test.ts). Guardar e resgatar são transferências (src/nativo/captura.ts): não entram nos gastos,
 * e por isso precisam de um lugar próprio para aparecer.
 */
export interface Cofrinho {
  nome: string
  /** Centavos ainda guardados (o que entrou menos o que saiu, sem o rendimento). */
  guardado: number
  /** Centavos de rendimento já resgatados. */
  rendeu: number
}

// "notificacao:<pacote>:reserva:…" e "notificacao:<pacote>:rendimento:…"
const RESERVA = /^notificacao:[^:]+:reserva:/
const RENDIMENTO = /^notificacao:[^:]+:rendimento:/

// "Guardado: Cofrinho Viagem", "Resgate: Cofrinho Viagem", "Rendimento · Resgate: Cofrinho Viagem"
const nomeDe = (descricao: string) => descricao.replace(/^Rendimento · /, '').replace(/^(Guardado|Resgate):\s*/, '').trim()

export function cofrinhos(transacoes: Transacao[]): Cofrinho[] {
  const porNome = new Map<string, Cofrinho>()
  const pegar = (descricao: string) => {
    const nome = nomeDe(descricao)
    const chave = nome.toLowerCase()
    if (!porNome.has(chave)) porNome.set(chave, { nome, guardado: 0, rendeu: 0 })
    return porNome.get(chave)!
  }
  for (const t of transacoes) {
    if (!t.chaveImport) continue
    if (RESERVA.test(t.chaveImport)) pegar(t.descricao).guardado -= t.valor
    else if (RENDIMENTO.test(t.chaveImport)) pegar(t.descricao).rendeu += t.valor
  }
  return [...porNome.values()].filter((c) => c.guardado > 0 || c.rendeu > 0).sort((a, b) => b.guardado - a.guardado)
}

/**
 * Quanto ainda está guardado no cofrinho de uma notificação de resgate, em centavos: pelo nome dele, entre as
 * notificações deste app. Sem registro com esse nome (o banco escreveu só "Cofrinho"), vale o total do app.
 */
export function guardadoNoCofrinho(transacoes: Transacao[], pacote: string, descricao: string): number {
  const prefixo = `notificacao:${pacote}:reserva:`
  const doApp = transacoes.filter((t) => t.chaveImport?.startsWith(prefixo))
  const nome = nomeDe(descricao).toLowerCase()
  const doCofrinho = doApp.filter((t) => nomeDe(t.descricao).toLowerCase() === nome)
  // 0 - soma, e não -soma: sem registro nenhum o resultado é 0, e não -0.
  return 0 - (doCofrinho.length ? doCofrinho : doApp).reduce((soma, t) => soma + t.valor, 0)
}
