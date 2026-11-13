import type { Nota } from './types'

/**
 * Notas (testes em testes/notas.test.ts). A nota é texto livre, com Markdown simples, que não pede decisão: fica
 * guardada até virar tarefa ou projeto, ou até ser apagada. Nasce na tela de Notas ou de uma captura que começa
 * com "nota" ou "anotação".
 */

// "nota fiscal", "nota promissória", "nota 10" e "nota de crédito" falam de outra coisa.
const GATILHO =
  /^\s*(?:(?:tomar|tome|toma)\s+nota|nota(?:\s+mental)?(?!\s+(?:fiscal|fiscais|promiss|de\s+(?:cr[eé]dito|d[eé]bito|rodap[eé])|\d))|anota[cç][aã]o|anotar|anot[ae](?:\s+a[ií])?)(?:\s*[:,;.\-–—]+\s*|\s+que\s+|\s+)(?=\S)/i

/** O texto da nota quando a captura pede uma ("nota: ligar para o contador"), ou null quando é outra coisa. */
export function lerNota(texto: string): string | null {
  const m = GATILHO.exec(texto)
  if (!m) return null
  return comMaiuscula(texto.slice(m[0].length)) || null
}

/** Primeira letra maiúscula, o resto como veio (o ditado chega todo em minúsculas). */
export const comMaiuscula = (texto: string) => {
  const t = texto.trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

const semMarca = (linha: string) => linha.replace(/^\s*(?:#{1,3}|[-*])\s+/, '').replace(/\*\*/g, '').trim()

/** A primeira linha com texto, sem as marcas de Markdown: é o nome da nota no cartão e na tarefa que nascer dela. */
export function tituloDaNota(texto: string, limite = 80): string {
  const linha = texto.split('\n').map(semMarca).find(Boolean) ?? ''
  return linha.length > limite ? `${linha.slice(0, limite - 1)}…` : linha
}

/** O que vem depois da primeira linha, sem as marcas: o miolo do cartão. */
export function restoDaNota(texto: string): string {
  const linhas = texto.split('\n')
  const i = linhas.findIndex((l) => semMarca(l))
  return linhas
    .slice(i + 1)
    .map(semMarca)
    .filter(Boolean)
    .join('\n')
}

/** Fixadas primeiro; depois, a mexida mais recente. */
export function ordenarNotas(notas: Nota[]): Nota[] {
  const quando = (n: Nota) => n.editadoEm ?? n.criadoEm
  return [...notas].sort((a, b) => Number(b.fixada ?? false) - Number(a.fixada ?? false) || quando(b) - quando(a))
}

export type Bloco = { tipo: 'titulo'; nivel: 1 | 2 | 3; texto: string } | { tipo: 'lista'; itens: string[] } | { tipo: 'paragrafo'; texto: string }

/**
 * Markdown simples, só o que a nota usa: título (#, ##, ###), lista (- ou *) e parágrafo. Linha em branco separa
 * parágrafos. O resto fica como texto: nada vira HTML.
 */
export function blocos(texto: string): Bloco[] {
  const saida: Bloco[] = []
  let paragrafo: string[] = []
  const fechar = () => {
    if (paragrafo.length) saida.push({ tipo: 'paragrafo', texto: paragrafo.join('\n') })
    paragrafo = []
  }
  for (const linha of texto.split('\n')) {
    const titulo = /^\s*(#{1,3})\s+(.+)$/.exec(linha)
    const item = /^\s*[-*]\s+(.+)$/.exec(linha)
    if (titulo) {
      fechar()
      saida.push({ tipo: 'titulo', nivel: titulo[1].length as 1 | 2 | 3, texto: titulo[2].trim() })
    } else if (item) {
      fechar()
      const ultimo = saida[saida.length - 1]
      if (ultimo?.tipo === 'lista') ultimo.itens.push(item[1].trim())
      else saida.push({ tipo: 'lista', itens: [item[1].trim()] })
    } else if (!linha.trim()) fechar()
    else paragrafo.push(linha.trim())
  }
  fechar()
  return saida
}

/** Parte o texto nos trechos em **negrito** e nos outros. */
export function trechos(texto: string): { texto: string; forte: boolean }[] {
  return texto
    .split(/\*\*(.+?)\*\*/)
    .map((t, i) => ({ texto: t, forte: i % 2 === 1 }))
    .filter((t) => t.texto)
}

/**
 * Os itens de lista da nota, sem as marcas, para virarem passos quando a nota vira projeto. É o caminho da ata de
 * reunião: decisões e encaminhamentos escritos em lista já saem como a fila do projeto.
 */
export function itensDaNota(texto: string): string[] {
  return blocos(texto)
    .flatMap((b) => (b.tipo === 'lista' ? b.itens : []))
    .map((i) => i.replace(/\*\*/g, '').trim())
    .filter(Boolean)
    .slice(0, 50)
}

const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Filtro da tela de Notas: sem acento e sem maiúscula, todas as palavras no texto ou no nome do projeto. */
export function filtrarNotas<N extends Pick<Nota, 'texto'>>(notas: N[], termo: string, projetoDe: (n: N) => string | undefined = () => undefined): N[] {
  const palavras = semAcento(termo).split(/\s+/).filter(Boolean)
  if (palavras.length === 0) return notas
  return notas.filter((n) => {
    const alvo = semAcento(`${n.texto} ${projetoDe(n) ?? ''}`)
    return palavras.every((p) => alvo.includes(p))
  })
}

/** A partir de quantas notas a tela mostra o filtro. */
export const NOTAS_PARA_FILTRAR = 7
