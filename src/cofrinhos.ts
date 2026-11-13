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
