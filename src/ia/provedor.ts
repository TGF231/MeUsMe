import { transcreverAoVivo } from '../nativo/voz.ts'

/**
 * O ponto único por onde as telas pedem transcrição (e, no futuro, organização de texto). Hoje só existe o provedor
 * "aparelho", que usa o reconhecimento de voz do navegador. Quando entrar a IA com a chave da própria pessoa, ou um
 * servidor, ela vira outro provedor aqui, e nenhuma tela muda (docs/NOTAS.md, seção 3).
 */
export interface Provedor {
  /** Nome para mostrar em Ajustes, quando houver escolha. */
  nome: string
  /** Começa a ouvir junto de uma gravação; `parar` devolve o texto. null quando este provedor não transcreve aqui. */
  transcreverAoVivo(): { parar: () => Promise<string> } | null
}

/** Reconhecimento de voz do próprio aparelho: sem custo e sem mandar nada para fora. */
export const APARELHO: Provedor = {
  nome: 'Este aparelho',
  transcreverAoVivo,
}

/** O provedor em uso. Ainda não há escolha: é sempre o do aparelho. */
export function provedorAtual(): Provedor {
  return APARELHO
}
