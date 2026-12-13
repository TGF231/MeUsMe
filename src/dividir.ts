/**
 * Colar um texto longo e separar em itens (V04 em docs/CONCORRENTES.md): uma lista, uma ata ou uma conversa
 * vira uma captura por linha; um parágrafo só, uma por frase. Marcadores de lista ("-", "*", "•", "1.", "[ ]")
 * saem do começo. Até 50 itens, para uma colagem enorme não encher a Caixa.
 */
export const MAX_ITENS = 50

const MARCADOR = /^\s*(?:[-*•–]\s+|\d{1,3}[.)]\s+|\[[ xX]?\]\s+)+/

export function dividirEmItens(texto: string): string[] {
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.replace(MARCADOR, '').trim())
    .filter(Boolean)
  const itens = linhas.length > 1 ? linhas : (linhas[0] ?? '').split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9])/).map((f) => f.trim())
  return itens.filter(Boolean).slice(0, MAX_ITENS)
}

/**
 * Fala ditada. Frases com ponto (o Whisper pontua) sempre viram itens separados; numa fala longa (`conectores`, 10 s
 * ou mais) o texto também é cortado nos conectores, porque o ditado do navegador quase nunca pontua.
 *
 * Fala longa (áudio de 10 s ou mais na captura): o ditado quase nunca põe pontuação, então além das frases o texto é
 * cortado nos conectores com que se passa de um assunto a outro ("depois", "também", "além disso", "outra coisa").
 * Sem conector nem frase, fica um item só.
 */
const CONECTOR = /\s*,?\s*(?<=^|\s|,)(?:e depois|depois disso|depois|e também|também|além disso|e aí|outra coisa|e mais)(?=\s|,|$)\s*,?\s*/i

export function dividirFala(texto: string, conectores = true): string[] {
  const frases = dividirEmItens(texto)
  return frases
    .flatMap((f) => (conectores ? f.split(new RegExp(CONECTOR.source, 'gi')) : [f]))
    // A pontuação do fim de cada frase (e a vírgula solta que o Whisper deixa) não entra no título.
    .map((p) => p.trim().replace(/[\s.,;:]+$/, ''))
    .filter((p) => p.length > 1)
    .slice(0, MAX_ITENS)
}
