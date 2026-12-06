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

// "- [ ] comprar pão" e "- [x] comprar pão": item de marcar, como no Markdown do GitHub.
// O texto pode faltar ("- [ ]" no fim, depois de aparar): aí a linha é uma caixinha vazia, que não aparece.
const MARCAR = /^\s*[-*]\s+\[([ xX])\](?:\s+(.*))?$/

/** A linha sem as marcas de Markdown; item de marcar vira ☐ ou ☑ na frente, para o cartão mostrar o estado. */
const semMarca = (linha: string) => {
  const m = MARCAR.exec(linha)
  if (m) return m[2]?.trim() ? `${m[1] === ' ' ? '☐' : '☑'} ${m[2].replace(/\*\*/g, '').trim()}` : ''
  return linha.replace(/^\s*(?:#{1,3}|[-*])\s+/, '').replace(/\*\*/g, '').trim()
}

/** A primeira linha com texto, sem as marcas de Markdown: é o nome da nota no cartão e na tarefa que nascer dela. */
export function tituloDaNota(texto: string, limite = 80): string {
  // O nome não leva ☐ nem ☑: vira o texto da tarefa ou do lembrete que nascer da nota.
  const linha = (texto.split('\n').map(semMarca).find(Boolean) ?? '').replace(/^[☐☑] /, '')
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

export type Bloco =
  | { tipo: 'titulo'; nivel: 1 | 2 | 3; texto: string }
  | { tipo: 'lista'; itens: string[] }
  /** Itens de marcar, com a linha de cada um no texto, para marcar e desmarcar (alternarItem). */
  | { tipo: 'marcar'; itens: { texto: string; feito: boolean; linha: number }[] }
  | { tipo: 'paragrafo'; texto: string }

/**
 * Markdown simples, só o que a nota usa: título (#, ##, ###), lista (- ou *), item de marcar (- [ ] e - [x]) e
 * parágrafo. Linha em branco separa parágrafos. O resto fica como texto: nada vira HTML.
 */
export function blocos(texto: string): Bloco[] {
  const saida: Bloco[] = []
  let paragrafo: string[] = []
  const fechar = () => {
    if (paragrafo.length) saida.push({ tipo: 'paragrafo', texto: paragrafo.join('\n') })
    paragrafo = []
  }
  for (const [i, linha] of texto.split('\n').entries()) {
    const titulo = /^\s*(#{1,3})\s+(.+)$/.exec(linha)
    const marcar = MARCAR.exec(linha)
    const item = /^\s*[-*]\s+(.+)$/.exec(linha)
    if (marcar && !marcar[2]?.trim()) fechar()
    else if (marcar && marcar[2]) {
      fechar()
      const ultimo = saida[saida.length - 1]
      const novo = { texto: marcar[2].trim(), feito: marcar[1] !== ' ', linha: i }
      if (ultimo?.tipo === 'marcar') ultimo.itens.push(novo)
      else saida.push({ tipo: 'marcar', itens: [novo] })
    } else if (titulo) {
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
  // Com caixinhas, só elas são tarefa (numa ata, participantes e decisões são lista comum e não viram passo); a
  // caixinha já marcada é coisa feita. Sem caixinha nenhuma, a lista comum vira os passos.
  const bs = blocos(texto)
  const temCaixinha = bs.some((b) => b.tipo === 'marcar')
  return bs
    .flatMap((b) => (b.tipo === 'marcar' ? b.itens.filter((i) => !i.feito).map((i) => i.texto) : b.tipo === 'lista' && !temCaixinha ? b.itens : []))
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

/** Marca ou desmarca o item de marcar da linha dada; outra linha qualquer fica como estava. */
export function alternarItem(texto: string, linha: number): string {
  const linhas = texto.split('\n')
  const m = MARCAR.exec(linhas[linha] ?? '')
  if (!m) return texto
  linhas[linha] = linhas[linha].replace(/\[([ xX])\]/, m[1] === ' ' ? '[x]' : '[ ]')
  return linhas.join('\n')
}

export type Formato = 'titulo' | 'lista' | 'marcar' | 'negrito'

const PREFIXOS: Record<Exclude<Formato, 'negrito'>, string> = { titulo: '# ', lista: '- ', marcar: '- [ ] ' }
// Qualquer marca de começo de linha que um formato troca pelo outro.
const QUALQUER_MARCA = /^(\s*)(?:#{1,3}\s+|[-*]\s+\[[ xX]\]\s+|[-*]\s+)/

/**
 * Barra de formatação da nota: aplica o formato no trecho selecionado e devolve o texto e a seleção nova.
 * Título, lista e marcar valem para cada linha tocada pela seleção; se todas já têm aquele formato, ele sai.
 * Negrito põe ** em volta do trecho (sem trecho, deixa o cursor entre as marcas).
 */
export function formatar(texto: string, inicio: number, fim: number, formato: Formato): { texto: string; inicio: number; fim: number } {
  if (formato === 'negrito') {
    const trecho = texto.slice(inicio, fim)
    return { texto: `${texto.slice(0, inicio)}**${trecho}**${texto.slice(fim)}`, inicio: inicio + 2, fim: fim + 2 }
  }
  const comeco = texto.lastIndexOf('\n', inicio - 1) + 1
  const final = (() => {
    const i = texto.indexOf('\n', Math.max(fim - (fim > inicio && texto[fim - 1] === '\n' ? 1 : 0), comeco))
    return i < 0 ? texto.length : i
  })()
  const prefixo = PREFIXOS[formato]
  const linhas = texto.slice(comeco, final).split('\n')
  // Linha vazia (começando uma lista): a marca entra e o cursor fica logo depois dela.
  if (linhas.length === 1 && !linhas[0].trim()) {
    const novo = texto.slice(0, comeco) + prefixo + texto.slice(final)
    return { texto: novo, inicio: comeco + prefixo.length, fim: comeco + prefixo.length }
  }
  const ja = (l: string) => (formato === 'lista' ? /^\s*[-*]\s+(?!\[[ xX]\])/.test(l) : formato === 'marcar' ? MARCAR.test(l) : /^\s*#{1,3}\s+/.test(l))
  const tirar = linhas.every((l) => !l.trim() || ja(l))
  const novas = linhas.map((l) => {
    if (!l.trim()) return l
    const limpa = l.replace(QUALQUER_MARCA, '$1')
    return tirar ? limpa : limpa.replace(/^(\s*)/, `$1${prefixo}`)
  })
  const bloco = novas.join('\n')
  const novo = texto.slice(0, comeco) + bloco + texto.slice(final)
  // Uma linha só: o cursor vai para o fim dela. Várias: a seleção cobre o bloco todo.
  return linhas.length === 1 ? { texto: novo, inicio: comeco + bloco.length, fim: comeco + bloco.length } : { texto: novo, inicio: comeco, fim: comeco + bloco.length }
}

/** Quantos itens de marcar a nota tem e quantos já foram feitos; null quando ela não tem nenhum. */
export function andamentoDaNota(texto: string): { feitos: number; total: number } | null {
  const itens = blocos(texto).flatMap((b) => (b.tipo === 'marcar' ? b.itens : []))
  return itens.length ? { feitos: itens.filter((i) => i.feito).length, total: itens.length } : null
}

/** Tira da nota os itens de marcar já feitos (a lista de compras depois do mercado). */
export function tirarFeitos(texto: string): string {
  return texto
    .split('\n')
    .filter((l) => {
      const m = MARCAR.exec(l)
      return !m || m[1] === ' '
    })
    .join('\n')
}

/**
 * Enter numa linha de lista ou de caixinha: a linha de baixo já começa com a mesma marca (caixinha nova sempre
 * desmarcada). Enter num item vazio tira a marca e encerra a lista. null quando a linha não é de lista: o Enter
 * segue normal.
 */
export function continuarLista(texto: string, cursor: number): { texto: string; cursor: number } | null {
  const comeco = texto.lastIndexOf('\n', cursor - 1) + 1
  const antes = texto.slice(comeco, cursor)
  const m = /^(\s*)([-*])\s+(\[[ xX]\]\s+)?/.exec(antes)
  if (!m) return null
  const marca = `${m[1]}${m[2]} ${m[3] ? '[ ] ' : ''}`
  const fimDaLinha = (() => {
    const i = texto.indexOf('\n', cursor)
    return i < 0 ? texto.length : i
  })()
  // Item vazio: o Enter encerra a lista, tirando a marca da linha.
  if (!texto.slice(comeco + m[0].length, fimDaLinha).trim() && !antes.slice(m[0].length).trim())
    return { texto: texto.slice(0, comeco) + texto.slice(comeco + m[0].length), cursor: comeco }
  return { texto: `${texto.slice(0, cursor)}\n${marca}${texto.slice(cursor)}`, cursor: cursor + 1 + marca.length }
}

/** A mesma nota com todas as caixinhas desmarcadas: a lista de mala ou de mercado pronta para usar de novo. */
export function desmarcarTudo(texto: string): string {
  return texto
    .split('\n')
    .map((l) => (MARCAR.test(l) ? l.replace(/\[[xX]\]/, '[ ]') : l))
    .join('\n')
}

/**
 * Texto corrido (ditado, colado) em tópicos: a primeira frase vira título e cada frase seguinte, um item de lista.
 * Linhas que já têm marca (título, lista, caixinha) ficam como estão. É o passo sem IA rumo ao resumo em tópicos.
 */
export function emTopicos(texto: string): string {
  const saida: string[] = []
  let temTitulo = /^\s*#{1,3}\s/m.test(texto)
  for (const linha of texto.split('\n')) {
    if (!linha.trim()) continue
    if (/^\s*(?:#{1,3}|[-*])\s/.test(linha)) {
      saida.push(linha.trimEnd())
      continue
    }
    // Frase termina em ponto, exclamação ou interrogação seguidos de espaço e maiúscula; "R$ 1.200,00" e
    // abreviações ("Sr.", "Dra.", "Av.") no meio não cortam.
    const frases = linha
      .split(/(?<=[^\d\s][.!?])(?<!\b(?:Sr|Sra|Srta|Dr|Dra|Prof|Profa|Av|Ltda|Cia|etc|n|nº|p|pág)\.)\s+(?=[A-ZÀ-Ú0-9"“])/)
      .map((f) => f.trim().replace(/[.;]$/, ''))
      .filter(Boolean)
    for (const f of frases) {
      if (!temTitulo) {
        saida.push(`# ${f}`)
        temTitulo = true
      } else saida.push(`- ${f}`)
    }
  }
  return saida.join('\n')
}

/** Modelo de ata: os encaminhamentos são caixinhas, que viram passos quando a nota vira projeto. */
export function modeloDeAta(hoje: string): string {
  const [a, m, d] = hoje.split('-')
  return ['# Reunião de ' + `${d}/${m}/${a}`, '## Participantes', '- ', '## Decisões', '- ', '## Encaminhamentos', '- [ ] '].join('\n')
}

/** O nome da nota para mostrar: o título, ou, na nota de voz ainda sem texto, "Nota de voz de 13/11". */
export function nomeDaNota(n: Pick<Nota, 'texto' | 'criadoEm'>, limite = 80): string {
  const dia = new Date(n.criadoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  return tituloDaNota(n.texto, limite) || `Nota de voz de ${dia}`
}
