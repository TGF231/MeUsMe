import type { NotificacaoLida } from './bancos.ts'

/**
 * As últimas notificações de banco lidas e o que o app entendeu de cada uma (testes em testes/leituras.test.ts).
 * Serve para conferir e calibrar as regras com textos reais. Fica só neste aparelho: não sincroniza nem entra no
 * backup, porque traz o texto da notificação.
 */
export interface Leitura {
  quando: number
  banco: string
  titulo: string
  texto: string
  resultado: string
}

const CHAVE = 'meusme-leituras'
export const LIMITE_LEITURAS = 30

const reais = (centavos: number) => (Math.abs(centavos) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** O que o app fez com a notificação, numa frase curta. */
export function resultadoDaLeitura(lido: NotificacaoLida | null): string {
  if (!lido) return 'Foi para Em espera: tem valor, mas não deu para saber o que houve'
  if (lido.tipo === 'ignorar')
    return { propaganda: 'Descartada: propaganda', recusada: 'Descartada: compra recusada', informativo: 'Descartada: aviso sem movimentação' }[lido.motivo]
  if (lido.tipo === 'reserva') return `${lido.valor < 0 ? 'Guardado' : 'Resgate'} de ${reais(lido.valor)} · ${lido.descricao}`
  return `${lido.valor < 0 ? 'Gasto' : 'Entrada'} de ${reais(lido.valor)} · ${lido.descricao}`
}

/** A lista com a leitura nova na frente, cortada no limite. */
export function comLeitura(lista: Leitura[], nova: Leitura): Leitura[] {
  return [nova, ...lista].slice(0, LIMITE_LEITURAS)
}

export function lerLeituras(): Leitura[] {
  try {
    const salvo = localStorage.getItem(CHAVE)
    return salvo ? (JSON.parse(salvo) as Leitura[]) : []
  } catch {
    return []
  }
}

export function anotarLeitura(nova: Leitura) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(comLeitura(lerLeituras(), nova)))
  } catch {
    // Sem espaço ou sem armazenamento: o histórico é só ajuda, a captura segue.
  }
}

export function apagarLeituras() {
  try {
    localStorage.removeItem(CHAVE)
  } catch {
    // Nada a fazer.
  }
}

/** Texto para colar numa mensagem: cada notificação com o que o app entendeu. */
export function leiturasParaTexto(lista: Leitura[]): string {
  return lista.map((l) => `${l.banco} · ${l.titulo}\n${l.texto}\n→ ${l.resultado}`).join('\n\n')
}
