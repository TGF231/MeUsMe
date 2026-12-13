/**
 * Colar um texto longo e separar em itens (V04 em docs/CONCORRENTES.md): uma lista, uma ata ou uma conversa
 * vira uma captura por linha; um parágrafo só, uma por frase. Marcadores de lista ("-", "*", "•", "1.", "[ ]")
 * saem do começo. Até 50 itens, para uma colagem enorme não encher a Caixa.
 */
export const MAX_ITENS = 50

const MARCADOR = /^\s*(?:[-*•–]\s+|\d{1,3}[.)]\s+|\[[ xX]?\]\s+)+/
/** Fim de frase: pontuação, espaço e maiúscula, menos depois de abreviação ("Dr. Silva" fica junto). */
const FIM_DE_FRASE = /(?<=[.!?])(?<!\b(?:[Dd]ra?|[Ss]ra?|[Ss]rta|[Pp]rofa?|[Aa]v|[Oo]bs|[Ee]xa?|[Ee]ng|Me|Ms|Pe|[Ss]t[oa])\.)\s+(?=[A-ZÀ-Ú0-9])/

export function dividirEmItens(texto: string): string[] {
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.replace(MARCADOR, '').trim())
    .filter(Boolean)
  const itens = linhas.length > 1 ? linhas : (linhas[0] ?? '').split(FIM_DE_FRASE).map((f) => f.trim())
  return itens.filter(Boolean).slice(0, MAX_ITENS)
}

/**
 * Fala ditada. Frases com ponto (o Whisper pontua) viram itens separados em qualquer duração; numa fala longa
 * (`conectores`, 10 s ou mais na captura) o texto também é cortado nos conectores com que se passa de um assunto a
 * outro ("depois", "também", "além disso", "outra coisa"), porque o ditado do navegador quase nunca pontua. Uma frase
 * que só marca a outra ("Urgente.", "Hoje.") entra na anterior, ou na seguinte quando vem primeiro. Sem conector nem frase,
 * fica um item só.
 */
const MODIFICADOR = /^(?:urgente|hoje|amanhã)$/i
const CONECTOR = /\s*,?\s*(?<=^|\s|,)(?:e depois|depois disso|depois|e também|também|além disso|e aí|outra coisa|e mais)(?=\s|,|$)\s*,?\s*/i

export function dividirFala(texto: string, conectores = true): string[] {
  const frases = dividirEmItens(texto)
  const partes = frases
    .flatMap((f) => (conectores ? f.split(new RegExp(CONECTOR.source, 'gi')) : [f]))
    // A pontuação do fim de cada frase (e a vírgula solta que o Whisper deixa) não entra no título.
    .map((p) => p.trim().replace(/[\s.,;:]+$/, ''))
    .filter((p) => p.length > 1)
  const itens: string[] = []
  let antes = ''
  for (const p of partes) {
    if (!MODIFICADOR.test(p)) {
      itens.push(antes ? `${antes} ${p}` : p)
      antes = ''
    } else if (itens.length) itens[itens.length - 1] += ` ${p}`
    else antes = antes ? `${antes} ${p}` : p
  }
  if (antes) itens.push(antes)
  return itens.slice(0, MAX_ITENS)
}
